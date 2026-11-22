import { type NativeUiBlock, type NativeUiSnapshot } from "@perch/sdk";

/** How many of the newest blocks the list draws at first, and how many more each "Show earlier" adds. A long
 * transcript (500 turns, a 2,000-line tool output) is not rendered, or in the native app described, whole on every
 * change. */
export const RENDERED = 60;

/** The first of `length` blocks the list draws, with `extra` more above the newest `RENDERED` asked for. */
export const windowStart = (length: number, extra: number) => Math.max(0, length - RENDERED - extra);

/** How many blocks a page adds when the reader comes near an end of what is drawn. A script render (50 ms) takes a
 * page of new blocks on top of a window of unchanged ones; a whole `RENDERED` at once does not fit. */
export const PAGE = RENDERED / 2;

/** The most blocks the list draws at once. Scrolling towards older (or newer) messages slides the window; it does not grow. */
export const WINDOW = 2 * RENDERED;

/** The blocks the list draws, named by the first and the last (null: through the newest), so that messages arriving
 * do not move it. No window, or one naming a block that is gone, is the newest `RENDERED`. */
export type DrawnWindow = { first: string; last: string | null };
export type Drawn = { from: number; to: number };

export function windowOf(blocks: { id: string }[], win: DrawnWindow | null): Drawn {
  const newest = { from: windowStart(blocks.length, 0), to: blocks.length };
  if (!win) return newest;
  const from = blocks.findIndex((block) => block.id === win.first);
  const to = win.last === null ? blocks.length : blocks.findIndex((block) => block.id === win.last) + 1;
  return from < 0 || to <= from ? newest : { from, to };
}

const named = (blocks: { id: string }[], from: number, to: number): DrawnWindow | null =>
  to >= blocks.length && from >= windowStart(blocks.length, 0) ? null : { first: blocks[from]!.id, last: to >= blocks.length ? null : blocks[to - 1]!.id };

/** The window after the reader came near the top (`nearTop`) or the end (`nearEnd`) of what is drawn: a `PAGE` more on
 * that side; or, once more than `WINDOW` is drawn, the page the reader is further from is let go (`upper`: the reader is
 * in the upper half). One side changes at a time, so the host can keep the reader's place for each. `undefined`:
 * nothing to do. */
export function slid(blocks: { id: string }[], { from, to }: Drawn, reader: { nearTop: boolean; nearEnd: boolean; upper: boolean }): DrawnWindow | null | undefined {
  if (to - from > WINDOW) return reader.upper ? named(blocks, from, from + WINDOW) : named(blocks, to - WINDOW, to);
  if (reader.nearTop && from > 0) return named(blocks, Math.max(0, from - PAGE), to);
  if (reader.nearEnd && to < blocks.length) return named(blocks, from, Math.min(blocks.length, to + PAGE));
  return undefined;
}

/** The window that brings block `index` into view, a few rows above it for context. */
export function windowAround(blocks: { id: string }[], index: number): DrawnWindow | null {
  const from = Math.max(0, index - 5);
  return named(blocks, from, Math.min(blocks.length, from + WINDOW));
}

/** The blocks the chat draws. The core derives them (`native_ui/transcript.rs`); a core that predates
 * the projection sends none, and its messages are then shown as they came, unfolded. */
export function blocksOf(snapshot: NativeUiSnapshot | null): NativeUiBlock[] {
  if (!snapshot) return [];
  if (snapshot.transcript) return snapshot.transcript.blocks;
  return snapshot.messages
    .filter((message) => message.role !== "toolResult" && (message.role === "user" || message.text || message.error))
    .map((message) => ({ kind: "message", id: message.id, turn: "" }));
}
