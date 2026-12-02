//! An agent session's chat (the stock `chat` screen, `useNativeChat`) over the same terminal its tab attaches: the
//! transcript snapshots the core sends on that connection go to the `perch` module's chat feed, the chat's
//! messages that need the agent's input lease go out on it (so typing in the chat and in the terminal is one lease),
//! and the rest on the window's own connection. Switching a tab between its terminal and its chat therefore never
//! attaches, releases or restarts anything.

use super::*;

impl Workspace {
    /// The terminal session `session_id`'s tab attached, if it has one now.
    fn chat_terminal(&self, session_id: &str) -> Option<Entity<TerminalView>> {
        self.panes.get(session_id).and_then(|p| p.view.clone())
    }

    /// Take the input of session `session_id`'s terminal, as its Take control does.
    pub(crate) fn chat_take_control(&mut self, session_id: &str, cx: &mut Context<Self>) {
        if let Some(view) = self.chat_terminal(session_id) {
            view.update(cx, |view, cx| view.perform(Action::TakeControl, cx));
        }
    }

    /// Send one of session `session_id`'s chat messages (`client::exchange_frame`): with `terminal`, on its
    /// terminal's connection; else on the window's. The answer is the core's whole reply, or why nothing was sent.
    pub(crate) fn chat_exchange(
        &mut self,
        session_id: &str,
        frame: Value,
        terminal: bool,
        cx: &mut Context<Self>,
    ) -> futures::channel::oneshot::Receiver<Result<Value, String>> {
        if !terminal {
            let (reply, answer) = futures::channel::oneshot::channel();
            self.sidebar
                .read(cx)
                .send(Command::Exchange { frame, reply });
            return answer;
        }
        match self
            .chat_terminal(session_id)
            .and_then(|view| view.read(cx).exchange(frame))
        {
            Some(answer) => answer,
            None => {
                let (reply, answer) = futures::channel::oneshot::channel();
                let _ = reply.send(Err(
                    "The CLI's terminal is not attached. Nothing was sent.".into()
                ));
                answer
            }
        }
    }

    /// Stage `path` with the core for session `session_id`'s next message (`client::Core::upload`, the web's
    /// `uploadAttachment`): the answer is `{ path, name }` of the copy the core made, or why there is none.
    pub(crate) fn chat_upload(
        &mut self,
        session_id: &str,
        path: std::path::PathBuf,
    ) -> futures::channel::oneshot::Receiver<Result<Value, String>> {
        let (reply, answer) = futures::channel::oneshot::channel();
        let Some(core) = self.core() else {
            let _ = reply.send(Err(
                "Perch cannot reach its core. Nothing was attached.".into()
            ));
            return answer;
        };
        let session_id = session_id.to_string();
        std::thread::spawn(move || {
            let staged = tokio::runtime::Builder::new_current_thread()
                .enable_all()
                .build()
                .map_err(|error| error.to_string())
                .and_then(|runtime| {
                    runtime
                        .block_on(core.upload(&session_id, None, &path))
                        .map_err(|error| format!("{error:#}"))
                });
            let _ = reply.send(staged.map(|staged| {
                let name = std::path::Path::new(&staged)
                    .file_name()
                    .map_or_else(String::new, |n| n.to_string_lossy().into_owned());
                json!({ "path": staged, "name": name })
            }));
        });
        answer
    }

    /// The picture the core staged at `path` (a sent message's attachment, `NativeUiAttachment::path`), fetched from
    /// the core's `upload` route into `previews` (the chat's own data folder, the only place outside its folder a
    /// screen's `<img>` reads): the answer is the file it was written to, or why there is none.
    pub(crate) fn chat_picture(
        &mut self,
        path: String,
        previews: std::path::PathBuf,
    ) -> futures::channel::oneshot::Receiver<Result<Value, String>> {
        let (reply, answer) = futures::channel::oneshot::channel();
        let Some(core) = self.core() else {
            let _ = reply.send(Err("Perch cannot reach its core.".into()));
            return answer;
        };
        std::thread::spawn(move || {
            let _ = reply.send(
                crate::mods::chat_files::saved_picture(&previews, &path, |max| {
                    core.fetch_picture(&path, max)
                })
                .map(|file| json!(file.to_string_lossy()))
                .map_err(|error| format!("{error:#}")),
            );
        });
        answer
    }

    /// The chat tab `id` shows instead of its terminal, as the web's `AgentPane` decides: the computer's view is Chat
    /// (`settings.chatMode`), its core can show an agent's conversation (`agent.ui.get`) and the agent in it has one
    /// (`native_ui::supported`, what the core's manifests say). The props of the `chat` screen; None for the terminal.
    pub(super) fn chat_props(&self, id: &str, cx: &App) -> Option<Value> {
        self.panes.get(id)?.view.as_ref()?;
        let model = self.sidebar.read(cx).model();
        let store = &model.store;
        if store.settings.as_ref()?.get("chatMode")?.as_str()? != "ui" {
            return None;
        }
        let session = store.sessions.iter().find(|s| s.id == id)?;
        let capabilities = if session.host_id == LOCAL {
            &store.local_capabilities
        } else {
            store.host_capabilities.get(&session.host_id)?
        };
        if !capabilities.iter().any(|c| c == "agent.ui.get") {
            return None;
        }
        let cli = session.cli_provider_id.clone()?;
        let chat = session
            .chat_provider_id
            .clone()
            .or_else(|| (cli != "terminal").then(|| cli.clone()))?;
        perch_core::native_ui::supported(&chat)
            .then(|| json!({ "sessionId": id, "providerId": chat, "terminalProviderId": cli }))
    }

    /// `inbound.changed`: what a session holds, or how it takes messages, moved; its chat asks again, and so does a
    /// bot's Pending decisions chip under its terminal.
    pub fn on_inbound_changed(&mut self, session_id: &str, cx: &mut Context<Self>) {
        self.chat_told(
            json!({"type": "inbound.changed", "sessionId": session_id}),
            cx,
        );
        self.bot_inbound_changed(session_id, cx);
    }

    /// `bots.changed`: a bot or its sources' problems moved; Settings > Bots hears it among the broadcasts its
    /// screen reads (`settings-props.js` `useBotsProps`) and asks again.
    pub fn on_bots_changed(&mut self, cx: &mut Context<Self>) {
        self.chat_told(json!({"type": "bots.changed"}), cx);
    }

    /// Tells every chat `message`, a broadcast of the core's that no request of theirs asked for: the chat's
    /// modules hear it as their socket's (`chat/ws.mjs`), so the Pending decisions chip follows the core.
    pub(super) fn chat_told(&mut self, message: Value, cx: &mut Context<Self>) {
        if let Some((_, perch)) = screens::mods(cx) {
            perch.chat_broadcast(message);
            perch.flush(cx);
        }
    }

    /// What tab `id`'s terminal says that its chat shows: a transcript, or who holds its input now.
    pub(super) fn chat_heard(&mut self, id: &str, event: &TerminalEvent, cx: &mut Context<Self>) {
        let Some((_, perch)) = screens::mods(cx) else {
            return;
        };
        match event {
            TerminalEvent::NativeUi {
                session_id,
                provider_id,
                snapshot,
            } => perch.set_chat(session_id, provider_id, (**snapshot).clone()),
            TerminalEvent::Lease | TerminalEvent::Status(_) => {
                let view = self
                    .chat_terminal(id)
                    .map_or(Value::Null, |view| view.read(cx).chat_view());
                perch.set_chat_view(id, view);
            }
            _ => return,
        }
        perch.flush(cx);
    }
}
