// transcript.ts of Perch's stock screen "stock:chat", exported by scripts/export-stock-ui.mjs. A copy is yours to edit.
/** How many of the newest blocks the list draws at first, and how many more each "Show earlier" adds. A long
 * transcript (500 turns, a 2,000-line tool output) is not rendered, or in the native app described, whole on every
 * change. */
export const RENDERED = 60;
/** The first of `length` blocks the list draws, with `extra` more above the newest `RENDERED` asked for. */
export const windowStart = (length, extra) => Math.max(0, length - RENDERED - extra);
/** How many blocks a page adds when the reader comes near an end of what is drawn. A script render (50 ms) takes a
 * page of new blocks on top of a window of unchanged ones; a whole `RENDERED` at once does not fit. */
export const PAGE = RENDERED / 2;
/** The most blocks the list draws at once. Scrolling towards older (or newer) messages slides the window; it does not grow. */
export const WINDOW = 2 * RENDERED;
export function windowOf(blocks, win) {
    const newest = { from: windowStart(blocks.length, 0), to: blocks.length };
    if (!win)
        return newest;
    const from = blocks.findIndex((block) => block.id === win.first);
    const to = win.last === null ? blocks.length : blocks.findIndex((block) => block.id === win.last) + 1;
    return from < 0 || to <= from ? newest : { from, to };
}
const named = (blocks, from, to) => to >= blocks.length && from >= windowStart(blocks.length, 0) ? null : { first: blocks[from].id, last: to >= blocks.length ? null : blocks[to - 1].id };
/** The window after the reader came near the top (`nearTop`) or the end (`nearEnd`) of what is drawn: a `PAGE` more on
 * that side; or, once more than `WINDOW` is drawn, the page the reader is further from is let go (`upper`: the reader is
 * in the upper half). One side changes at a time, so the host can keep the reader's place for each. `undefined`:
 * nothing to do. */
export function slid(blocks, { from, to }, reader) {
    if (to - from > WINDOW)
        return reader.upper ? named(blocks, from, from + WINDOW) : named(blocks, to - WINDOW, to);
    if (reader.nearTop && from > 0)
        return named(blocks, Math.max(0, from - PAGE), to);
    if (reader.nearEnd && to < blocks.length)
        return named(blocks, from, Math.min(blocks.length, to + PAGE));
    return undefined;
}
/** The window that brings block `index` into view, a few rows above it for context. */
export function windowAround(blocks, index) {
    const from = Math.max(0, index - 5);
    return named(blocks, from, Math.min(blocks.length, from + WINDOW));
}
/** The blocks the chat draws. The core derives them (`native_ui/transcript.rs`); a core that predates
 * the projection sends none, and its messages are then shown as they came, unfolded. */
export function blocksOf(snapshot) {
    if (!snapshot)
        return [];
    if (snapshot.transcript)
        return snapshot.transcript.blocks;
    return snapshot.messages
        .filter((message) => message.role !== "toolResult" && (message.role === "user" || message.text || message.error))
        .map((message) => ({ kind: "message", id: message.id, turn: "" }));
}
