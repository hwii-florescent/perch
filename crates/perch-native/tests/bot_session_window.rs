//! A bot's session in the window, against a real perch-core and a real process for its agent: the bot's session stays
//! when its agent ends with the tab open and when its tab is closed, and Start resumes the same conversation. While it
//! is stopped, what waits for the person is one Needs you row and is answered at its session, as Terminal and as Chat.
//!
//! The agent is a stand-in named `claude` (a script that keeps the arguments it was started with and ends on `/exit`),
//! so nothing is paid and no account is used. The core, the agent and the daemon are `common`'s: private to a scratch
//! directory, and checked gone by PID before the test returns.

mod common;

use common::{Harness, Rig};
use gpui::{Modifiers, MouseButton, MouseDownEvent, MouseUpEvent, PlatformInput, Window};
use gpui_shell::probe::{self, ProbeRecord};
use perch_core::bots::source::Event;
use perch_core::db::{Added, HistoryDb, NewBotPost};
use perch_core::suggestions::Suggested;
use perch_native::client::{follow, Command as Order, Update};
use perch_native::mods;
use perch_native::sidebar::navigation::{navigation, View};
use perch_native::terminal::attach::FromCore;
use perch_native::terminal::view::Status;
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

/// A sidebar of the person's own that starts and stops the bot from a press, and tries to start it by itself after one.
const SIDEBAR: &str = r##"
import { View, div } from "gpui-kit";
import { v_flex } from "gpui-base";
import * as perch from "perch";
export default class extends View {
  render() {
    const bot = (perch.navigation({}).savedBots ?? [])[0];
    const button = (id, go) => div().id(id).w(100).h(24).on_click(go);
    // Refused, it throws at once or its promise is rejected.
    const quiet = async (asks) => { try { await asks(); } catch {} };
    const start = () => quiet(() => perch.run("bots.start", { id: bot.id }));
    const late = () => setTimeout(() => { start(); quiet(() => perch.ask("bots.start", { botId: bot.id })); }, 1);
    return v_flex().size_full()
      .child(div().id(`saved-${bot?.name}-${bot?.state}`).h(4))
      .child(button("bot-late", late))
      .child(div().id("bot-outside").w(100).h(24).on_mouse_down_out(start))
      .child(button("bot-start", start))
      .child(button("bot-stop", () => quiet(() => perch.run("bots.stop", { id: bot.id }))))
      .child(button("bot-settings", () => quiet(() => perch.run("app.settings", { bot: bot.id }))));
  }
}
"##;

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

/// The elements drawn with test id or name `wanted`.
fn drawn(h: &mut Harness, wanted: &str) -> Vec<ProbeRecord> {
    h.cx.run_until_parked();
    h.cx.update_window(h.window.into(), |_, window: &mut Window, cx| {
        probe::clear();
        window.refresh();
        let _ = window.draw(cx);
    })
    .unwrap();
    let suffix = format!(":{wanted}");
    let mut records: Vec<_> = probe::records().into_values().collect();
    records.retain(|record| record.name == wanted || record.name.ends_with(&suffix));
    records
}

fn click(h: &mut Harness, wanted: &str) {
    let at = drawn(h, wanted)
        .first()
        .unwrap_or_else(|| panic!("{wanted} is drawn"))
        .bounds
        .center();
    h.cx.update_window(h.window.into(), |_, window: &mut Window, cx| {
        for input in [
            PlatformInput::MouseDown(MouseDownEvent {
                button: MouseButton::Left,
                position: at,
                modifiers: Modifiers::default(),
                click_count: 1,
                first_mouse: false,
            }),
            PlatformInput::MouseUp(MouseUpEvent {
                button: MouseButton::Left,
                position: at,
                modifiers: Modifiers::default(),
                click_count: 1,
            }),
        ] {
            window.dispatch_event(input, cx);
        }
    })
    .unwrap();
    h.cx.run_until_parked();
}

/// Why the window says session `lead` needs the person, when it does.
fn need(h: &mut Harness, lead: &str) -> Option<String> {
    h.ws(|ws, cx| {
        let sidebar = ws.sidebar().read(cx);
        let row = sidebar.find_session(lead)?;
        let asks = row.need_reason.is_some();
        assert_eq!(sidebar.model().needs_you, usize::from(asks));
        // By status has it in Needs you then, under Bots, and nowhere else.
        let sections: Vec<_> = navigation(&sidebar.model().store, &View::default())
            .status
            .into_iter()
            .filter(|group| {
                let mut rows = group.projects.iter().filter(|project| project.id == "bots");
                rows.any(|bots| bots.sessions.iter().any(|row| row.id == lead))
            })
            .map(|group| group.key == "needs")
            .collect();
        assert_eq!(sections, [asks]);
        row.need_reason.clone()
    })
}

/// What a bot's work left for the person: a reply to approve, one that was not sent, and a job.
fn leave(db: &HistoryDb, bot: &str, lead: &str, key: &str) -> [String; 2] {
    let event = Event {
        link: None,
        event_id: key.into(),
        thread_id: "t".into(),
        sender_id: "42".into(),
        sender_name: "Ana".into(),
        text: "hi".into(),
    };
    db.record_bot_events(bot, "fake", &[event], None).unwrap();
    let event = db.bot_events_in_state(bot, "new").unwrap().remove(0);
    let posts = ["held", "failed"].map(|state| {
        let post = NewBotPost {
            bot_id: bot,
            event: &event,
            kind: "reply",
            text: "the reply",
            file: None,
            state,
            reason: "",
        };
        db.add_bot_post(&post).unwrap().id
    });
    let task = Suggested {
        task: "fix it".into(),
        name: None,
        agent: "claude".into(),
        model: None,
        effort: None,
        worktree: false,
        quiet_after: None,
        project: None,
    };
    assert!(matches!(
        db.add_suggestions(lead, key, &[task]).unwrap(),
        Added::New(_)
    ));
    posts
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
        // Not Perch's own question for the CLI's commands, which the Chat asks.
        let agents = text.lines().filter(|line| !line.contains("--print"));
        agents.map(str::to_string).collect()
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
    let mut h = Harness::new(core.clone(), commands, updates);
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

    // Stopped, with work left for the person: its session is in Needs you with the reason, and opening it there offers
    // all of it, with no agent to take the input of. Nothing starts.
    let db = HistoryDb::open(rig.scratch.join("history.sqlite")).unwrap();
    let user = rig.scratch.join("native-mods");
    std::fs::create_dir_all(user.join("sidebar")).unwrap();
    std::fs::write(user.join("sidebar/main.js"), SIDEBAR).unwrap();
    std::env::set_var("HOME", rig.scratch.join("home"));
    let workspace = h.window.entity(&h.cx).unwrap();
    let handle = h.window.into();
    h.cx.update(|cx| mods::start_in(user, &workspace, handle, cx));
    let shown = |h: &mut Harness| {
        h.window
            .update(&mut h.cx, |ws, _, cx| {
                ws.sidebar().update(cx, |sidebar, cx| {
                    sidebar.open("local".into(), lead.clone(), Some("claude".into()), cx)
                })
            })
            .unwrap()
    };
    let state = |post: &str| db.bot_post(post).unwrap().unwrap().state;
    for (view, chip, [discard, retry, dismiss, cancel]) in [
        (
            "cli",
            "terminal-suggestions-chip",
            [
                "terminal-decisions-post-discard",
                "terminal-decisions-unsent-again",
                "terminal-decisions-unsent-dismiss",
                "terminal-decisions-cancel",
            ],
        ),
        (
            "ui",
            "chat-decisions-chip",
            [
                "native-cli-outbox-discard",
                "native-cli-unsent-again",
                "native-cli-unsent-dismiss",
                "native-cli-suggestion-cancel",
            ],
        ),
    ] {
        h.send(Order::UpdateSettings(json!({ "chatMode": view })));
        let [held, failed] = leave(&db, &id, &lead, view);
        // The bot's work tells the window itself; the test wrote to the database beside the core.
        let resaved = ask(
            &mut h,
            json!({"type": "bots.save", "bot": {"id": id, "name": "Night", "agent": "claude"}}),
        );
        assert!(resaved["error"].is_null(), "{resaved}");
        h.wait("the bot in Needs you", |h| need(h, &lead).is_some());
        assert_eq!(
            need(&mut h, &lead).unwrap(),
            "1 job to approve, 1 reply to post, 1 reply not sent"
        );
        shown(&mut h);
        h.wait(&format!("the chip in {view}"), |h| {
            !drawn(h, chip).is_empty()
        });
        click(&mut h, chip);
        h.wait("the dialog", |h| !drawn(h, discard).is_empty());
        // The connection goes for a moment: the dialog, and what is being written in it, stays.
        if view == "cli" {
            let model = h.ws(|ws, cx| ws.sidebar().read(cx).model().clone());
            for connected in [false, true] {
                let mut model = model.clone();
                model.connected = connected;
                h.window
                    .update(&mut h.cx, |ws, _, cx| {
                        ws.sidebar()
                            .update(cx, |sidebar, cx| sidebar.apply(Update::Model(model), cx))
                    })
                    .unwrap();
                h.settle();
                assert!(!drawn(&mut h, discard).is_empty(), "connected: {connected}");
            }
        }
        // A job is not started without its bot: Approve is off, and a press on it does nothing.
        match view {
            "cli" => click(&mut h, "terminal-decisions-approve"),
            _ => assert!(drawn(&mut h, "native-cli-suggestion-approve").is_empty()),
        }
        h.settle();
        assert!(need(&mut h, &lead).unwrap().contains("1 job to approve"));
        // Retry takes the reply that was not sent up again, with no agent to take the input of: the core tries it, and
        // this bot has no source to post through (the core says so), so it fails again, now saying why. It stays the person's to dismiss.
        let reason = |post: &str| db.bot_post(post).unwrap().unwrap().reason;
        assert_eq!(reason(&failed), "");
        click(&mut h, retry);
        h.wait("the retry to be tried", |_| {
            reason(&failed).contains("no longer has its")
        });
        assert_eq!(state(&failed), "failed");
        h.wait("the reply not sent to be offered again", |h| {
            !drawn(h, dismiss).is_empty() && !drawn(h, retry).is_empty()
        });
        click(&mut h, discard);
        h.wait("the held reply to go", |_| state(&held) == "discarded");
        h.settle();
        click(&mut h, dismiss);
        h.wait("the unsent reply to go", |_| state(&failed) == "dismissed");
        h.settle();
        click(&mut h, cancel);
        h.wait("nothing to wait any more", |h| {
            need(h, &lead).is_none() && drawn(h, chip).is_empty()
        });
    }
    assert_eq!(bot(&mut h)["state"], "stopped");
    assert_eq!(launches().len(), 3, "answering started nothing");

    // From a screen only the person's own press starts the bot: not a timer it set, not a command from elsewhere.
    h.wait("the stopped bot in the sidebar", |h| {
        !drawn(h, "saved-Night-stopped").is_empty()
    });
    click(&mut h, "bot-late");
    h.settle();
    let args = json!({ "id": id });
    let refused = h.window.update(&mut h.cx, |ws, window, cx| {
        ws.run_command("bots.start", Some(&args), window, cx)
    });
    assert!(refused.unwrap().is_err(), "a command started the bot");
    assert_eq!(bot(&mut h)["state"], "stopped");
    assert_eq!(launches().len(), 3, "a screen started the bot by itself");
    // The tab's refusal comes only after the sidebar heard of the start.
    let (to_core, _asked) = futures::channel::mpsc::unbounded();
    let (refuse, from_core) = futures::channel::mpsc::unbounded();
    h.view_cx(&lead, |view, cx| view.link(to_core, from_core, cx));
    click(&mut h, "bot-start");
    h.wait("the started bot in the sidebar", |h| {
        !drawn(h, "saved-Night-running").is_empty()
    });
    h.wait("the agent to start a fourth time", |_| {
        launches().len() == 4
    });
    refuse
        .unbounded_send(FromCore::Failed("a bot's session".into()))
        .unwrap();
    h.wait("the tab opened while it was stopped to attach", |h| {
        h.ready(&lead)
    });

    // Stop of a bot with a job asks what becomes of it. This one's job is gone since, so the core refuses the choice,
    // and the window says why.
    let mut model = h.ws(|ws, cx| ws.sidebar().read(cx).model().clone());
    let mut store = (*model.store).clone();
    store.saved_bots.as_mut().unwrap()[0].sub_sessions = 1;
    store.revision += 1_000;
    model.store = store.into();
    h.window
        .update(&mut h.cx, |ws, _, cx| {
            ws.sidebar()
                .update(cx, |sidebar, cx| sidebar.apply(Update::Model(model), cx))
        })
        .unwrap();
    click(&mut h, "bot-stop");
    h.wait("the question", |h| !drawn(h, "confirm-accept").is_empty());
    assert_eq!(bot(&mut h)["state"], "running", "asked first");
    click(&mut h, "confirm-accept");
    h.wait("the refusal", |h| {
        h.ws(|ws, _| {
            ws.notice()
                .is_some_and(|said| said.contains("Choose again"))
        })
    });
    assert_eq!(bot(&mut h)["state"], "running");
    h.send(Order::UpdateSettings(json!({ "chatMode": "cli" })));
    h.wait("the bot without a job", |h| {
        h.ws(|ws, cx| {
            let store = &ws.sidebar().read(cx).model().store;
            store.saved_bots.as_ref().unwrap()[0].sub_sessions == 0
        })
    });
    click(&mut h, "bot-stop");
    h.wait("the bot to stop", |h| {
        !drawn(h, "saved-Night-stopped").is_empty()
    });

    // Settings opens at the bot, at New bot from there, and at the plain page for a bot that is gone.
    click(&mut h, "bot-settings");
    let editor = |h: &mut Harness| {
        let names = ["bot-save", "bot-soul-edit", "bot-new"];
        names.map(|name| !drawn(h, name).is_empty())
    };
    h.wait("the bot's editor", |h| editor(h) == [true, true, false]);
    for (asked, shown) in [
        ("new", [true, false, false]),
        ("gone", [false, false, true]),
    ] {
        let args = json!({ "bot": asked });
        let opened = h.window.update(&mut h.cx, |ws, window, cx| {
            ws.run_command("app.settings", Some(&args), window, cx)
        });
        opened.unwrap().unwrap();
        h.wait(asked, |h| editor(h) == shown);
    }

    // An attach that was on its way when the bot was deleted starts nothing, though its session is an ordinary one now.
    shown(&mut h);
    let refused = |h: &mut Harness| h.view(&lead, |v| matches!(v.status(), Status::Failed(_)));
    h.wait("the stopped bot's tab", |h| refused(h) == Some(true));
    let deleted = ask(&mut h, json!({"type": "bots.delete", "botId": id}));
    assert!(deleted["error"].is_null(), "{deleted}");
    let asked = h.view_cx(&lead, |view, cx| view.restart(core.clone(), cx));
    assert_eq!(asked, Some(true));
    h.wait("the late attach to be refused", |h| {
        refused(h) == Some(true)
    });
    h.settle();
    assert_eq!(launches().len(), 4, "a deleted bot's agent started");
    h.close();
    follower.abort();
    drop(runtime);
}
