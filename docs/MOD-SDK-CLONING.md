# `@perch/sdk`: cloning a stock screen, and notes for Perch contributors

Part of [MOD-SDK](MOD-SDK.md), which holds the package API. This file covers making your own copy of a stock screen and
using it in Perch's place, using Perch's window as a layout, what happens when a copy cannot run, and, for people working on
Perch itself, how the stock screens are sourced and how the SDK grows.

## Cloning a stock screen

```sh
perch mod guide                                     # this loop, step by step
perch mod examples                                  # lists stock:<id> screens too
perch mod clone stock:keybind-help --as my-keys     # copy into mods/my-keys
```

The copy holds the whole package, ready to edit. Its id must be a plain id
(letters, digits, `-`, `_`). It can never be a `stock:` id, so a copy is never
mistaken for stock. Show it with a layout block (`mod:my-keys`), or in the stock
screen's place (below), and check it after each edit with `perch mod check
my-keys` and `perch mod dom my-keys`.

### Using your copy in Perch's place

```sh
perch mod use stock:tabs my-tabs      # Perch shows my-tabs wherever it shows its tabs
perch mod use stock:tabs stock        # Perch's own again
```

The choice is the core's (`use` in `layout-state.json`, beside the chosen
layout), so every window of this computer follows it, in the stock window and in
every layout's `sidebar`/`tabs`/`status` block, every pane header and Perch's own
openers. A layout block `mod:stock:<id>` always shows the stock screen itself.
Only a stock screen of this build can be replaced, and only by a package of
yours that loads. One that is off or broken is not shown; the stock screen is.
With mods off, stock shows and the choice waits until mods are on. A phone
follows it only for its own screens, and only once turned on there (see "On a
paired phone"); Settings > Mods says on each device where a choice applies.

Stock screens now: `keybind-help`, `status`, `tabs`, `pane-header`,
`sidebar`, `review`, `files`, `chat`, `browser`, `confirm`, `toast`, `dialog`,
`select`, `tab-menu`, `pane-menu`, `file-menu`, `new-session`, `launcher`,
`navigator`, `folder-browser`, `worktree`, `instructions`, `memory`,
`close-guard`, `tab-drag`, `onboarding`, `context-bridge`, the Settings
pages (`settings-general` … `settings-permissions`, above), `start`,
`editor-menu`, `terminal-search`, `slash-popover`, `session-split`,
`phone-size`, `terminal-toolbar`, `agent-control`, `dock-tab`, `dock-actions`,
`browser-toolbar`, `browser-notes`, and the phone's `mobile-header`, `mobile-switcher`,
`mobile-panes`, `mobile-files` and `mobile-keys`. What Perch keeps for itself,
and why, is listed in docs/DECISIONS.md (2026-11-09, "Terminal and dock chrome,
the browser toolbar and the phone's screens"). The dialogs and
menus (from `confirm` on) are compiled into the page from the same source as
their packages, so a dialog never waits for a load; a copy chosen in their place
runs from its own files. Settings > Mods > Screens chooses a copy for each
screen, or makes one ("Make my copy"), on the computer and on a paired phone. On
a phone the sidebar's body in the switcher, the chat, the files parts and the
Git pane are Perch's own, built into the app, so a clone of those changes the
computer only. A review clone shows in the Files/Git
drawer, a review tab and a docked review panel. A
screen that draws into a portal, as the keybind help does, shows under `perch mod
dom app` instead.

Stock screens come from the web app Perch serves on this computer. A headless
core, or a remote host, has none to list or clone.

With mods off (`PERCH_MODS=off`, the Settings switch or ctrl+alt+shift+Escape),
stock screens still run, because they are Perch as shipped. Clones and every
other mod do not. Settings > Mods says so when the core was started with
`PERCH_MODS=off`. A page on an older core (without mods) says in Settings > Mods
that the computer's Perch is older, and shows Perch's own screens.

### Perch's window as a layout

Perch's own window is the layout `stock:main`: a column of the window row (the
parts `window:sidebar`, `window:main` and `window:drawer`) over the `status`
bar. Settings > Mods > Window layout > Make my copy (or `perch mod clone
stock:main --as my-window`) writes it to `layouts/my-window.json`, records
`clonedFrom`, and uses it. Edit the file and the window follows at once: move
the parts, wrap them in other rows and columns, add blocks beside them. The
drawer's tab and the sidebar's and drawer's widths stay the window's own, wherever
the parts are.

- `perch mod layout stock:main` (or `stock`) is Perch as shipped, drawn by a
  recovery shell from the same parts, so a broken copy never leaves you without
  a window: a copy that stops parsing is shown in Settings with its error, and
  Perch as shipped is drawn meanwhile.
- The older block names (`sidebar`, `tabs`, `canvas`, `files`, `git`, `status`)
  still work in every layout. A layout's clicks (hidden nodes, sizes, stack
  picks) are kept per layout content, as before.
- Switching layouts keeps every open file's unsaved draft: drafts are Perch's,
  not the layout's.

### When a copy cannot run

- A copy chosen in Perch's place that fails to load or throws while drawing
  gives way to Perch's own screen with a notice naming it and the error. Its
  folder and the choice stay; the next edit (a new revision) is tried again.
- A copy that stops the page while it starts (an endless loop, a crash) is
  turned off the next time the page loads: Perch marks each of your packages in
  this device's storage before starting it and clears the mark once it has drawn.
  A mark left over means that page never got that far, so that package is turned
  off (as Settings > Mods > Turn off), Perch's own screen shows, and a
  notification says which one. `perch mod enable <id>` or Turn on tries again.
  Stock screens are never marked or turned off. A page left normally while a
  copy was still starting (a reload mid-load) clears its marks first, so that
  copy is not turned off.
- ctrl+alt+shift+Escape (or `PERCH_MODS=off`) turns every mod off; stock still
  runs.

## For Perch contributors

### Stock screen sources

- A stock screen is a folder `packages/web/src/stock-ui/<id>/` with:
  - a `mod.json` (`name`, `description`, `version`, `api`, optional `entry`,
    default `main.tsx`);
  - its TSX, whose default export is the component.
- It may import only the modules in the table above. The exporter
  (`packages/web/scripts/export-stock-ui.mjs`) stops the build and names the file
  and the reason if a screen:
  - imports anything outside its folder (a store, the socket, the bootstrap,
    `components/ui/*`);
  - imports another npm package (including a second React);
  - uses a Vite-only form (`import.meta.glob`, `import.meta.env`, `?url`/`?raw`
    imports, CSS modules);
  - uses `require` or a computed `import()`.
- CSS and assets go into the package:
  - `import "./look.css"` copies the stylesheet, plus every file its `url(...)`s
    name, which must be in the screen's folder;
  - `import logo from "./art/logo.svg"` copies the file and becomes `const logo
    = assetUrl("art/logo.svg")`;
  - any other form of either import is refused.
- The exporter runs inside `npm run build` (the `perch-stock-ui` plugin in
  `packages/web/vite.config.ts`), so its files are part of the web build and
  the service worker precaches them with the shell: a cached shell runs the
  stock screens of its own build, and a newer build replaces both together. A
  person's packages are never precached (`mods/package` is served `no-store`).
  Its output is `dist/stock-ui/<id>/` and `dist/stock-ui/catalog.json` (`{id,
  name, version, api, entry, files, revision}`).
- Two checks cover it:
  - `node --test packages/web/scripts/export-stock-ui.test.mjs` covers the
    exporter;
  - `node packages/web/scripts/export-stock-ui.mjs --check` fails if `dist/`
    differs from the sources.
- The same sources always export the same bytes. Comments and `//!` headers are
  kept. The revision equals the core's package digest, and both test suites pin
  the same value.
- A screen compiled into the page (the dialogs and menus) is part of an import
  cycle: its source imports `@perch/sdk`, and `sdk.ts` imports the screens'
  host routes. So a stock source never calls an SDK function at module top
  level (`const ACTION = button(...)`); it calls it while rendering, or wraps it
  in a function (`const action = () => button(...)`). A top-level call is
  `undefined` or a TDZ error while the cycle loads.
- Perch renders a stock screen with `StockView` (`components/mod-root.tsx`),
  mounted only while the screen is shown. Its files are fetched from the page's
  own origin, never through the core or the relay tunnel. On a paired phone they
  come from the relay Worker, which serves the same build.

### Growing the SDK

Move a screen only when everything it needs is in the SDK. When it needs more:

1. Add the smallest export that wraps an existing service, store selector or
   `components/ui` primitive. The SDK owns no state and no second
   implementation.
2. Declare it in `perch-sdk.d.ts`, document it here, update the export list in
   `sdk.test.ts` and bump `SDK_VERSION` (minor for an addition).
3. Export only what a migrated screen uses. Do not add an export because a
   screen might need it later.
