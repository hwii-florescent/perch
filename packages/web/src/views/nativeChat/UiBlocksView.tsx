import { cn } from "../../lib/cn";
import type { Tone, UiBlock } from "./uiBlocks";

const TONE_TEXT: Record<Tone, string> = { info: "text-accent", success: "text-green", warning: "text-yellow", error: "text-red" };
const TONE_EDGE: Record<Tone, string> = { info: "border-l-accent", success: "border-l-green", warning: "border-l-yellow", error: "border-l-red" };
const STEP_MARK = { todo: "○", doing: "◐", done: "✓", failed: "✕" } as const;
const STEP_TEXT = { todo: "text-subtext-0", doing: "text-accent", done: "text-green", failed: "text-red" } as const;
const CELL = "min-w-0 basis-0 px-3 py-[0.35em]";
/** The most a `PerchUi` draws, in elements (a table cell 1, a step 3, a tile 4, a bar 5), spent block by block in
 * order: a block past it draws its first items and says how many it leaves out. The native client describes every
 * element in script, and a table of 200 rows of 20 columns, or 200 tiles, steps and bars, took that past its 50 ms
 * render budget. ponytail: per block list; a message with several large blocks in separate fences can still pass it. */
export const MAX_UI_ELEMENTS = 400;

/** How a table's columns share its width: by the length of each column's longest text, from 4 to 30 characters'
 * worth. Every row is a flex row with the same shares, so its cells line up without a table layout, which the native
 * runtime does not have; a column is as wide on both clients. */
function columnShares(columns: string[], rows: string[][]): number[] {
  const count = Math.max(columns.length, ...rows.map((row) => row.length));
  return Array.from({ length: count }, (_, c) => Math.min(30, Math.max(4, (columns[c] ?? "").length, ...rows.map((row) => (row[c] ?? "").length))));
}

/** The line under a block that does not draw all of its items. */
const Rest = ({ count, noun, className }: { count: number; noun: string; className?: string }) =>
  count > 0 ? <div className={cn("text-subtext-0", className)} data-ui-rest>{count} more {noun}{count === 1 ? "" : "s"} not shown</div> : null;

/** Draws an agent's `perch-ui` blocks (`uiBlocks.ts`) with the app's own tokens, on the web and natively (the native
 * `Markdown` lifts them with `uiSegments`). Text only. Each block's box says its type (`data-ui`). Flex rows only:
 * the native runtime draws a grid as one column and has no table layout. Its top margin is the one `chat.css` gives a
 * part after another (`* + *`, which the native cascade does not read), so it sits the same on both clients. */
export function PerchUi({ blocks }: { blocks: UiBlock[] }) {
  let budget = MAX_UI_ELEMENTS;
  /** The first of `items` that fit in what is left, each costing `cost` elements. */
  const take = <T,>(items: T[], cost: number): T[] => {
    const shown = items.slice(0, Math.floor(budget / cost));
    budget -= shown.length * cost;
    return shown;
  };
  return <div className="mt-[0.5em] mb-2 flex flex-col gap-2 text-[0.9em]" data-testid="native-cli-perch-ui">
    {blocks.map((b, index) => {
      switch (b.type) {
        case "callout":
          return <div key={index} data-ui="callout" role="note" className={cn("rounded-soft border-l-[3px] bg-surface-0 px-3 py-2", TONE_EDGE[b.tone])}>
            {b.title && <strong className={cn("block font-semibold", TONE_TEXT[b.tone])}>{b.title}</strong>}
            <span className="whitespace-pre-wrap">{b.text}</span>
          </div>;
        case "stats": {
          const items = take(b.items, 4);
          return <div key={index} data-ui="stats" className="flex flex-wrap gap-2">
            {items.map((item, i) => <div key={i} className="min-w-0 flex-[1_1_8rem] rounded-soft bg-surface-0 px-3 py-2">
              <div className="text-[0.8em] text-subtext-0">{item.label}</div>
              <div className={cn("text-[1.4em] leading-tight font-semibold tabular-nums", item.tone && TONE_TEXT[item.tone])}>{item.value}</div>
              {item.hint && <div className="text-[0.8em] text-subtext-0">{item.hint}</div>}
            </div>)}
            <Rest count={b.items.length - items.length} noun="tile" className="basis-full" />
          </div>;
        }
        case "table": {
          const shares = columnShares(b.columns, b.rows);
          const rows = take(b.rows, Math.max(1, shares.length));
          const cells = (texts: string[], role: string) => shares.map((share, c) => <div key={c} role={role} className={CELL} style={{ flexGrow: share }}>{texts[c] ?? ""}</div>);
          return <div key={index} data-ui="table" role="table" aria-label={b.caption} className="overflow-hidden rounded-soft bg-surface-0 text-[0.92em]">
            {b.caption && <div aria-hidden className="px-3 py-[0.4em] text-subtext-0">{b.caption}</div>}
            <div role="row" className="flex bg-surface-1 font-semibold text-subtext-0">{cells(b.columns, "columnheader")}</div>
            {rows.map((row, r) => <div key={r} role="row" className="flex border-b border-surface-1 last:border-b-0 hover:bg-surface-1">{cells(row, "cell")}</div>)}
            <Rest count={b.rows.length - rows.length} noun="row" className="px-3 py-[0.35em]" />
          </div>;
        }
        case "steps": {
          const items = take(b.items, 3);
          return <ul key={index} data-ui="steps" className="m-0 flex list-none flex-col gap-1 rounded-soft bg-surface-0 px-3 py-2">
            {items.map((item, i) => <li key={i} className="flex gap-2" data-state={item.state}>
              <span aria-label={item.state} className={cn("w-4 shrink-0 text-center", STEP_TEXT[item.state])}>{STEP_MARK[item.state]}</span>
              <span className={item.state === "done" ? "text-subtext-0" : undefined}>{item.text}</span>
            </li>)}
            {items.length < b.items.length && <li><Rest count={b.items.length - items.length} noun="step" /></li>}
          </ul>;
        }
        case "bars": {
          const items = take(b.items, 5);
          const max = Math.max(...b.items.map((i) => i.value), 0) || 1;
          return <div key={index} data-ui="bars" className="rounded-soft bg-surface-0 px-3 py-2">
            {b.title && <strong className="mb-1 block font-semibold">{b.title}</strong>}
            {items.map((item, i) => <div key={i} className="flex items-center gap-2 py-0.5">
              <span className="w-40 min-w-16 truncate text-subtext-0" title={item.label}>{item.label}</span>
              <span className="h-2 min-w-0 flex-1 rounded-full bg-surface-1"><span className="block h-full rounded-full bg-accent" style={{ width: `${Math.max(0, item.value) / max * 100}%` }} /></span>
              <span className="shrink-0 tabular-nums">{item.value}</span>
            </div>)}
            <Rest count={b.items.length - items.length} noun="bar" />
          </div>;
        }
      }
    })}
  </div>;
}
