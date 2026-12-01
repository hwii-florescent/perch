import { cn } from "../../lib/cn";
import { MAX_UI_COLUMNS, type Tone, type UiBlock } from "./uiBlocks";

const TONE_TEXT: Record<Tone, string> = { info: "text-accent", success: "text-green", warning: "text-yellow", error: "text-red" };
const TONE_EDGE: Record<Tone, string> = { info: "border-l-accent", success: "border-l-green", warning: "border-l-yellow", error: "border-l-red" };
const STEP_MARK = { todo: "○", doing: "◐", done: "✓", failed: "✕" } as const;
const STEP_TEXT = { todo: "text-subtext-0", doing: "text-accent", done: "text-green", failed: "text-red" } as const;
/** A cell's text wraps anywhere, so a long word stays in its column. */
const CELL = "basis-0 px-3 py-[0.35em] [overflow-wrap:anywhere]";
/** A column's least width, in ems of its text: about 0.6em a character of its share, up to 8 (the cell's 1.5rem of
 * padding comes on top). A table whose columns do not fit at that width is wider than its block, which scrolls it
 * sideways, so a wide table on a phone stays readable instead of crushing its columns to their padding. */
const MIN_COLUMN_CHARS = 8;
const columnEms = (shares: number[]) => shares.reduce((sum, share) => sum + Math.min(share, MIN_COLUMN_CHARS), 0) * 6 / 10;
/** The elements a message's `perch-ui` blocks share (`uiShown`), spent block by block in order: a block draws its
 * first items and says how many it leaves out, and a block that does not fit is left out with the ones after it. The
 * native client describes every element in script, and a table of 200 rows of 20 columns, or 200 tiles, steps and bars,
 * took that past its 50 ms render budget. */
export const MAX_UI_ELEMENTS = 400;

/** How a table's columns share its width: by the length of each column's longest text, from 4 to 30 characters'
 * worth. Every row is a flex row with the same shares, so its cells line up without a table layout, which the native
 * runtime does not have; a column is as wide on both clients. */
function columnShares(columns: string[], rows: string[][]): number[] {
  const count = Math.min(MAX_UI_COLUMNS, Math.max(columns.length, ...rows.map((row) => row.length)));
  return Array.from({ length: count }, (_, c) => Math.min(30, Math.max(4, (columns[c] ?? "").length, ...rows.map((row) => (row[c] ?? "").length))));
}

/** What a block draws whatever its items (its box, a table's caption, header and the lines under it, a callout's text),
 * what each item adds, and how many items it has, in elements. */
function costs(b: UiBlock): { fixed: number; item: number; count: number } {
  switch (b.type) {
    case "callout": return { fixed: 3, item: 0, count: 0 };
    case "stats": return { fixed: 2, item: 4, count: b.items.length };
    case "table": {
      const columns = columnShares(b.columns, b.rows).length;
      return { fixed: 5 + columns + (b.caption ? 1 : 0), item: 1 + columns, count: b.rows.length };
    }
    case "steps": return { fixed: 3, item: 3, count: b.items.length };
    case "bars": return { fixed: 2 + (b.title ? 1 : 0), item: 5, count: b.items.length };
  }
}

/** How many of each block's items fit in `budget` elements, spent block by block in order (`null`: the block is left
 * out, as is every block after it), and what is left for the blocks after them: a message's parts pass what one leaves
 * to the next, so its blocks share one budget. */
export function uiShown(blocks: UiBlock[], budget = MAX_UI_ELEMENTS): { shown: (number | null)[]; left: number } {
  let open = true;
  const shown = blocks.map((b) => {
    const { fixed, item, count } = costs(b);
    if (!open || fixed > budget) { open = false; return null; }
    budget -= fixed;
    const fit = item ? Math.min(count, Math.floor(budget / item)) : 0;
    budget -= fit * item;
    return fit;
  });
  return { shown, left: open ? budget : 0 };
}

/** The line under a block that does not draw all of its items. */
const Rest = ({ count, noun, className }: { count: number; noun: string; className?: string }) =>
  count > 0 ? <div className={cn("text-subtext-0", className)} data-ui-rest>{count} more {noun}{count === 1 ? "" : "s"} not shown</div> : null;

/** Draws an agent's `perch-ui` blocks (`uiBlocks.ts`) with the app's own tokens, on the web and natively (the native
 * `Markdown` lifts them with `uiSegments`). Text only. Each block's box says its type (`data-ui`). Flex rows only:
 * the native runtime draws a grid as one column and has no table layout. Its top margin is the one `chat.css` gives a
 * part after another (`* + *`, which the native cascade does not read), so it sits the same on both clients. */
export function PerchUi({ blocks, budget = MAX_UI_ELEMENTS }: { blocks: UiBlock[]; budget?: number }) {
  const { shown } = uiShown(blocks, budget);
  return <div className="mt-[0.5em] mb-2 flex flex-col gap-2 text-[0.9em]" data-testid="native-cli-perch-ui">
    {blocks.map((b, index) => {
      if (shown[index] === null) return null;
      switch (b.type) {
        case "callout":
          return <div key={index} data-ui="callout" role="note" className={cn("rounded-soft border-l-[3px] bg-surface-0 px-3 py-2", TONE_EDGE[b.tone])}>
            {b.title && <strong className={cn("block font-semibold", TONE_TEXT[b.tone])}>{b.title}</strong>}
            <span className="whitespace-pre-wrap">{b.text}</span>
          </div>;
        case "stats": {
          const items = b.items.slice(0, shown[index] ?? 0);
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
          const rows = b.rows.slice(0, shown[index] ?? 0);
          const wider = Math.max(b.columns.length, ...b.rows.map((row) => row.length)) - shares.length;
          const widths = shares.map((share) => `calc(${columnEms([share])}em + 1.5rem)`);
          const cells = (texts: string[], role: string) => shares.map((share, c) => <div key={c} role={role} className={CELL} style={{ flexGrow: share, minWidth: widths[c] }}>{texts[c] ?? ""}</div>);
          // The rows are as wide as their cells' least widths, so a row's fill and line reach its last cell when the block
          // scrolls. The lines saying what is left out sit under the table, not in it, where only rows belong.
          // It takes focus, so a keyboard can scroll it too (`DiffCard` does the same), as a region named by its caption.
          return <div key={index} data-ui="table" tabIndex={0} role="region" aria-label={b.caption || "Table"} className="overflow-x-auto rounded-soft bg-surface-0 text-[0.92em]">
            <div role="table" aria-label={b.caption} style={{ minWidth: `calc(${columnEms(shares)}em + ${shares.length * 1.5}rem)` }}>
              {b.caption && <div aria-hidden className="px-3 py-[0.4em] text-subtext-0">{b.caption}</div>}
              <div role="row" className="flex bg-surface-1 font-semibold text-subtext-0">{cells(b.columns, "columnheader")}</div>
              {rows.map((row, r) => <div key={r} role="row" className="flex border-b border-surface-1 last:border-b-0 hover:bg-surface-1">{cells(row, "cell")}</div>)}
            </div>
            <Rest count={b.rows.length - rows.length} noun="row" className="px-3 py-[0.35em]" />
            <Rest count={wider} noun="column" className="px-3 py-[0.35em]" />
          </div>;
        }
        case "steps": {
          const items = b.items.slice(0, shown[index] ?? 0);
          return <ul key={index} data-ui="steps" className="m-0 flex list-none flex-col gap-1 rounded-soft bg-surface-0 px-3 py-2">
            {items.map((item, i) => <li key={i} className="flex gap-2" data-state={item.state}>
              <span aria-label={item.state} className={cn("w-4 shrink-0 text-center", STEP_TEXT[item.state])}>{STEP_MARK[item.state]}</span>
              <span className={item.state === "done" ? "text-subtext-0" : undefined}>{item.text}</span>
            </li>)}
            {items.length < b.items.length && <li><Rest count={b.items.length - items.length} noun="step" /></li>}
          </ul>;
        }
        case "bars": {
          const items = b.items.slice(0, shown[index] ?? 0);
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
    <Rest count={shown.filter((n) => n === null).length} noun="block" />
  </div>;
}
