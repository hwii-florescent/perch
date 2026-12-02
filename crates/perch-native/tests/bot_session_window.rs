//! A bot's session in the window, against a real perch-core and a real process for its agent: the bot's session stays
//! when its agent ends with the tab open and when its tab is closed, and Start resumes the same conversation.
//!
//! The agent is a stand-in named `claude` (a script that keeps the arguments it was started with and ends on `/exit`),
//! so nothing is paid and no account is used. The core, the agent and the daemon are `common`'s: private to a scratch
//! directory, and checked gone by PID before the test returns.

mod common;

use common::{Harness, Rig};
use perch_native::client::{follow, Command as Order};
use serde_json::{json, Value};
use std::os::unix::fs::PermissionsExt;
use std::time::Duration;

fn main() {
    common::run("bot_session_window", window);
}

/// Claude as far as Perch's launch of it goes: its version, a kept conversation, and a line editor.
const AGENT: &str = r#"#!/bin/sh
case "$1" in --version) echo "2.1.332 (Claude Code)"; exit 0;; esac
echo "$*" >> "$HOME/agent.log"
last=""
for word in "$@"; do
  case "$last" in --session-id|--resume) id="$word";; esac
  last="$word"
done
dir="$HOME/.claude/projects/$(pwd -P | tr '/.' '--')"
mkdir -p "$dir"
echo '{"type":"user","message":{"role":"user","content":"hi"}}' >> "$dir/$id.jsonl"
echo "agent ready"
while read -r line; do [ "$line" = "/exit" ] && exit 0; done
"#;

/// Ask the core over the window's own connection, as a screen does.
fn ask(h: &mut Harness, frame: Value) -> Value {
    let (reply, mut answer) = futures::channel::oneshot::channel();
    let what = frame["type"].to_string();
    h.send(Order::Ask { frame, reply });
    let mut got = None;
    h.wait(&what, |_| {
        got = answer.try_recv().expect("the core answers");
        got.is_some()
    });
    got.unwrap().expect("an answer")
}

fn bot(h: &mut Harness) -> Value {
    ask(h, json!({"type": "bots.list"}))["bots"][0].clone()
}

fn start(h: &mut Harness, id: &str) -> String {
    let started = ask(h, json!({"type": "bots.start", "botId": id}));
    assert!(started["error"].is_null(), "{started}");
    let lead = started["bots"][0]["leadSessionId"].as_str().unwrap();
    lead.to_string()
}

/// Whether the core still lists the bot's session.
fn listed(h: &mut Harness, lead: &str) -> bool {
    h.ws(|ws, cx| {
        let store = &ws.sidebar().read(cx).model().store;
        store.sessions.iter().any(|session| session.id == lead)
    })
}

/// Show the bot's tab with its agent's terminal live in it.
fn open(h: &mut Harness, lead: &str) {
    h.wait("the bot to be listed", |h| listed(h, lead));
    h.window
        .update(&mut h.cx, |ws, _, cx| {
            ws.sidebar().update(cx, |sidebar, cx| {
                sidebar.open("local".into(), lead.into(), Some("claude".into()), cx)
            })
        })
        .unwrap();
    h.wait("the bot's terminal", |h| {
        h.ready(lead) && h.has_row(lead, "agent ready")
    });
}

fn window(rig: &mut Rig) {
    let bin = rig.scratch.join("bin");
    std::fs::create_dir_all(&bin).unwrap();
    std::fs::write(bin.join("claude"), AGENT).unwrap();
    std::fs::set_permissions(bin.join("claude"), std::fs::Permissions::from_mode(0o755)).unwrap();
    let path = std::env::var("PATH").unwrap_or_default();
    std::env::set_var("PATH", format!("{}:{path}", bin.display()));
    std::env::set_var("PERCH_SECRETS", "file");
    let log = rig.scratch.join("home/agent.log");
    let launches = move || -> Vec<String> {
        let text = std::fs::read_to_string(&log).unwrap_or_default();
        text.lines().map(str::to_string).collect()
    };

    let runtime = tokio::runtime::Builder::new_multi_thread()
        .worker_threads(2)
        .enable_all()
        .build()
        .unwrap();
    let (_, core) = rig.start_core(&runtime);
    let (commands, command_rx) = futures::channel::mpsc::unbounded();
    let (update_tx, updates) = futures::channel::mpsc::unbounded();
    let followed = core.clone();
    let follower = runtime.spawn(follow(
        move || Ok(followed.clone()),
        command_rx,
        update_tx,
        Duration::from_millis(100),
    ));
    let mut h = Harness::new(core, commands, updates);
    h.wait("the core's settings", |h| h.settings().is_some());

    let saved = ask(
        &mut h,
        json!({"type": "bots.save", "bot": {"name": "Night", "agent": "claude"}}),
    );
    assert!(saved["error"].is_null(), "{saved}");
    let id = saved["saved"].as_str().unwrap().to_string();
    let lead = start(&mut h, &id);
    h.wait("the agent to start", |_| launches().len() == 1);
    let first = launches()[0].clone();
    let conversation = first
        .split("--session-id ")
        .nth(1)
        .and_then(|rest| rest.split(' ').next())
        .expect("a new conversation")
        .to_string();

    // Stop with the bot's tab open: its agent ends, the tab goes, and the session stays the bot's.
    open(&mut h, &lead);
    let stopped = ask(
        &mut h,
        json!({"type": "bots.stop", "botId": id, "stopSubSessions": false, "subSessions": null}),
    );
    assert!(stopped["error"].is_null(), "{stopped}");
    h.wait("the tab of the ended agent to go", |h| {
        h.pane(&lead).is_none()
    });
    h.settle();
    assert!(
        listed(&mut h, &lead),
        "the bot's session is gone after Stop with its tab open"
    );
    assert_eq!(bot(&mut h)["leadSessionId"], lead.as_str());

    // Start takes the same session up again, in the same conversation.
    assert_eq!(start(&mut h, &id), lead);
    h.wait("the agent to start again", |_| launches().len() == 2);
    assert!(
        launches()[1].contains(&format!("--resume {conversation}")),
        "{}",
        launches()[1]
    );

    // The agent ends by itself: the same.
    open(&mut h, &lead);
    h.type_text("/exit");
    h.wait("the tab of the agent that left to go", |h| {
        h.pane(&lead).is_none()
    });
    h.settle();
    assert!(listed(&mut h, &lead), "gone after its own exit");
    assert_eq!(bot(&mut h)["state"], "stopped");

    // Closing the tab is not a Stop: the bot runs on, with its row, and nothing asks.
    assert_eq!(start(&mut h, &id), lead);
    h.wait("the agent to start a third time", |_| launches().len() == 3);
    open(&mut h, &lead);
    assert!(h.press("cmd-w"));
    h.wait("the closed tab to go", |h| h.pane(&lead).is_none());
    h.settle();
    assert!(listed(&mut h, &lead), "gone after its tab was closed");
    assert_eq!(bot(&mut h)["state"], "running");

    // A client that still asks to delete it is refused, and nothing of the bot stops.
    h.send(Order::DeleteSession {
        session_id: lead.clone(),
        stop_sub_sessions: true,
    });
    h.settle();
    assert!(listed(&mut h, &lead), "deleted on request");
    assert_eq!(bot(&mut h)["state"], "running");

    // Its row opens the tab again, on the same process.
    open(&mut h, &lead);
    assert_eq!(launches().len(), 3, "nothing was launched by opening it");
    assert!(
        launches()[2].contains(&format!("--resume {conversation}")),
        "{}",
        launches()[2]
    );

    // Stop while another workspace is on screen: its tab is gone from its own strip too.
    let home = h.ws(|ws, cx| {
        let store = &ws.sidebar().read(cx).model().store;
        let session = store.sessions.iter().find(|s| s.id == lead);
        session.and_then(|s| s.workspace_id.clone()).unwrap()
    });
    let show = |h: &mut Harness, workspace: &str| {
        h.window
            .update(&mut h.cx, |ws, _, cx| {
                ws.open_file(workspace, "SOUL.md", false, cx)
            })
            .unwrap()
    };
    show(&mut h, "elsewhere");
    assert!(!h.ws(|ws, _| ws.tabs().contains(&lead)), "another strip");
    let stopped = ask(
        &mut h,
        json!({"type": "bots.stop", "botId": id, "stopSubSessions": false, "subSessions": null}),
    );
    assert!(stopped["error"].is_null(), "{stopped}");
    h.wait("the hidden tab to go", |h| h.pane(&lead).is_none());
    show(&mut h, &home);
    h.settle();
    assert!(listed(&mut h, &lead));
    assert!(
        !h.ws(|ws, _| ws.tabs().contains(&lead)),
        "the ended bot's tab is still in its own strip"
    );
    h.close();
    follower.abort();
    drop(runtime);
}
