//! The description as gpui-kit builder chains: every key a sidebar description uses has a builder, and the
//! handlers the chains carry run the source's own handlers.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fixture, loadSidebar, mountSidebar, namedInstances, THEMES, tree, NEEDS_REFERENCES } from "./support.mjs";
import { breakLines, describeToGpui, scrollGutters, shrinkWrapBases, snapColumns, snapRows, toGpui } from "../gpui.mjs";

/** A gpui-kit stand-in that records each call, and keeps the handlers. */
function recordingKit() {
  const calls = new Map();
  const handlers = new Map();
  const make = (kind, arg) => {
    const record = { kind, arg, id: null, children: [], styles: [] };
    const proxy = new Proxy(record, {
      get(target, name) {
        if (name === "record") return target;
        return (...args) => {
          calls.set(name, (calls.get(name) ?? 0) + 1);
          if (name === "id") target.id = args[0];
          else if (name === "child") target.children.push(args[0]);
          else if (typeof args[args.length - 1] === "function" && name.startsWith("on_")) handlers.set(`${target.id}:${name}${args.length > 1 ? `:${args[0]}` : ""}`, args[args.length - 1]);
          else if (["hover", "focus", "active"].includes(name)) args[0](make("style"));
          else if (name === "group_hover") { const style = make("style"); args[1](style); target.styles.push([name, args[0], style.record.styles]); }
          else target.styles.push([name, ...args]);
          return proxy;
        };
      },
    });
    return proxy;
  };
  return { kit: { div: () => make("div"), svg: (path) => make("svg", path), image: (path) => make("image", path) }, calls, handlers };
}
const files = { icon: (id, markup, color) => ({ record: { id, children: [], markup, color } }) };
const cx = () => ({ notified: 0, stopped: 0, notify() { this.notified++; }, stop_propagation() { this.stopped++; } });

for (const { id: state } of fixture.states) {
  for (const theme of THEMES) {
    test(`sidebar ${state} ${theme} converts to builder calls`, NEEDS_REFERENCES, async () => {
      const { handle, runtime } = await mountSidebar(state, theme);
      try {
        const { kit, calls } = recordingKit();
        runtime.describeToGpui(handle.description, kit, handle, files);
        assert.ok(calls.get("bg") > 0 && calls.get("text_color") > 0 && calls.get("on_click") > 0 && calls.get("hover") > 0);
      } finally {
        handle.unmount();
      }
    });
  }
}

test("a press and click through the builders open the session", NEEDS_REFERENCES, async () => {
  const { handle, perch, runtime } = await mountSidebar("by-project", "dark");
  try {
    const { kit, handlers } = recordingKit();
    runtime.describeToGpui(handle.description, kit, handle, files);
    const find = (n) => (n.meta?.attrs["data-testid"] === "workspace-session-s-api-2" ? n : (n.children ?? []).map(find).find(Boolean));
    const button = find(handle.description.root);
    const press = cx();
    const id = `~${button.id}:workspace-session-s-api-2`;
    handlers.get(`${id}:on_mouse_down:left`)({ button: "left", click_count: 1, position: { x: 40, y: 430 }, bounds: { x: 3, y: 419.94, width: 206, height: 32 } }, press);
    assert.equal(press.stopped, 1, "the deepest handler takes the press; the tree bubbles it");
    handlers.get(`${id}:on_click`)({ click_count: 1 }, cx());
    assert.deepEqual(perch.commands, [["session.open", { id: "s-api-2" }]]);
    assert.deepEqual(handle.document.querySelector('[data-testid="workspace-session-s-api-2"]').getBoundingClientRect().toJSON(), { x: 3, y: 419.94, width: 206, height: 32 });
  } finally {
    handle.unmount();
  }
});

test("named elements get their parity names as engine ids; hidden and hover-only ones are not recorded as drawn", NEEDS_REFERENCES, async () => {
  const { handle, runtime } = await mountSidebar("by-project", "dark", { names: (await import("./support.mjs")).named.elements });
  try {
    const { kit } = recordingKit();
    const ids = [];
    const unprobed = new Set();
    const walk = (el) => { if (typeof el === "string") return; const r = el.record; if (r.id) ids.push(r.id); if (r.styles?.some(([name]) => name === "unprobed")) unprobed.add(r.id); r.children.forEach(walk); };
    const icons = [];
    const walkIcons = (el) => { if (typeof el === "string") return; if (el.record.markup) icons.push(el.record); el.record.children.forEach(walkIcons); };
    walk(runtime.describeToGpui(handle.description, kit, handle, files));
    for (const id of ["sidebar-root", "project-header:p-perch", "session-button:s-perch-3", "new-session-label", "chats-label", "host-badge"]) assert.ok(ids.includes(id), id);
    assert.equal(ids.filter((id) => id === "chats-label").length, 1);
    walkIcons(runtime.describeToGpui(handle.description, kit, handle, files));
    assert.ok(icons.length > 10 && icons.every((icon) => icon.markup.startsWith("<svg") && /^#[0-9a-f]{8}$/.test(icon.color)), "icons are drawn from markup in their text colour");
    const hoverOnly = ids.filter((id) => id.startsWith("session-close-button:") || id.startsWith("project-menu-button:"));
    assert.ok(hoverOnly.length > 0 && hoverOnly.every((id) => unprobed.has(id)), "hover-only buttons at rest keep their id but are not shown elements");
    assert.ok(!unprobed.has("session-button:s-perch-3"), "a shown element is recorded");
  } finally {
    handle.unmount();
  }
});

/** The records of a built tree, by engine id. */
function byId(el, out = new Map()) {
  if (typeof el === "string") return out;
  if (el.record.id) out.set(el.record.id, el.record);
  el.record.children.forEach((child) => byId(child, out));
  return out;
}

test("a row item with wrappable text can shrink below its text; nowrap and truncated text cannot", NEEDS_REFERENCES, async () => {
  const { handle, runtime } = await mountSidebar("offline-host", "light", { names: (await import("./support.mjs")).named.elements });
  try {
    const records = byId(runtime.describeToGpui(handle.description, recordingKit().kit, handle, files));
    const minW = (id) => records.get(id)?.styles.some(([name, value]) => name === "min_w" && value === 0);
    assert.ok(minW("status-heading-label:status-section-title-offline"), "the offline heading's label wraps as on the web");
    assert.ok(!minW("host-badge"), "a nowrap badge keeps its width");
  } finally {
    handle.unmount();
  }
});

test("an icon takes its button's hover colour while the pointer is over it", NEEDS_REFERENCES, async () => {
  const { handle, runtime } = await mountSidebar("by-project", "dark", { names: (await import("./support.mjs")).named.elements });
  try {
    const find = (n) => (n.name === "organize-button" ? n : (n.children ?? []).map(find).find(Boolean));
    const button = find(handle.description.root);
    assert.ok(button?.hover?.text_color, "the organize button changes its text colour on hover");
    const { kit, handlers } = recordingKit();
    const record = byId(runtime.describeToGpui(handle.description, kit, handle, files)).get("organize-button");
    const group = (record.styles ?? []).find(([name]) => name === "group")?.[1];
    assert.ok(group, "the button is a hover group");
    assert.ok(!handlers.has("organize-button:on_hover"), "the pointer is not reported to the script");
    // Each icon is drawn twice: in its colour at rest, and in the hover colour shown while the group is hovered.
    const icons = [];
    const walk = (r, shownOnHover) => {
      if (r.markup) icons.push({ color: r.color, shownOnHover });
      const toggles = r.styles?.find(([name, over]) => name === "group_hover" && over === group);
      const shown = toggles ? toggles[2].some(([name]) => name === "visible") : shownOnHover;
      r.children.forEach((c) => typeof c !== "string" && walk(c.record, shown));
    };
    walk(record, false);
    assert.ok(icons.some((i) => !i.shownOnHover && i.color !== button.hover.text_color), "at rest, its own colour");
    assert.ok(icons.some((i) => i.shownOnHover && i.color === button.hover.text_color), "over it, the hover colour");
  } finally {
    handle.unmount();
  }
});

test("lengths stacked in a column follow the exact running total on device pixels; unknown heights restart it", () => {
  const box = (style, children = []) => ({ kind: "div", style, children });
  const line = (text) => box({ whitespace: "nowrap", text_size: 12.5, line_height: 1.3 }, [{ kind: "text", text }]);
  const rows = Array.from({ length: 10 }, (_, i) => box({ pt: 3, pb: 3 }, [line(`row ${i}`)]));
  const wrapping = box({}, [{ kind: "text", text: "may wrap" }]);
  const root = box({ display: "flex", flex_direction: "col", gap_y: 2 }, [...rows, wrapping, ...rows.slice(0, 2).map((r) => ({ ...r }))]);
  const snapped = snapColumns([root], 2);
  let laid = 0;
  rows.forEach((row, i) => {
    const s = snapped.get(row);
    laid += s.mt + s.h + s.mb;
    const exact = (i + 1) * 22.25 + i * 2;
    assert.ok(Math.abs(laid - exact) <= 0.25, `row ${i}: laid ${laid}, exact ${exact}`);
    assert.equal((s.h * 2) % 1, 0, "on device pixels");
  });
  assert.equal(snapped.get(root).gap_y, 0, "the gap is carried in the margins");
  assert.equal(snapped.get(wrapping)?.h, undefined, "wrapping text keeps its own height");
  assert.equal(snapped.get(root.children[11]).h, 22.5, "the total restarts after it");
});

test("a packed row lays its items on device pixels by their measured text widths", () => {
  const box = (style, children = []) => ({ kind: "div", style, children });
  const text = (t) => ({ kind: "text", text: t });
  // Each character measures 6.3px: a chip of "ab" is 12.6 wide plus 4.25 padding each side.
  const measure = (t) => t.length * 6.3;
  const chip = () => box({ pl: 4.25, pr: 4.25, whitespace: "nowrap", text_size: 12 }, [text("ab")]);
  const chips = [chip(), chip(), chip()];
  const row = box({ display: "flex", gap_x: 3 }, chips);
  const overrides = new Map();
  snapRows([row], 2, measure, overrides);
  assert.equal(overrides.get(row).gap_x, 0, "the gap is carried in the margins");
  let laid = 0;
  chips.forEach((c, i) => {
    const o = overrides.get(c);
    laid += (o.ml ?? 0) + o.w + (o.mr ?? 0);
    assert.equal((o.w * 2) % 1, 0, "on device pixels");
    const exact = (i + 1) * 21.1 + i * 3;
    assert.ok(Math.abs(laid - exact) <= 0.25, `chip ${i}: laid ${laid}, exact ${exact}`);
  });
  // Text that may wrap, or whose width is not known, is left to GPUI.
  const wraps = box({ display: "flex" }, [box({}, [text("two words")]), box({}, [text("x")])]);
  const left = new Map();
  snapRows([wraps], 2, () => NaN, left);
  assert.equal(left.get(wraps.children[0])?.w, undefined);
});

test("a box sized by its own text neither wraps nor shrinks, and an auto margin keeps the row's gap", () => {
  const box = (style, children = []) => ({ kind: "div", style, children });
  const text = (t) => ({ kind: "text", text: t });
  // "perch" measures 36.08px, which a device pixel rounds to 36: under the line GPUI lays the text in.
  const measure = (t) => (t === "perch" ? 36.08 : 7);
  const label = box({ flex_shrink: 0 }, [text("perch")]);
  const key = box({}, [text("1")]);
  const detail = box({ ml: "auto", min_w: 0, text_ellipsis: true }, [text("/Users/dev/code/perch")]);
  const row = box({ display: "flex", gap_x: 8, whitespace: "nowrap", text_size: 12 }, [label, detail, key]);
  const overrides = new Map();
  snapRows([row], 2, measure, overrides);
  assert.equal(overrides.get(label).whitespace, "nowrap", "the label's text cannot break");
  assert.equal(overrides.get(key).whitespace, "nowrap");
  assert.equal(overrides.get(key).flex_shrink, 0, "a squeezed row cannot shrink it below its text");
  assert.equal(overrides.get(detail)?.flex_shrink, undefined, "the item that may shrink still does");
  assert.equal(overrides.get(row).gap_x, undefined, "an auto margin cannot hold the gap, so the row keeps its own");
});

test("a line that ends in an ellipsis lays the boxes inside it on device pixels; its own text is left to GPUI", () => {
  const box = (style, children = []) => ({ kind: "div", style, children });
  const text = (t) => ({ kind: "text", text: t });
  const measure = (t) => t.length * 6.3;
  const row = { display: "flex" };
  // A path's crumbs: "/" then one span per folder holding its button and a "/".
  const crumb = (name) => box(row, [box({}, [text(name)]), text("/")]);
  const crumbs = [crumb("Users"), crumb("dev")];
  const line = box({ ...row, text_ellipsis: true, whitespace: "nowrap", text_size: 11.52, flex_grow: 1 }, [text("/"), ...crumbs]);
  const overrides = new Map();
  snapRows([box(row, [line])], 2, measure, overrides);
  assert.equal(overrides.get(line.children[0])?.w, undefined, "the line's own text may be cut");
  for (const c of crumbs) {
    assert.ok(Number.isFinite(overrides.get(c)?.w), "a crumb's width is known");
    assert.ok(Number.isFinite(overrides.get(c.children[0])?.w), "its button's too");
  }
});

test("a scroller whose known content overflows its room makes room for the scrollbar", () => {
  const box = (style, children = []) => ({ kind: "div", style, children });
  const rows = Array.from({ length: 5 }, () => box({ h: 30 }));
  const list = box({ overflow_y: "scroll", pr: 4 }, rows);
  list.scrollbar = 8;
  const header = box({ h: 40 });
  const panel = box({ display: "flex", flex_direction: "col", max_h: 160 }, [header, list]);
  const heights = new Map([...rows, header].map((n) => [n, n.style.h]));
  const overrides = Object.assign(new Map(), { heights });
  scrollGutters([panel], overrides);
  assert.equal(overrides.get(list)?.pr, 12, "150 of content in 120 of room: the bar's width is added");

  const short = box({ overflow_y: "scroll" }, rows.slice(0, 3));
  short.scrollbar = 8;
  const roomy = box({ display: "flex", flex_direction: "col", max_h: 160 }, [header, short]);
  const fits = Object.assign(new Map(), { heights });
  scrollGutters([roomy], fits);
  assert.equal(fits.get(short), undefined, "content that fits takes no room");
});

test("rows whose wrapping text has no known height still overflow by what is known of them", () => {
  const box = (style, children = []) => ({ kind: "div", style, children });
  // Each row: a 20 px key chip beside a description that may wrap (its height is not known).
  const row = () => box({ display: "flex", pt: 2, pb: 2 }, [box({ h: 20 }), box({}, [{ kind: "text", text: "may wrap here" }])]);
  const chips = (rows) => rows.map((r) => r.children[0]);
  const many = Array.from({ length: 10 }, row);
  const list = box({ overflow_y: "scroll" }, many);
  list.scrollbar = 8;
  const panel = box({ display: "flex", flex_direction: "col", max_h: 200 }, [list]);
  const overrides = Object.assign(new Map(), { heights: new Map(chips(many).map((n) => [n, 20])) });
  scrollGutters([panel], overrides);
  assert.equal(overrides.get(list)?.pr, 8, "at least 240 of content in 200 of room");

  const few = Array.from({ length: 5 }, row);
  const short = box({ overflow_y: "scroll" }, few);
  short.scrollbar = 8;
  const fits = Object.assign(new Map(), { heights: new Map(chips(few).map((n) => [n, 20])) });
  scrollGutters([box({ display: "flex", flex_direction: "col", max_h: 200 }, [short])], fits);
  assert.equal(fits.get(short), undefined, "at least 120 may fit in 200: left alone");
});

test("boxes of wrapping text in whole-pixel lines keep the column's running total", () => {
  const box = (style, children = []) => ({ kind: "div", style, children });
  const items = Array.from({ length: 8 }, () => box({ pt: 7.2, pb: 7.2, line_height: "16px", text_size: 13.12 }, [{ kind: "text", text: "may wrap here" }]));
  const root = box({ pt: 4.8 }, items);
  const snapped = snapColumns([root], 2);
  let laid = snapped.get(root).pt;
  items.forEach((item, i) => {
    const s = snapped.get(item);
    laid += s.pt + 16 + s.pb;
    const exact = 4.8 + (i + 1) * 30.4;
    assert.ok(Math.abs(laid - exact) <= 0.25, `item ${i}: laid ${laid}, exact ${exact}`);
    assert.equal(s.h, undefined, "its height stays GPUI's");
  });
});

test("a row in a box sized by its content sizes a growing item by its content", () => {
  const box = (style, children = []) => ({ kind: "div", style, children });
  const field = { kind: "input", style: { flex_grow: 1, flex_basis: 0, min_w: 0 }, children: [] };
  const row = box({ display: "flex" }, [field, box({})]);
  const menu = box({ position: "absolute", left: 10, top: 10 }, [row]);
  const overrides = new Map();
  shrinkWrapBases([menu], overrides);
  assert.equal(overrides.get(field)?.flex_basis, "auto");
  const sized = box({ position: "absolute", left: 10, top: 10, w: 200 }, [box({ display: "flex" }, [{ ...field }])]);
  const kept = new Map();
  shrinkWrapBases([sized], kept);
  assert.equal(kept.size, 0, "a box with a width of its own leaves the basis alone");
});

test("a row in a column that does not stretch it is as wide as its content, so its `flex-1` item keeps its content size", () => {
  const field = { kind: "input", style: { flex_grow: 1, flex_basis: "0%", min_w: 0 } };
  const form = (style) => ({ kind: "div", style: { display: "flex", ...style }, children: [field, { kind: "div", style: {} }] });
  const column = (items, kid) => ({ kind: "div", style: { display: "flex", flex_direction: "col", ...(items && { items }) }, children: [kid] });
  const basis = (root) => { const o = new Map(); shrinkWrapBases([root], o); return o.get(field)?.flex_basis; };
  assert.equal(basis(column("end", form({}))), "auto", "items-end shrinks the form to its content");
  assert.equal(basis(column(undefined, form({ self: "start" }))), "auto", "self-start does too");
  assert.equal(basis(column(undefined, form({}))), undefined, "a stretched form shares out the room it has");
  assert.equal(basis(column("end", form({ w: 300 }))), undefined, "so does one with a width of its own");
  assert.equal(basis(column("end", form({ flex_wrap: "wrap" }))), undefined, "a wrapping row breaks by the room the column has");
  assert.equal(basis(column("end", form({ w: "100%" }))), undefined, "a row that is as wide as its column has a width of its own");
  assert.equal(basis(column("end", form({ min_w: 600 }))), undefined, "a row with a minimum width is not as wide as its content");
  const popover = { kind: "div", style: { position: "absolute", left: 10, top: 10, display: "flex", flex_wrap: "wrap" }, children: [form({})] };
  assert.equal(basis(popover), "auto", "an absolute popover still sizes its form from content, wrapping or not");
  const inner = (kid) => column("end", { kind: "div", style: { display: "flex", flex_direction: "col" }, children: [kid] });
  assert.equal(basis(inner(form({}))), undefined, "a row in a box that is content-sized may be stretched wider by a sibling");
  assert.equal(basis(inner(form({ flex_wrap: "wrap" }))), undefined, "and a wrapping one breaks by the room it has");
});

test("text that breaks anywhere is broken as a browser does where its box's width is known", () => {
  const text = { kind: "text", text: "Discard all in /a/long-path/xyzxyzxyzxyz?" };
  const message = { kind: "div", break_anywhere: true, style: { text_size: 10, line_height: 1.5 }, children: [text] };
  const panel = { kind: "div", style: { display: "flex", flex_direction: "col", w: 120, pl: 10, pr: 10 }, children: [message] };
  const overrides = new Map();
  // Every character is 6px wide: 16 to a 100px line.
  breakLines([panel], (t) => t.length * 6, overrides);
  // The path moves to its own line, breaks after its hyphen, and a word longer than a line breaks anywhere.
  assert.equal(overrides.get(text).text, "Discard all in\n/a/long-\npath/xyzxyzxyzxy\nz?");
  assert.equal(overrides.get(message).h, 4 * 15, "four lines of CSS line height");
  const unknown = new Map();
  breakLines([{ ...panel, style: { display: "flex", flex_direction: "col" } }], (t) => t.length * 6, unknown);
  assert.equal(unknown.size, 0, "no width, no breaks");
});

test("a named text run in a flex column is as wide as its glyphs, where its alignment puts it", () => {
  const { kit } = recordingKit();
  const column = (text_align) => ({
    kind: "div", id: "b", range_name: "name", style: { display: "flex", flex_direction: "col", text_align },
    children: [{ kind: "text", text: "perch" }, { kind: "div", id: "s", style: {}, children: [{ kind: "text", text: "/work" }] }],
  });
  const runBox = (align) => {
    const built = toGpui(column(align), kit, {}, files, false, false, null, { text_align: align }).record;
    return built.children.map((c) => c.record).find((c) => c?.id === "name");
  };
  assert.deepEqual(runBox("left").styles.map(([name]) => name), ["self_start", "max_w"]);
  assert.deepEqual(runBox("center").styles.map(([name]) => name), ["self_center", "max_w"]);
  const row = toGpui({ ...column("left"), style: { display: "flex" } }, kit, {}, files).record;
  assert.deepEqual(row.children.map((c) => c.record).find((c) => c?.id === "name").styles, [], "a row lays it out as it is");
});

test("only plain inline text elements join their line; a named one or one with a margin stays a box", NEEDS_REFERENCES, async () => {
  const { handle, runtime } = await mountSidebar("folded-rollup", "dark");
  handle.unmount();
  const { jsx } = await import("../../../mods/react-runtime/react/jsx-runtime.js");
  const Line = () => jsx("div", { children: [
    jsx("p", { children: ["Run ", jsx("code", { children: "perch" }), " here"] }),
    jsx("p", { children: ["Instructions ", jsx("span", { "data-testid": "count", children: "3 / 10" })] }),
    jsx("p", { children: ["Working", jsx("span", { style: { marginLeft: "4px" }, children: "2" })] }),
  ] });
  const line = runtime.mount(globalThis.perch, Line, {});
  try {
    const paragraphs = [];
    const walk = (n) => { if (n.meta?.tag === "p") paragraphs.push(n); (n.children ?? []).forEach(walk); };
    walk(line.description.root);
    const [code, named, badge] = paragraphs;
    assert.deepEqual(code.children.map((c) => c.kind === "text" ? c.text : c.meta.tag), ["Run perch here"]);
    assert.equal(named.children.find((c) => c.meta)?.meta.attrs["data-testid"], "count");
    assert.equal(badge.children.find((c) => c.meta)?.style.ml, 4);
  } finally {
    line.unmount();
  }
});

test("a box over the page takes the wheel: an overlay root and a pointer-taking card do, a pass-through overlay does not", () => {
  const wheelOn = (node, overlay) => {
    const { kit, handlers } = recordingKit();
    toGpui({ kind: "div", children: [], style: {}, ...node }, kit, { document: null }, files, overlay);
    return [...handlers.keys()].some((key) => key.endsWith(":on_scroll_wheel"));
  };
  assert.equal(wheelOn({ id: 1 }, true), true, "a dialog's backdrop");
  assert.equal(wheelOn({ id: 2, pointer_none: true }, true), false, "a toast stack lets the wheel through");
  assert.equal(wheelOn({ id: 3, blocks_pointer: true }, false), true, "a toast card");
  assert.equal(wheelOn({ id: 4 }, false), false, "a plain box");
});

test("a scroll area that asks for `data-scroll-edges` is watched by the host, not called for each wheel step", () => {
  const built = (attrs) => {
    const { kit, handlers } = recordingKit();
    const area = toGpui({ kind: "div", id: 7, children: [], style: { overflow_y: "scroll" }, events: ["scroll"], meta: { tag: "div", attrs } }, kit, { document: null }, files).record;
    return { keys: [...handlers.keys()].filter((key) => key.endsWith(":on_scroll_wheel") || key.endsWith(":on_scroll_edges")), area };
  };
  assert.deepEqual(built({}).keys, ["~7:on_scroll_wheel"], "a plain listener is called for each wheel step");
  const watched = built({ "data-scroll-edges": "", "data-keep-place": "b12" });
  assert.deepEqual(watched.keys, ["~7:on_scroll_edges"], "a watched area runs no script per wheel step");
  assert.deepEqual(watched.area.styles.find(([name]) => name === "keep_place"), ["keep_place", "b12"], "and keeps its place when the token changes");
  assert.equal(built({}).area.styles.some(([name]) => name === "keep_place"), false);
});

/** A gpui-kit stand-in with `reuse`: each element has an id, and the elements of the published description can be
 * taken into the next one (`commit` publishes, as the engine's view does). */
function retainingKit() {
  let next = 0;
  let generation = 0;
  let committed = new Map();
  let open = new Map();
  const state = { reused: 0 };
  const wrap = (record) => {
    open.set(record.uid, record);
    const proxy = new Proxy(record, {
      get(target, name) {
        if (name === "record") return target;
        if (name === "__id") return target.uid;
        return (...args) => {
          if (name === "id") target.id = args[0];
          else if (name === "child") target.children.push(args[0]);
          else if (["hover", "focus", "active"].includes(name)) { const style = make("style"); args[0](style); target.styles.push([name, style.record.styles]); }
          else if (name === "group_hover") { const style = make("style"); args[1](style); target.styles.push([name, args[0], style.record.styles]); }
          else if (!name.startsWith("on_")) target.styles.push([name, ...args]);
          return proxy;
        };
      },
    });
    return proxy;
  };
  const make = (kind, arg) => wrap({ uid: ++next, kind, arg, id: null, children: [], styles: [] });
  const kit = {
    div: () => make("div"),
    image: (path) => make("image", path),
    renderGeneration: () => generation,
    reuse: (uid, from) => {
      const record = from === generation - 1 ? committed.get(uid) : null;
      if (!record) return null;
      state.reused++;
      // Its subtree comes along, as the engine copies it.
      const keep = (r) => { if (r?.uid) { open.set(r.uid, r); r.children.forEach((c) => keep(c?.record)); } };
      keep(record);
      return wrap(record);
    },
  };
  const commit = () => { committed = open; open = new Map(); generation++; };
  return { kit, commit, state };
}

/** Elements as plain data. */
const plain = (el) => {
  if (typeof el === "string") return el;
  const r = el.record;
  return { kind: r.kind, arg: r.arg, id: r.id, markup: r.markup, color: r.color, styles: (r.styles ?? []).map((s) => JSON.stringify(s)), children: (r.children ?? []).map(plain) };
};

test("a kept node in new surroundings is drawn again: an inherited colour, a margin its column moved", () => {
  const box = (style, children = []) => ({ kind: "div", id: Math.random(), style, children });
  const icon = { kind: "svg", id: 7, markup: "<svg/>", style: { w: 10, h: 10 } };
  const kept = box({ h: 10.25 }, [icon]);
  const page = (color, above) => ({ root: box({ display: "flex", flex_direction: "col", text_color: color }, [box({ h: above }), kept]), overlays: [] });
  const iconFiles = { icon: (id, markup, color) => ({ record: { id, markup, color, children: [] } }) };
  const { kit, commit, state } = retainingKit();
  const handle = {};
  const draw = (description) => { const out = plain(describeToGpui(description, kit, handle, iconFiles, 2)); commit(); return out; };
  const scratch = (description) => plain(describeToGpui(structuredClone(description), retainingKit().kit, {}, iconFiles, 2));
  draw(page("#111111ff", 10.1));
  const same = page("#111111ff", 10.1);
  assert.deepEqual(draw(same), scratch(same));
  assert.ok(state.reused > 0, "the same surroundings keep it");
  // Its height lands on another device pixel below a sibling of another fraction; then another colour.
  for (const next of [page("#111111ff", 10.4), page("#222222ff", 10.4)]) {
    state.reused = 0;
    assert.deepEqual(draw(next), scratch(next));
  }
});

test("drawing again keeps unchanged subtrees and draws what drawing from scratch draws", NEEDS_REFERENCES, async () => {
  const { handle, runtime } = await mountSidebar("by-project", "dark");
  try {
    const measure = (text, font) => text.length * font.size * 0.55;
    const withMeasure = { ...files, measure };
    const { kit, commit, state } = retainingKit();
    runtime.describeToGpui(handle.description, kit, handle, withMeasure, 2);
    commit();
    // Folding a project: its rows go, the others stay as they were.
    const header = namedInstances(tree(handle.description)).instances.find((i) => i.def.name === "project-header");
    handle.click(header.el.node.id);
    const kept = runtime.describeToGpui(handle.description, kit, handle, withMeasure, 2);
    commit();
    assert.ok(state.reused > 0, "unchanged subtrees are taken from the last description");
    // The same description with no node in common with any drawn so far: nothing kept, nothing remembered.
    const scratch = runtime.describeToGpui(structuredClone(handle.description), retainingKit().kit, { ...handle, retained: undefined }, withMeasure, 2);
    assert.deepEqual(plain(kept), plain(scratch));
  } finally {
    handle.unmount();
  }
});

/** Every element record in a built tree. */
const records = (el) => (typeof el === "string" ? [] : [el.record, ...el.record.children.flatMap(records)]);
const tipOf = (record) => (record.styles ?? []).find(([name]) => name === "tooltip")?.[1];

test("a title, or the aria-label of an icon-only button, is the node's tooltip and gives it an id", async () => {
  const { runtime } = await loadSidebar();
  const { createElement: h } = await import("react");
  const icon = h("svg", { width: 8, height: 8, viewBox: "0 0 8 8" }, h("path", { d: "M0 0h8" }));
  function Probe() {
    return h("div", null,
      h("button", { type: "button", title: "Close" }, "x"),
      h("button", { type: "button", "aria-label": "Refresh" }, icon),
      h("button", { type: "button", "aria-label": "Reload" }, "Reload"),
      h("span", null, "no tip"),
      h("span", { "data-overflow-title": "a-long-name.md" }, "a-long-name.md"));
  }
  const perch = { isMac: true, render() {}, error: (e) => { throw e; } };
  const handle = runtime.mount(perch, Probe, { container: { width: 200, height: 100 } });
  try {
    await new Promise((r) => setTimeout(r, 0));
    const { kit } = recordingKit();
    const tipped = records(describeToGpui(handle.description, kit, handle, files)).filter(tipOf);
    assert.deepEqual(tipped.map(tipOf).sort(), ["Close", "Refresh", "a-long-name.md"], "a button with its own text and a plain span get none");
    // A name's own text as its tooltip is shown only while the name is cut short; a title always is.
    const overflowOnly = (record) => (record.styles ?? []).find(([name]) => name === "tooltip")?.[2];
    assert.deepEqual(tipped.map((record) => [tipOf(record), overflowOnly(record)]).sort(), [["Close", false], ["Refresh", false], ["a-long-name.md", true]]);
    for (const record of tipped) assert.ok(record.id, `the tooltip of ${tipOf(record)} needs an element with an id`);
  } finally {
    handle.unmount();
  }
});

test("a row hears the pointer as on the web: onMouseMove on a move, onMouseEnter/onMouseLeave as it crosses, without bubbling", async () => {
  const { runtime } = await loadSidebar();
  const { createElement: h } = await import("react");
  const seen = [];
  function Probe() {
    return h("div", { "data-testid": "list", onMouseEnter: () => seen.push("list enter") },
      h("button", { type: "button", "data-testid": "moved", onMouseMove: () => seen.push("move") }, "a"),
      h("button", { type: "button", "data-testid": "crossed", onMouseEnter: () => seen.push("enter"), onMouseLeave: () => seen.push("leave") }, "b"));
  }
  const perch = { isMac: true, render() {}, error: (e) => { throw e; } };
  const handle = runtime.mount(perch, Probe, { container: { width: 200, height: 100 } });
  try {
    await new Promise((r) => setTimeout(r, 0));
    const { kit, handlers } = recordingKit();
    describeToGpui(handle.description, kit, handle, files);
    const handler = (testId, name) => handlers.get([...handlers.keys()].find((key) => key.endsWith(`:${testId}:${name}`)));
    handler("moved", "on_mouse_move")({ position: { x: 4, y: 4 } }, cx());
    handler("crossed", "on_hover")(true, cx());
    handler("crossed", "on_hover")(false, cx());
    assert.deepEqual(seen, ["move", "enter", "leave"], "the list's own enter is not run by a row's");
  } finally {
    handle.unmount();
  }
});

test("a node whose title changed is drawn again, and the nodes around it that did not change are kept", () => {
  const tipped = (title) => ({ kind: "div", id: 1, style: {}, children: [], meta: { tag: "button", attrs: { title } } });
  const sibling = { kind: "div", id: 2, style: {}, children: [] };
  const page = (title) => ({ root: { kind: "div", id: 0, style: {}, children: [tipped(title), sibling] }, overlays: [] });
  const { kit, commit, state } = retainingKit();
  const handle = {};
  const draw = (description) => { const out = records(describeToGpui(description, kit, handle, files, 2)).map(tipOf).filter(Boolean); commit(); return out; };
  assert.deepEqual(draw(page("Zoom 110%")), ["Zoom 110%"]);
  assert.deepEqual(draw(page("Zoom 120%")), ["Zoom 120%"]);
  assert.ok(state.reused > 0, "the unchanged sibling is kept");
});

test("a press, a click and a right-click carry the keys held, as a browser's ⌘-, ⇧- and ⌃-click do", async () => {
  const { runtime } = await loadSidebar();
  const { createElement: h } = await import("react");
  const heard = [];
  const keys = (type) => (e) => heard.push([type, e.metaKey, e.ctrlKey, e.shiftKey, e.altKey]);
  const Probe = () => h("button", { type: "button", "data-testid": "b", onPointerDown: keys("pointerdown"), onClick: keys("click"), onContextMenu: keys("contextmenu") }, "Row");
  const handle = runtime.mount({ isMac: true, render() {}, error: (e) => { throw e; } }, Probe, { container: { width: 200, height: 100 } });
  try {
    const { kit, handlers } = recordingKit();
    runtime.describeToGpui(handle.description, kit, handle, files);
    const id = [...handlers.keys()].find((key) => key.endsWith(":b:on_click")).slice(0, -":on_click".length);
    const at = { position: { x: 5, y: 5 }, click_count: 1 };
    handlers.get(`${id}:on_mouse_down:left`)({ ...at, button: "left", modifiers: { platform: true } }, cx());
    handlers.get(`${id}:on_click`)({ ...at, modifiers: { shift: true } }, cx());
    handlers.get(`${id}:on_mouse_down:right`)({ ...at, button: "right", modifiers: { control: true, alt: true } }, cx());
    handlers.get(`${id}:on_click`)({ ...at }, cx());
    assert.deepEqual(heard, [
      ["pointerdown", true, false, false, false],
      ["click", false, false, true, false],
      ["contextmenu", false, true, false, true],
      ["click", false, false, false, false],
    ]);
  } finally {
    handle.unmount();
  }
});

test("an outline is one absolute box over the node: no listeners, rounded as the node plus its distance out, named while tests probe", () => {
  const node = { kind: "div", id: 7, style: { rounded: 6 }, meta: { attrs: { "data-testid": "ok" } }, outline: { w: 2, offset: -2, color: "#112233ff" }, children: [{ kind: "text", text: "ok" }] };
  const { kit, handlers } = recordingKit();
  const ringOf = (built) => built.record.children.at(-1).record;
  const probed = ringOf(toGpui(node, kit, {}, { ...files, probing: () => true }));
  assert.deepEqual(probed.styles.map((s) => s.join(":")), ["absolute", "top:0", "right:0", "bottom:0", "left:0", "border_t:2", "border_r:2", "border_b:2", "border_l:2", "border_color:#112233ff", "rounded:6"]);
  assert.equal(probed.id, "~focus-ring:ok");
  assert.equal(handlers.size, 0, "the ring takes no press");
  // Over a border the ring starts outside the padding box by the border's width.
  const bordered = ringOf(toGpui({ ...node, style: { ...node.style, border_t: 1, border_l: 1 } }, kit, {}, files));
  assert.deepEqual(bordered.styles.filter(([k]) => ["top", "left", "right"].includes(k)), [["top", -1], ["right", 0], ["left", -1]]);
  // ... and by the border the device pixels made of it.
  const snappedNode = { ...node, style: { ...node.style, border_t: 1 } };
  const snapped = new Map([[snappedNode, { border_t: 1.5, border_l: 0.5 }]]);
  assert.deepEqual(ringOf(toGpui(snappedNode, kit, {}, files, false, false, null, {}, false, snapped)).styles.filter(([k]) => ["top", "left"].includes(k)), [["top", -1.5], ["left", -0.5]]);
  assert.equal(ringOf(toGpui(node, kit, {}, files)).id, null, "not named unless tests probe");
  assert.equal(toGpui(node, kit, {}, files).record.children.length, 2, "the text, then the ring");
  // A ring outside the box (a positive offset) is as much further out, and its corners as much rounder.
  const out = ringOf(toGpui({ ...node, outline: { w: 2, offset: 1, color: "#112233ff" } }, kit, {}, files));
  assert.deepEqual(out.styles.filter(([k]) => ["top", "rounded"].includes(k)), [["top", -3], ["rounded", 9]]);
  // A node with no outline has none.
  assert.equal(toGpui({ ...node, outline: undefined }, kit, {}, files).record.children.length, 1);
});

test("a kept subtree does not keep a ring that has gone or miss one that came", () => {
  const box = (style, children = []) => ({ kind: "div", id: Math.random(), style, children });
  const kept = box({ h: 10, rounded: 4 }, [box({ w: 5 })]);
  const page = { root: kept, overlays: [] };
  const { kit, commit, state } = retainingKit();
  const handle = {};
  const draw = () => { const out = plain(describeToGpui(page, kit, handle, files, 2)); commit(); return out; };
  const scratch = () => plain(describeToGpui(structuredClone(page), retainingKit().kit, {}, files, 2));
  draw();
  assert.deepEqual(draw(), scratch());
  assert.ok(state.reused > 0, "unchanged, it is kept");
  kept.outline = { w: 2, offset: -2, color: "#112233ff" };
  assert.deepEqual(draw(), scratch());
  assert.equal(JSON.stringify(draw()).includes("border_color"), true, "the ring appeared");
  delete kept.outline;
  assert.deepEqual(draw(), scratch());
  assert.equal(JSON.stringify(draw()).includes("border_color"), false, "the ring went");
});

test("tabbing from one control to the next moves the ring through kept frames: the old id goes, the new one comes", async () => {
  const { runtime } = await loadSidebar();
  const { createElement: h } = await import("react");
  const perch = { isMac: true, theme: () => ({ accent: "#ff8800" }), render() {}, error: (e) => { throw e; } };
  const handle = runtime.mount(perch, () => h("div", {}, h("button", { "data-testid": "a" }, "a"), h("button", { "data-testid": "b" }, "b")), { container: { width: 200, height: 100 } });
  await new Promise((r) => setTimeout(r, 0));
  try {
    const { kit, commit, state } = retainingKit();
    const rings = () => { const out = []; const walk = (el) => { if (typeof el === "string") return; if (String(el.record.id).startsWith("~focus-ring:")) out.push(el.record.id); el.record.children.forEach(walk); }; walk(runtime.describeToGpui(handle.description, kit, handle, { ...files, probing: () => true }, 2)); commit(); return out; };
    assert.deepEqual(rings(), []);
    handle.key({ key: "Tab" });
    assert.deepEqual(rings(), ["~focus-ring:a"]);
    handle.key({ key: "Tab" });
    assert.deepEqual(rings(), ["~focus-ring:b"]);
    assert.ok(state.reused > 0, "unchanged parts were kept");
  } finally { handle.unmount(); }
});

test("a press on a check box focuses it without a focus ring; Tab then shows one", async () => {
  const { runtime } = await loadSidebar();
  const { createElement: h } = await import("react");
  const perch = { isMac: true, theme: () => ({ accent: "#ff8800" }), render() {}, error: (e) => { throw e; } };
  const handle = runtime.mount(perch, () => h("div", {}, h("input", { type: "checkbox", "data-testid": "c", onChange: () => {} })), { container: { width: 200, height: 100 } });
  await new Promise((r) => setTimeout(r, 0));
  const ring = () => { handle.describe(); const walk = (n) => (n.meta?.attrs?.["data-testid"] === "c" ? n : (n.children ?? []).map(walk).find(Boolean)); return walk(handle.description.root).outline; };
  try {
    const { kit, handlers } = recordingKit();
    runtime.describeToGpui(handle.description, kit, handle, files);
    const press = [...handlers].find(([key]) => key.endsWith(":on_mouse_down:left"));
    press[1]({}, cx());
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(handle.document.activeElement.props["data-testid"], "c", "the press focused it");
    assert.equal(ring(), undefined, "a press shows no ring");
    handle.key({ key: "Tab" });
    handle.key({ key: "Tab", shiftKey: true });
    assert.ok(ring(), "a key shows it");
    press[1]({}, cx());
    assert.equal(ring(), undefined, "a press on a box the keyboard had focused hides it");
  } finally { handle.unmount(); }
});
