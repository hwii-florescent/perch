//! Only the signed Perch app answers agents' consent cards (DECISIONS 2026-12-01), against a real core in a real app
//! bundle. The test copies itself into `Perch Probe.app`, signs the bundle ad hoc with an identifier of its own, and
//! runs the core from it, so the core reads the bundle's designated requirement as the installed app's core does. The
//! window's consent frames (`client::consent_watch_frame`, `consent_revoke_frame`) sent from the bundle's executable
//! are a viewer's: it is told the grants, and its Stop is answered. The same frames from this test's own executable,
//! outside the bundle, are ignored: it is told nothing, and the signed viewer hears no Stop from it (a Stop the core
//! took would reach every viewer). A Stop from the bundle's executable on a connection that never watched is ignored
//! too: only a viewer answers. Answers pass the same check as Stop (`server/agent_consent.rs`, `heard`). No window
//! is created; the core and its daemon are stopped by PID (`common`).

mod common;

use futures::{SinkExt, StreamExt};
use std::io::{BufRead, BufReader, Read, Write};
use std::path::Path;
use std::process::{Command, Stdio};
use std::time::Duration;
use tokio_tungstenite::tungstenite::{client::IntoClientRequest, Message};

const IDENTIFIER: &str = "dev.perch.consent-probe";

fn main() {
    let args: Vec<String> = std::env::args().collect();
    match args.get(1).map(String::as_str) {
        Some("__client") => return client(&args[2], true),
        Some("__stop_only") => return client(&args[2], false),
        Some("__viewer") => return viewer(&args[2]),
        _ => {}
    }
    common::run("consent_signature", |rig| {
        let exe = std::env::current_exe().unwrap();
        let bundle = rig.scratch.join("Perch Probe.app");
        let app = bundle.join("Contents/MacOS/consent_signature");
        std::fs::create_dir_all(app.parent().unwrap()).unwrap();
        std::fs::copy(&exe, &app).unwrap();
        std::fs::write(
            bundle.join("Contents/Info.plist"),
            format!(
                "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<plist version=\"1.0\"><dict>\
                 <key>CFBundleIdentifier</key><string>{IDENTIFIER}</string>\
                 <key>CFBundleExecutable</key><string>consent_signature</string>\
                 <key>CFBundlePackageType</key><string>APPL</string></dict></plist>\n"
            ),
        )
        .unwrap();
        let signed = Command::new("/usr/bin/codesign")
            .args(["--force", "--sign", "-", "--identifier", IDENTIFIER])
            .arg(&bundle)
            .status()
            .unwrap();
        assert!(signed.success(), "codesign the probe bundle");

        let (base, code) = rig.start_core_from(&app);
        let token = sign_in(&base, &code);
        let heard_as = |exe: &Path, mode: &str| {
            let out = Command::new(exe)
                .arg(mode)
                .arg(&base)
                .env("PROBE_TOKEN", &token)
                .output()
                .unwrap();
            String::from_utf8_lossy(&out.stdout).trim().to_string()
        };
        let heard = |exe: &Path| heard_as(exe, "__client");
        assert_eq!(
            heard(&app),
            "2",
            "the signed app is told the grants when it watches, and again for its Stop"
        );

        // A signed viewer watches while a process outside the app watches and presses Stop, then presses its own.
        let mut viewer = Command::new(&app)
            .arg("__viewer")
            .arg(&base)
            .env("PROBE_TOKEN", &token)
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
            heard(&exe),
            "0",
            "a process outside the signed app is shown no card and its Stop is not answered"
        );
        assert_eq!(
            heard_as(&app, "__stop_only"),
            "0",
            "the signed app's Stop from a connection that does not watch is not answered either"
        );
        writeln!(viewer.stdin.take().unwrap(), "stop").unwrap();
        line.clear();
        said.read_line(&mut line).unwrap();
        let _ = viewer.wait();
        assert_eq!(
            line.trim(),
            "1",
            "the viewer heard only its own Stop: none from the process outside the app"
        );
    });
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

type Socket =
    tokio_tungstenite::WebSocketStream<tokio_tungstenite::MaybeTlsStream<tokio::net::TcpStream>>;

/// The core's WebSocket, signed in with the token the test handed over.
async fn connect(base: &str) -> Socket {
    let token = std::env::var("PROBE_TOKEN").unwrap();
    let mut request = format!("{}ws", base.replacen("http://", "ws://", 1))
        .into_client_request()
        .unwrap();
    request
        .headers_mut()
        .insert("authorization", format!("Bearer {token}").parse().unwrap());
    tokio_tungstenite::connect_async(request).await.unwrap().0
}

/// How many `agent.consent.grants` come on `socket` before `quiet` passes with none (at most `most`).
async fn grants_heard(socket: &mut Socket, quiet: Duration, most: usize) -> usize {
    let mut grants = 0;
    while grants < most {
        match tokio::time::timeout(quiet, socket.next()).await {
            Ok(Some(Ok(Message::Text(text)))) if text.contains("\"agent.consent.grants\"") => {
                grants += 1
            }
            Ok(Some(Ok(_))) => {}
            _ => break,
        }
    }
    grants
}

fn runtime() -> tokio::runtime::Runtime {
    tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .unwrap()
}

/// Watch consent, say `watching` once told the grants, and on `stop` from the test press Stop; then print how many
/// grants came after the first, its own Stop's answer included.
fn viewer(base: &str) {
    let (stop_tx, stop_rx) = tokio::sync::oneshot::channel::<()>();
    std::thread::spawn(move || {
        let mut line = String::new();
        let _ = std::io::stdin().read_line(&mut line);
        let _ = stop_tx.send(());
    });
    let after = runtime().block_on(async {
        let mut socket = connect(base).await;
        let watch = perch_native::client::consent_watch_frame().to_string();
        socket.send(Message::text(watch)).await.unwrap();
        assert_eq!(grants_heard(&mut socket, Duration::from_secs(10), 1).await, 1);
        println!("watching");
        std::io::stdout().flush().unwrap();
        // What comes while the other process tries.
        let mut after = 0;
        tokio::pin!(stop_rx);
        loop {
            tokio::select! {
                _ = &mut stop_rx => break,
                frame = socket.next() => match frame {
                    Some(Ok(Message::Text(text))) if text.contains("\"agent.consent.grants\"") => after += 1,
                    Some(Ok(_)) => {}
                    _ => break,
                },
            }
        }
        let stop = perch_native::client::consent_revoke_frame(None).to_string();
        socket.send(Message::text(stop)).await.unwrap();
        after + grants_heard(&mut socket, Duration::from_secs(4), 10).await
    });
    println!("{after}");
}

/// Watch consent (when `watch`) and press Stop over the core's WebSocket, then print how many
/// `agent.consent.grants` came back within a few seconds.
fn client(base: &str, watch: bool) {
    let grants = runtime().block_on(async {
        let mut socket = connect(base).await;
        let frames = [
            perch_native::client::consent_watch_frame(),
            perch_native::client::consent_revoke_frame(None),
        ];
        for frame in &frames[usize::from(!watch)..] {
            socket.send(Message::text(frame.to_string())).await.unwrap();
        }
        grants_heard(&mut socket, Duration::from_secs(4), 2).await
    });
    println!("{grants}");
}
