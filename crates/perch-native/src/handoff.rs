//! Links in and out of the window. `perch://open?place=…&session=…` (the scheme the app registers,
//! `scripts/reinstall-desktop-native.sh`) is read with [`parse_link`], in the grammar of
//! `crates/perch-desktop/src/open_url.rs` and `packages/web/src/openRequest.ts`, and the window acts on
//! it in `workspace/links.rs`. [`open_link`] and [`open_path`] hand an http(s) link or a file to the
//! system, and only a click calls them.
//!
//! The window sends no `perch://` link of its own: it receives them itself, so an "Open in Perch"
//! hand-off would only reach this window. What it cannot show yet says so where it would be.

use std::io;
use std::process::Command;

/// Where in Perch to open.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Place {
    Files,
    Changes,
    Browser,
    Chat,
    Settings,
}

impl Place {
    const ALL: [Place; 5] = [
        Place::Files,
        Place::Changes,
        Place::Browser,
        Place::Chat,
        Place::Settings,
    ];

    fn name(self) -> &'static str {
        match self {
            Place::Files => "files",
            Place::Changes => "changes",
            Place::Browser => "browser",
            Place::Chat => "chat",
            Place::Settings => "settings",
        }
    }
}

/// What a session id may be made of, on both sides of the link: a UUID, or a host-qualified one.
fn is_session_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 128
        && id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b':'))
}

/// A `perch://open` link read: where to go, and on which session.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Link {
    pub place: Place,
    pub session: Option<String>,
}

/// The request in `url`, or `None` for anything that is not exactly an open link: another scheme
/// or host, an unknown place or option, a repeated option, an id with other characters. This is
/// the grammar of `crates/perch-desktop/src/open_url.rs` and `packages/web/src/openRequest.ts`.
/// Values are taken as written (no percent-decoding), so nothing is smuggled in by encoding.
pub fn parse_link(url: &str) -> Option<Link> {
    let query = url.strip_prefix("perch://open?")?;
    let (mut place, mut session) = (None, None);
    for pair in query.split('&') {
        let (key, value) = pair.split_once('=')?;
        match key {
            "place" if place.is_none() => {
                place = Place::ALL.into_iter().find(|p| p.name() == value)
            }
            "session" if session.is_none() && is_session_id(value) => session = Some(value),
            _ => return None,
        }
    }
    Some(Link {
        place: place?,
        session: session.map(str::to_string),
    })
}

/// Open an http(s) link in the system's browser, as the web's `openExternal` does. Call it only from a
/// click. Anything but a plain http or https URL is refused, so a link can never name a file or an option.
pub fn open_link(url: &str) -> io::Result<()> {
    if !is_web_link(url) {
        return Err(io::Error::new(
            io::ErrorKind::InvalidInput,
            "only an http or https link can be opened",
        ));
    }
    let opener = if cfg!(target_os = "macos") {
        "open"
    } else {
        "xdg-open"
    };
    let status = Command::new(opener).arg(url).status()?;
    status
        .success()
        .then_some(())
        .ok_or_else(|| io::Error::other(format!("{opener} failed: {status}")))
}

/// Open a local file or folder with its default app, or show it in the file manager (`reveal`), as
/// the desktop app's file menu does. `path` must be absolute, so it can never read as an option.
pub fn open_path(path: &std::path::Path, reveal: bool) -> io::Result<()> {
    if !path.is_absolute() {
        return Err(io::Error::new(
            io::ErrorKind::InvalidInput,
            "only an absolute path can be opened",
        ));
    }
    let mut command = if cfg!(target_os = "macos") {
        let mut open = Command::new("open");
        if reveal {
            open.arg("-R");
        }
        open.arg(path);
        open
    } else {
        // ponytail: xdg-open has no reveal; the folder that holds the entry opens instead.
        let mut open = Command::new("xdg-open");
        open.arg(if reveal {
            path.parent().unwrap_or(path)
        } else {
            path
        });
        open
    };
    let status = command.status()?;
    status
        .success()
        .then_some(())
        .ok_or_else(|| io::Error::other(format!("opening {} failed: {status}", path.display())))
}

pub(crate) fn is_web_link(url: &str) -> bool {
    let rest = url
        .strip_prefix("https://")
        .or_else(|| url.strip_prefix("http://"));
    url.len() <= 2048
        && rest.is_some_and(|rest| !rest.is_empty())
        && url.bytes().all(|b| b.is_ascii_graphic())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_link_made_here_reads_back() {
        for place in Place::ALL {
            for session in [None, Some("host:3f2a-b.9_x")] {
                assert_eq!(
                    parse_link(&match session {
                        Some(id) => format!("perch://open?place={}&session={id}", place.name()),
                        None => format!("perch://open?place={}", place.name()),
                    }),
                    Some(Link {
                        place,
                        session: session.map(str::to_string)
                    })
                );
            }
        }
        // Order does not matter.
        assert_eq!(
            parse_link("perch://open?session=s1&place=settings"),
            Some(Link {
                place: Place::Settings,
                session: Some("s1".into())
            })
        );
    }

    #[test]
    fn anything_else_is_not_a_link() {
        for url in [
            "perch://open",
            "perch://open?",
            "perch://open?place=",
            "perch://open?place=terminal",
            "perch://open?place=Files",
            "perch://open?session=s1",
            "perch://open?place=files&place=chat",
            "perch://open?place=files&session=s1&session=s2",
            "perch://open?place=files&run=ls",
            "perch://open?place=files&session=",
            "perch://open?place=files&session=a%2Fb",
            "perch://open?place=files&session=a b",
            "perch://open?place=files&session=../x",
            "perch://open?place=files&session=a#b",
            "perch://open?place=files&&session=s1",
            "perch://open/?place=files",
            "perch://elsewhere?place=files",
            "https://open?place=files",
            "file:///etc/passwd",
        ] {
            assert_eq!(parse_link(url), None, "{url}");
        }
        let long = format!("perch://open?place=files&session={}", "x".repeat(129));
        assert_eq!(parse_link(&long), None);
    }

    #[test]
    fn no_stock_screen_offers_a_hand_off_to_this_window() {
        // A `perch://` link from here comes back to this window, so "Open in Perch" did nothing.
        for (name, source) in crate::mods::STOCK {
            assert!(
                !source.contains("handoff.open") && !source.contains("Open in Perch"),
                "{name}"
            );
        }
    }

    #[test]
    fn only_a_plain_http_or_https_link_opens_in_the_browser() {
        assert!(is_web_link("https://tailscale.com/download"));
        assert!(is_web_link("http://localhost:3000/"));
        for refused in [
            "http://",
            "https://",
            "ftp://a.b",
            "javascript:alert(1)",
            "mailto:a@b.c",
            "file:///etc/passwd",
            "-a Calculator",
            "https://a b",
            "https://a\n",
        ] {
            assert!(!is_web_link(refused), "{refused:?}");
        }
        assert_eq!(
            open_link("file:///etc/passwd").unwrap_err().kind(),
            io::ErrorKind::InvalidInput
        );
    }
}
