//! The stock chat on the native runtime: the web's own `useNativeChat` over the window's feed (`chat/`), with a host
//! double in the window's place. A transcript arrives as the feed gives it (a head and keyed, versioned entries), is
//! drawn, and an update reads only the entry that changed.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as path from "node:path";
import { pathToFileURL } from "node:url";
import { loadSidebar, stubHostModules, repo } from "./support.mjs";

stubHostModules();
const settle = () => new Promise((r) => setTimeout(r, 30));

/** The window's side: a feed of `snapshot` as `ChatFeed` splits it, and a record of what the chat read and sent. */
function host(snapshot) {
  const listeners = new Set();
  const feed = { revision: 0, head: null, lists: { messages: new Map(), blocks: new Map() } };
  let version = 0;
  const reads = [];
  const sent = [];
  const apply = (next) => {
    const { messages, transcript, ...head } = structuredClone(next);
    const { blocks, ...rest } = transcript;
    for (const [name, list] of [["messages", messages], ["blocks", blocks]]) {
      const old = feed.lists[name];
      const now = new Map();
      for (const entry of list) {
        const held = old.get(entry.id);
        now.set(entry.id, held && JSON.stringify(held[1]) === JSON.stringify(entry) ? held : [++version, entry]);
      }
      feed.lists[name] = now;
    }
    feed.head = { ...head, transcript: rest };
    feed.revision++;
    for (const listener of [...listeners]) listener();
  };
  apply(snapshot);
  const summary = () => ({ revision: feed.revision, head: feed.head,
    messages: [...feed.lists.messages].map(([k, [v]]) => [k, v]), blocks: [...feed.lists.blocks].map(([k, [v]]) => [k, v]) });
  let made = null;
  const store = { connected: true, sessions: [{ id: "s1", hostId: "local", cwd: "/code/x", workspaceId: "w1" }], workspaceProjects: [], capabilities: ["agent.ui.get"], hostCapabilities: {} };
  let view = { live: true, controlling: true, inputElsewhere: false, canTakeControl: false, taking: false, exited: false, down: false, lifecycle: null };
  const setView = (patch) => { view = { ...view, ...patch }; for (const listener of [...listeners]) listener(); };
  const perch = {
    isMac: true, render() {}, error: (e) => { throw e; },
    subscribe: (l) => { listeners.add(l); return () => listeners.delete(l); },
    chatFeed: () => (made?.revision === feed.revision ? made : (made = summary())),
    chatParts: (_s, _p, list, keys) => { reads.push(...keys); return keys.map((k) => [k, ...feed.lists[list].get(k)]); },
    chatStore: () => store,
    chatView: () => view,
    chatBroadcasts: () => ({ seq: 0, messages: [] }),
    chatTakeControl: () => {},
    chatExchange: async (_s, frame) => { sent.push(frame); return { type: frame.type === "agent.ui.get" ? "agent.ui.snapshot" : "agent.ui.result", sessionId: "s1", providerId: "claude" }; },
    command: () => true,
    markdown: { show() {}, release() {} },
  };
  return { perch, apply, reads, sent, setView };
}

function snapshot(turns, tail = "") {
  const messages = [];
  const blocks = [];
  for (let n = 0; n < turns; n++) {
    messages.push({ id: `u${n}`, role: "user", text: `Question ${n}`, thinking: "", tools: [] });
    messages.push({ id: `a${n}`, role: "assistant", text: `Answer ${n}${n === turns - 1 ? tail : ""}`, thinking: "", tools: [] });
    blocks.push({ kind: "message", id: `u${n}`, turn: `u${n}` }, { kind: "message", id: `a${n}`, turn: `u${n}` });
  }
  return { version: 1, revision: 1, pid: 1, providerSessionId: "p", cwd: "/code/x", model: null, running: false, messages, truncated: false, transcript: { blocks } };
}

test("the chat draws the feed's transcript and reads only what changed", async () => {
  const { runtime } = await loadSidebar();
  const Chat = (await import(pathToFileURL(path.join(repo, "crates/perch-native/mods/chat/chat/main.js")).href)).default;
  const { createElement: h } = await import("react");
  const { perch, apply, reads, sent } = host(snapshot(3));
  globalThis.perch = perch;
  const handle = runtime.mount(perch, () => h(Chat, { sessionId: "s1", providerId: "claude" }), { container: { display: "flex", width: 600, height: 800 } });
  try {
    await settle();
    const document = handle.globals.document;
    const users = document.querySelectorAll('[data-native-role="user"]');
    assert.deepEqual(users.map((u) => u.textContent.trim()), ["Question 0", "Question 1", "Question 2"]);
    assert.equal(document.querySelectorAll('[data-native-role="assistant"]').length, 3);
    assert.ok(sent.some((f) => f.type === "agent.ui.get"), "it asks for the history");
    reads.length = 0;
    apply(snapshot(3, " and more"));
    await settle();
    assert.deepEqual(reads, ["a2"], "one entry read again");
  } finally { handle.unmount?.(); }
  // Typed and sent: the keys edit the draft, and Enter sends it on the agent's terminal.
  const typing = runtime.mount(perch, () => h(Chat, { sessionId: "s1", providerId: "claude" }), { container: { display: "flex", width: 600, height: 800 } });
  try {
    await settle();
    const field = typing.globals.document.querySelector('[data-testid="native-cli-composer"]');
    field.focus();
    for (const key of ["h", "i", "Enter"]) typing.key({ key });
    await settle();
    assert.ok(sent.some((f) => f.type === "agent.ui.prompt" && f.text === "hi"), `it sends the draft: ${JSON.stringify(sent.map((f) => f.type))}`);
  } finally { typing.unmount?.(); }
  // Mounted again (the view went to Terminal and back): the transcript the window holds is drawn at once.
  const again = runtime.mount(perch, () => h(Chat, { sessionId: "s1", providerId: "claude" }), { container: { display: "flex", width: 600, height: 800 } });
  try {
    await settle();
    assert.equal(again.globals.document.querySelectorAll('[data-native-role="user"]').length, 3, "drawn again with no new snapshot");
  } finally { again.unmount?.(); }
});

test("the chat says it is reconnecting while its terminal alone is down, and keeps the transcript", async () => {
  const { runtime } = await loadSidebar();
  const Chat = (await import(pathToFileURL(path.join(repo, "crates/perch-native/mods/chat/chat/main.js")).href)).default;
  const { createElement: h } = await import("react");
  const { perch, setView } = host(snapshot(2));
  globalThis.perch = perch;
  const handle = runtime.mount(perch, () => h(Chat, { sessionId: "s1", providerId: "claude" }), { container: { display: "flex", width: 600, height: 800 } });
  try {
    await settle();
    const document = handle.globals.document;
    const state = () => document.querySelector('[data-testid="native-cli-chat"]').getAttribute("data-state");
    assert.equal(state(), "ready");
    setView({ live: false, controlling: false, down: true });
    await settle();
    assert.equal(state(), "reconnecting", "the terminal's own drop is a lost connection");
    assert.equal(document.querySelectorAll('[data-native-role="user"]').length, 2, "the transcript stays");
    setView({ live: true, controlling: true, down: false });
    await settle();
    assert.equal(state(), "ready", "attached again");
    assert.equal(document.querySelectorAll('[data-native-role="user"]').length, 2);
  } finally { handle.unmount?.(); }
});
