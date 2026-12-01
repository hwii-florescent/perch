//! Whether the process that connected to the consent socket is this exact build of the signed Perch app (DECISIONS
//! 2026-12-01): the one check that lets a connection show and answer agents' consent cards (`server/agent_consent.rs`,
//! `listen`). When the core accepts a connection on that Unix socket, it reads the audit token of the process that
//! connected (`LOCAL_PEERTOKEN`: its credentials when it connected, which name that process image and change when it
//! execs, so handing the socket on or exec-ing another program later does not pass it on). It then asks the system
//! whether that process's running code meets the requirement this core read from its bundle (when it started, and
//! again once the bundle's signature on disk changed, as an update installed while the core runs does): the designated
//! requirement of the app bundle the core runs from (`…/perch.app/Contents/MacOS/perch-core`: the app's identifier and
//! signing identity), pinned to the cdhash of that bundle's main executable, so a binary signed again with the same
//! identity and identifier does not pass. The `perch` CLI and the core beside it have identifiers of their own and do
//! not pass. Anything it cannot tell is a no: a core outside a signed bundle, a process it cannot check, a system other
//! than macOS.
//!
//! What this stops: an agent that has the token in `core.json` and can run ordinary commands. What it cannot stop: an
//! agent that rebuilds or re-signs Perch itself and installs it (agents may reinstall the app), or one that clicks the
//! card through macOS Accessibility. A per-launch secret in the login Keychain after notarization rests on the same
//! requirement, so it is defence in depth, not a fix (DECISIONS 2026-12-01).

use std::path::Path;

/// The requirement a consent viewer's process must meet: the designated requirement of the app bundle `exe` runs from
/// (`…/X.app/Contents/MacOS/<exe>`), as `codesign` states it, and the cdhash of that bundle's main executable. `None`
/// outside a bundle, or for one that is not signed or that `codesign` cannot read.
pub fn bundle_requirement(exe: &Path) -> Option<String> {
    let bundle = bundle_of(exe)?;
    let out = std::process::Command::new("/usr/bin/codesign")
        .args(["-d", "-r-", "-vvv"])
        .arg(bundle)
        .output()
        .ok()
        .filter(|out| out.status.success())?;
    pinned(
        &String::from_utf8_lossy(&out.stdout),
        &String::from_utf8_lossy(&out.stderr),
    )
}

/// What identifies the signature of the app bundle `exe` runs from as it is on disk now (its `CodeResources` file's
/// inode and modification time): it changes when the bundle is signed again or replaced, as an update does.
pub fn bundle_stamp(exe: &Path) -> Option<(u64, i64, i64)> {
    use std::os::unix::fs::MetadataExt;
    let seal = bundle_of(exe)?.join("Contents/_CodeSignature/CodeResources");
    let meta = std::fs::metadata(seal).ok()?;
    Some((meta.ino(), meta.mtime(), meta.mtime_nsec()))
}

/// The app bundle `exe` runs from (`…/X.app/Contents/MacOS/<exe>`).
fn bundle_of(exe: &Path) -> Option<&Path> {
    let macos = exe.parent()?;
    let contents = macos.parent()?;
    let bundle = contents.parent()?;
    (macos.file_name()? == "MacOS"
        && contents.file_name()? == "Contents"
        && bundle.extension()? == "app")
        .then_some(bundle)
}

/// The signer's part of a requirement `pinned` made: what stays the same when the same signer signs another build.
pub fn designated(requirement: &str) -> &str {
    requirement
        .rsplit_once(" and cdhash ")
        .map_or(requirement, |(designated, _)| designated)
}

/// The requirement in `codesign -d -r- -vvv`'s output, pinned to the cdhash it reports: `designated => …` on stdout
/// (after `# ` when it is implicit, an ad hoc signature's `cdhash`), `CDHash=…` on stderr.
fn pinned(stdout: &str, stderr: &str) -> Option<String> {
    let designated = stdout
        .lines()
        .find_map(|line| line.trim_start_matches("# ").strip_prefix("designated => "))?;
    let cdhash = stderr
        .lines()
        .find_map(|line| line.strip_prefix("CDHash="))?
        .trim();
    (!cdhash.is_empty() && cdhash.chars().all(|c| c.is_ascii_hexdigit()))
        .then(|| format!("({designated}) and cdhash H\"{cdhash}\""))
}

/// The audit token of the process that connected to `socket` (`LOCAL_PEERTOKEN`), as the system recorded it then.
/// `None` when it does not say.
pub fn peer_token(socket: &impl std::os::fd::AsRawFd) -> Option<[u8; 32]> {
    imp::peer_token(socket.as_raw_fd())
}

/// Whether the process image `token` names runs code that meets `requirement` (a code requirement in Apple's
/// language). False when it has ended or exec'd since, or anything is unknown.
pub fn signed(token: &[u8; 32], requirement: &str) -> bool {
    imp::signed(token, requirement)
}

#[cfg(target_os = "macos")]
mod imp {
    use core_foundation::base::TCFType;
    use core_foundation::data::CFData;
    use security_framework::os::macos::code_signing::{
        Flags, GuestAttributes, SecCode, SecRequirement,
    };

    pub fn peer_token(fd: std::os::fd::RawFd) -> Option<[u8; 32]> {
        let mut token = [0u8; 32];
        let mut len = token.len() as libc::socklen_t;
        // SAFETY: `token` is a writable buffer of `len` bytes, and `len` is a valid out pointer.
        let got = unsafe {
            libc::getsockopt(
                fd,
                libc::SOL_LOCAL,
                libc::LOCAL_PEERTOKEN,
                token.as_mut_ptr().cast(),
                &mut len,
            )
        };
        (got == 0 && len as usize == token.len()).then_some(token)
    }

    pub fn signed(token: &[u8; 32], requirement: &str) -> bool {
        let Ok(requirement) = requirement.parse::<SecRequirement>() else {
            return false;
        };
        let token = CFData::from_buffer(token);
        let mut guest = GuestAttributes::new();
        guest.set_audit_token(token.as_concrete_TypeRef());
        SecCode::copy_guest_with_attribues(None, &guest, Flags::NONE)
            .and_then(|code| code.check_validity(Flags::NONE, &requirement))
            .is_ok()
    }
}

#[cfg(not(target_os = "macos"))]
mod imp {
    pub fn peer_token(_: std::os::fd::RawFd) -> Option<[u8; 32]> {
        None
    }

    pub fn signed(_: &[u8; 32], _: &str) -> bool {
        false
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_requirement_is_pinned_to_the_main_executables_cdhash() {
        let stdout = "Executable=/A.app/Contents/MacOS/a\ndesignated => identifier \"a\" and anchor apple generic\n";
        let stderr = "Identifier=a\nCandidateCDHash sha256=0123\nCDHash=0a1b2c\n";
        assert_eq!(
            pinned(stdout, stderr).as_deref(),
            Some(r#"(identifier "a" and anchor apple generic) and cdhash H"0a1b2c""#)
        );
        assert_eq!(
            pinned("# designated => cdhash H\"ff\"\n", "CDHash=ff\n").as_deref(),
            Some(r#"(cdhash H"ff") and cdhash H"ff""#),
            "an ad hoc signature's implicit requirement"
        );
        assert_eq!(
            pinned(stdout, "Identifier=a\n"),
            None,
            "no cdhash, no requirement"
        );
        assert_eq!(pinned(stdout, "CDHash=0a\"or\n"), None);
        assert_eq!(pinned("", stderr), None);
    }

    #[test]
    fn a_core_outside_an_app_bundle_has_no_requirement_so_nobody_answers() {
        assert_eq!(bundle_requirement(&std::env::current_exe().unwrap()), None);
        assert_eq!(bundle_stamp(&std::env::current_exe().unwrap()), None);
        assert_eq!(
            bundle_requirement(Path::new("/nowhere/X.app/Contents/MacOS/x")),
            None
        );
    }

    /// The pinned requirement of the running process `pid`, as `codesign` states it.
    #[cfg(target_os = "macos")]
    fn requirement_of(pid: u32) -> String {
        let out = std::process::Command::new("/usr/bin/codesign")
            .args(["-d", "-r-", "-vvv"])
            .arg(pid.to_string())
            .output()
            .unwrap();
        pinned(
            &String::from_utf8_lossy(&out.stdout),
            &String::from_utf8_lossy(&out.stderr),
        )
        .expect("a requirement")
    }

    /// Run as a child of the test below (`PEER_EXEC_SOCKET`): connect, then become `/bin/sleep` with the socket open.
    #[cfg(target_os = "macos")]
    #[test]
    fn helper_connects_then_execs() {
        use std::os::fd::AsRawFd;
        use std::os::unix::process::CommandExt;
        let Some(path) = std::env::var_os("PEER_EXEC_SOCKET") else {
            return;
        };
        let socket = std::os::unix::net::UnixStream::connect(path).unwrap();
        // SAFETY: clears close-on-exec on a descriptor this process owns, so the program it becomes keeps it.
        unsafe { libc::fcntl(socket.as_raw_fd(), libc::F_SETFD, 0) };
        let error = std::process::Command::new("/bin/sleep").arg("10").exec();
        panic!("exec: {error}");
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn the_process_that_connected_is_checked_by_the_code_it_ran_then() {
        use std::os::unix::net::{UnixListener, UnixStream};
        use std::process::{Command, Stdio};
        let dir = std::env::temp_dir().join(format!("perch-peer-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("s");
        let _ = std::fs::remove_file(&path);
        let listener = UnixListener::bind(&path).unwrap();
        let own = requirement_of(std::process::id());
        let nc = r#"identifier "com.apple.nc" and anchor apple"#;
        let sleep = r#"identifier "com.apple.sleep" and anchor apple"#;

        // This process connects: it meets its own pinned requirement and not another program's.
        let _client = UnixStream::connect(&path).unwrap();
        let (accepted, _) = listener.accept().unwrap();
        let token = peer_token(&accepted).expect("a token");
        assert!(signed(&token, &own), "this test meets its own requirement");
        assert!(!signed(&token, nc), "this test is not nc");
        assert!(
            !signed(&token, "not a requirement"),
            "an unreadable requirement passes nobody"
        );

        // Apple's nc connects: it is checked as nc.
        let mut nc_child = Command::new("/usr/bin/nc")
            .arg("-U")
            .arg(&path)
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .spawn()
            .unwrap();
        let (nc_end, _) = listener.accept().unwrap();
        let token = peer_token(&nc_end).expect("nc's token");
        let met = (signed(&token, nc), signed(&token, &own));
        let _ = nc_child.kill();
        let _ = nc_child.wait();
        assert_eq!(
            met,
            (true, false),
            "nc meets nc's requirement and not this test's"
        );

        // A copy of this test connects and then becomes `sleep`, the socket still open: what connected is gone, so
        // neither its requirement nor sleep's passes.
        let mut helper = Command::new(std::env::current_exe().unwrap())
            .args([
                "--exact",
                "peer_signature::tests::helper_connects_then_execs",
                "--nocapture",
            ])
            .env("PEER_EXEC_SOCKET", &path)
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .unwrap();
        let (exec_end, _) = listener.accept().unwrap();
        let token = peer_token(&exec_end).expect("the helper's token");
        // The helper has exec'd once `sleep` is what runs under its pid.
        let pid = helper.id();
        let deadline = std::time::Instant::now() + std::time::Duration::from_secs(10);
        while requirement_of_running(pid).is_none_or(|r| !r.contains("com.apple.sleep")) {
            assert!(
                std::time::Instant::now() < deadline,
                "the helper did not exec"
            );
            std::thread::sleep(std::time::Duration::from_millis(50));
        }
        let met = (signed(&token, &own), signed(&token, sleep));
        let _ = helper.kill();
        let _ = helper.wait();
        let _ = std::fs::remove_dir_all(&dir);
        assert_eq!(
            met,
            (false, false),
            "a token names the image that connected, not what runs there after exec"
        );
    }

    /// `codesign`'s designated requirement of the running process `pid`, if it can tell yet.
    #[cfg(target_os = "macos")]
    fn requirement_of_running(pid: u32) -> Option<String> {
        let out = std::process::Command::new("/usr/bin/codesign")
            .args(["-d", "-r-"])
            .arg(pid.to_string())
            .output()
            .ok()?;
        Some(String::from_utf8_lossy(&out.stdout).into_owned())
    }
}
