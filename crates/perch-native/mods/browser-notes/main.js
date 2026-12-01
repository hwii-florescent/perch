// The web app's stock notes tray, unchanged (`browser-notes/` is the app's own export of
// `packages/web/src/stock-ui/browser-notes`), on the native React runtime: the window draws one copy beside each page in
// Design mode (`browser-notes#<page key>`). The notes, the pick and the pictures are the window's (docs/CONTEXT-BRIDGE.md,
// "Browser notes"): `perch.props()` holds `key`, `notes`, `picking`, `picked`, `pictures` (files) and `error`, and every
// action is a window command (`browser.notes.*`, with the page's `key`). Send opens Ask agent; nothing reaches an agent
// before that dialog's Send.
//
// The runtime files beside this one are `mods/react-runtime/`, which the mod host writes into this folder;
// `browser-notes/` is written by `mods-runtime/react/build.mjs`. To change it, copy this folder from
// `<native-mods>/.stock/browser-notes/` to `<native-mods>/browser-notes/` and edit the plain JS there; it reloads on save.
import { screen } from "./screen.js";
import { runningHost } from "./host.js";
import BrowserNotes from "./browser-notes/main.js";

/** The tray's box beside the page. */
const TRAY = { display: "flex", flexDirection: "column", width: "100%", height: "100%", overflow: "hidden" };

// One set of actions per page, so the tray's effects do not run again on every update.
const made = new Map();

function actionsFor(key) {
  if (made.has(key)) return made.get(key);
  const run = (command, args = {}) => runningHost().command(command, { key, ...args });
  const actions = {
    loadPictures: (id) => run("browser.notes.pictures", { id }),
    save: ({ id, comment, intent, strokes }) => run("browser.notes.save", { id, comment, intent, strokes }),
    delete: (ids) => run("browser.notes.delete", { ids }),
    share: (ids, shared) => run("browser.notes.share", { ids, shared }),
    send: (ids) => run("browser.notes.send", { ids }),
    pick: (on) => run("browser.notes.pick", on === false ? { on: false } : {}),
    close: () => run("browser.notes.close"),
  };
  made.set(key, actions);
  return actions;
}

function props(raw) {
  const key = String(raw.key ?? "");
  return {
    notes: Array.isArray(raw.notes) ? raw.notes : [],
    picking: raw.picking === true,
    picked: typeof raw.picked === "string" ? raw.picked : null,
    pictures: raw.pictures && typeof raw.pictures === "object" ? raw.pictures : {},
    error: typeof raw.error === "string" ? raw.error : "",
    actions: actionsFor(key),
  };
}

/** Names of its elements for the window's tests. */
const NAMES = [
  { name: "browser-notes-note", selector: 'textarea[aria-label="Note"]' },
];

export default screen("browser-notes", BrowserNotes, { container: TRAY, props, keyboard: "in-flow", names: NAMES });
