// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { CodeBlock } from "./CodeBlock";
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
  expect(wide.querySelectorAll("[role=row]")).toHaveLength(1 + MAX_UI_ELEMENTS / 20);
  expect(wide.querySelector("[data-ui-rest]")?.textContent).toBe(`${200 - MAX_UI_ELEMENTS / 20} more rows not shown`);
  // Tiles cost 4, so 100 of 200 fit; the steps after them get nothing left but their line.
  const items = (f: (i: number) => object) => Array.from({ length: 200 }, (_, i) => f(i));
  const lists = parseUi(JSON.stringify([
    { type: "stats", items: items((i) => ({ label: `l${i}`, value: i })) },
    { type: "steps", items: items((i) => ({ text: `s${i}` })) },
  ]))!;
  const host = render(<PerchUi blocks={lists} />);
  expect(host.querySelectorAll("[data-ui=stats] > div:not([data-ui-rest])")).toHaveLength(MAX_UI_ELEMENTS / 4);
  expect(host.querySelectorAll("li[data-state]")).toHaveLength(0);
  expect([...host.querySelectorAll("[data-ui-rest]")].map((e) => e.textContent)).toEqual([`${200 - MAX_UI_ELEMENTS / 4} more tiles not shown`, "200 more steps not shown"]);
  // A small block draws whole, with no line.
  const small = render(<PerchUi blocks={parseUi('{"type":"steps","items":[{"text":"a"}]}')!} />);
  expect(small.querySelector("[data-ui-rest]")).toBeNull();
});

it("shows a fenced block's code with its language and a copy button", () => {
  const host = render(<CodeBlock lang="ts" text={"const a = 1;\nconst b = 2;"} />);
  expect(host.querySelector("pre")?.textContent).toBe("const a = 1;\nconst b = 2;");
  expect(host.textContent).toContain("ts");
  expect(host.querySelector("[data-testid=copy-code]")).not.toBeNull();
});
