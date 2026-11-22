//! `<details>`/`<summary>`: a closed one draws only its summary, a click on the summary opens or closes it as a
//! browser's does, and its `open` prop wins again when it changes (the chat's folded runs, `RunRow`).
import { test } from "node:test";
import assert from "node:assert/strict";
import * as path from "node:path";
import { pathToFileURL } from "node:url";
import { loadSidebar, repo } from "./support.mjs";

const settle = () => new Promise((r) => setTimeout(r, 20));
const texts = (node, out = []) => {
  if (node?.kind === "text") out.push(node.text);
  for (const child of node?.children ?? []) texts(child, out);
  return out;
};
const shown = (handle) => texts(handle.description.root).join("|");

test("a details element folds and unfolds by its summary", async () => {
  const { runtime } = await loadSidebar();
  const { createElement: h, useState } = await import("react");
  const perch = { isMac: true, render() {}, error: (e) => { throw e; } };
  let setLive;
  function Probe() {
    const [live, set] = useState(false);
    setLive = set;
    return h("details", { open: live || undefined }, h("summary", null, "Worked for 3s"), h("pre", null, "tool output"));
  }
  const handle = runtime.mount(perch, Probe, { container: { width: 300, height: 200 } });
  try {
    await settle();
    const document = handle.globals.document;
    // The summary's marker is drawn as a box of its own (a page's `::marker`): ▶ closed, ▼ open.
    assert.match(shown(handle), /^▶\|Worked for 3s$/, "closed: only the summary");
    assert.equal(document.querySelector("details").getAttribute("open"), null);
    const summary = (node) => node?.meta?.tag === "summary" ? node : (node?.children ?? []).map(summary).find(Boolean);
    assert.deepEqual(summary(handle.description.root).events, ["click"], "the engine sends its summary clicks");
    handle.dispatch(document.querySelector("summary"), "click", { button: 0 });
    await settle();
    assert.match(shown(handle), /^▼\|Worked for 3s\|tool output$/, "a click opens it");
    assert.equal(document.querySelector("details").getAttribute("open"), "");
    handle.dispatch(document.querySelector("summary"), "click", { button: 0 });
    await settle();
    assert.match(shown(handle), /^▶\|Worked for 3s$/, "a second click closes it");
    setLive(true);
    await settle();
    assert.match(shown(handle), /tool output/, "the open prop opens it again");
  } finally { handle.unmount?.(); }
});

test("a summary's `::before` chevron (the chat's folded rows) is drawn, pointing right closed and down open", async () => {
  const { runtime } = await loadSidebar();
  const { createElement: h } = await import("react");
  // The class string the stock chat gives its folded rows, as exported.
  const { WORKED_FOR } = await import(pathToFileURL(path.join(repo, "crates/perch-native/mods/chat/chat/look.js")).href);
  const perch = { isMac: true, render() {}, error: (e) => { throw e; } };
  const handle = runtime.mount(perch, () => h("details", { className: `message__worked-for ${WORKED_FOR}` }, h("summary", null, "Edited rows.tsx"), h("pre", null, "x")), { container: { width: 300, height: 200 } });
  try {
    await settle();
    const chevron = () => {
      const find = (node) => (node?.kind === "svg" ? node : (node?.children ?? []).map(find).find(Boolean));
      return /points="([^"]+)"/.exec(find(handle.description.root)?.markup ?? "")?.[1];
    };
    // It is not the summary's text: a box with no `meta` is taken for the text a named range measures.
    const kinds = (node, out = []) => { if (node?.kind === "svg") out.push(node.meta?.tag); for (const c of node?.children ?? []) kinds(c, out); return out; };
    assert.deepEqual(kinds(handle.description.root), ["::before"]);
    assert.match(chevron() ?? "", /^0,-3\.\d+ 3\.\d+,0 0,3\.\d+$/, "closed: a '>' (tip at the right)");
    handle.dispatch(handle.globals.document.querySelector("summary"), "click", { button: 0 });
    await settle();
    assert.match(chevron() ?? "", /^3\.\d+,0 0,3\.\d+ -3\.\d+,0$/, "open: a 'v' (tip at the bottom)");
  } finally { handle.unmount?.(); }
});
