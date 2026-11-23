//! Remote-owned runtimes over real OpenSSH, run by scripts/remote-runtime-over-real-ssh.sh (see
//! docs/TESTING.md "Remote runtimes over real ssh"): a hub core started here reaches a remote core
//! through its own `ssh -L` tunnel to a throwaway sshd, starts it there with tmux, and the remote's
//! perchd owns the shell. Both ends are this machine, so a real remote host stays unproven.
//! Ignored: it needs the script's sshd, ssh wrapper and remote install (`PERCH_PROBE_DIR`).

use futures::{SinkExt, StreamExt};
use serde_json::{json, Value};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::time::{Duration, Instant};
use tokio_tungstenite::tungstenite::Message;

const HOST: &str = "box";
type Socket =
    tokio_tungstenite::WebSocketStream<tokio_tungstenite::MaybeTlsStream<tokio::net::TcpStream>>;

fn free_port() -> u16 {
    std::net::TcpListener::bind("127.0.0.1:0")
        .unwrap()
        .local_addr()
        .unwrap()
        .port()
}

/// The hub core: this build, with every Perch path in the probe folder and the script's ssh.
struct Hub {
    child: Child,
}

impl Hub {
    fn start(dir: &Path, port: u16, token: &str) -> Hub {
        let state = dir.join("hub");
        std::fs::create_dir_all(&state).unwrap();
        let log = std::fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(dir.join("hub.log"))
            .unwrap();
        let child = Command::new(env!("CARGO_BIN_EXE_perch-core"))
            .args(["--port", &port.to_string()])
            .env("HOME", dir.join("localhome"))
            .env("PERCH_SSH", dir.join("ssh-wrapper"))
            .env("PERCH_LOCAL_TOKEN", token)
            .env("PERCH_DB", state.join("history.sqlite"))
            .env("PERCH_HOSTS", state.join("hosts.json"))
            .env("PERCH_SETTINGS", state.join("settings.json"))
            .env("PERCHD_DIR", state.join("daemon"))
            .env("RUST_LOG", "info")
            .stdin(Stdio::null())
            .stdout(log.try_clone().unwrap())
            .stderr(log)
            .spawn()
            .unwrap();
        // For the script's cleanup if this test is interrupted.
        let pids = dir.join("hub.pids");
        let mut known = std::fs::read_to_string(&pids).unwrap_or_default();
        known.push_str(&format!("{}\n", child.id()));
        std::fs::write(pids, known).unwrap();
        Hub { child }
    }

    /// SIGTERM, as a person quitting it would; its tunnel ssh is left to the script.
    fn stop(mut self) {
        unsafe { libc::kill(self.child.id() as i32, libc::SIGTERM) };
        let _ = self.child.wait();
    }
}

impl Drop for Hub {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

/// One hub connection and everything it received.
struct Peer {
    socket: Socket,
    seen: Vec<Value>,
}

impl Peer {
    async fn open(port: u16, token: &str) -> Peer {
        let url = format!("ws://127.0.0.1:{port}/ws?token={token}");
        let deadline = Instant::now() + Duration::from_secs(60);
        loop {
            match tokio_tungstenite::connect_async(url.as_str()).await {
                Ok((socket, _)) => {
                    return Peer {
                        socket,
                        seen: Vec::new(),
                    }
                }
                Err(_) if Instant::now() < deadline => {
                    tokio::time::sleep(Duration::from_millis(250)).await
                }
                Err(e) => panic!("hub socket: {e}"),
            }
        }
    }

    async fn send(&mut self, message: Value) {
        self.socket
            .send(Message::Text(message.to_string()))
            .await
            .unwrap();
    }

    /// Read one message within `left` into `seen`; false when none came.
    async fn read(&mut self, left: Duration) -> bool {
        match tokio::time::timeout(left, self.socket.next()).await {
            Ok(Some(Ok(Message::Text(text)))) => {
                self.seen.push(serde_json::from_str(&text).unwrap());
                true
            }
            Ok(Some(Ok(_))) => true,
            Ok(other) => panic!("hub socket ended: {other:?}"),
            Err(_) => false,
        }
    }

    fn tail(&self) -> Vec<String> {
        let tail = self.seen.iter().rev().take(8);
        tail.map(|m| m.to_string().chars().take(300).collect())
            .collect()
    }

    /// The next message that matches, read within `secs`.
    async fn wait(&mut self, what: &str, secs: u64, matches: impl Fn(&Value) -> bool) -> Value {
        let deadline = Instant::now() + Duration::from_secs(secs);
        let mut from = self.seen.len();
        loop {
            if let Some(hit) = self.seen[from..].iter().find(|m| matches(m)) {
                return hit.clone();
            }
            from = self.seen.len();
            let left = deadline.saturating_duration_since(Instant::now());
            if left.is_zero() || !self.read(left).await {
                panic!("no {what}; last received: {:#?}", self.tail());
            }
        }
    }

    async fn ask(&mut self, kind: &str, mut rest: Value, secs: u64) -> Value {
        let id = rest["requestId"]
            .as_str()
            .map(String::from)
            .unwrap_or_else(|| uuid::Uuid::new_v4().to_string());
        rest["type"] = json!(kind);
        rest["requestId"] = json!(id);
        self.send(rest).await;
        self.wait(&format!("reply to {kind}"), secs, |m| {
            m["requestId"] == id.as_str()
        })
        .await
    }

    async fn host_state(&mut self, state: &'static str, secs: u64) -> Value {
        self.wait(&format!("host {state}"), secs, |m| {
            m["type"] == "host.info" && m["hostId"] == HOST && m["state"] == state
        })
        .await
    }

    /// Everything this connection was shown of a terminal: open replays and output.
    fn screen(&self, terminal: &str) -> String {
        self.seen
            .iter()
            .filter_map(|m| match m["type"].as_str() {
                Some("terminal.data") if m["terminalId"] == terminal => m["data"].as_str(),
                Some("terminal.opened") if m["terminal"]["id"] == terminal => m["replay"].as_str(),
                _ => None,
            })
            .collect()
    }

    /// Type a line into the shell; the number it prints between `TAG_` and `_END` is its pid.
    async fn run(&mut self, terminal: &str, tag: &str) -> String {
        self.send(json!({"type": "terminal.input", "terminalId": terminal,
            "data": format!("printf '{tag}_%s_END\\n' $$\r")}))
            .await;
        let pattern = regex::Regex::new(&format!(r"{tag}_(\d+)_END")).unwrap();
        let deadline = Instant::now() + Duration::from_secs(20);
        loop {
            if let Some(found) = pattern.captures(&self.screen(terminal)) {
                return found[1].to_string();
            }
            assert!(
                Instant::now() < deadline,
                "no {tag} line on screen: {:?}",
                self.screen(terminal)
            );
            self.read(Duration::from_millis(500)).await;
        }
    }

    /// A session-scoped request to the host, retried only while the hub has no route for the
    /// session yet: it refuses those itself, so nothing reached the remote.
    async fn ask_routed(&mut self, kind: &str, request: impl Fn() -> Value) -> Value {
        let deadline = Instant::now() + Duration::from_secs(30);
        loop {
            let reply = self.ask(kind, request(), 40).await;
            if reply["code"] == "invalid_remote_identity" && Instant::now() < deadline {
                tokio::time::sleep(Duration::from_millis(500)).await;
                continue;
            }
            return reply;
        }
    }

    async fn open_pane(&mut self, session: &str, pane: &str, expected: Option<&str>) -> Value {
        self.ask_routed("terminal.open", || {
            let view = uuid::Uuid::new_v4().to_string();
            let mut request = json!({"requestId": view, "viewId": view, "sessionId": session,
                "hostId": HOST, "paneId": pane, "cols": 80, "rows": 24});
            if let Some(expected) = expected {
                request["expectedIncarnation"] = json!(expected);
            }
            request
        })
        .await
    }

    /// The pane's row, read from the host.
    async fn pane_row(&mut self, session: &str, pane: &str) -> Option<Value> {
        let listed = self
            .ask_routed(
                "terminal.list",
                || json!({"sessionId": session, "hostId": HOST}),
            )
            .await;
        let rows = listed["terminals"].as_array();
        let rows = rows.unwrap_or_else(|| panic!("terminal.list: {listed}"));
        rows.iter().find(|row| row["paneId"] == pane).cloned()
    }
}

/// The hub's current ssh tunnel, as the script's ssh wrapper recorded it.
fn tunnel_pid(dir: &Path) -> i32 {
    let pids = std::fs::read_to_string(dir.join("tunnel.pids")).unwrap();
    pids.lines().last().unwrap().trim().parse().unwrap()
}

/// Drop the hub's current ssh tunnel the way a lost network ends it.
fn drop_tunnel(dir: &Path) {
    let pid = tunnel_pid(dir);
    assert_eq!(
        unsafe { libc::kill(pid, libc::SIGKILL) },
        0,
        "tunnel ssh {pid}"
    );
}

fn alive(pid: &str) -> bool {
    unsafe { libc::kill(pid.parse().unwrap(), 0) == 0 }
}

/// perchd's process records that mention the fixture: one per process it started there.
fn records(daemon: &Path, fixture: &str) -> Vec<PathBuf> {
    let mut found: Vec<PathBuf> = std::fs::read_dir(daemon.join("history"))
        .map(|entries| {
            let paths = entries.flatten().map(|e| e.path());
            paths
                .filter(|p| std::fs::read_to_string(p).is_ok_and(|t| t.contains(fixture)))
                .collect()
        })
        .unwrap_or_default();
    found.sort();
    found
}

#[tokio::test]
#[ignore = "needs scripts/remote-runtime-over-real-ssh.sh"]
async fn a_remote_shell_survives_a_dropped_tunnel_and_a_hub_restart_and_is_never_launched_twice() {
    let dir = PathBuf::from(std::env::var("PERCH_PROBE_DIR").expect("PERCH_PROBE_DIR"));
    let remote_daemon = dir.join("home/.perch/daemon");
    let token = format!("probe_{}", uuid::Uuid::new_v4().simple());
    let (hub_port, remote_port) = (free_port(), free_port());
    let fixture = dir.join("home/work");
    std::fs::create_dir_all(&fixture).unwrap();
    std::fs::write(fixture.join("README.md"), "remote runtime probe\n").unwrap();
    let fixture = fixture.display().to_string();

    // A host over ssh: the hub starts the remote core there with tmux, through its tunnel.
    let hub = Hub::start(&dir, hub_port, &token);
    let mut peer = Peer::open(hub_port, &token).await;
    peer.send(
        json!({"type": "hosts.upsert", "host": {"id": HOST, "name": HOST,
        "sshHost": HOST, "remotePort": remote_port, "enabled": true}}),
    )
    .await;
    let info = peer.host_state("connected", 120).await;
    let relayed = info["capabilities"].as_array().cloned().unwrap_or_default();
    assert!(relayed.contains(&json!("runtime.relay.v1")), "{info}");
    let project = peer
        .ask(
            "project.create",
            json!({"hostId": HOST, "path": fixture, "name": "probe"}),
            30,
        )
        .await;
    assert_eq!(project["type"], "workspace.snapshot", "{project}");
    peer.send(json!({"type": "session.create", "hostId": HOST, "cwd": fixture}))
        .await;
    let created = peer
        .wait("session.created", 30, |m| m["type"] == "session.created")
        .await;
    let session = created["sessionId"].as_str().unwrap().to_string();
    // Its Terminal provider, as the app starts one: a session that ran something is listed, so
    // the hub finds its route again from the host's list after a reconnect or a restart.
    let agent = peer
        .ask_routed("agent.terminal.open", || {
            let view = uuid::Uuid::new_v4().to_string();
            json!({"requestId": view, "viewId": view, "sessionId": session, "hostId": HOST,
                "providerId": "terminal", "cols": 80, "rows": 24})
        })
        .await;
    assert_eq!(agent["type"], "agent.terminal.opened", "{agent}");

    // A shell the remote's perchd owns: write to it and read its pid back.
    let pane = "probe-pane";
    let opened = peer.open_pane(&session, pane, None).await;
    assert_eq!(opened["type"], "terminal.opened", "{opened}");
    let terminal = opened["terminal"]["id"].as_str().unwrap().to_string();
    let incarnation = opened["terminal"]["runtimeIncarnation"]
        .as_str()
        .expect("an incarnation")
        .to_string();
    assert!(terminal.starts_with("remote:"), "{terminal}");
    assert_eq!(opened["terminal"]["hostId"], HOST);
    let pid = peer.run(&terminal, "PID").await;
    assert!(alive(&pid));
    let launched = records(&remote_daemon, &fixture);
    assert!(!launched.is_empty(), "the remote's perchd runs the shell");
    assert!(
        records(&dir.join("hub/daemon"), &fixture).is_empty(),
        "the hub ran nothing"
    );

    // The tunnel drops. Keys typed meanwhile are refused, and so is a close: nothing is held.
    drop_tunnel(&dir);
    peer.wait("host down", 30, |m| {
        m["type"] == "host.info" && m["hostId"] == HOST && m["state"] != "connected"
    })
    .await;
    peer.send(json!({"type": "terminal.input", "terminalId": terminal, "data": "LOSTKEYS\r"}))
        .await;
    let refused = peer
        .wait("input refusal", 15, |m| m["type"] == "error")
        .await;
    assert_eq!(refused["code"], "input_not_delivered", "{refused}");
    let offline = peer
        .ask(
            "terminal.close",
            json!({"sessionId": session, "hostId": HOST, "terminalId": terminal,
                "expectedIncarnation": incarnation}),
            15,
        )
        .await;
    assert_eq!(offline["code"], "remote_unavailable", "{offline}");

    // The hub reconnects on its own; a read, then the same process reattaches, attach-only.
    peer.host_state("connected", 90).await;
    let row = peer
        .pane_row(&session, pane)
        .await
        .expect("the pane is listed");
    assert_eq!(row["state"], "running", "{row}");
    assert_eq!(row["runtimeIncarnation"], incarnation.as_str());
    let again = peer.open_pane(&session, pane, Some(&incarnation)).await;
    assert_eq!(again["type"], "terminal.opened", "{again}");
    assert_eq!(again["terminal"]["id"], terminal.as_str());
    assert_eq!(
        again["terminal"]["runtimeIncarnation"],
        incarnation.as_str()
    );
    assert_eq!(peer.run(&terminal, "AGAIN").await, pid);
    assert!(!peer.screen(&terminal).contains("LOSTKEYS"));
    assert_eq!(
        records(&remote_daemon, &fixture),
        launched,
        "no second process"
    );

    // The hub restarts on the same state: the host reconnects and the same process reattaches.
    drop(peer);
    hub.stop();
    let hub = Hub::start(&dir, hub_port, &token);
    let mut peer = Peer::open(hub_port, &token).await;
    peer.host_state("connected", 120).await;
    let after = peer.open_pane(&session, pane, Some(&incarnation)).await;
    assert_eq!(after["type"], "terminal.opened", "{after}");
    assert_eq!(
        after["terminal"]["runtimeIncarnation"],
        incarnation.as_str()
    );
    assert_eq!(peer.run(&terminal, "RESTART").await, pid);
    assert!(!peer.screen(&terminal).contains("LOSTKEYS"));
    assert_eq!(
        records(&remote_daemon, &fixture),
        launched,
        "no second process"
    );

    // A close in flight when the tunnel drops: the hub has written it into the tunnel, whose ssh
    // is paused (a stalled network), so it is lost with the tunnel and never answered.
    let tunnel = tunnel_pid(&dir);
    assert_eq!(unsafe { libc::kill(tunnel, libc::SIGSTOP) }, 0);
    let close_id = uuid::Uuid::new_v4().to_string();
    peer.send(
        json!({"type": "terminal.close", "requestId": close_id, "sessionId": session,
        "hostId": HOST, "terminalId": terminal, "expectedIncarnation": incarnation}),
    )
    .await;
    tokio::time::sleep(Duration::from_millis(500)).await;
    drop_tunnel(&dir);
    let unknown = peer
        .wait("the close's outcome", 30, |m| {
            m["requestId"] == close_id.as_str()
        })
        .await;
    assert_eq!(unknown["code"], "remote_outcome_unknown", "{unknown}");

    // Reconciled by a read after the reconnect, never by a resend.
    peer.host_state("connected", 90).await;
    match peer.pane_row(&session, pane).await {
        Some(row) if row["state"] == "running" => {
            assert_eq!(row["runtimeIncarnation"], incarnation.as_str());
            assert!(alive(&pid), "listed running, so the same process lives");
            let live = peer.open_pane(&session, pane, Some(&incarnation)).await;
            assert_eq!(live["type"], "terminal.opened", "{live}");
            let closed = peer
                .ask(
                    "terminal.close",
                    json!({"sessionId": session, "hostId": HOST, "terminalId": terminal,
                        "expectedIncarnation": incarnation}),
                    30,
                )
                .await;
            assert_eq!(closed["type"], "terminal.closed", "{closed}");
            println!("in-flight close: the remote never applied it; closed after the read");
        }
        row => println!("in-flight close: the remote applied it (pane now {row:?})"),
    }
    let answers = peer
        .seen
        .iter()
        .filter(|m| m["requestId"] == close_id.as_str());
    assert_eq!(answers.count(), 1, "one answer, nothing resent");
    let deadline = Instant::now() + Duration::from_secs(10);
    while alive(&pid) {
        assert!(
            Instant::now() < deadline,
            "shell {pid} still runs after the close"
        );
        tokio::time::sleep(Duration::from_millis(200)).await;
    }
    let row = peer.pane_row(&session, pane).await;
    assert!(
        row.as_ref().is_none_or(|row| row["state"] != "running"),
        "{row:?}"
    );
    let left = records(&remote_daemon, &fixture);
    assert!(
        left.iter().all(|r| launched.contains(r)),
        "never launched again: {left:?}"
    );
    println!("remote shell {pid} ({incarnation}): tunnel drop, hub restart, in-flight close held");
    drop(peer);
    hub.stop();
}
