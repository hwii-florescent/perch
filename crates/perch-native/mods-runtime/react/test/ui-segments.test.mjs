//! `uiSegments`: an agent's message cut where the web's `ChatMarkdown` lifts its `perch-ui` blocks, so the native
//! `Markdown` draws each block with the web's `PerchUi` and the Markdown around it in the window's engine.
import { test } from "node:test";
import assert from "node:assert/strict";
import { marked } from "marked";
import { uiSegments } from "../markdown.mjs";
import { diagramFits, fenceClosed, fenceDisplayMath, isDiagramLang } from "../../../../../packages/web/src/views/nativeChat/displayMath.ts";
import { querySelectorAll } from "../selector.mjs";
import { loadSidebar, stubHostModules, tree } from "./support.mjs";

const callout = '{"type":"callout","text":"Saved"}';
const stats = '{"type":"stats","items":[{"label":"Tests","value":"42"}]}';
const kinds = (segments) => segments.map((s) => s.kind);

test("a message with no block is one Markdown segment, unchanged", () => {
  const text = "Two files:\n\n```ts\nconst a = 1;\n```\n";
  assert.deepEqual(uiSegments(text), [{ kind: "markdown", text }]);
  assert.deepEqual(uiSegments(""), [{ kind: "markdown", text: "" }]);
  assert.deepEqual(uiSegments(undefined), [{ kind: "markdown", text: "" }]);
});

test("a block in backticks or tildes is lifted, with the text before and after it kept as Markdown", () => {
  for (const fence of ["```", "~~~", "````"]) {
    const segments = uiSegments(`Before.\n\n${fence}perch-ui\n${callout}\n${fence}\n\nAfter.`);
    assert.deepEqual(kinds(segments), ["markdown", "ui", "markdown"], fence);
    assert.equal(segments[0].text, "Before.\n");
    assert.deepEqual(segments[1].blocks, [{ type: "callout", tone: "info", text: "Saved" }]);
    assert.equal(segments[2].text, "\nAfter.");
  }
  // A longer closing marker closes it too; an info string after the language is ignored, as `marked` does.
  assert.deepEqual(kinds(uiSegments(`\`\`\`perch-ui extra\n${callout}\n\`\`\`\`\``)), ["ui"]);
  // CRLF lines.
  assert.deepEqual(kinds(uiSegments(`a\r\n\`\`\`perch-ui\r\n${callout}\r\n\`\`\`\r\nb`)), ["markdown", "ui", "markdown"]);
});

test("two blocks in one message, each in its place", () => {
  const segments = uiSegments(`\`\`\`perch-ui\n${callout}\n\`\`\`\nBetween.\n\`\`\`perch-ui\n${stats}\n\`\`\``);
  assert.deepEqual(kinds(segments), ["ui", "markdown", "ui"]);
  assert.equal(segments[1].text, "Between.");
  assert.equal(segments[2].blocks[0].type, "stats");
});

test("a fence inside a longer fence is that fence's text", () => {
  const inner = `\`\`\`perch-ui\n${callout}\n\`\`\``;
  for (const outer of [`\`\`\`\`md\n${inner}\n\`\`\`\``, `~~~md\n${inner}\n~~~`, `\`\`\`\`\n${inner}\n\`\`\`\``]) {
    assert.deepEqual(uiSegments(outer), [{ kind: "markdown", text: outer }], outer);
  }
  // A tilde line does not close a backtick fence, nor a shorter marker a longer one.
  const text = `\`\`\`\`perch-ui\n${callout}\n~~~~\n\`\`\`\n\`\`\`\``;
  assert.deepEqual(uiSegments(text), [{ kind: "markdown", text }]);
});

test("a block that does not parse stays Markdown, drawn as the code it is", () => {
  const cases = [
    "{\"type\":\"callout\"", // invalid JSON
    '{"type":"iframe","src":"x"}', // unknown type
    "[]", // nothing
    JSON.stringify(Array.from({ length: 21 }, () => ({ type: "callout", text: "x" }))), // more than 20 objects
  ];
  for (const body of cases) {
    const text = `Intro\n\`\`\`perch-ui\n${body}\n\`\`\`\nOutro`;
    assert.deepEqual(uiSegments(text), [{ kind: "markdown", text }], body.slice(0, 40));
  }
  // 20 objects is the most a block holds.
  const twenty = JSON.stringify(Array.from({ length: 20 }, () => ({ type: "callout", text: "x" })));
  assert.equal(uiSegments(`\`\`\`perch-ui\n${twenty}\n\`\`\``)[0].blocks.length, 20);
  // An invalid block between valid ones stays in the Markdown around it.
  const segments = uiSegments(`\`\`\`perch-ui\n${callout}\n\`\`\`\n\`\`\`perch-ui\n{\n\`\`\`\nafter`);
  assert.deepEqual(kinds(segments), ["ui", "markdown"]);
  assert.equal(segments[1].text, "\`\`\`perch-ui\n{\n\`\`\`\nafter");
});

test("each run carries the message's link definitions, so a link before a block finds its definition after it", () => {
  const text = `See [the docs][d].\n\n\`\`\`perch-ui\n${callout}\n\`\`\`\n\n\`\`\`md\n[x]: inside-code\n\`\`\`\n\n[d]: https://example.com`;
  const segments = uiSegments(text);
  assert.deepEqual(kinds(segments), ["markdown", "ui", "markdown"]);
  assert.equal(segments[0].text, "See [the docs][d].\n");
  assert.equal(segments[0].refs, "\n\n[d]: https://example.com", "not the one in code");
  assert.equal(segments[2].refs, undefined, "the run that holds the definition does not get it twice");
  assert.equal(uiSegments(`A.\n\n\`\`\`perch-ui\n${callout}\n\`\`\``)[0].refs, undefined, "no definitions, no refs");
  // A paragraph that only looks like a definition is drawn where it is, once.
  const note = uiSegments(`A.\n\n\`\`\`perch-ui\n${callout}\n\`\`\`\n\n[Note]: the numbers are estimates.\n\n[t]: <a b> "Title"`);
  assert.equal(note[0].refs, '\n\n[t]: <a b> "Title"');
  // Not in a run that ends in an open fence, where it would be code; not from the middle of a paragraph.
  const open = uiSegments(`See [d].\n\n[d]: https://x\n\n\`\`\`perch-ui\n${callout}\n\`\`\`\n\n\`\`\`ts\nconst a = 1;`, true);
  assert.deepEqual(kinds(open), ["markdown", "ui", "markdown"]);
  assert.equal(open[2].refs, undefined);
  const inline = uiSegments(`Text line\n[d]: https://x\n\n\`\`\`perch-ui\n${callout}\n\`\`\`\n\nSee [d].`);
  // Right after a comment, which ends a raw HTML block.
  assert.equal(uiSegments(`See [d].\n\n\`\`\`perch-ui\n${callout}\n\`\`\`\n<!-- c -->\n[d]: https://x`)[0].refs, "\n\n[d]: https://x");
  assert.equal(inline[2].refs, undefined);
});

test("a definition right after a block's closing fence, or after a heading, is carried to the run before it", () => {
  // `marked` reads a definition that starts right after a fence or a heading, with no blank line, as the web does.
  const afterFence = uiSegments(`See [docs].\n\n\`\`\`perch-ui\n${callout}\n\`\`\`\n[docs]: https://example.com`);
  assert.deepEqual(kinds(afterFence), ["markdown", "ui", "markdown"]);
  assert.equal(afterFence[0].refs, "\n\n[docs]: https://example.com");
  const afterHeading = uiSegments(`See [docs].\n\n\`\`\`perch-ui\n${callout}\n\`\`\`\n\n# Links\n[docs]: https://example.com`);
  assert.equal(afterHeading[0].refs, "\n\n[docs]: https://example.com");
  // After a paragraph's line it is that paragraph's text.
  assert.equal(uiSegments(`See [docs].\n\n\`\`\`perch-ui\n${callout}\n\`\`\`\n\nText\n[docs]: https://example.com`)[0].refs, undefined);
});

test("an unclosed fence in a list item ends with the item, so a top-level block after it is lifted", () => {
  const block = `\`\`\`perch-ui\n${callout}\n\`\`\``;
  for (const list of [
    "1. Steps:\n   \`\`\`text\n   foo\n\n", // a blank line, then the block
    "- a\n  \`\`\`text\n  foo\n", // the block's fence right after the code
    "1. a\n   \`\`\`text\n   foo\nbar\n", // a line the item takes lazily, into its code
    "- a\n   \`\`\`text\n   foo\n  \`\`\`\n", // closed by a fence less indented than its opening, still in the item
  ]) {
    const segments = uiSegments(list + block);
    assert.deepEqual(kinds(segments), ["markdown", "ui"], list);
    assert.equal(segments[0].text, list.slice(0, -1));
  }
  // A fence indented at the top level, with no list, holds a less indented line as its code, as in CommonMark.
  const top = `  \`\`\`text\n${block}`;
  assert.deepEqual(kinds(uiSegments(top)), ["markdown"]);
  // After a blank line in the item, a less indented line ends it: a definition there is the message's.
  const after = uiSegments(`See [d].\n\n${block}\n\n1. a\n\n   \`\`\`text\n   foo\n\n[d]: https://x`);
  assert.equal(after[0].refs, "\n\n[d]: https://x");
});

test("lifts exactly the top-level perch-ui code blocks the web's marked finds", () => {
  const block = `\`\`\`perch-ui\n${callout}\n\`\`\``;
  const messages = [
    `Intro\n\n${block}\n\nOutro`,
    `1. Steps:\n   \`\`\`text\n   foo\n\n${block}`,
    `- a\n  \`\`\`text\n  foo\n${block}`,
    `1. a\n   \`\`\`text\n   foo\nbar\n${block}`,
    `- a\n   \`\`\`text\n   foo\n  \`\`\`\n${block}`,
    `1. a\n\n   \`\`\`text\n   foo\n\nbar\n\n${block}`,
    `- a\n  - b\n    \`\`\`text\n    foo\n${block}`,
    `  \`\`\`text\n${block}`,
    `1. a\n   ${block.replaceAll("\n", "\n   ")}\n\n${block}`,
    `\`\`\`\`md\n${block}\n\`\`\`\`\n\n${block}`,
    `~~~text\n\`\`\`\n~~~\n${block}`,
    // A marker that cannot start a list after a paragraph line, so the fence under it is the paragraph's.
    `I like\n2. this\n   \`\`\`text\n   foo\n${block}`,
    `Text\n-\n  \`\`\`text\n  x\n${block}`,
    // A less indented code line starting with "<" that is no HTML, and one starting with "#" or after a rule.
    `1. a\n   \`\`\`text\n   foo\n<= 5 ms\n   \`\`\`\n${block}`,
    `1. a\n   \`\`\`text\n   foo\n<3\n   \`\`\`\n${block}`,
    `1. Build:\n   \`\`\`c\n   int x;\n#include <stdio.h>\n   \`\`\`\n${block}`,
    `1. a\n   \`\`\`text\n   ---\nbar\n   \`\`\`\n${block}`,
    // Raw HTML: a block runs to a blank line, holding what looks like a list or a fence; a tag in a paragraph does not.
    `<div>\n- a\n  \`\`\`text\n  x\n</div>\n${block}`,
    `<div>\n${block}\n</div>\n\n${block}`,
    `Para\n<div>\n${block}`,
    `<b>bold</b> text\n${block}`,
    `<!-- note -->\n${block}`,
    // An HTML start indented after a paragraph line, or one the next line makes a setext heading, is the paragraph's.
    `Title\n  <div>\n${block}`,
    ` Title\n <!-- x\n${block}`,
    `text\n<!--\n---\n${block}`,
    `Title\n<summary>x</summary>\n---\n${block}`,
    // A quote less indented than an item ends it; an empty item ends at a less indented line or a blank line after it.
    `- a\n> q\n\n   ~~~\n${block}`,
    `  - b\n> q\n<span>\n${block}`,
    `-\nTitle\n   \`\`\`text\n${block}`,
    `1.\ntext\n   ~~~\n${block}`,
    `-\n\n  \`\`\`\n-\n1) x\n${block}`,
    // The line after a raw HTML block's closing line starts a block.
    `<pre>\nx\n</pre>\n2. a\n   \`\`\`text\n   foo\n${block}`,
    `<!-- c -->\n2. a\n   \`\`\`text\n   foo\n${block}`,
    // Only a lowercase tag ends a paragraph; a tab after a marker; a list after indented code or a declaration.
    `text\n<Div>\n${block}`,
    `text\n</DIV>\n${block}`,
    `-\ttab\n</div>\n${block}`,
    `    foo\n2. b\n</div>\n${block}`,
    `    foo\n2. b\n   \`\`\`text\n   x\n${block}`,
    `<!DOCTYPE html>\n10. ten\n</div>\n${block}`,
    // Processing instructions, declarations and CDATA run to their ends.
    `<?php\n- a\n   \`\`\`text\n${block}`,
    `<![CDATA[\n<summary>x</summary>\n]]>\n${block}`,
  ];
  for (const text of messages) {
    const web = marked.lexer(text).filter((t) => t.type === "code" && t.lang === "perch-ui").length;
    assert.equal(uiSegments(text).filter((s) => s.kind === "ui").length, web, text);
  }
});

test("on random messages of tricky lines, lifts the blocks marked finds, but for a rare few", () => {
  // Lists, indented and unclosed fences, raw HTML, headings and rules, mixed at random: main's scanner disagreed with
  // marked on about a fifth of these messages; this one on under 1% (a setext heading, an empty item, a quote in an item).
  const block = `\`\`\`perch-ui\n${callout}\n\`\`\``;
  const pool = ["", "", "text", "- a", "1. a", "2. b", "-", "  \`\`\`text", "   \`\`\`text", "\`\`\`", "  \`\`\`", "\`\`\`js", block, block,
    "<div>", "</div>", "<b>x</b> y", "<!-- c -->", "<pre>", "</pre>", "# H", "#x", "---", "   foo", "  - b", "<= 5", "[d]: https://x",
    "    code", "> q", "~~~", "   ~~~", "<span>", "</span>", "<!--", "-->", "<p>", "<preview>", "* * *", "1) x", "+ y", " 1. d",
    "Title", "1.", "- ", "  <div>", " <!-- x", "===", "> \`\`\`text", "<summary>x</summary>", "</script>",
    "<Div>", "</DIV>", "<P>", "-\ttab", "10. ten", "<!DOCTYPE html>", "<?php", "?>", "<![CDATA[", "]]>"];
  let seed = 2463534242;
  const random = (n) => { seed ^= seed << 13; seed >>>= 0; seed ^= seed >>> 17; seed ^= seed << 5; seed >>>= 0; return seed % n; };
  let checked = 0;
  const differ = [];
  while (checked < 2000) {
    const text = Array.from({ length: 2 + random(7) }, () => pool[random(pool.length)]).join("\n");
    if (!text.includes("perch-ui")) continue;
    checked += 1;
    const web = marked.lexer(text).filter((t) => t.type === "code" && t.lang === "perch-ui").length;
    if (uiSegments(text).filter((s) => s.kind === "ui").length !== web) differ.push(text);
  }
  assert.ok(differ.length <= checked / 100, `${differ.length} of ${checked} differ, the first: ${JSON.stringify(differ[0])}`);
});

test("a message lifts at most MAX_UI_FENCES blocks; a later fence stays the code it is", () => {
  const fences = Array.from({ length: 22 }, () => `\`\`\`perch-ui\n${callout}\n\`\`\``).join("\n\n");
  const segments = uiSegments(fences);
  assert.equal(segments.filter((s) => s.kind === "ui").length, 20);
  assert.equal(segments.at(-1).kind, "markdown");
  assert.match(segments.at(-1).text, /perch-ui[\s\S]*perch-ui/);
});

test("while a message streams, an open fence stays Markdown until it closes", () => {
  const open = `Working.\n\`\`\`perch-ui\n${callout}`;
  assert.deepEqual(uiSegments(open, true), [{ kind: "markdown", text: open }]);
  assert.deepEqual(uiSegments(`Working.\n\`\`\`perch-ui\n{"type":"cal`, true), [{ kind: "markdown", text: `Working.\n\`\`\`perch-ui\n{"type":"cal` }]);
  assert.deepEqual(kinds(uiSegments(`${open}\n\`\`\``, true)), ["markdown", "ui"]);
  // A finished message's last fence runs to its end (CommonMark), as the web draws it.
  assert.deepEqual(kinds(uiSegments(open, false)), ["markdown", "ui"]);
});

test("only a fence at the start of a line is lifted: an indented one may be in a list item", () => {
  const text = `1. Results:\n   \`\`\`perch-ui\n   ${callout}\n   \`\`\``;
  assert.deepEqual(uiSegments(text), [{ kind: "markdown", text }]);
  // Nor is a block in a quote, or another language's fence.
  for (const other of [`> \`\`\`perch-ui\n> ${callout}\n> \`\`\``, `\`\`\`json\n${callout}\n\`\`\`\nperch-ui`, `\`\`\`Perch-UI\n${callout}\n\`\`\``]) {
    assert.deepEqual(uiSegments(other), [{ kind: "markdown", text: other }], other);
  }
});

test("the native Markdown draws a block with the web's PerchUi between engine slots for the Markdown around it", async () => {
  stubHostModules();
  const { runtime } = await loadSidebar();
  const { createElement: h } = await import("react");
  const shown = new Map();
  const released = [];
  const perch = {
    isMac: true, render() {}, error: (e) => { throw e; },
    markdown: { show: (key, text) => shown.set(key, text), release: (key) => { released.push(key); shown.delete(key); } },
  };
  runtime.sdk.bindHost(perch);
  let props = { text: `Before.\n\n\`\`\`perch-ui\n${JSON.stringify([
    { type: "stats", items: [{ label: "Tests", value: "42" }, { label: "Failed", value: "0", tone: "success" }] },
    { type: "table", columns: ["File", "Lines"], rows: [["a.rs", "12"], ["b.rs", "7"]] },
    { type: "bars", items: [{ label: "a", value: 2 }, { label: "b", value: 1 }] },
  ])}\n\`\`\`\n\nAfter.`, streaming: false };
  let set = null;
  const Message = () => {
    const [p, setP] = runtime.React.useState(props);
    set = setP;
    return h(runtime.sdk.Markdown, p);
  };
  const handle = runtime.mount(perch, Message, { container: { width: 700, height: 800 } });
  try {
    const doc = handle.globals.document;
    const box = doc.querySelectorAll('[data-testid="chat-markdown"]');
    assert.equal(box.length, 1, "one Markdown box, as the web's");
    const slots = box[0].querySelectorAll('[data-perch-engine="chat-markdown"]');
    assert.equal(slots.length, 2);
    assert.deepEqual([...slots].map((s) => shown.get(s.getAttribute("data-perch-key"))), ["Before.\n", "\nAfter."]);
    const ui = box[0].querySelector('[data-testid="native-cli-perch-ui"]');
    assert.deepEqual([...box[0].children], [slots[0], ui, slots[1]], "the block sits between the runs");
    // What the engine draws: the tiles side by side in a wrapping row, the table's rows as rows of cells.
    const drawn = tree(handle.description);
    const [perchUi] = querySelectorAll(drawn, '[data-testid="native-cli-perch-ui"]');
    assert.match(perchUi.text(), /Tests42Failed0/);
    const tiles = perchUi.children[0];
    assert.deepEqual([tiles.node.style.display, tiles.node.style.flex_direction, tiles.node.style.flex_wrap], ["flex", "row", "wrap"]);
    const rows = querySelectorAll(perchUi, '[role="row"]');
    assert.deepEqual(rows.map((r) => [r.node.style.display, r.node.style.flex_direction ?? "row", querySelectorAll(r, '[role="cell"], [role="columnheader"]').map((c) => c.text())]),
      [["flex", "row", ["File", "Lines"]], ["flex", "row", ["a.rs", "12"]], ["flex", "row", ["b.rs", "7"]]]);
    assert.equal(querySelectorAll(drawn, "code, pre").length, 0, "no code card for the block");
    // The blocks share one element budget: of two fences of 200 tiles, the second draws none and says so. Each run
    // carries the message's link definitions.
    const many = JSON.stringify({ type: "stats", items: Array.from({ length: 200 }, (_, i) => ({ label: `l${i}`, value: i })) });
    set({ text: `See [docs][d].\n\n\`\`\`perch-ui\n${many}\n\`\`\`\n\n\`\`\`perch-ui\n${many}\n\`\`\`\n\n[d]: https://example.com`, streaming: false });
    await new Promise((r) => setTimeout(r, 20));
    const uis = [...doc.querySelectorAll('[data-testid="native-cli-perch-ui"]')];
    // A tile is 4 elements and the tiles' box with its line 2: 99 tiles fit in 400, and 2 are left for the next box.
    assert.deepEqual(uis.map((u) => u.querySelectorAll('[data-ui="stats"] > div:not([data-ui-rest])').length), [99, 0]);
    assert.deepEqual(uis.map((u) => u.querySelector("[data-ui-rest]")?.textContent), ["101 more tiles not shown", "200 more tiles not shown"]);
    const runs = [...doc.querySelectorAll('[data-perch-engine="chat-markdown"]')].map((s) => shown.get(s.getAttribute("data-perch-key")));
    assert.deepEqual(runs, ["See [docs][d].\n\n\n[d]: https://example.com", "\n[d]: https://example.com"]);
    // An invalid block is the code it is: the whole message in one slot.
    const invalid = "Before.\n\`\`\`perch-ui\n{\"type\":\n\`\`\`";
    set({ text: invalid, streaming: false });
    await new Promise((r) => setTimeout(r, 20));
    const one = doc.querySelectorAll('[data-perch-engine="chat-markdown"]');
    assert.equal(one.length, 1);
    assert.equal(one[0].getAttribute("data-testid"), "chat-markdown");
    assert.equal(shown.get(one[0].getAttribute("data-perch-key")), invalid);
    assert.equal(doc.querySelector('[data-testid="native-cli-perch-ui"]'), null);
  } finally {
    handle.unmount();
  }
  assert.equal(shown.size, 0, "every slot's document is let go");
});

// ---- diagrams and display math (when the core draws them, `chat.diagrams.v1`) ---------------------------------------

const mermaid = "```mermaid\nflowchart LR\n  A --> B\n```";
const diagramsOf = (segments) => segments.filter((s) => s.kind === "diagram").map((s) => [s.lang, s.source]);
/** The diagrams the web's `ChatMarkdown` draws: the top-level `mermaid` and `math` code `marked` finds after the same
 * display math rewrite whose fence closed, at most twenty. */
const webDiagrams = (text) => marked.lexer(fenceDisplayMath(text))
  .filter((t) => t.type === "code" && fenceClosed(t.raw))
  .map((t) => [(t.lang ?? "").trim().split(/\s+/)[0], t.text])
  .filter(([lang, source]) => isDiagramLang(lang) && diagramFits(source))
  .slice(0, 20);

test("a diagram longer than the core draws stays in the Markdown as code, and does not count", () => {
  const long = "```mermaid\nflowchart LR\n" + "  A --> B\n".repeat(2000) + "```";
  assert.deepEqual(uiSegments(long, false, true).map((s) => s.kind), ["markdown"]);
  assert.deepEqual(uiSegments(`${long}\n\n$$x$$`, false, true).map((s) => [s.kind, s.source]), [["markdown", undefined], ["diagram", "x"]]);
  assert.deepEqual(webDiagrams(`${long}\n\n$$x$$`), [["math", "x"]]);
});

test("a Mermaid fence and display math are lifted only when the core draws them", () => {
  const text = `Intro.\n\n${mermaid}\n\nThe formula:\n$$\nx^2\n$$\nDone.`;
  assert.deepEqual(uiSegments(text), [{ kind: "markdown", text }]);
  const segments = uiSegments(text, false, true);
  assert.deepEqual(kinds(segments), ["markdown", "diagram", "markdown", "diagram", "markdown"]);
  assert.deepEqual(diagramsOf(segments), [["mermaid", "flowchart LR\n  A --> B"], ["math", "x^2"]]);
  assert.equal(segments[2].text, "\nThe formula:");
  assert.equal(segments[4].text, "Done.");
  // A `math` fence and a one-line `$$` block too; a `$$` inside a line or indented stays text.
  assert.deepEqual(diagramsOf(uiSegments("```math\n\\frac{a}{b}\n```\n$$y$$\nInline $$z$$ here.\n  $$w$$", false, true)), [["math", "\\frac{a}{b}"], ["math", "y"]]);
  // A top-level fence indented up to three spaces is one too, its lines de-indented; in a list item it is the item's.
  assert.deepEqual(diagramsOf(uiSegments("Intro\n\n  ```mermaid\n  flowchart LR\n    A --> B\n  ```", false, true)), [["mermaid", "flowchart LR\n  A --> B"]]);
  assert.deepEqual(diagramsOf(uiSegments("- a\n  ```mermaid\n  flowchart LR\n  ```", false, true)), []);
  // With a perch-ui block in the same message, each is lifted in its place.
  assert.deepEqual(kinds(uiSegments("```perch-ui\n" + callout + "\n```\n" + mermaid, false, true)), ["ui", "diagram"]);
});

test("a diagram is lifted once its fence closes, while streaming or not; at most twenty are", () => {
  const open = "Drawing:\n```mermaid\nflowchart LR\n  A -->";
  assert.deepEqual(kinds(uiSegments(open, true, true)), ["markdown"]);
  assert.deepEqual(kinds(uiSegments(open, false, true)), ["markdown"], "a fence left open stays code");
  assert.deepEqual(kinds(uiSegments(open + "\n```", true, true)), ["markdown", "diagram"]);
  assert.deepEqual(kinds(uiSegments("$$\nx^2", true, true)), ["markdown"]);
  const many = Array.from({ length: 22 }, (_, i) => `$$x_{${i}}$$`).join("\n\n");
  const segments = uiSegments(many, false, true);
  assert.equal(segments.filter((s) => s.kind === "diagram").length, 20);
  assert.match(segments.at(-1).text, /```math\nx_\{21\}/);
});

test("on random messages, lifts the diagrams the web's marked finds, but for a rare few", () => {
  const pool = ["", "", "text", "- a", "1. a", "  ```text", "```", "```js", mermaid, mermaid, "```math\na+b\n```", "```mermaid", "flowchart TD",
    "$$", "$$", "$$x^2$$", "x = 1", "$$ a", "b $$", "  $$y$$", "> $$q$$", "<div>", "</div>", "# H", "---", "    code", "~~~",
    "Inline $$z$$.", "\\frac{1}{2}", "- $$m$$", "<!-- c -->", "Title", "===", "  ```mermaid", " ```math", "   ```", "  - b", "    x"];
  let seed = 88172645;
  const random = (n) => { seed ^= seed << 13; seed >>>= 0; seed ^= seed >>> 17; seed ^= seed << 5; seed >>>= 0; return seed % n; };
  let checked = 0;
  const differ = [];
  while (checked < 2000) {
    const text = Array.from({ length: 2 + random(7) }, () => pool[random(pool.length)]).join("\n");
    if (!/mermaid|math|\$\$/.test(text)) continue;
    checked += 1;
    if (JSON.stringify(diagramsOf(uiSegments(text, false, true))) !== JSON.stringify(webDiagrams(text))) differ.push(text);
  }
  assert.ok(differ.length <= checked / 100, `${differ.length} of ${checked} differ, the first: ${JSON.stringify(differ[0])}`);
});

test("the native Markdown draws a diagram as a chat-diagram engine slot when the core draws them, and lets it go", async () => {
  stubHostModules();
  const { runtime } = await loadSidebar();
  const { createElement: h } = await import("react");
  const shown = new Map();
  // The engine reads a block from its key, `lang:source`.
  const block = (key) => [key.slice(0, key.indexOf(":")), key.slice(key.indexOf(":") + 1)];
  const released = [];
  let can = true;
  const perch = {
    isMac: true, render() {}, error: (e) => { throw e; },
    coreCan: (capability) => can && capability === "chat.diagrams.v1",
    markdown: { show: (key, text) => shown.set(key, text), release: (key) => shown.delete(key) },
    engines: { release: (kind, key) => released.push([kind, key]) },
  };
  runtime.sdk.bindHost(perch);
  const text = "Before.\n\n" + mermaid + "\n\n$$x^2$$\nAfter.";
  const handle = runtime.mount(perch, () => h(runtime.sdk.Markdown, { text }), { container: { width: 700, height: 800 } });
  let keys;
  try {
    const doc = handle.globals.document;
    const slots = [...doc.querySelectorAll('[data-perch-engine="chat-diagram"]')];
    keys = slots.map((s) => s.getAttribute("data-perch-key"));
    assert.deepEqual(keys.map(block), [["mermaid", "flowchart LR\n  A --> B"], ["math", "x^2"]]);
    assert.equal(new Set(keys).size, 2);
    assert.equal(slots[0].getAttribute("aria-label"), "flowchart LR\n  A --> B");
    assert.deepEqual([...shown.values()], ["Before.\n", "After."], "no slot for the blank line between them");
  } finally {
    handle.unmount();
  }
  assert.deepEqual(released.filter(([kind]) => kind === "chat-diagram").map(([, key]) => key).sort(), [...keys].sort());
  // Two formulas of the same length whose 32-bit FNV-1a hashes collide are two keys: the key is the source itself.
  const pair = runtime.mount(perch, () => h(runtime.sdk.Markdown, { text: "$$x_{0316999075}$$\n\n$$x_{0884910328}$$" }), { container: { width: 700, height: 800 } });
  try {
    const shownPair = [...pair.globals.document.querySelectorAll('[data-perch-engine="chat-diagram"]')].map((s) => block(s.getAttribute("data-perch-key")));
    assert.deepEqual(shownPair, [["math", "x_{0316999075}"], ["math", "x_{0884910328}"]]);
  } finally {
    pair.unmount();
  }
  // The same formula twice in a window is one key: removing one copy keeps it for the other; the last lets it go.
  released.length = 0;
  let setText = null;
  const Twice = () => {
    const [shown, set] = runtime.React.useState("$$x^2$$\n\nAnd again:\n\n$$x^2$$");
    setText = set;
    return h(runtime.sdk.Markdown, { text: shown });
  };
  const twice = runtime.mount(perch, Twice, { container: { width: 700, height: 800 } });
  try {
    const slots = [...twice.globals.document.querySelectorAll('[data-perch-engine="chat-diagram"]')];
    assert.equal(slots.length, 2);
    assert.equal(slots[0].getAttribute("data-perch-key"), slots[1].getAttribute("data-perch-key"));
    setText("$$x^2$$");
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(twice.globals.document.querySelectorAll('[data-perch-engine="chat-diagram"]').length, 1);
    assert.deepEqual(released, [], "the other copy still shows it");
  } finally {
    twice.unmount();
  }
  assert.equal(released.filter(([kind]) => kind === "chat-diagram").length, 1, "let go once, by the last copy");
  // A block that moves (a paragraph comes before it, so its slot is mounted anew) keeps its source and picture.
  released.length = 0;
  let move = null;
  const Moves = () => {
    const [text, set] = runtime.React.useState("$$x^2$$");
    move = set;
    return h(runtime.sdk.Markdown, { text });
  };
  const moving = runtime.mount(perch, Moves, { container: { width: 700, height: 800 } });
  try {
    move("Intro.\n\n$$x^2$$");
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(moving.globals.document.querySelectorAll('[data-perch-engine="chat-diagram"]').length, 1);
    assert.deepEqual(released, [], "the moved block still shows it");
  } finally {
    moving.unmount();
  }
  assert.equal(released.filter(([kind]) => kind === "chat-diagram").length, 1, "let go once it is gone");
  // An older core: the message is one Markdown slot, its fences the code they are.
  can = false;
  shown.clear();
  const old = runtime.mount(perch, () => h(runtime.sdk.Markdown, { text }), { container: { width: 700, height: 800 } });
  try {
    assert.equal(old.globals.document.querySelectorAll('[data-perch-engine="chat-diagram"]').length, 0);
    assert.deepEqual([...shown.values()], [text]);
  } finally {
    old.unmount();
  }
});
