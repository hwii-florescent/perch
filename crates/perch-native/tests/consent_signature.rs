//! Only the signed Perch app answers agents' consent cards (DECISIONS 2026-12-01), against a real core in a real app
//! bundle. The test copies itself into `Perch Probe.app`, signs the bundle ad hoc with an identifier of its own, and
//! runs the core from it, so the core reads the bundle's designated requirement as the installed app's core does. The
//! window's consent frames (`client::consent_watch_frame`, `consent_revoke_frame`) sent from the bundle's executable
//! are a viewer's: it is told the grants, and its Stop is answered. The same frames from this test's own executable,
//! outside the bundle, are ignored. No window is created; the core and its daemon are stopped by PID (`common`).

mod common;

use futures::{SinkExt, StreamExt};
use std::io::{Read, Write};
use std::path::Path;
use std::process::Command;
use std::time::Duration;
use tokio_tungstenite::tungstenite::{client::IntoClientRequest, Message};

const IDENTIFIER: &str = "dev.perch.consent-probe";

fn main() {
    let args: Vec<String> = std::env::args().collect();
    if args.get(1).map(String::as_str) == Some("__client") {
        return client(&args[2]);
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
        let heard = |exe: &Path| {
            let out = Command::new(exe)
                .arg("__client")
                .arg(&base)
                .env("PROBE_TOKEN", &token)
                .output()
                .unwrap();
            String::from_utf8_lossy(&out.stdout).trim().to_string()
        };
        assert_eq!(
            heard(&app),
            "2",
            "the signed app is told the grants when it watches, and again for its Stop"
        );
        assert_eq!(
            heard(&exe),
            "0",
            "a process outside the signed app is shown no card and its Stop is ignored"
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

/// Watch consent and press Stop over the core's WebSocket, then print how many `agent.consent.grants` came back
/// within a few seconds.
fn client(base: &str) {
    let token = std::env::var("PROBE_TOKEN").unwrap();
    let runtime = tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .unwrap();
    let grants = runtime.block_on(async {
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
        let deadline = tokio::time::sleep(Duration::from_secs(4));
        tokio::pin!(deadline);
        while grants < 2 {
            tokio::select! {
                _ = &mut deadline => break,
                frame = socket.next() => match frame {
                    Some(Ok(Message::Text(text))) if text.contains("\"agent.consent.grants\"") => grants += 1,
                    Some(Ok(_)) => {}
                    _ => break,
                },
            }
        }
        grants
    });
    println!("{grants}");
}
