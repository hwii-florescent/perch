// The web app's stock suggested-task cards, unchanged (`terminal-suggestions/` is the app's own export of
// `packages/web/src/stock-ui/terminal-suggestions`), on the native React runtime: the window draws this mod in a bar under
// a lead's terminal while a task a `perch suggest` left waits on the person, one copy per pane
// (`terminal-suggestions#<tab id>`), and reserves the bar's height so the terminal is never covered. The props are the
// window's (`perch.props()`: `id`, the tab, `cards`, as the core sent them, `canAct`, whether this window holds the
// terminal's input, `options`, the task whose Options are open, and the bar's `line`, `visible` rows and `panel`
// heights). A click is the window's (`perch.suggestionAct`): the core takes it on the terminal's own connection, as it
// takes typing, and answers in its own words; Options open and close through `perch.suggestionOptions`, which the
// window keeps because it sizes the bar.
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

/** The bar's box: the window reserves its height under the terminal, and the screen fills it. */
const BAR = { display: "flex", width: "100%", height: "100%" };

const refused = (error) => ({ outcome: "refused", reason: String(error?.message ?? error) });

function Suggestions({ id, onAct, onOptions, ...rest }) {
  return createElement(Bar, {
    ...rest,
    onAct: (cardId, click) => perch.suggestionAct(id, cardId, click).catch(refused),
    onOptions: (item) => perch.suggestionOptions(id, item),
  });
}

function props(raw) {
  const number = (value, fallback) => (Number.isFinite(value) ? value : fallback);
  return {
    id: String(raw.id ?? ""),
    cards: Array.isArray(raw.cards) ? raw.cards : [],
    canAct: raw.canAct === true,
    options: typeof raw.options === "string" ? raw.options : null,
    line: number(raw.line, 32),
    visible: number(raw.visible, 1),
    panel: number(raw.panel, 76),
  };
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

export default screen("terminal-suggestions", Suggestions, { container: BAR, props, names: NAMES });
