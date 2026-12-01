//! What an agent may put into its conversation with `perch show` (`server/visuals.rs`), and the copies the core keeps.
//!
//! The type comes from the bytes, never the name: PNG, JPEG, GIF, WebP, or SVG (an XML document whose root is
//! `<svg`). An SVG may not name anything on this computer: every `href` is a fragment, a `data:` URL or a web
//! address, which neither client loads (a browser draws an SVG `<img>` without its subresources; the native client
//! reads only files, through usvg). A copy is taken at show time under `<data dir>/visuals/<session>/<id>` with its
//! SHA-256, so what the person sees is what the agent showed, and is served only if it still matches.
//!
//! Caps: a picture [`crate::uploads::MAX_PICTURE_BYTES`], an SVG [`MAX_SVG_BYTES`], a title [`MAX_TITLE_CHARS`],
//! and per session [`MAX_PER_SESSION`] visuals or [`MAX_SESSION_BYTES`] (`db/visuals.rs` checks them as it
//! records). Deleting the session deletes its rows and its folder (`HistoryDb::delete_session`).

use sha2::{Digest, Sha256};
use std::io::{self, Read};
use std::path::{Path, PathBuf};

pub use crate::uploads::MAX_PICTURE_BYTES;
/// The largest SVG shown.
pub const MAX_SVG_BYTES: u64 = 2 * 1024 * 1024;
/// The longest title, in characters.
pub const MAX_TITLE_CHARS: usize = 120;
/// Visuals one session keeps.
pub const MAX_PER_SESSION: u32 = 100;
/// Bytes one session keeps.
pub const MAX_SESSION_BYTES: u64 = 200 * 1024 * 1024;

/// What the bytes are.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Sniffed {
    /// `picture` or `svg`.
    pub kind: &'static str,
    pub mime: &'static str,
    pub width: Option<u32>,
    pub height: Option<u32>,
}

/// What `bytes` are, or why they cannot be shown, in words an agent can act on.
pub fn sniff(bytes: &[u8]) -> Result<Sniffed, String> {
    let picture = |mime, size: Option<(u32, u32)>| Sniffed {
        kind: "picture",
        mime,
        width: size.map(|s| s.0),
        height: size.map(|s| s.1),
    };
    if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        return Ok(picture("image/png", png_size(bytes)));
    }
    if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        return Ok(picture("image/jpeg", jpeg_size(bytes)));
    }
    if bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a") {
        return Ok(picture("image/gif", gif_size(bytes)));
    }
    if bytes.len() >= 12 && &bytes[..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        return Ok(picture("image/webp", webp_size(bytes)));
    }
    let size = svg(bytes)?;
    if bytes.len() as u64 > MAX_SVG_BYTES {
        return Err(format!(
            "an SVG is limited to {} MiB",
            MAX_SVG_BYTES / 1024 / 1024
        ));
    }
    Ok(Sniffed {
        kind: "svg",
        mime: "image/svg+xml",
        width: size.map(|s| s.0),
        height: size.map(|s| s.1),
    })
}

const NOT_SHOWN: &str =
    "only PNG, JPEG, GIF, WebP and SVG pictures can be shown; make the chart as one of those";

/// An SVG document's natural size, if its root says one; an error for anything that is not an SVG document or that
/// names something outside itself.
fn svg(bytes: &[u8]) -> Result<Option<(u32, u32)>, String> {
    let text = std::str::from_utf8(bytes.strip_prefix(b"\xEF\xBB\xBF").unwrap_or(bytes))
        .map_err(|_| NOT_SHOWN.to_string())?;
    // The prolog: the XML declaration, comments, processing instructions and a doctype with no internal subset
    // (one with entities is refused: they can expand without bound or hide an href).
    let mut rest = text.trim_start();
    loop {
        if let Some(after) = rest.strip_prefix("<?") {
            rest = after.split_once("?>").ok_or(NOT_SHOWN)?.1.trim_start();
        } else if let Some(after) = rest.strip_prefix("<!--") {
            rest = after.split_once("-->").ok_or(NOT_SHOWN)?.1.trim_start();
        } else if let Some(after) = rest.strip_prefix("<!DOCTYPE") {
            let (doctype, after) = after.split_once('>').ok_or(NOT_SHOWN)?;
            if doctype.contains('[') {
                return Err(
                    "an SVG with its own entities (a DOCTYPE with [...]) cannot be shown".into(),
                );
            }
            rest = after.trim_start();
        } else {
            break;
        }
    }
    let root = rest.strip_prefix("<svg").ok_or(NOT_SHOWN)?;
    if !root.starts_with(|c: char| c.is_whitespace() || c == '>' || c == '/') {
        return Err(NOT_SHOWN.into());
    }
    if let Some(href) = hrefs(text).find(|href| !inert(href)) {
        let shown: String = href.chars().take(80).collect();
        return Err(format!(
            "an SVG shown in the chat cannot name files ({shown:?}); embed pictures as data: URLs"
        ));
    }
    let tag = &root[..root.find('>').unwrap_or(root.len())];
    Ok(svg_size(tag))
}

/// Whether an `href` names nothing a client would read: a fragment, inline data, or a web address (neither client
/// fetches one for a picture).
fn inert(href: &str) -> bool {
    let lower = href.trim().to_ascii_lowercase();
    ["#", "data:", "http://", "https://"]
        .iter()
        .any(|prefix| lower.starts_with(prefix))
}

/// Every `href` and `xlink:href` attribute value in `text`, entities decoded. Text that only looks like one counts
/// too, which errs toward refusing.
fn hrefs(text: &str) -> impl Iterator<Item = String> + '_ {
    text.match_indices("href").filter_map(move |(at, _)| {
        let before = text[..at].chars().next_back()?;
        if !(before.is_whitespace() || before == ':') {
            return None;
        }
        let after = text[at + 4..].trim_start().strip_prefix('=')?.trim_start();
        let quote = after.chars().next().filter(|c| *c == '"' || *c == '\'')?;
        let value = &after[1..];
        Some(decode_entities(
            &value[..value.find(quote).unwrap_or(value.len())],
        ))
    })
}

/// `&amp;`, `&lt;`, `&gt;`, `&quot;`, `&apos;` and numeric references, as an XML parser reads them.
fn decode_entities(value: &str) -> String {
    let mut out = String::new();
    let mut rest = value;
    while let Some(at) = rest.find('&') {
        out.push_str(&rest[..at]);
        let tail = &rest[at + 1..];
        let Some(end) = tail.find(';') else {
            out.push_str(&rest[at..]);
            return out;
        };
        let name = &tail[..end];
        let decoded = match name {
            "amp" => Some('&'),
            "lt" => Some('<'),
            "gt" => Some('>'),
            "quot" => Some('"'),
            "apos" => Some('\''),
            _ => name
                .strip_prefix("#x")
                .or_else(|| name.strip_prefix("#X"))
                .and_then(|hex| u32::from_str_radix(hex, 16).ok())
                .or_else(|| name.strip_prefix('#').and_then(|dec| dec.parse().ok()))
                .and_then(char::from_u32),
        };
        match decoded {
            Some(c) => out.push(c),
            None => out.push_str(&rest[at..at + 2 + end]),
        }
        rest = &tail[end + 1..];
    }
    out.push_str(rest);
    out
}

/// The root tag's `width` and `height` in pixels (plain numbers or `px`), else its `viewBox`'s.
fn svg_size(tag: &str) -> Option<(u32, u32)> {
    let attribute = |name: &str| {
        let mut from = 0;
        while let Some(at) = tag[from..].find(name).map(|at| at + from) {
            from = at + name.len();
            let before = tag[..at].chars().next_back();
            if !before.is_some_and(char::is_whitespace) {
                continue;
            }
            let Some(after) = tag[from..].trim_start().strip_prefix('=') else {
                continue;
            };
            let after = after.trim_start();
            let quote = after.chars().next().filter(|c| *c == '"' || *c == '\'')?;
            let value = &after[1..];
            return Some(value[..value.find(quote)?].trim().to_string());
        }
        None
    };
    let pixels = |value: Option<String>| {
        let value = value?;
        let number: f64 = value
            .strip_suffix("px")
            .unwrap_or(&value)
            .trim()
            .parse()
            .ok()?;
        (number.is_finite() && number >= 1.).then(|| number.round().min(u32::MAX as f64) as u32)
    };
    if let (Some(w), Some(h)) = (pixels(attribute("width")), pixels(attribute("height"))) {
        return Some((w, h));
    }
    let view: Vec<f64> = attribute("viewBox")?
        .split(|c: char| c.is_whitespace() || c == ',')
        .filter(|part| !part.is_empty())
        .map(str::parse)
        .collect::<Result<_, _>>()
        .ok()?;
    let [_, _, w, h] = view[..] else { return None };
    pixels(Some(w.to_string())).zip(pixels(Some(h.to_string())))
}

fn be16(bytes: &[u8], at: usize) -> Option<u32> {
    Some(u16::from_be_bytes(bytes.get(at..at + 2)?.try_into().ok()?) as u32)
}

fn le16(bytes: &[u8], at: usize) -> Option<u32> {
    Some(u16::from_le_bytes(bytes.get(at..at + 2)?.try_into().ok()?) as u32)
}

fn le24(bytes: &[u8], at: usize) -> Option<u32> {
    let b = bytes.get(at..at + 3)?;
    Some(b[0] as u32 | (b[1] as u32) << 8 | (b[2] as u32) << 16)
}

fn png_size(bytes: &[u8]) -> Option<(u32, u32)> {
    (bytes.get(12..16)? == b"IHDR").then_some(())?;
    let word = |at: usize| Some(u32::from_be_bytes(bytes.get(at..at + 4)?.try_into().ok()?));
    Some((word(16)?, word(20)?))
}

fn gif_size(bytes: &[u8]) -> Option<(u32, u32)> {
    Some((le16(bytes, 6)?, le16(bytes, 8)?))
}

fn webp_size(bytes: &[u8]) -> Option<(u32, u32)> {
    match bytes.get(12..16)? {
        b"VP8 " => Some((le16(bytes, 26)? & 0x3FFF, le16(bytes, 28)? & 0x3FFF)),
        b"VP8L" => {
            let b = bytes.get(21..25)?;
            let (b0, b1, b2, b3) = (b[0] as u32, b[1] as u32, b[2] as u32, b[3] as u32);
            Some((
                1 + (b0 | (b1 & 0x3F) << 8),
                1 + (b1 >> 6 | b2 << 2 | (b3 & 0x0F) << 10),
            ))
        }
        b"VP8X" => Some((1 + le24(bytes, 24)?, 1 + le24(bytes, 27)?)),
        _ => None,
    }
}

fn jpeg_size(bytes: &[u8]) -> Option<(u32, u32)> {
    let mut at = 2;
    loop {
        while *bytes.get(at)? != 0xFF {
            at += 1;
        }
        while *bytes.get(at)? == 0xFF {
            at += 1;
        }
        let marker = *bytes.get(at)?;
        at += 1;
        if matches!(marker, 0xD0..=0xD9 | 0x01) {
            continue;
        }
        let length = be16(bytes, at)? as usize;
        if matches!(marker, 0xC0..=0xCF) && !matches!(marker, 0xC4 | 0xC8 | 0xCC) {
            return Some((be16(bytes, at + 5)?, be16(bytes, at + 3)?));
        }
        at += length.max(2);
    }
}

/// The title as it is kept: the agent's, trimmed, else the file's name; at most [`MAX_TITLE_CHARS`], any control or
/// formatting character written out (`crate::visible_text`).
pub fn title(given: Option<&str>, file_name: &str) -> Result<String, String> {
    let given = given.map(str::trim).filter(|t| !t.is_empty());
    let text: String = match given {
        Some(title) if title.chars().count() > MAX_TITLE_CHARS => {
            return Err(format!("a title is at most {MAX_TITLE_CHARS} characters"))
        }
        Some(title) => title.to_string(),
        None => file_name.chars().take(MAX_TITLE_CHARS).collect(),
    };
    Ok(crate::visible_text::visible(&text))
}

/// The bytes of the regular file at `path` (already resolved: its last part is not followed if it is a link), at most
/// [`MAX_PICTURE_BYTES`].
pub fn read_source(path: &Path) -> Result<Vec<u8>, String> {
    use std::os::unix::fs::OpenOptionsExt;
    let unreadable = || format!("{} cannot be read", path.display());
    let file = std::fs::OpenOptions::new()
        .read(true)
        .custom_flags(libc::O_NOFOLLOW)
        .open(path)
        .map_err(|_| unreadable())?;
    let metadata = file.metadata().map_err(|_| unreadable())?;
    if !metadata.is_file() {
        return Err(format!("{} is not a file", path.display()));
    }
    let too_large = || {
        format!(
            "a picture is limited to {} MiB",
            MAX_PICTURE_BYTES / 1024 / 1024
        )
    };
    if metadata.len() > MAX_PICTURE_BYTES {
        return Err(too_large());
    }
    let mut bytes = Vec::new();
    file.take(MAX_PICTURE_BYTES + 1)
        .read_to_end(&mut bytes)
        .map_err(|_| unreadable())?;
    if bytes.len() as u64 > MAX_PICTURE_BYTES {
        return Err(too_large());
    }
    Ok(bytes)
}

pub fn sha256_hex(bytes: &[u8]) -> String {
    Sha256::digest(bytes)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

/// A session's folder of copies under `root` (`<data dir>/visuals`). None for an id that is not a plain name.
pub fn session_dir(root: &Path, session: &str) -> Option<PathBuf> {
    let plain = |name: &str| {
        !name.is_empty()
            && name.len() <= 128
            && name
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_'))
    };
    plain(session).then(|| root.join(session))
}

/// Keeps `bytes` as visual `id` of `session`, private to this user, never over an earlier copy.
pub fn write_copy(root: &Path, session: &str, id: &str, bytes: &[u8]) -> io::Result<PathBuf> {
    use std::io::Write;
    use std::os::unix::fs::{DirBuilderExt, OpenOptionsExt};
    let invalid = || io::Error::new(io::ErrorKind::InvalidInput, "not a plain id");
    let dir = session_dir(root, session).ok_or_else(invalid)?;
    let path = session_dir(&dir, id).ok_or_else(invalid)?;
    std::fs::DirBuilder::new()
        .recursive(true)
        .mode(0o700)
        .create(&dir)?;
    let mut file = std::fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .mode(0o600)
        .open(&path)?;
    file.write_all(bytes)?;
    file.sync_all()?;
    Ok(path)
}

/// The copy of visual `id`, if it is still exactly what was shown (`sha256`).
pub fn read_copy(root: &Path, session: &str, id: &str, sha256: &str) -> Option<Vec<u8>> {
    let path = session_dir(&session_dir(root, session)?, id)?;
    let bytes = read_source(&path).ok()?;
    (sha256_hex(&bytes) == sha256).then_some(bytes)
}

/// Removes a session's copies. A missing folder is not an error.
pub fn remove_session(root: &Path, session: &str) {
    if let Some(dir) = session_dir(root, session) {
        let _ = std::fs::remove_dir_all(dir);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const PNG: &[u8] = b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR\0\0\x02\x80\0\0\x01\xe0\x08\x06\0\0\0";

    #[test]
    fn sniffs_the_type_and_refuses_renamed_html() {
        let png = sniff(PNG).unwrap();
        assert_eq!(
            (png.kind, png.mime, png.width, png.height),
            ("picture", "image/png", Some(640), Some(480))
        );
        assert_eq!(sniff(b"GIF89a\x10\0\x20\0").unwrap().width, Some(16));
        let jpeg = [
            0xFF, 0xD8, 0xFF, 0xE0, 0, 4, 0, 0, 0xFF, 0xC0, 0, 11, 8, 0, 30, 0, 40, 3,
        ];
        let jpeg = sniff(&jpeg).unwrap();
        assert_eq!(
            (jpeg.mime, jpeg.width, jpeg.height),
            ("image/jpeg", Some(40), Some(30))
        );
        let mut webp = b"RIFF\0\0\0\0WEBPVP8X\0\0\0\0\0\0\0\0".to_vec();
        webp.extend([99, 0, 0, 49, 0, 0]);
        assert_eq!(sniff(&webp).unwrap().width, Some(100));
        assert_eq!(sniff(&webp).unwrap().height, Some(50));

        let svg = sniff(
            b"\xEF\xBB\xBF<?xml version=\"1.0\"?>\n<!-- made by hand -->\n<!DOCTYPE svg PUBLIC \"-//W3C//DTD SVG 1.1//EN\" \"http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd\">\n<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 300 150\"><script>alert(1)</script><image href=\"http://example.com/x.png\"/><use xlink:href=\"#a\"/><image href=\"data:image/png;base64,AA==\"/></svg>",
        )
        .unwrap();
        assert_eq!(
            (svg.kind, svg.mime, svg.width, svg.height),
            ("svg", "image/svg+xml", Some(300), Some(150))
        );
        assert_eq!(
            sniff(b"<svg width='64px' height=\"32\" viewBox=\"0 0 1 1\"/>")
                .unwrap()
                .width,
            Some(64)
        );

        // HTML named .svg or .png, text, a renamed page with an svg inside: the bytes decide, and they are no picture.
        for bytes in [
            &b"<!doctype html><html><svg></svg></html>"[..],
            b"<html><body>hi</body></html>",
            b"<svgx/>",
            b"hello",
            b"",
            b"\xff\xfe<\0s\0v\0g\0",
        ] {
            let error = sniff(bytes).unwrap_err();
            assert!(error.contains("PNG, JPEG, GIF, WebP and SVG"), "{error}");
        }
        // An SVG that names a file on this computer, however it is written, or brings its own entities.
        for bytes in [
            &b"<svg><image href=\"/etc/hosts.png\"/></svg>"[..],
            b"<svg><image xlink:href = 'file:///Users/me/x.png'/></svg>",
            b"<svg><image href=\"&#47;Users/me/x.png\"/></svg>",
            b"<svg><image href=\"secret.png\"/></svg>",
            b"<!DOCTYPE svg [<!ENTITY a \"/etc\">]><svg/>",
        ] {
            assert!(sniff(bytes).is_err(), "{}", String::from_utf8_lossy(bytes));
        }
    }

    #[test]
    fn refuses_past_the_size_and_title_caps() {
        let mut big = b"<svg>".to_vec();
        big.resize(MAX_SVG_BYTES as usize + 1, b' ');
        assert!(sniff(&big).unwrap_err().contains("2 MiB"));
        big.truncate(MAX_SVG_BYTES as usize);
        assert!(sniff(&big).is_ok());

        let dir = std::env::temp_dir().join(format!("perch-visual-read-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let file = dir.join("big.png");
        std::fs::File::create(&file)
            .unwrap()
            .set_len(MAX_PICTURE_BYTES + 1)
            .unwrap();
        assert!(read_source(&file).unwrap_err().contains("10 MiB"));
        std::fs::File::create(&file)
            .unwrap()
            .set_len(MAX_PICTURE_BYTES)
            .unwrap();
        assert_eq!(read_source(&file).unwrap().len() as u64, MAX_PICTURE_BYTES);
        assert!(read_source(&dir).is_err());
        let link = dir.join("link.png");
        std::os::unix::fs::symlink(&file, &link).unwrap();
        assert!(read_source(&link).is_err(), "a link is not followed");
        let _ = std::fs::remove_dir_all(&dir);

        assert_eq!(title(None, "chart.png").unwrap(), "chart.png");
        assert_eq!(title(Some("  "), "chart.png").unwrap(), "chart.png");
        assert_eq!(
            title(Some("Latency\u{202E}by region\n"), "x").unwrap(),
            "Latency\\u{202E}by region"
        );
        assert!(title(Some(&"é".repeat(MAX_TITLE_CHARS)), "x").is_ok());
        assert!(title(Some(&"é".repeat(MAX_TITLE_CHARS + 1)), "x").is_err());
        assert_eq!(
            title(None, &"n".repeat(200)).unwrap().chars().count(),
            MAX_TITLE_CHARS
        );
    }

    #[test]
    fn a_copy_is_served_only_while_it_matches_what_was_shown() {
        let root = std::env::temp_dir().join(format!("perch-visual-copy-{}", uuid::Uuid::new_v4()));
        let sha = sha256_hex(PNG);
        let path = write_copy(&root, "s1", "v1", PNG).unwrap();
        assert!(
            write_copy(&root, "s1", "v1", PNG).is_err(),
            "never over an earlier copy"
        );
        assert!(write_copy(&root, "../s2", "v1", PNG).is_err());
        assert!(write_copy(&root, "s1", "../v2", PNG).is_err());
        assert_eq!(read_copy(&root, "s1", "v1", &sha).as_deref(), Some(PNG));
        std::fs::write(&path, b"changed").unwrap();
        assert_eq!(read_copy(&root, "s1", "v1", &sha), None);
        remove_session(&root, "s1");
        assert!(!root.join("s1").exists());
        let _ = std::fs::remove_dir_all(&root);
    }
}
