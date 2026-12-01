// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { CodeBlock } from "./CodeBlock";
import { ChatMarkdown } from "./ChatMarkdown";
import { MAX_UI_ELEMENTS, PerchUi } from "./UiBlocksView";
import { parseUi } from "./uiBlocks";
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function render(node: React.ReactNode): HTMLDivElement {
  const host = document.createElement("div");
  document.body.append(host);
  act(() => createRoot(host).render(node));
  return host;
}

it("draws every string as text: markup and links in a block stay inert", () => {
  const blocks = parseUi(JSON.stringify([
    { type: "callout", tone: "warning", title: "<img src=x onerror=alert(1)>", text: "[a](javascript:alert(1)) <b>bold</b>" },
    { type: "table", columns: ["<i>c</i>"], rows: [["<script>x</script>"]] },
    { type: "stats", items: [{ label: "L", value: "1" }] },
    { type: "steps", items: [{ text: "t", state: "done" }] },
    { type: "bars", items: [{ label: "a", value: 2 }, { label: "b", value: -1 }] },
  ]))!;
  const host = render(<PerchUi blocks={blocks} />);
  expect(host.querySelector("img, script, a, b, i")).toBeNull();
  expect(host.textContent).toContain("<img src=x onerror=alert(1)>");
  expect(host.querySelectorAll("[role=table] [role=cell]")).toHaveLength(1);
  expect(host.querySelector("[role=columnheader]")?.textContent).toBe("<i>c</i>");
});

it("draws its blocks' items up to its element budget, in order, and says how many each leaves out", () => {
  const columns = Array.from({ length: 20 }, (_, c) => `c${c}`);
  const table = parseUi(JSON.stringify({ type: "table", columns, rows: Array.from({ length: 200 }, (_, r) => columns.map((c) => `${r}${c}`)) }))!;
  const wide = render(<PerchUi blocks={table} />);
  // The table's box, header and lines take 25 elements and each row 21: 17 rows fit in 400.
  expect(MAX_UI_ELEMENTS).toBe(400);
  expect(wide.querySelectorAll("[role=row]")).toHaveLength(1 + 17);
  expect(wide.querySelector("[data-ui-rest]")?.textContent).toBe("183 more rows not shown");
  expect(wide.querySelector("[role=table] [data-ui-rest]")).toBeNull();
  // A tile is 4 elements and the tiles' box with its line 2, so 99 of 200 fit; the steps after them do not fit at all.
  const items = (f: (i: number) => object) => Array.from({ length: 200 }, (_, i) => f(i));
  const lists = parseUi(JSON.stringify([
    { type: "stats", items: items((i) => ({ label: `l${i}`, value: i })) },
    { type: "steps", items: items((i) => ({ text: `s${i}` })) },
  ]))!;
  const host = render(<PerchUi blocks={lists} />);
  expect(host.querySelectorAll("[data-ui=stats] > div:not([data-ui-rest])")).toHaveLength(99);
  expect(host.querySelectorAll("li[data-state]")).toHaveLength(0);
  expect([...host.querySelectorAll("[data-ui-rest]")].map((e) => e.textContent)).toEqual(["101 more tiles not shown", "1 more block not shown"]);
  // A block that does not fit in what is left is left out, with the ones after it, and the message says so.
  const callout = { type: "callout", text: "Saved" };
  const left = render(<PerchUi blocks={parseUi(JSON.stringify([callout, { type: "table", columns, rows: [] }, callout]))!} budget={10} />);
  expect(left.querySelectorAll("[data-ui]")).toHaveLength(1);
  expect(left.querySelector("[data-ui-rest]")?.textContent).toBe("2 more blocks not shown");
  // A row longer than the most columns is drawn that wide, its header too.
  const long = render(<PerchUi blocks={parseUi(JSON.stringify({ type: "table", columns: ["a"], rows: [Array.from({ length: 5000 }, (_, c) => `${c}`)] }))!} />);
  expect(long.querySelectorAll("[role=columnheader]")).toHaveLength(20);
  expect(long.querySelectorAll("[role=cell]")).toHaveLength(20);
  expect([...long.querySelectorAll("[data-ui-rest]")].map((e) => e.textContent)).toEqual(["4980 more columns not shown"]);
  // A message's blocks share the budget: of two fences of 200 tiles, the second draws none and says so.
  const many = JSON.stringify({ type: "stats", items: items((i) => ({ label: `l${i}`, value: i })) });
  const message = render(<ChatMarkdown text={`\`\`\`perch-ui\n${many}\n\`\`\`\n\n\`\`\`perch-ui\n${many}\n\`\`\``} />);
  expect([...message.querySelectorAll("[data-ui=stats]")].map((s) => s.querySelectorAll(":scope > div:not([data-ui-rest])").length)).toEqual([99, 0]);
  // At most 20 fences of a message are drawn as blocks; a later one is the code it is.
  const fences = render(<ChatMarkdown text={Array.from({ length: 22 }, () => "```perch-ui\n{\"type\":\"callout\",\"text\":\"x\"}\n```").join("\n\n")} />);
  expect(fences.querySelectorAll("[data-testid=native-cli-perch-ui]")).toHaveLength(20);
  expect(fences.querySelectorAll("pre")).toHaveLength(2);
  // A small block draws whole, with no line.
  const small = render(<PerchUi blocks={parseUi('{"type":"steps","items":[{"text":"a"}]}')!} />);
  expect(small.querySelector("[data-ui-rest]")).toBeNull();
});

it("keeps a wide table readable: each column has a least width and the block scrolls the table sideways", () => {
  // 20 columns need 20 x 1.5rem of padding alone, more than a phone's width: without a least width each column would be
  // crushed to its padding, and a block that clips would hide the rest.
  const columns = Array.from({ length: 20 }, (_, c) => `Column ${c}`);
  const host = render(<PerchUi blocks={parseUi(JSON.stringify({ type: "table", columns, rows: [columns.map((_, c) => (c ? `cell ${c}` : "id"))] }))!} />);
  const block = host.querySelector<HTMLElement>("[data-ui=table]")!;
  expect(block.className).toContain("overflow-x-auto");
  expect(block.className).not.toContain("overflow-hidden");
  expect(block.tabIndex, "a keyboard can reach and scroll it").toBe(0);
  expect([block.getAttribute("role"), block.getAttribute("aria-label")]).toEqual(["region", "Table"]);
  // "Column 0" and "id": a share of 8 characters, so 4.8em of text; "Column 12" and "cell 12" are capped at 8 too.
  const cells = [...host.querySelectorAll<HTMLElement>("[role=columnheader], [role=cell]")];
  expect(cells).toHaveLength(40);
  for (const cell of cells) expect(cell.style.minWidth).toBe("calc(4.8em + 1.5rem)");
  // The rows are as wide as all those columns, so their fill and line reach the last one.
  expect(host.querySelector<HTMLElement>("[role=table]")!.style.minWidth).toBe("calc(96em + 30rem)");
  // A short column needs less: a share of 4 characters.
  const narrow = render(<PerchUi blocks={parseUi('{"type":"table","columns":["#"],"rows":[["1"]]}')!} />);
  expect(narrow.querySelector<HTMLElement>("[role=cell]")!.style.minWidth).toBe("calc(2.4em + 1.5rem)");
  expect(narrow.querySelector<HTMLElement>("[role=table]")!.style.minWidth).toBe("calc(2.4em + 1.5rem)");
});

it("shows a fenced block's code with its language and a copy button", () => {
  const host = render(<CodeBlock lang="ts" text={"const a = 1;\nconst b = 2;"} />);
  expect(host.querySelector("pre")?.textContent).toBe("const a = 1;\nconst b = 2;");
  expect(host.textContent).toContain("ts");
  expect(host.querySelector("[data-testid=copy-code]")).not.toBeNull();
});
