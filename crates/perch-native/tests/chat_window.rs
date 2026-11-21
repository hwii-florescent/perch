//! The stock chat in a real window, offscreen and with no core: an agent tab whose computer's view is Chat draws the
//! web's own chat (`stock:chat`) instead of its terminal, from the transcript the window keeps (`Perch::set_chat`, as
//! the tab's terminal connection hands it over); the chat's messages that are not the agent's go out on the window's
//! connection (`Command::Exchange`); and switching the view to Terminal and back draws the same transcript again at
//! once, with no new request for it.

use futures::channel::mpsc::{unbounded, UnboundedReceiver};
use gpui::{px, size, AppContext as _, HeadlessAppContext, Window, WindowHandle};
use gpui_shell::probe::{self, ProbeRecord};
use perch_core::protocol::ServerMessage;
use perch_native::client::{Command, Update};
use perch_native::mods::{self, WindowMods, POLL};
use perch_native::sidebar::State;
use perch_native::ui::Workspace;
use serde_json::{json, Value};
use std::path::PathBuf;
use std::sync::Arc;

fn message(value: Value) -> ServerMessage {
    serde_json::from_value(value).unwrap()
}

/// A Claude session `alpha` on this computer, whose core shows agents' conversations; the view is `chat_mode`.
fn state(chat_mode: &str) -> State {
    let mut state = State::default();
    state.connect();
    state.apply(&message(json!({
        "type": "server.info", "hostname": "studio", "isSsh": false, "platform": "macOS",
        "capabilities": ["workspace.snapshot", "agent.ui.get", "agent.ui.options"]})));
    state.apply(&message(json!({"type": "session.list", "sessions": [
        {"id": "alpha", "title": "alpha", "cwd": "/work", "createdAt": 0, "status": "idle",
         "hostId": "local", "cliProviderId": "claude", "cliStarted": true}]})));
    state.apply(&message(json!({"type": "settings.current", "settings": {"defaultCwd": null, "chatMode": chat_mode}})));
    state
}

fn transcript(tail: &str) -> Value {
    json!({"version": 1, "revision": 1, "pid": 1, "providerSessionId": "p", "cwd": "/work", "model": "claude-haiku-4-5",
        "running": false, "truncated": false,
        "messages": [
            {"id": "u0", "role": "user", "text": "What is in this folder?", "thinking": "", "tools": []},
            {"id": "a0", "role": "assistant", "text": format!("Two files: `a.rs` and `b.rs`.{tail}"), "thinking": "", "tools": []}],
        "transcript": {"blocks": [
            {"kind": "message", "id": "u0", "turn": "u0"},
            {"kind": "run", "id": "r0", "turn": "u0", "summary": "Ran 1 command", "calls": 1, "failed": 0,
             "steps": [{"id": "r0-1", "kind": "tool", "label": "Ran ls", "tool": {"state": "done", "output": "a.rs\nb.rs"}}]},
            {"kind": "message", "id": "a0", "turn": "u0"}]}})
}

struct Rig {
    cx: HeadlessAppContext,
    window: WindowHandle<Workspace>,
    asked: UnboundedReceiver<Command>,
}

impl Rig {
    fn ws<R>(
        &mut self,
        f: impl FnOnce(&mut Workspace, &mut Window, &mut gpui::Context<Workspace>) -> R,
    ) -> R {
        self.window
            .update(&mut self.cx, |ws, window, cx| f(ws, window, cx))
            .unwrap()
    }

    fn draw(&mut self) -> Vec<ProbeRecord> {
        for _ in 0..3 {
            self.cx.advance_clock(POLL);
            self.cx.run_until_parked();
            self.cx
                .update_window(self.window.into(), |_, window: &mut Window, cx| {
                    probe::clear();
                    window.refresh();
                    let _ = window.draw(cx);
                })
                .unwrap();
        }
        probe::records().into_values().collect()
    }

    fn count(&mut self, test_id: &str) -> usize {
        let suffix = format!(":{test_id}");
        self.draw()
            .iter()
            .filter(|r| r.name.ends_with(&suffix) || r.name == test_id)
            .count()
    }

    fn show(&mut self, state: State) {
        let model = state.model();
        self.ws(|ws, _, cx| {
            ws.sidebar()
                .update(cx, |sidebar, cx| sidebar.apply(Update::Model(model), cx))
        });
        self.draw();
    }

    fn feed(&mut self, snapshot: Value) {
        self.cx.update(|cx| {
            let perch = cx.global::<WindowMods>().perch.clone();
            perch.set_chat("alpha", "claude", snapshot);
            perch.flush(cx);
        });
        self.draw();
    }

    fn exchanged(&mut self) -> Vec<Value> {
        let mut out = vec![];
        while let Ok(Some(command)) = self.asked.try_next() {
            if let Command::Exchange { frame, .. } = command {
                out.push(frame);
            }
        }
        out
    }

    fn error(&mut self) -> Option<String> {
        self.ws(|ws, _, cx| ws.screen_error("chat", cx))
    }
}

fn main() {
    let scratch: PathBuf =
        std::env::temp_dir().join(format!("perch-chat-window-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&scratch);
    std::fs::create_dir_all(scratch.join("home")).unwrap();
    std::env::set_var("HOME", scratch.join("home"));
    let mut cx = HeadlessAppContext::with_platform(
        gpui_platform::current_platform(true).text_system(),
        Arc::new(()),
        gpui_platform::current_headless_renderer,
    );
    let (tx, asked) = unbounded();
    let model = state("ui").model();
    let window = cx
        .open_window(size(px(1000.), px(700.)), |_, cx| {
            cx.new(|cx| {
                Workspace::new(model, Some(tx), cx)
                    .with_core(|| Err(anyhow::anyhow!("no core in this test")))
            })
        })
        .unwrap();
    let workspace = window.entity(&cx).unwrap();
    cx.update(|cx| mods::start_in(scratch.join("native-mods"), &workspace, window.into(), cx));
    let mut rig = Rig { cx, window, asked };
    rig.ws(|ws, _, cx| ws.show_session("alpha", cx)).unwrap();
    rig.draw();

    rig.feed(transcript(""));
    assert_eq!(rig.error(), None, "the chat draws within its budgets");
    assert_eq!(
        rig.count("copy-message"),
        2,
        "both messages are drawn, each with its Copy"
    );
    assert_eq!(rig.count("native-cli-composer"), 1, "with its composer");
    let asked = rig.exchanged();
    println!("exchanged: {asked:?}");

    // The view goes to Terminal and back: the transcript is the window's, drawn again at once.
    rig.show(state("cli"));
    assert_eq!(rig.count("copy-message"), 0, "the terminal is shown");
    rig.show(state("ui"));
    let names = |rig: &mut Rig| rig.draw().into_iter().map(|r| r.name.to_string()).filter(|n| n.starts_with('~')).collect::<Vec<_>>();
    println!("remount: {:?}", names(&mut rig));
    rig.cx.advance_clock(std::time::Duration::from_secs(2));
    println!("remount later: {:?}", names(&mut rig));
    assert_eq!(
        rig.count("copy-message"),
        2,
        "the same transcript, with no wait for the core"
    );
    // A streamed line moves only the answer.
    rig.feed(transcript(" And a README."));
    assert_eq!(rig.error(), None);
    println!("chat window: ok");
    let _ = std::fs::remove_dir_all(&scratch);
}
