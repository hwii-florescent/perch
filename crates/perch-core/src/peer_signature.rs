//! Whether the process at the other end of a loopback connection is the signed Perch app (DECISIONS 2026-12-01):
//! the one check that lets a connection show and answer agents' consent cards (`server/agent_consent.rs`). The core
//! asks `lsof` which processes hold the connection's other end, then asks the system whether each one's running code
//! meets the designated requirement of the app bundle the core itself runs from (`…/perch.app/Contents/MacOS/perch-core`:
//! the app's identifier and signing identity). The `perch` CLI and the core beside it in that bundle have identifiers
//! of their own, so they do not pass. Anything it cannot tell is a no: another computer, a core outside a signed bundle,
//! a process it cannot see or check, a system other than macOS.
//!
//! Same-user processes are not a boundary Perch can fully enforce (one that can rewrite the bundle or restart the core
//! gets past this); what it ensures is that no agent answers a card with a file it can read or a command it can run.
//! It checks again for every consent message, and confirms the same processes still hold the connection after their
//! signatures were checked. ponytail: `lsof` takes about half a second each time, and a pid is only rechecked, not
//! pinned; a Unix socket's peer audit token would close both. After notarization, a per-launch secret in the login
//! Keychain that only Perch can read goes on top (DECISIONS 2026-12-01).

use std::net::SocketAddr;
use std::path::Path;

/// The designated requirement of the app bundle `exe` runs from (`…/X.app/Contents/MacOS/<exe>`), as `codesign` states
/// it; `None` outside a bundle or for one that is not signed.
pub fn bundle_requirement(exe: &Path) -> Option<String> {
    let macos = exe.parent()?;
    let contents = macos.parent()?;
    let bundle = contents.parent()?;
    if macos.file_name()? != "MacOS"
        || contents.file_name()? != "Contents"
        || bundle.extension()? != "app"
    {
        return None;
    }
    let out = std::process::Command::new("/usr/bin/codesign")
        .args(["-d", "-r-"])
        .arg(bundle)
        .output()
        .ok()
        .filter(|out| out.status.success())?;
    designated(&String::from_utf8_lossy(&out.stdout))
}

/// The requirement in `codesign -d -r-`'s output: `designated => …` on stdout, after `# ` when it is implicit (an ad hoc
/// signature's `cdhash`, which only that exact code meets).
fn designated(stdout: &str) -> Option<String> {
    stdout
        .lines()
        .find_map(|line| line.trim_start_matches("# ").strip_prefix("designated => "))
        .map(str::to_string)
}

/// Whether every process holding the far end of the loopback connection this core accepted from `peer` runs code
/// that meets `requirement` (a code requirement in Apple's language). False when there is none, or anything is unknown.
pub fn signed(peer: SocketAddr, requirement: &str) -> bool {
    imp::signed(peer, requirement)
}

/// The processes holding the far end of the connection this process accepted from `peer`, by `lsof -F pn`'s
/// `listing`: this process's own end is named `<ours>-><peer>`, the far end's `<peer>-><ours>`.
fn holders(listing: &str, peer: SocketAddr, me: i32) -> Option<Vec<i32>> {
    let mut pid = None;
    let mut ends = Vec::new();
    for line in listing.lines() {
        if let Some(p) = line.strip_prefix('p') {
            pid = Some(p.parse::<i32>().ok()?);
        } else if let Some(name) = line.strip_prefix('n') {
            ends.push((pid?, name));
        }
    }
    let arrow = format!("->{peer}");
    let ours = ends
        .iter()
        .find_map(|(pid, name)| (*pid == me).then(|| name.strip_suffix(&arrow)).flatten())?;
    let far = format!("{peer}->{ours}");
    let mut pids: Vec<i32> = ends
        .iter()
        .filter(|(_, name)| *name == far)
        .map(|(pid, _)| *pid)
        .collect();
    pids.sort_unstable();
    pids.dedup();
    (!pids.is_empty()).then_some(pids)
}

#[cfg(target_os = "macos")]
mod imp {
    use security_framework::os::macos::code_signing::{
        Flags, GuestAttributes, SecCode, SecRequirement,
    };
    use std::net::SocketAddr;

    pub fn signed(peer: SocketAddr, requirement: &str) -> bool {
        if !peer.ip().is_loopback() {
            return false;
        }
        let Ok(requirement) = requirement.parse::<SecRequirement>() else {
            return false;
        };
        let Some(before) = holders(peer) else {
            return false;
        };
        let meets = |pid: i32| {
            let mut guest = GuestAttributes::new();
            guest.set_pid(pid);
            SecCode::copy_guest_with_attribues(None, &guest, Flags::NONE)
                .and_then(|code| code.check_validity(Flags::NONE, &requirement))
                .is_ok()
        };
        // The same processes still hold it once they were checked: a pid is not a process, and one that ended and was
        // reused meanwhile would not hold this connection.
        before.iter().all(|&pid| meets(pid)) && holders(peer).as_ref() == Some(&before)
    }

    /// The processes holding `peer`'s end, by `lsof`; `None` when `lsof` failed or names none.
    fn holders(peer: SocketAddr) -> Option<Vec<i32>> {
        let out = std::process::Command::new("/usr/sbin/lsof")
            .args(["-n", "-P", "-b", "-w", "-F", "pn"])
            .arg(format!("-iTCP@{peer}"))
            .output()
            .ok()
            .filter(|out| out.status.success())?;
        super::holders(
            &String::from_utf8_lossy(&out.stdout),
            peer,
            std::process::id() as i32,
        )
    }
}

#[cfg(not(target_os = "macos"))]
mod imp {
    pub fn signed(_: std::net::SocketAddr, _: &str) -> bool {
        false
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_far_end_is_the_process_holding_the_reverse_of_this_cores_own_end() {
        let peer: SocketAddr = "127.0.0.1:52345".parse().unwrap();
        let listing = "p10\nf5\nn127.0.0.1:47788->127.0.0.1:52345\np20\nf9\nn127.0.0.1:52345->127.0.0.1:47788\n\
                       p30\nf3\nn127.0.0.1:52345->127.0.0.1:9\np40\nf4\nn127.0.0.1:52345->127.0.0.1:47788\nf6\n\
                       n127.0.0.1:52345->127.0.0.1:47788\n";
        assert_eq!(holders(listing, peer, 10), Some(vec![20, 40]));
        // Without this process's own end, or with nobody at the far end, nobody holds it.
        assert_eq!(holders(listing, peer, 99), None);
        assert_eq!(
            holders("p10\nn127.0.0.1:47788->127.0.0.1:52345\n", peer, 10),
            None
        );
        let v6: SocketAddr = "[::1]:5".parse().unwrap();
        assert_eq!(
            holders("p1\nn[::1]:7->[::1]:5\np2\nn[::1]:5->[::1]:7\n", v6, 1),
            Some(vec![2])
        );
    }

    #[test]
    fn a_core_outside_an_app_bundle_has_no_requirement_so_nobody_answers() {
        assert_eq!(bundle_requirement(&std::env::current_exe().unwrap()), None);
        assert_eq!(
            bundle_requirement(Path::new("/nowhere/X.app/Contents/MacOS/x")),
            None
        );
        let away: SocketAddr = "10.0.0.1:5".parse().unwrap();
        assert!(!signed(away, "anchor apple"));
    }

    /// This process's own designated requirement, as `codesign` states it for a running process.
    #[cfg(target_os = "macos")]
    fn own_requirement() -> String {
        let out = std::process::Command::new("/usr/bin/codesign")
            .args(["-d", "-r-"])
            .arg(std::process::id().to_string())
            .output()
            .unwrap();
        designated(&String::from_utf8_lossy(&out.stdout)).expect("this test's own requirement")
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn each_process_at_the_far_end_is_checked_by_its_own_running_signature() {
        use std::io::Write;
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        let own = own_requirement();
        let nc = r#"identifier "com.apple.nc" and anchor apple"#;

        // This process at both ends: it meets its own requirement and not another program's.
        let _client = std::net::TcpStream::connect(("127.0.0.1", port)).unwrap();
        let (_accepted, peer) = listener.accept().unwrap();
        assert!(signed(peer, &own), "this test meets its own requirement");
        assert!(!signed(peer, nc), "this test is not nc");
        assert!(
            !signed(peer, "not a requirement"),
            "an unreadable requirement passes nobody"
        );

        // Another process at the far end: Apple's nc is checked as nc, and this test's requirement does not fit it.
        let mut nc_child = std::process::Command::new("/usr/bin/nc")
            .args(["127.0.0.1", &port.to_string()])
            .stdin(std::process::Stdio::piped())
            .stdout(std::process::Stdio::null())
            .spawn()
            .unwrap();
        let (_nc_end, nc_peer) = listener.accept().unwrap();
        let met = (signed(nc_peer, nc), signed(nc_peer, &own));
        let _ = nc_child.stdin.take().map(|mut stdin| stdin.flush());
        let _ = nc_child.kill();
        let _ = nc_child.wait();
        assert_eq!(
            met,
            (true, false),
            "nc meets nc's requirement and not this test's"
        );
    }
}
