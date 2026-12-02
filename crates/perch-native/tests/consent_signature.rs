//! Only this exact build of the signed Perch app answers agents' consent cards (DECISIONS 2026-12-01), against a real
//! core in a real app bundle.
//!
//! The test makes a throwaway signing identity, a self-signed certificate in a keychain of its own in the scratch
//! directory, deleted at the end. It copies itself into `Perch Probe.app` twice, as the main executable and as
//! `perch-core`, signs both with that identity, and runs the core as that `perch-core`. So the core requires its own
//! signer and pins the bundle's main executable as the installed app's core does.
//!
//! Clients speak to the consent socket (`daemon/consent.sock`) as the window's `ConsentLink` does:
//! - the bundle's executable watches and is told the grants, and its Stop is answered;
//! - this test's own executable, outside the bundle, is closed at once and told nothing;
//! - the same executable in a second bundle signed the same way (same identity, same identifier; another `Info.plist`,
//!   so another cdhash) is closed too, so signing a binary again with Perch's identity does not pass;
//! - the bundle's executable on a connection that never watched is not answered;
//! - the bundle's executable on the WebSocket, with the token, is told nothing: no consent goes that way.
//!
//! The window's own check of the listener (`listener_is_core`) passes the real core, and refuses it under another pid
//! and refuses a socket this test listens on. Last, an agent's swap: an ad hoc binary is put in place of the bundle's
//! main executable and `CodeResources` is removed. It is refused by the running core, and again by a core started anew
//! from the bundle, which still requires its own signer.
//!
//! A signed viewer watching all along hears only its own Stop: a Stop the core took from any other would reach it.
//! No window is created; the core and its daemon are stopped by PID (`common`).

mod common;

use futures::{SinkExt, StreamExt};
use serde_json::Value;
use std::io::{BufRead, BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::Duration;
use tokio::io::{AsyncBufReadExt, AsyncWriteExt};
use tokio_tungstenite::tungstenite::{client::IntoClientRequest, Message};

const IDENTIFIER: &str = "dev.perch.consent-probe";

fn main() {
    let args: Vec<String> = std::env::args().collect();
    match args.get(1).map(String::as_str) {
        Some("__client") => return client(Path::new(&args[2]), true),
        Some("__stop_only") => return client(Path::new(&args[2]), false),
        Some("__viewer") => return viewer(Path::new(&args[2])),
        Some("__ws") => return web_socket(&args[2]),
        Some("__listener") => return listener(Path::new(&args[2]), args[3].parse().unwrap()),
        _ => {}
    }
    common::run("consent_signature", |rig| {
        let exe = std::env::current_exe().unwrap();
        let identity = Identity::new(&rig.scratch);
        let (app, core) = bundle(&rig.scratch.join("Perch Probe.app"), &exe, "1", &identity);
        let (copy, _) = bundle(
            &rig.scratch.join("Perch Probe Copy.app"),
            &exe,
            "2",
            &identity,
        );
        let (base, code) = rig.start_core_from(&core);
        let token = sign_in(&base, &code);
        let socket = rig
            .scratch
            .join("daemon")
            .join(perch_core::agent_consent::SOCKET);
        listening(&socket);
        let heard_as = |exe: &Path, mode: &str| {
            let to = match mode {
                "__ws" => base.clone(),
                _ => socket.display().to_string(),
            };
            let out = Command::new(exe)
                .arg(mode)
                .arg(to)
                .env("PROBE_TOKEN", &token)
                .output()
                .unwrap();
            String::from_utf8_lossy(&out.stdout).trim().to_string()
        };
        assert_eq!(
            heard_as(&app, "__client"),
            "2",
            "the signed app is told the grants when it watches, and again for its Stop"
        );

        // A signed viewer watches while the others try, then presses its own Stop.
        let mut viewer = Command::new(&app)
            .arg("__viewer")
            .arg(&socket)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .spawn()
            .unwrap();
        let mut said = BufReader::new(viewer.stdout.take().unwrap());
        let mut line = String::new();
        said.read_line(&mut line).unwrap();
        assert_eq!(
            line.trim(),
            "watching",
            "the signed viewer is told the grants"
        );
        assert_eq!(
            heard_as(&exe, "__client"),
            "0",
            "a process outside the signed app is shown no card and its Stop is not answered"
        );
        assert_eq!(
            heard_as(&copy, "__client"),
            "0",
            "the same program signed the same way in another bundle is not this build"
        );
        assert_eq!(
            heard_as(&app, "__stop_only"),
            "0",
            "the signed app's Stop on a connection that does not watch is not answered"
        );
        assert_eq!(
            heard_as(&app, "__ws"),
            "0",
            "the WebSocket carries no consent, token or not"
        );
        writeln!(viewer.stdin.take().unwrap(), "stop").unwrap();
        line.clear();
        said.read_line(&mut line).unwrap();
        let _ = viewer.wait();
        assert_eq!(
            line.trim(),
            "1",
            "the viewer heard only its own Stop: none from any of the others"
        );

        // The window's check of what listens at the socket.
        let pid = rig.core_pid().unwrap();
        let checked = |exe: &Path, socket: &Path, pid: u32| {
            let out = Command::new(exe)
                .arg("__listener")
                .arg(socket)
                .arg(pid.to_string())
                .output()
                .unwrap();
            String::from_utf8_lossy(&out.stdout).trim().to_string()
        };
        assert_eq!(checked(&app, &socket, pid), "ok", "the app's own core");
        assert_eq!(
            checked(&app, &socket, pid + 1),
            "refused",
            "not the core core.json names"
        );
        assert_eq!(
            checked(&exe, &socket, pid),
            "refused",
            "a window outside a bundle can tell nothing"
        );
        let planted = rig.scratch.join("planted.sock");
        let planter = std::os::unix::net::UnixListener::bind(&planted).unwrap();
        let held = std::thread::spawn(move || planter.accept().map(|(stream, _)| stream));
        assert_eq!(
            checked(&app, &planted, std::process::id()),
            "refused",
            "a socket another program listens on"
        );
        drop(held.join());

        // An agent's swap: an ad hoc binary as the bundle's main executable, its seal removed.
        let swapped = std::env::temp_dir().join(format!("perch-swap-{}", std::process::id()));
        std::fs::copy(&exe, &swapped).unwrap();
        let signed = Command::new("/usr/bin/codesign")
            .args(["--force", "--sign", "-", "--identifier", IDENTIFIER])
            .arg(&swapped)
            .status()
            .unwrap();
        assert!(signed.success());
        std::fs::rename(&swapped, &app).unwrap();
        std::fs::remove_file(
            rig.scratch
                .join("Perch Probe.app/Contents/_CodeSignature/CodeResources"),
        )
        .unwrap();
        assert_eq!(
            heard_as(&app, "__client"),
            "0",
            "the running core keeps the build it started with"
        );
        rig.stop_core().unwrap();
        let _ = rig.start_core_from(&core);
        listening(&socket);
        assert_eq!(
            heard_as(&app, "__client"),
            "0",
            "a core started anew from the bundle still requires its own signer"
        );
        drop(identity);
    });
}

/// Wait until a core accepts on `socket` (a socket an earlier core left may still be there).
fn listening(socket: &Path) {
    let deadline = std::time::Instant::now() + Duration::from_secs(10);
    while std::os::unix::net::UnixStream::connect(socket).is_err() {
        assert!(
            std::time::Instant::now() < deadline,
            "no core accepts at {}",
            socket.display()
        );
        std::thread::sleep(Duration::from_millis(50));
    }
}

/// A throwaway code-signing identity: a self-signed certificate and its key in a keychain of its own, which is deleted
/// on drop. It is never added to the user's keychain list.
struct Identity {
    keychain: PathBuf,
    hash: String,
}

impl Identity {
    fn new(dir: &Path) -> Self {
        let dir = dir.join("identity");
        std::fs::create_dir_all(&dir).unwrap();
        let keychain = dir.join("probe.keychain-db");
        let run = |program: &str, args: &[&str]| {
            let out = Command::new(program)
                .args(args)
                .current_dir(&dir)
                .output()
                .unwrap();
            assert!(
                out.status.success(),
                "{program} {args:?}: {}",
                String::from_utf8_lossy(&out.stderr)
            );
            String::from_utf8_lossy(&out.stdout).into_owned()
        };
        let kc = keychain.to_str().unwrap();
        run(
            "/usr/bin/openssl",
            &[
                "req",
                "-x509",
                "-newkey",
                "rsa:2048",
                "-nodes",
                "-keyout",
                "key.pem",
                "-out",
                "cert.pem",
                "-days",
                "1",
                "-subj",
                "/CN=Perch Consent Probe",
                "-addext",
                "extendedKeyUsage=critical,codeSigning",
                "-addext",
                "keyUsage=critical,digitalSignature",
                "-addext",
                "basicConstraints=critical,CA:false",
            ],
        );
        run(
            "/usr/bin/openssl",
            &[
                "pkcs12",
                "-export",
                "-inkey",
                "key.pem",
                "-in",
                "cert.pem",
                "-out",
                "probe.p12",
                "-passout",
                "pass:probe",
            ],
        );
        run("/usr/bin/security", &["create-keychain", "-p", "probe", kc]);
        // From here on, a failure still deletes the keychain.
        let mut identity = Identity {
            keychain: keychain.clone(),
            hash: String::new(),
        };
        run("/usr/bin/security", &["set-keychain-settings", kc]);
        run("/usr/bin/security", &["unlock-keychain", "-p", "probe", kc]);
        run(
            "/usr/bin/security",
            &[
                "import",
                "probe.p12",
                "-k",
                kc,
                "-P",
                "probe",
                "-T",
                "/usr/bin/codesign",
            ],
        );
        run(
            "/usr/bin/security",
            &[
                "set-key-partition-list",
                "-S",
                "apple-tool:,apple:,codesign:",
                "-s",
                "-k",
                "probe",
                kc,
            ],
        );
        let listed = run(
            "/usr/bin/security",
            &["find-identity", "-p", "codesigning", kc],
        );
        let hash = listed
            .lines()
            .find_map(|line| line.trim().strip_prefix("1) "))
            .and_then(|rest| rest.split_whitespace().next())
            .expect("the probe identity")
            .to_string();
        identity.hash = hash;
        identity
    }

    fn sign(&self, path: &Path, identifier: &str) {
        let out = Command::new("/usr/bin/codesign")
            .args(["--force", "--keychain"])
            .arg(&self.keychain)
            .args(["--sign", &self.hash, "--identifier", identifier])
            .arg(path)
            .output()
            .unwrap();
        assert!(
            out.status.success(),
            "codesign {}: {}",
            path.display(),
            String::from_utf8_lossy(&out.stderr)
        );
    }
}

impl Drop for Identity {
    fn drop(&mut self) {
        if self.keychain.exists() {
            let _ = Command::new("/usr/bin/security")
                .arg("delete-keychain")
                .arg(&self.keychain)
                .output();
        }
    }
}

/// The window's check of the listener at `socket`: print `ok` when it is this bundle's core, process `pid`.
fn listener(socket: &Path, pid: u32) {
    let stream = std::os::unix::net::UnixStream::connect(socket).unwrap();
    let ok = perch_native::client::listener_is_core(&stream, pid);
    println!("{}", if ok { "ok" } else { "refused" });
}

/// `exe` copied into an app bundle at `bundle`, as its main executable and as `perch-core` beside it, both signed by
/// `identity` (the bundle with [`IDENTIFIER`]); `version` goes in its `Info.plist`, which the signature covers.
/// Returns the main executable's path and the core's.
fn bundle(bundle: &Path, exe: &Path, version: &str, identity: &Identity) -> (PathBuf, PathBuf) {
    let app = bundle.join("Contents/MacOS/consent_signature");
    let core = bundle.join("Contents/MacOS/perch-core");
    std::fs::create_dir_all(app.parent().unwrap()).unwrap();
    std::fs::copy(exe, &app).unwrap();
    std::fs::copy(exe, &core).unwrap();
    std::fs::write(
        bundle.join("Contents/Info.plist"),
        format!(
            "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<plist version=\"1.0\"><dict>\
             <key>CFBundleIdentifier</key><string>{IDENTIFIER}</string>\
             <key>CFBundleExecutable</key><string>consent_signature</string>\
             <key>CFBundleVersion</key><string>{version}</string>\
             <key>CFBundlePackageType</key><string>APPL</string></dict></plist>\n"
        ),
    )
    .unwrap();
    identity.sign(&core, &format!("{IDENTIFIER}.core"));
    identity.sign(bundle, IDENTIFIER);
    (app, core)
}

/// Spend the core's sign-in code (`GET local-login`) for its local token, as the desktop app does.
fn sign_in(base: &str, code: &str) -> String {
    let authority = base.trim_start_matches("http://").trim_end_matches('/');
    let mut stream = std::net::TcpStream::connect(authority).unwrap();
    write!(
        stream,
        "GET /local-login?code={code} HTTP/1.0\r\nHost: {authority}\r\n\r\n"
    )
    .unwrap();
    let mut response = String::new();
    stream.read_to_string(&mut response).unwrap();
    response
        .lines()
        .filter_map(|line| line.split_once(':'))
        .filter(|(name, _)| name.eq_ignore_ascii_case("set-cookie"))
        .find_map(|(_, value)| value.trim().strip_prefix("perch_local="))
        .and_then(|value| value.split(';').next())
        .expect("the core's local token")
        .to_string()
}

fn runtime() -> tokio::runtime::Runtime {
    tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .unwrap()
}

type Lines = tokio::io::Lines<tokio::io::BufReader<tokio::net::unix::OwnedReadHalf>>;

/// A connection to the consent socket, as the window's `ConsentLink` opens one.
async fn open(socket: &Path) -> (Lines, tokio::net::unix::OwnedWriteHalf) {
    let (read, write) = tokio::net::UnixStream::connect(socket)
        .await
        .unwrap()
        .into_split();
    (tokio::io::BufReader::new(read).lines(), write)
}

/// Send `frame` as one line; a socket the core closed takes nothing, which is no failure here.
async fn say(write: &mut tokio::net::unix::OwnedWriteHalf, frame: Value) {
    let _ = write.write_all(format!("{frame}\n").as_bytes()).await;
}

/// How many `agent.consent.grants` come on `lines` before `quiet` passes with none (at most `most`).
async fn grants_heard(lines: &mut Lines, quiet: Duration, most: usize) -> usize {
    let mut grants = 0;
    while grants < most {
        match tokio::time::timeout(quiet, lines.next_line()).await {
            Ok(Ok(Some(line))) if line.contains("\"agent.consent.grants\"") => grants += 1,
            Ok(Ok(Some(_))) => {}
            _ => break,
        }
    }
    grants
}

/// Watch consent, say `watching` once told the grants, and on `stop` from the test press Stop; then print how many
/// grants came after the first, its own Stop's answer included.
fn viewer(socket: &Path) {
    let (stop_tx, stop_rx) = tokio::sync::oneshot::channel::<()>();
    std::thread::spawn(move || {
        let mut line = String::new();
        let _ = std::io::stdin().read_line(&mut line);
        let _ = stop_tx.send(());
    });
    let after = runtime().block_on(async {
        let (mut lines, mut write) = open(socket).await;
        say(&mut write, perch_native::client::consent_watch_frame()).await;
        assert_eq!(
            grants_heard(&mut lines, Duration::from_secs(10), 1).await,
            1
        );
        println!("watching");
        std::io::stdout().flush().unwrap();
        // What comes while the others try.
        let mut after = 0;
        tokio::pin!(stop_rx);
        loop {
            tokio::select! {
                _ = &mut stop_rx => break,
                line = lines.next_line() => match line {
                    Ok(Some(line)) if line.contains("\"agent.consent.grants\"") => after += 1,
                    Ok(Some(_)) => {}
                    _ => break,
                },
            }
        }
        say(&mut write, perch_native::client::consent_revoke_frame(None)).await;
        after + grants_heard(&mut lines, Duration::from_secs(4), 10).await
    });
    println!("{after}");
}

/// Watch consent (when `watch`) and press Stop over the consent socket, then print how many `agent.consent.grants`
/// came back within a few seconds.
fn client(socket: &Path, watch: bool) {
    let grants = runtime().block_on(async {
        let (mut lines, mut write) = open(socket).await;
        if watch {
            say(&mut write, perch_native::client::consent_watch_frame()).await;
        }
        say(&mut write, perch_native::client::consent_revoke_frame(None)).await;
        grants_heard(&mut lines, Duration::from_secs(4), 2).await
    });
    println!("{grants}");
}

/// Watch consent and press Stop over the core's WebSocket with the token, then print how many `agent.consent.grants`
/// came back within a few seconds.
fn web_socket(base: &str) {
    let grants = runtime().block_on(async {
        let token = std::env::var("PROBE_TOKEN").unwrap();
        let mut request = format!("{}ws", base.replacen("http://", "ws://", 1))
            .into_client_request()
            .unwrap();
        request
            .headers_mut()
            .insert("authorization", format!("Bearer {token}").parse().unwrap());
        let (mut socket, _) = tokio_tungstenite::connect_async(request).await.unwrap();
        for frame in [
            perch_native::client::consent_watch_frame(),
            perch_native::client::consent_revoke_frame(None),
        ] {
            socket.send(Message::text(frame.to_string())).await.unwrap();
        }
        let mut grants = 0;
        while let Ok(Some(Ok(frame))) =
            tokio::time::timeout(Duration::from_secs(4), socket.next()).await
        {
            if matches!(&frame, Message::Text(text) if text.contains("\"agent.consent.grants\"")) {
                grants += 1;
            }
        }
        grants
    });
    println!("{grants}");
}
