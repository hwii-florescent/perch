// The web app's stock browser toolbar, unchanged (`browser-toolbar/` is the app's own export of
// `packages/web/src/stock-ui/browser-toolbar`), on the native React runtime: the window draws one copy over each
// browser page on screen (`browser-toolbar#<page key>`). The page, its address, the dropdown's rows and the keys that
// walk them are the window's (as the web's `WorkspaceBrowser`): `perch.props()` holds `key`, `native`, `started`,
// `icon`, the address `value`, its `rows`, the `picked` row, `design` (Design mode, where offered), and a failed load
// (`failure`), Find (`find`), the page's `zoom`, its `viewport` (null while its row is closed), its `profile` (null where the
// core keeps no profiles) and the workspace's `downloads`;
// every action is a window command (`browser.*`,
// with the page's `key`). The field keeps what is typed while it has the keyboard, so typing never waits for the
// window; the window's value comes back when the page moves on its own.
//
// The runtime files beside this one are `mods/react-runtime/`, which the mod host writes into this folder;
// `browser-toolbar/` is written by `mods-runtime/react/build.mjs`. To change it, copy this folder from
// `<native-mods>/.stock/browser-toolbar/` to `<native-mods>/browser-toolbar/` and edit the plain JS there; it reloads
// on save.
import { screen } from "./screen.js";
import { React } from "./runtime.mjs";
import { runningHost } from "./host.js";
import BrowserToolbar from "./browser-toolbar/main.js";

const { createElement, useEffect, useRef, useState } = React;

/** The box the toolbar fills, as the web lays it over the page. */
const BAR = { display: "flex", flexDirection: "column", width: "100%", height: "100%", overflow: "hidden", position: "relative" };

/** Keys the window's address bar answers (the web's `onKeyDown`); any other key types. */
const BAR_KEYS = new Set(["ArrowDown", "ArrowUp", "Escape", "Enter"]);

function Toolbar({ pageKey, native, started, icon, value, rows, picked, design, failure, find, zoom, downloads, viewport, profile }) {
  const run = (command, args = {}) => runningHost().command(command, { key: pageKey, ...args });
  const [draft, setDraft] = useState(value);
  // What is typed in Find stays here, as the address does: typing never waits for the window.
  const [query, setQuery] = useState("");
  const finding = find !== null;
  useEffect(() => {
    if (!finding) setQuery("");
  }, [finding]);
  const editing = useRef(false);
  // The page moved on its own (a link, a redirect, Back): the bar follows unless someone is typing in it.
  useEffect(() => {
    if (!editing.current) setDraft(value);
  }, [value]);
  const address = {
    ref: () => {},
    value: draft,
    rows,
    picked,
    onChange: (next) => {
      setDraft(next);
      run("browser.addressChange", { value: next });
    },
    onFocus: (e) => {
      editing.current = true;
      e?.currentTarget?.select?.();
      run("browser.addressFocus");
    },
    onMouseUp: () => {},
    onBlur: () => {
      editing.current = false;
      run("browser.addressBlur");
    },
    onKeyDown: (e) => {
      if (e?.nativeEvent?.isComposing || !BAR_KEYS.has(e?.key)) return;
      e.preventDefault?.();
      if (e.key === "Escape" && rows.length === 0) setDraft(value);
      if (e.key === "Enter") {
        editing.current = false;
        e.currentTarget?.blur?.();
      }
      run("browser.addressKey", { name: e.key });
    },
  };
  return createElement(BrowserToolbar, {
    native,
    started,
    icon,
    address,
    onChoose: (row) => run("browser.choose", { url: row.url }),
    onRemove: (row) => run("browser.forget", { url: row.url }),
    onBack: () => run("browser.back"),
    onForward: () => run("browser.forward"),
    onReload: () => run("browser.reload"),
    onOpenExternal: () => run("browser.openExternal"),
    design: design ? { on: design.on, onToggle: () => run("browser.design") } : undefined,
    failure: failure ? { ...failure, onRetry: () => run("browser.retry") } : null,
    find: finding
      ? {
          query,
          found: query === find.query ? find.found : null,
          asked: find.asked,
          onChange: (next) => {
            setQuery(next);
            run("browser.find", { query: next });
          },
          onNext: () => run("browser.find", { query }),
          onPrevious: () => run("browser.find", { query, backwards: true }),
          onClose: () => run("browser.findClose"),
        }
      : null,
    zoom: { level: zoom, onReset: () => run("browser.zoom", { step: "reset" }) },
    profile: profile
      ? {
          ...profile,
          onToggle: () => run("browser.profileToggle"),
          onPick: (id) => run("browser.profile", { profile: id }),
          onClear: () => run("browser.profileClear"),
        }
      : undefined,
    viewport: {
      ...(viewport ?? { width: null, height: null, appearance: "system", scale: 1 }),
      open: viewport !== null,
      onToggle: () => run("browser.viewportToggle"),
      onSet: (next) => run("browser.viewport", next),
    },
    downloads: {
      items: downloads,
      onCancel: (id) => run("browser.download.cancel", { id }),
      onReveal: (id) => run("browser.download.reveal", { id }),
      onClear: () => run("browser.downloads.clear"),
    },
  });
}

const STATES = new Set(["active", "done", "failed", "cancelled"]);
const number = (value, otherwise) => (Number.isFinite(value) ? value : otherwise);

function props(raw) {
  const rows = Array.isArray(raw.rows)
    ? raw.rows.filter((row) => row && typeof row.url === "string" && typeof row.title === "string" && typeof row.kind === "string")
    : [];
  return {
    pageKey: String(raw.key ?? ""),
    native: raw.native !== false,
    started: raw.started === true,
    icon: typeof raw.icon === "string" && raw.icon ? raw.icon : undefined,
    value: typeof raw.value === "string" ? raw.value : "",
    rows,
    picked: Number.isInteger(raw.picked) ? raw.picked : -1,
    design: raw.design && typeof raw.design === "object" ? { on: raw.design.on === true } : null,
    failure:
      raw.failure && typeof raw.failure.reason === "string"
        ? { url: String(raw.failure.url ?? ""), reason: raw.failure.reason }
        : null,
    find:
      raw.find && typeof raw.find === "object"
        ? {
            query: String(raw.find.query ?? ""),
            found: typeof raw.find.found === "boolean" ? raw.find.found : null,
            asked: Number.isInteger(raw.find.asked) ? raw.find.asked : 0,
          }
        : null,
    zoom: number(raw.zoom, 1),
    profile:
      raw.profile && typeof raw.profile === "object" && Array.isArray(raw.profile.options)
        ? {
            current: String(raw.profile.current ?? ""),
            open: raw.profile.open === true,
            options: raw.profile.options
              .filter((o) => o && typeof o.id === "string" && typeof o.name === "string")
              .map((o) => ({ id: o.id, name: o.name })),
            locked: raw.profile.locked === true,
            named: raw.profile.named === true,
            canClear: raw.profile.canClear !== false,
          }
        : null,
    viewport:
      raw.viewport && typeof raw.viewport === "object"
        ? {
            width: Number.isInteger(raw.viewport.width) ? raw.viewport.width : null,
            height: Number.isInteger(raw.viewport.height) ? raw.viewport.height : null,
            appearance: ["light", "dark"].includes(raw.viewport.appearance) ? raw.viewport.appearance : "system",
            scale: number(raw.viewport.scale, 1),
          }
        : null,
    downloads: Array.isArray(raw.downloads)
      ? raw.downloads
          .filter((d) => d && Number.isInteger(d.id) && typeof d.name === "string" && STATES.has(d.state))
          .map((d) => ({
            id: d.id,
            name: d.name,
            received: number(d.received, 0),
            total: number(d.total, -1),
            state: d.state,
            reason: String(d.reason ?? ""),
            quarantined: d.quarantined === true,
          }))
      : [],
  };
}

export default screen("browser-toolbar", Toolbar, { container: BAR, props, keyboard: "in-flow" });
