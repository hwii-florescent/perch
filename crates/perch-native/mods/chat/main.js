// The web app's stock chat, unchanged (`chat/` is the app's own export of `packages/web/src/stock-ui/chat`), on the native
// React runtime: the window draws this mod in an agent tab instead of its terminal when the computer's view is Chat
// (`settings.chatMode`, as the web's `AgentPane`), with `{ sessionId, providerId, terminalProviderId }`. Its state and
// actions are the web's own `useNativeChat`, whose socket, store and terminal are the window's (`mods-runtime/react/chat/`):
// the transcript stays in Rust and arrives by changed entry, and the chat types under the tab's own terminal's input
// lease, so switching between Chat and Terminal opens, releases and loses nothing.
//
// The runtime files beside this one are `mods/react-runtime/`, which the mod host writes into this folder; `chat/` is
// written by `mods-runtime/react/build.mjs`. To change it, copy this folder from `<native-mods>/.stock/chat/` to
// `<native-mods>/chat/` and edit the plain JS there; it reloads on save.
import { screen } from "./screen.js";
import Chat from "./chat/main.js";

/** The pane's box: the chat is a column that fills it. */
const PANE = { display: "flex", flexDirection: "column", width: "100%", height: "100%", overflow: "hidden", position: "relative" };

function props(raw) {
  const out = { sessionId: String(raw.sessionId ?? ""), providerId: String(raw.providerId ?? "") };
  if (raw.terminalProviderId) out.terminalProviderId = String(raw.terminalProviderId);
  return out;
}

export default screen("chat", Chat, { container: PANE, keyboard: "in-flow", props });
