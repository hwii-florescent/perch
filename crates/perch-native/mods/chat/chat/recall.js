// recall.ts of Perch's stock screen "stock:chat", exported by scripts/export-stock-ui.mjs. A copy is yours to edit.
/** Oldest first. A prompt repeated back to back is one stop, as in a shell's history. */
export function sentPrompts(messages) {
    const prompts = [];
    for (const message of messages) {
        const prompt = message.role === "user" ? message.text.trim() : "";
        if (!prompt)
            continue;
        if (prompts.at(-1)?.prompt === prompt)
            prompts.pop();
        prompts.push({ id: message.id, prompt });
    }
    return prompts;
}
/** Back starts only from an empty draft; it stops at the oldest prompt, and Forward past the newest clears.
 * Null leaves the key to the caret. Recall ends as soon as the text differs from what was recalled. */
export function stepRecall(input) {
    const { prompts, position, draft, direction } = input;
    let active = -1;
    if (position && position.recalled === draft) {
        active = prompts.findIndex((prompt) => prompt.id === position.id);
        // The echo of a prompt just sent is replaced by its transcript message: same text, new id.
        if (active < 0)
            active = prompts.findLastIndex((prompt) => prompt.prompt === position.recalled);
    }
    if (active < 0 && (direction === "forward" || draft !== ""))
        return null;
    const next = direction === "forward" ? prompts[active + 1] : prompts[active < 0 ? prompts.length - 1 : active - 1];
    if (next)
        return { position: { id: next.id, recalled: next.prompt }, draft: next.prompt };
    return direction === "forward" ? { position: null, draft: "" } : null;
}
