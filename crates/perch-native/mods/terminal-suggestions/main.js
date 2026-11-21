// The web app's stock suggested-tasks chip, unchanged (`terminal-suggestions/` is the app's own export of
// `packages/web/src/stock-ui/terminal-suggestions`), on the native React runtime: the window draws this mod as one
// compact line under a lead's terminal, at the bottom of its pane, while a task a `perch suggest` left waits on the
// person (`terminal-suggestions#<tab id>`, one copy per pane), and reserves that one row of height so the terminal is
// never covered. The props are the window's (`perch.props()`: `id`, the tab, and `count`, the tasks waiting). The chip
// opens the decisions dialog through `perch.suggestionsOpen`; the dialog is the `terminal-decisions` screen.
//
// The runtime files beside this one are `mods/react-runtime/`, which the mod host writes into this folder;
// `terminal-suggestions/` is written by `mods-runtime/react/build.mjs`. To change it, copy this folder from
// `<native-mods>/.stock/terminal-suggestions/` to `<native-mods>/terminal-suggestions/` and edit the plain JS there; it
// reloads on save.
import * as perch from "perch";
import { screen } from "./screen.js";
import Chip from "./terminal-suggestions/main.js";
import { React } from "./runtime.mjs";

const { createElement } = React;

/** The strip's box: the window reserves its height under the terminal, and the screen fills it. */
const STRIP = { display: "flex", width: "100%", height: "100%" };

function Suggestions({ id, count }) {
  return createElement(Chip, { count, onOpen: () => perch.suggestionsOpen(id) });
}

function props(raw) {
  return { id: String(raw.id ?? ""), count: Number.isFinite(raw.count) ? raw.count : 0 };
}

/** Names of its elements for the window's tests (the parity table has none for this screen). */
const NAMES = [
  { name: "terminal-suggestions-bar", selector: '[data-testid="terminal-suggestions"]' },
  { name: "terminal-suggestions-chip", selector: '[data-testid="terminal-suggestions-chip"]' },
];

export default screen("terminal-suggestions", Suggestions, { container: STRIP, props, names: NAMES });
