// The web app's stock suggested-task cards, unchanged (`terminal-suggestions/` is the app's own export of
// `packages/web/src/stock-ui/terminal-suggestions`), on the native React runtime: the window draws this mod over the top
// of a lead's terminal while a task a `perch suggest` left waits on the person, one copy per pane
// (`terminal-suggestions#<tab id>`). The props are the window's (`perch.props()`: `id`, the tab, `cards`, as the core
// sent them, and `canAct`, whether this window holds the terminal's input). A click is the window's
// (`perch.suggestionAct`): the core takes it on the terminal's own connection, as it takes typing, and answers in its own
// words; a started task's Open goes to its sub-session's tab.
//
// The runtime files beside this one are `mods/react-runtime/`, which the mod host writes into this folder;
// `terminal-suggestions/` is written by `mods-runtime/react/build.mjs`. To change it, copy this folder from
// `<native-mods>/.stock/terminal-suggestions/` to `<native-mods>/terminal-suggestions/` and edit the plain JS there; it
// reloads on save.
import * as perch from "perch";
import { screen } from "./screen.js";
import { React } from "./runtime.mjs";
import Bar from "./terminal-suggestions/main.js";

const { createElement } = React;

/** The pane's box: the screen is the pane, its terminal drawn beneath by the window; the cards sit at the top. */
const PANE = { display: "flex", flexDirection: "column", width: "100%", height: "100%" };

const refused = (error) => ({ outcome: "refused", reason: String(error?.message ?? error) });

function Suggestions({ id, cards, canAct }) {
  return [
    createElement(Bar, {
      key: "bar",
      cards,
      canAct,
      onAct: (cardId, click) => perch.suggestionAct(id, cardId, click).catch(refused),
      onOpen: (sessionId) => { perch.contextOpenAgent(sessionId); },
    }),
    // What is below the cards is the terminal's.
    createElement("div", { key: "surface", className: "min-h-0 flex-1" }),
  ];
}

function props(raw) {
  return { id: String(raw.id ?? ""), cards: Array.isArray(raw.cards) ? raw.cards : [], canAct: raw.canAct === true };
}

/** Names of its elements for the window's tests (the parity table has none for this screen). */
const NAMES = [
  { name: "terminal-suggestions-bar", selector: '[data-testid="terminal-suggestions"]' },
  { name: "terminal-suggestions-start", selector: '[data-testid="native-cli-suggestion-start"]' },
  { name: "terminal-suggestions-start-all", selector: '[data-testid="native-cli-suggestion-start-all"]' },
  { name: "terminal-suggestions-dismiss", selector: '[data-testid="native-cli-suggestion-dismiss"]' },
  { name: "terminal-suggestions-options", selector: '[data-testid="native-cli-suggestion-options-toggle"]' },
  { name: "terminal-suggestions-agent", selector: '[data-testid="native-cli-suggestion-agent"]' },
  { name: "terminal-suggestions-effort", selector: '[data-testid="native-cli-suggestion-effort"]' },
  { name: "terminal-suggestions-start-options", selector: '[data-testid="native-cli-suggestion-start-options"]' },
  { name: "terminal-suggestions-note", selector: '[data-testid="native-cli-suggestion-note"]' },
];

export default screen("terminal-suggestions", Suggestions, { container: PANE, props, names: NAMES });
