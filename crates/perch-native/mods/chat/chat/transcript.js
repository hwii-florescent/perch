// transcript.ts of Perch's stock screen "stock:chat", exported by scripts/export-stock-ui.mjs. A copy is yours to edit.
/** How many of the newest blocks the list draws at first, and how many more each "Show earlier" adds. A long
 * transcript (500 turns, a 2,000-line tool output) is not rendered, or in the native app described, whole on every
 * change. */
export const RENDERED = 60;
/** The first of `length` blocks the list draws, with `extra` more above the newest `RENDERED` asked for. */
export const windowStart = (length, extra) => Math.max(0, length - RENDERED - extra);
/** The `extra` that brings block `index` of `length` into the drawn window, a few rows above it for context. */
export const extraFor = (length, index) => Math.max(0, length - RENDERED - index + 5);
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
