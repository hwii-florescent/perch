//! Whether a process on the other end of a consent socket is this exact build of the signed Perch app (DECISIONS
//! 2026-12-01). The core uses it as it accepts a connection (`server/agent_consent.rs`, `listen`), and the window uses
//! it on the listener it connected to (`perch-native` `client.rs`, `ConsentLink`). It reads the audit token of the
//! process at the other end (`LOCAL_PEERTOKEN`). That token holds the process's credentials as of the connection: it
//! names that process image and changes when the process execs, so handing the socket on or exec-ing another program
//! later passes nothing on. It then asks the system whether the code that token names meets a requirement read once,
//! when this process started. The requirement has three parts:
//! - the designated requirement of the app bundle this process runs from (its identifier and signing identity);
//! - the signer of this process itself, as the system checked its running code (the leaf certificate's hash), and
//!   never read from disk, so a binary someone signed otherwise and dropped into the bundle does not pass;
//! - the cdhash of the executable meant, so a binary signed again with the same identity does not pass either.
//!
//! A process signed ad hoc has no signer to require, so it is pinned by cdhash alone, the bundle as found when this
//! process started. Anything it cannot tell is a no: a process outside a signed bundle, a signature it cannot read, a
//! system other than macOS. Nothing missing loosens the requirement: a read that fails passes nobody.
//!
//! What this stops: an agent that has the token in `core.json` and can run ordinary commands, editing files Perch reads
//! included. What it cannot stop: an agent that rebuilds or re-signs Perch itself and installs it (agents may reinstall
//! the app), or one that clicks the card through macOS Accessibility. A per-launch secret in the login Keychain after
//! notarization rests on the same signature, so it is defence in depth, not a fix (DECISIONS 2026-12-01).

use std::path::Path;

/// The requirement a consent viewer's process must meet. It is the designated requirement of the app bundle `exe` runs
/// from (`…/X.app/Contents/MacOS/<exe>`), as `codesign` states it, and the signer of this process ([`signer`]), and
/// the cdhash of that bundle's main executable. `None` outside a bundle, or for one that is not signed or that
/// `codesign` cannot read.
pub fn bundle_requirement(exe: &Path) -> Option<String> {
    let (designated, cdhash) = read(bundle_of(exe)?)?;
    Some(compose(Some(&designated), signer()?.as_deref(), &cdhash))
}

/// The requirement for `name`, the executable beside `exe` in its app bundle (the window's `perch-core`). It is the
/// signer of this process ([`signer`]) and that executable's cdhash as it is on disk now. `None` outside a bundle, or
/// for one `codesign` cannot read.
pub fn sibling_requirement(exe: &Path, name: &str) -> Option<String> {
    bundle_of(exe)?;
    let (_, cdhash) = read(&exe.parent()?.join(name))?;
    Some(compose(None, signer()?.as_deref(), &cdhash))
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

/// The signer of this process as the system checked its running code: `certificate leaf = H"<its SHA-1>"`, or
/// `Some(None)` when it is signed ad hoc. `None` when that cannot be read.
pub fn signer() -> Option<Option<String>> {
    imp::own_leaf()
        .ok()
        .map(|leaf| leaf.map(|hash| format!("certificate leaf = H\"{}\"", hex(&hash))))
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

/// The designated requirement and cdhash of `path`, as `codesign -d -r- -vvv` states them.
fn read(path: &Path) -> Option<(String, String)> {
    let out = std::process::Command::new("/usr/bin/codesign")
        .args(["-d", "-r-", "-vvv"])
        .arg(path)
        .output()
        .ok()
        .filter(|out| out.status.success())?;
    parse(
        &String::from_utf8_lossy(&out.stdout),
        &String::from_utf8_lossy(&out.stderr),
    )
}

/// The requirement and cdhash in `codesign -d -r- -vvv`'s output: `designated => …` on stdout (after `# ` when it is
/// implicit, an ad hoc signature's `cdhash`), `CDHash=…` on stderr.
fn parse(stdout: &str, stderr: &str) -> Option<(String, String)> {
    let designated = stdout
        .lines()
        .find_map(|line| line.trim_start_matches("# ").strip_prefix("designated => "))?;
    let cdhash = stderr
        .lines()
        .find_map(|line| line.strip_prefix("CDHash="))?
        .trim();
    (!cdhash.is_empty() && cdhash.chars().all(|c| c.is_ascii_hexdigit()))
        .then(|| (designated.to_string(), cdhash.to_string()))
}

/// One requirement from its parts: each that is there, and the cdhash always.
fn compose(designated: Option<&str>, signer: Option<&str>, cdhash: &str) -> String {
    designated
        .map(|designated| format!("({designated})"))
        .into_iter()
        .chain(signer.map(str::to_string))
        .chain([format!("cdhash H\"{cdhash}\"")])
        .collect::<Vec<_>>()
        .join(" and ")
}

/// The process id an audit token names (`audit_token_to_pid`: its sixth word).
pub fn token_pid(token: &[u8; 32]) -> u32 {
    u32::from_ne_bytes(token[20..24].try_into().unwrap())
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
    use core_foundation::array::CFArray;
    use core_foundation::base::{CFType, TCFType};
    use core_foundation::data::CFData;
    use core_foundation::dictionary::CFDictionary;
    use core_foundation::string::{CFString, CFStringRef};
    use security_framework::certificate::SecCertificate;
    use security_framework::os::macos::code_signing::{
        Flags, GuestAttributes, SecCode, SecRequirement,
    };
    use std::ffi::c_void;

    #[link(name = "Security", kind = "framework")]
    extern "C" {
        fn SecCodeCopySigningInformation(
            code: *const c_void,
            flags: u32,
            information: *mut core_foundation::dictionary::CFDictionaryRef,
        ) -> i32;
        static kSecCodeInfoCertificates: CFStringRef;
    }

    extern "C" {
        // CommonCrypto, in libSystem.
        fn CC_SHA1(data: *const c_void, len: u32, md: *mut u8) -> *mut u8;
    }

    /// `kSecCSSigningInformation`.
    const SIGNING_INFORMATION: u32 = 1 << 1;

    /// The SHA-1 of this process's leaf signing certificate, as the system checked its running code; `None` when it is
    /// signed ad hoc.
    pub fn own_leaf() -> Result<Option<[u8; 20]>, ()> {
        let code = SecCode::for_self(Flags::NONE).map_err(drop)?;
        let mut info = std::ptr::null();
        // SAFETY: `code` is a valid SecCode for the call; `info` receives a dictionary this function then owns.
        let status = unsafe {
            SecCodeCopySigningInformation(
                code.as_concrete_TypeRef().cast(),
                SIGNING_INFORMATION,
                &mut info,
            )
        };
        if status != 0 || info.is_null() {
            return Err(());
        }
        // SAFETY: a Copy call's result, owned here; the key is a constant the framework exports.
        let (info, key) = unsafe {
            (
                CFDictionary::<CFString, CFType>::wrap_under_create_rule(info),
                CFString::wrap_under_get_rule(kSecCodeInfoCertificates),
            )
        };
        let Some(certificates) = info.find(&key) else {
            return Ok(None);
        };
        let certificates = certificates.downcast::<CFArray>().ok_or(())?;
        let Some(leaf) = certificates.get(0) else {
            return Ok(None);
        };
        // SAFETY: `kSecCodeInfoCertificates` holds SecCertificate objects, the leaf first; the array keeps it alive.
        let leaf = unsafe { SecCertificate::wrap_under_get_rule((*leaf).cast_mut().cast()) };
        let der = leaf.to_der();
        let mut hash = [0u8; 20];
        // SAFETY: `der` is readable for its length, and `hash` holds the 20 bytes SHA-1 writes.
        unsafe { CC_SHA1(der.as_ptr().cast(), der.len() as u32, hash.as_mut_ptr()) };
        Ok(Some(hash))
    }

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
    pub fn own_leaf() -> Result<Option<[u8; 20]>, ()> {
        Err(())
    }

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
    fn the_requirement_is_the_signer_the_identity_and_the_cdhash() {
        let stdout = "Executable=/A.app/Contents/MacOS/a\ndesignated => identifier \"a\" and anchor apple generic\n";
        let stderr = "Identifier=a\nCandidateCDHash sha256=0123\nCDHash=0a1b2c\n";
        let (designated, cdhash) = parse(stdout, stderr).unwrap();
        assert_eq!(
            compose(
                Some(&designated),
                Some(r#"certificate leaf = H"ff""#),
                &cdhash
            ),
            r#"(identifier "a" and anchor apple generic) and certificate leaf = H"ff" and cdhash H"0a1b2c""#
        );
        assert_eq!(
            compose(None, None, "ff"),
            r#"cdhash H"ff""#,
            "ad hoc: the cdhash alone"
        );
        assert_eq!(
            parse("# designated => cdhash H\"ff\"\n", "CDHash=ff\n"),
            Some((r#"cdhash H"ff""#.to_string(), "ff".to_string())),
            "an ad hoc signature's implicit requirement"
        );
        assert_eq!(
            parse(stdout, "Identifier=a\n"),
            None,
            "no cdhash, no requirement"
        );
        assert_eq!(parse(stdout, "CDHash=0a\"or\n"), None);
        assert_eq!(parse("", stderr), None);
    }

    #[test]
    fn a_process_outside_an_app_bundle_has_no_requirement_so_nobody_answers() {
        let exe = std::env::current_exe().unwrap();
        assert_eq!(bundle_requirement(&exe), None);
        assert_eq!(sibling_requirement(&exe, "perch-core"), None);
        assert_eq!(
            bundle_requirement(Path::new("/nowhere/X.app/Contents/MacOS/x")),
            None
        );
    }

    /// A test binary is signed ad hoc by the linker: it has no certificate, so only a cdhash can pin it.
    #[cfg(target_os = "macos")]
    #[test]
    fn an_ad_hoc_process_has_no_signer_to_require() {
        assert_eq!(signer(), Some(None));
    }

    /// The pinned requirement of the running process `pid`, as `codesign` states it.
    #[cfg(target_os = "macos")]
    fn requirement_of(pid: u32) -> String {
        let out = std::process::Command::new("/usr/bin/codesign")
            .args(["-d", "-r-", "-vvv"])
            .arg(pid.to_string())
            .output()
            .unwrap();
        let (designated, cdhash) = parse(
            &String::from_utf8_lossy(&out.stdout),
            &String::from_utf8_lossy(&out.stderr),
        )
        .expect("a requirement");
        compose(Some(&designated), None, &cdhash)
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
        let client = UnixStream::connect(&path).unwrap();
        let (accepted, _) = listener.accept().unwrap();
        let token = peer_token(&accepted).expect("a token");
        assert_eq!(token_pid(&token), std::process::id());
        // The connecting side reads the listener's token the same way.
        let listening = peer_token(&client).expect("the listener's token");
        assert_eq!(token_pid(&listening), std::process::id());
        assert!(signed(&listening, &own));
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
        let met = (signed(&token, nc), signed(&token, &own), token_pid(&token));
        let _ = nc_child.kill();
        let _ = nc_child.wait();
        assert_eq!(
            met,
            (true, false, nc_child.id()),
            "nc meets nc's requirement and not this test's"
        );

        // A listener nc runs: a process that connects to it reads nc's token, not this test's.
        let nc_path = dir.join("n");
        let mut nc_listener = Command::new("/usr/bin/nc")
            .arg("-lU")
            .arg(&nc_path)
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .spawn()
            .unwrap();
        let deadline = std::time::Instant::now() + std::time::Duration::from_secs(10);
        let to_nc = loop {
            match UnixStream::connect(&nc_path) {
                Ok(stream) => break stream,
                Err(_) if std::time::Instant::now() < deadline => {
                    std::thread::sleep(std::time::Duration::from_millis(50))
                }
                Err(error) => panic!("nc did not listen: {error}"),
            }
        };
        let token = peer_token(&to_nc).expect("the listener's token");
        let met = (signed(&token, nc), signed(&token, &own), token_pid(&token));
        let _ = nc_listener.kill();
        let _ = nc_listener.wait();
        assert_eq!(
            met,
            (true, false, nc_listener.id()),
            "the listener is nc, checked as nc"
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
