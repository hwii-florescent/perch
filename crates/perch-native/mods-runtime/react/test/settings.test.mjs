//! The Settings pages' props: what the native client copies from the app (`settings-props.js`) must stay the app's, and
//! the Keyboard page's pages must hold every row the keymap gave and no more than the engine draws in a frame.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { stubHostModules, loadSidebar, repo } from "./support.mjs";

stubHostModules();

const web = (file) => fs.readFileSync(path.join(repo, "packages/web/src", file), "utf8");

test("the search engines, chat text sizes and scrollback range are the app's", async () => {
  await loadSidebar();
  const props = await import(path.join(repo, "crates/perch-native/mods/react-runtime/settings-props.js"));
  const engines = [...web("links.ts").matchAll(/\{ id: "(\w+)", label: "([^"]+)", url:/g)].map(([, id, label]) => ({ id, label }));
  assert.deepEqual(props.SEARCH_ENGINES, engines);
  const sizes = [...web("chatFont.ts").matchAll(/\{ value: "([\d.]+)", label: "([^"]+)" \}/g)].map(([, value, label]) => ({ value, label }));
  assert.deepEqual(props.CHAT_FONT_SIZES, sizes);
  const xterm = web("xtermSetup.ts");
  assert.deepEqual(props.SCROLLBACK, { min: +/MIN_SCROLLBACK = (\d+)/.exec(xterm)[1], max: +/MAX_SCROLLBACK = (\d+)/.exec(xterm)[1] });
});

test("the Keyboard page is cut into pages that keep every row and stay small enough to draw", async () => {
  await loadSidebar();
  const { keyboardPages, KEYBOARD_PAGE_ROWS } = await import(path.join(repo, "crates/perch-native/mods/react-runtime/settings-props.js"));
  const rows = (n, id) => Array.from({ length: n }, (_, i) => ({ id: `${id}.${i}`, description: `Row ${i}`, keys: "", edited: false }));
  const groups = [{ id: "a", title: "A", rows: rows(3, "a") }, { id: "b", title: "B", rows: rows(2 * KEYBOARD_PAGE_ROWS + 1, "b") }, { id: "c", title: "C", rows: [] }];
  const pages = keyboardPages(groups);
  assert.deepEqual(pages.map((p) => p.title), ["A", "B (1/3)", "B (2/3)", "B (3/3)", "C"]);
  assert.equal(new Set(pages.map((p) => p.id)).size, pages.length, "a button each");
  assert.ok(pages.every((p) => p.groups.length === 1 && p.groups[0].rows.length <= KEYBOARD_PAGE_ROWS));
  assert.deepEqual(pages.flatMap((p) => p.groups[0].rows.map((r) => r.id)), groups.flatMap((g) => g.rows.map((r) => r.id)), "in order, none lost");
});


test("Settings > Bots asks for the list again when the core says a bot changed, and only then", async () => {
  const { runtime } = await loadSidebar();
  const { useBotsProps } = await import(path.join(repo, "crates/perch-native/mods/react-runtime/settings-props.js"));
  const { createElement: h } = await import("react");
  const listeners = new Set();
  let broadcasts = { seq: 0, messages: [] };
  const asked = [];
  let seen = null;
  const status = { connected: true }, choices = { choices: [], loading: false };
  const navigation = { projects: [{ id: "repo", name: "Repo", path: "/code/repo" }, { id: "plain", name: "Plain", path: "/code/plain" }], sessions: [] };
  const perch = {
    isMac: true, render() {}, error: (e) => { throw e; },
    subscribe: (l) => { listeners.add(l); return () => listeners.delete(l); },
    statusLine: () => status,
    coreCan: () => true,
    navigation: () => navigation,
    hosts: () => [],
    agentChoices: () => choices,
    // The page also asks for the agents' models once; only its `bots.*` asks are counted.
    ask: async (kind) => { if (kind.startsWith("bots.")) asked.push(kind); return { bots: [{ id: "b1", sourceProblems: asked.length > 1 ? {} : { telegram: "refused" } }], jobProjects: ["repo"] }; },
    chatBroadcasts: () => broadcasts,
  };
  const tell = (message) => {
    broadcasts = { seq: broadcasts.seq + 1, messages: [message] };
    for (const listener of [...listeners]) listener();
  };
  // Outside a window the page's host is the runtime's base one (`host.js` `runningHost`): the double stands in it.
  const base = globalThis.perch;
  const own = Object.keys(perch).filter((key) => !(key in base));
  Object.assign(base, perch);
  const Page = () => { seen = useBotsProps(); return null; };
  const handle = runtime.mount(perch, () => h(Page), { container: { width: 400, height: 400 } });
  // `host.js` puts the window's clock in `setTimeout`'s place; the test waits on node's own.
  const settle = () => wait(30);
  try {
    await settle();
    assert.deepEqual(asked, ["bots.list"]);
    assert.deepEqual(seen.bots[0].sourceProblems, { telegram: "refused" });
    assert.deepEqual(seen.projects, [{ id: "repo", name: "Repo" }], "only the Projects the core says a job can run in");
    tell({ type: "inbound.changed", sessionId: "s1" });
    await settle();
    assert.deepEqual(asked, ["bots.list"], "another broadcast asks nothing");
    tell({ type: "bots.changed" });
    await settle();
    assert.deepEqual(asked, ["bots.list", "bots.list"]);
    assert.deepEqual(seen.bots[0].sourceProblems, {}, "a cleared problem goes");
  } finally {
    handle.unmount?.();
    for (const key of own) delete base[key];
  }
});

test("Settings > General lists the Projects the window allows local pages, and asks the window to end one", async () => {
  const { runtime } = await loadSidebar();
  const { useGeneralProps } = await import(path.join(repo, "crates/perch-native/mods/react-runtime/settings-props.js"));
  const { createElement: h } = await import("react");
  const ran = [], projects = [{ id: "p1", name: "Shop" }], choices = { choices: [], loading: false }, settings = {};
  let seen = null;
  const perch = {
    isMac: true, render() {}, error: (e) => { throw e; }, subscribe: () => () => {}, coreCan: () => false,
    settings: () => settings, agentChoices: () => choices, localAccess: () => projects, storage: { getItem: () => null, setItem() {} },
    command: (name, args) => { ran.push([name, args]); },
  };
  const base = globalThis.perch;
  const before = { ...base };
  Object.assign(base, perch);
  const Page = () => { seen = useGeneralProps(); return null; };
  const handle = runtime.mount(perch, () => h(Page), { container: { width: 400, height: 400 } });
  try {
    await wait(30);
    assert.deepEqual(seen.localAccess, projects);
    seen.actions.endLocalAccess("p1");
    assert.deepEqual(ran, [["browser.endLocalAccess", { id: "p1" }]]);
  } finally {
    handle.unmount?.();
    for (const key of Object.keys(perch)) if (key in before) base[key] = before[key]; else delete base[key];
  }
});
