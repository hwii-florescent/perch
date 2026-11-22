//! Keys while a screen has the keyboard: they reach the focused element as the DOM's `keydown`, and a text field the
//! source does not stop edits itself as a browser's would, so a controlled field's `onChange` sees each character.
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadSidebar } from "./support.mjs";

test("typing reaches a focused field: characters, Backspace, and keys the source prevents", async () => {
  const { runtime } = await loadSidebar();
  // The screen's own React (the mod engine's), which the support module's hooks resolve after it loads.
  const { createElement: h, useState } = await import("react");
  const seen = [];
  function Field() {
    const [value, setValue] = useState("");
    seen.push(value);
    return h("input", {
      autoFocus: true,
      value,
      onChange: (e) => setValue(e.target.value),
      onKeyDown: (e) => { if (e.key === "Enter") e.preventDefault(); },
    });
  }
  const perch = { isMac: true, render() {}, error: (e) => { throw e; } };
  const handle = runtime.mount(perch, Field, { container: { width: 200, height: 40 } });
  try {
    await new Promise((r) => setTimeout(r, 0));
    for (const key of ["a", "b", "c"]) assert.equal(handle.key({ key }), true, `${key} edits the field`);
    assert.equal(handle.key({ key: "Backspace" }), true);
    assert.equal(handle.key({ key: "Enter" }), true, "the source took Enter");
    assert.equal(handle.key({ key: "p", metaKey: true }), false, "a command is not typed");
    assert.equal(handle.key({ key: "ArrowLeft" }), false, "a key that types nothing is left to the window");
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(seen.at(-1), "ab", "the field holds what was typed");
  } finally {
    handle.unmount();
  }
});

test("all of a field selected, by Cmd+A or the source's select(), is replaced by what is typed next", async () => {
  const { runtime } = await loadSidebar();
  const { createElement: h, useEffect, useRef, useState } = await import("react");
  const seen = [];
  function Field() {
    const [value, setValue] = useState("draft.md");
    const ref = useRef(null);
    useEffect(() => { ref.current.focus(); ref.current.setSelectionRange(0, value.length); }, []);
    seen.push(value);
    return h("input", { ref, value, onChange: (e) => setValue(e.target.value) });
  }
  const perch = { isMac: true, render() {}, error: (e) => { throw e; } };
  const handle = runtime.mount(perch, Field, { container: { width: 200, height: 40 } });
  const settle = () => new Promise((r) => setTimeout(r, 0));
  try {
    await settle();
    handle.key({ key: "x" });
    await settle();
    assert.equal(seen.at(-1), "x", "the source's whole-text selection is replaced");
    handle.key({ key: "y" });
    await settle();
    assert.equal(seen.at(-1), "xy", "then typing goes on at the end");
    assert.equal(handle.key({ key: "a", metaKey: true }), true, "Cmd+A is the field's");
    handle.key({ key: "Backspace" });
    await settle();
    assert.equal(seen.at(-1), "", "Backspace clears what is selected");
  } finally {
    handle.unmount();
  }
});

test("a click ticks a check box, and the source sees it in onChange", async () => {
  const { runtime } = await loadSidebar();
  const { createElement: h, useState } = await import("react");
  const seen = [];
  function Box() {
    const [on, setOn] = useState(false);
    seen.push(on);
    return h("input", { type: "checkbox", id: "box", checked: on, onChange: (e) => setOn(e.target.checked) });
  }
  const perch = { isMac: true, render() {}, error: (e) => { throw e; } };
  const handle = runtime.mount(perch, Box, { container: { width: 200, height: 40 } });
  try {
    const find = (n) => (n.kind === "input" ? n : (n.children ?? []).map(find).find(Boolean));
    const id = find(handle.description.root).id;
    handle.toggle(id);
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(seen.at(-1), true, "ticked");
    handle.toggle(id);
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(seen.at(-1), false, "and off again");
    assert.equal(find(handle.description.root).checked, false);
  } finally {
    handle.unmount();
  }
});

test("a form submits as a browser's does: its submit button clicked, or Enter in its text field", async () => {
  const { runtime } = await loadSidebar();
  const { createElement: h } = await import("react");
  const submitted = [];
  function Form() {
    return h("form", { onSubmit: (e) => { e.preventDefault(); submitted.push("form"); } },
      h("input", { autoFocus: true, defaultValue: "" }),
      h("button", { type: "button", "data-testid": "plain" }, "Plain"),
      h("button", { type: "submit", "data-testid": "save" }, "Save"));
  }
  const perch = { isMac: true, render() {}, error: (e) => { throw e; } };
  const handle = runtime.mount(perch, Form, { container: { width: 200, height: 40 } });
  try {
    await new Promise((r) => setTimeout(r, 0));
    const button = (testId) => handle.document.body.querySelector(`[data-testid="${testId}"]`);
    handle.click(button("plain"));
    assert.deepEqual(submitted, [], "a type=button does not submit");
    handle.click(button("save"));
    assert.deepEqual(submitted, ["form"], "the submit button submits");
    assert.equal(handle.key({ key: "Enter" }), true);
    assert.deepEqual(submitted, ["form", "form"], "Enter in its field submits");
  } finally {
    handle.unmount();
  }
});

test("a focused text field carries a caret; an unfocused one, a check box and a read-only one do not", async () => {
  const { runtime } = await loadSidebar();
  const { createElement: h, useRef, useEffect } = await import("react");
  function Fields() {
    const ref = useRef(null);
    useEffect(() => { ref.current.focus(); }, []);
    return h("div", null,
      h("input", { ref, id: "a", value: "x", onChange() {} }),
      h("input", { id: "b", value: "y", onChange() {} }),
      h("input", { id: "c", value: "z", readOnly: true }),
      h("input", { id: "d", type: "checkbox" }));
  }
  const perch = { isMac: true, render() {}, error: (e) => { throw e; } };
  const handle = runtime.mount(perch, Fields, { container: { width: 200, height: 80 } });
  try {
    await new Promise((r) => setTimeout(r, 20));
    const inputs = [];
    const walk = (n) => { if (n.kind === "input") inputs.push(n); (n.children ?? []).forEach(walk); };
    walk(handle.description.root);
    assert.deepEqual(inputs.map((n) => !!n.caret), [true, false, false, false]);
    assert.deepEqual(inputs.map((n) => n.style.cursor), ["text", "text", "text", undefined], "text fields show the text cursor");
  } finally {
    handle.unmount();
  }
});

test("Cmd+V pastes the clipboard's text, a paste of files is the source's, and a drop hands over its files", async () => {
  const { runtime } = await loadSidebar();
  const { createElement: h, useState } = await import("react");
  const seen = [];
  const pastedFiles = [];
  const dropped = [];
  function Composer() {
    const [value, setValue] = useState("");
    seen.push(value);
    return h("div", { onDrop: (e) => { dropped.push(...e.dataTransfer.files); e.preventDefault(); } },
      h("textarea", {
        autoFocus: true, value, onChange: (e) => setValue(e.target.value),
        onPaste: (e) => { if (e.clipboardData.files.length) { e.preventDefault(); pastedFiles.push(...e.clipboardData.files); } },
      }));
  }
  const shot = { name: "image.png", type: "image/png", size: 3, path: "/tmp/image.png", preview: "/tmp/image.png" };
  let clipboard = { text: "hello\nthere", files: [] };
  const perch = {
    isMac: true, render() {}, error: (e) => { throw e; },
    pasteData: () => clipboard,
    droppedFiles: (paths) => paths.map((path) => ({ name: path.split("/").at(-1), type: "", size: 1, path, preview: null })),
  };
  const handle = runtime.mount(perch, Composer, { container: { width: 200, height: 80 } });
  const settle = () => new Promise((r) => setTimeout(r, 0));
  try {
    await settle();
    assert.equal(handle.key({ key: "v", metaKey: true }), true, "Cmd+V is the field's");
    await settle();
    assert.equal(seen.at(-1), "hello\nthere", "the text is pasted, its lines kept in a textarea");
    clipboard = { text: "image.png", files: [shot] };
    assert.equal(handle.key({ key: "v", metaKey: true }), true);
    await settle();
    assert.deepEqual(pastedFiles, [shot], "the source took the picture");
    assert.equal(seen.at(-1), "hello\nthere", "and nothing was typed for it");
    handle.drop(handle.document.activeElement.id, ["/Users/me/notes.txt"]);
    assert.deepEqual(dropped.map((f) => f.path), ["/Users/me/notes.txt"], "the drop's files reach the onDrop around the field");
  } finally {
    handle.unmount();
  }
});

test("a file input's click() asks the window to pick files, and its change event carries them", async () => {
  const { runtime } = await loadSidebar();
  const { createElement: h, useRef } = await import("react");
  const changes = [];
  let input;
  function Attach() {
    input = useRef(null);
    return h("div", null,
      h("input", { ref: input, type: "file", multiple: true, hidden: true, onChange: (e) => changes.push(Array.from(e.target.files).map((f) => f.path)) }),
      h("button", { onClick: () => input.current?.click() }, "Add files"));
  }
  let answer = [{ name: "a.txt", type: "text/plain", size: 1, path: "/Users/me/a.txt", preview: null }];
  let picks = 0;
  const perch = { isMac: true, render() {}, error: (e) => { throw e; }, pickFiles: () => { picks += 1; return Promise.resolve(answer); } };
  const handle = runtime.mount(perch, Attach, { container: { width: 200, height: 80 } });
  const settle = () => new Promise((r) => setTimeout(r, 0));
  try {
    input.current.click();
    await settle();
    assert.equal(picks, 1, "the click opened the picker");
    assert.deepEqual(changes, [["/Users/me/a.txt"]], "the chosen file reached onChange as target.files");
    assert.deepEqual(Array.from(input.current.files), [], "and the input holds none afterwards");
    answer = [];
    input.current.click();
    await settle();
    assert.equal(changes.length, 1, "a cancelled picker changes nothing");
  } finally {
    handle.unmount();
  }
});
