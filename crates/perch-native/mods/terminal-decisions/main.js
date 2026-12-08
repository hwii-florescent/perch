// The web app's stock decisions dialog, unchanged (`terminal-decisions/` is the app's own export of
// `packages/web/src/stock-ui/terminal-decisions`), on the native React runtime: the window opens this mod as its
// `terminal-decisions` screen over the whole window when the Pending decisions chip under a lead's terminal is pressed.
// Its props are the window's (`perch.props()`: `id`, the lead's tab, `cards`, as the core sent them, `canAct`, whether
// this window holds the terminal's input, and for a bot's session `inbound`, what it holds for the person). A click is
// the window's (`perch.suggestionAct`, `perch.inboundAct`): the core takes it on the terminal's own connection, as it
// takes typing (a stopped bot's, on the window's), and answers in its own words. Escape and a press outside close
// it, and the keyboard goes back to the terminal; it closes itself when nothing waits.
//
// The runtime files beside this one are `mods/react-runtime/`, which the mod host writes into this folder;
// `terminal-decisions/` is written by `mods-runtime/react/build.mjs`. To change it, copy this folder from
// `<native-mods>/.stock/terminal-decisions/` to `<native-mods>/terminal-decisions/` and edit the plain JS there; it
// reloads on save.
import * as perch from "perch";
import { closeWith, screen } from "./screen.js";
import Decisions from "./terminal-decisions/main.js";
import { React } from "./runtime.mjs";

const { createElement } = React;

/** The web portals the dialog into the page: the screen's own box is the whole window and draws nothing. */
const WINDOW = { width: "100%", height: "100%" };

const refused = (error) => ({ outcome: "refused", reason: String(error?.message ?? error) });
const close = () => closeWith(null);

function Screen({ id, inbound, ...rest }) {
  return createElement(Decisions, {
    ...rest, onClose: close, onAct: (cardId, click) => perch.suggestionAct(id, cardId, click).catch(refused),
    ...(inbound ? { inbound: { state: inbound, act: (click) => perch.inboundAct(id, click).catch(refused), onOpen: (session) => { close(); perch.contextOpenAgent(session); } } } : {}),
  });
}

function props(raw) {
  return { id: String(raw.id ?? ""), cards: Array.isArray(raw.cards) ? raw.cards : [], canAct: raw.canAct === true, inbound: raw.inbound ? { ...raw.inbound, held: raw.inbound.held ?? [] } : null };
}

const ROW = '[data-testid="native-cli-suggestion"]';

/** Names of its elements for the window's tests (the parity table has none for this screen). */
const NAMES = [
  { name: "terminal-decisions-dialog", selector: '[data-testid="terminal-decisions"]' },
  { name: "terminal-decisions-row", selector: ROW },
  { name: "terminal-decisions-open", selector: `${ROW} [data-testid="native-cli-suggestion-open"]` },
  { name: "terminal-decisions-approve", selector: `${ROW} [data-testid="native-cli-suggestion-approve"]` },
  { name: "terminal-decisions-cancel", selector: `${ROW} [data-testid="native-cli-suggestion-cancel"]` },
  { name: "terminal-decisions-approve-all", selector: '[data-testid="native-cli-suggestion-approve-all"]' },
  { name: "terminal-decisions-cancel-all", selector: '[data-testid="native-cli-suggestion-cancel-all"]' },
  { name: "terminal-decisions-task", selector: '[data-testid="native-cli-suggestion-task"]' },
  { name: "terminal-decisions-details-approve", selector: '[data-testid="native-cli-suggestion-details"] [data-testid="native-cli-suggestion-approve"]' },
  { name: "terminal-decisions-back", selector: '[data-testid="native-cli-suggestion-back"]' },
  { name: "terminal-decisions-lease", selector: '[data-testid="native-cli-suggestion-lease"]' },
  { name: "terminal-decisions-post", selector: '[data-testid="native-cli-outbox-post-button"]' },
  { name: "terminal-decisions-post-edit", selector: '[data-testid="native-cli-outbox-edit"]' },
  { name: "terminal-decisions-post-discard", selector: '[data-testid="native-cli-outbox-discard"]' },
  { name: "terminal-decisions-unsent-again", selector: '[data-testid="native-cli-unsent-again"]' },
  { name: "terminal-decisions-unsent-dismiss", selector: '[data-testid="native-cli-unsent-dismiss"]' },
  { name: "terminal-decisions-note", selector: '[data-testid="native-cli-suggestion-note"]' },
];

export default screen("terminal-decisions", Screen, { container: WINDOW, keyboard: true, props, names: NAMES });
