// sendState.ts of Perch's stock screen "stock:chat", exported by scripts/export-stock-ui.mjs. A copy is yours to edit.
const LABEL = {
    send: "Send",
    queue: "Queue message",
    steer: "Steer turn",
    stop: "Cancel turn",
    sending: "Sending…",
    stopping: "Stopping…",
};
export function sendState(input) {
    const reason = !input.connected ? "Reconnecting…"
        : input.exited ? "The CLI exited"
            : !input.ready ? "Connecting to CLI…"
                : !input.controlling ? "Take control to send"
                    : input.uploading ? "Uploading attachment…"
                        : null;
    const hasDraft = input.draft.trim() !== "" || input.attachments > 0;
    const action = input.sending ? "sending"
        : input.working && !hasDraft ? (input.stopping ? "stopping" : "stop")
            : input.working ? (input.whileWorking === "queue" ? "queue" : "steer") : "send";
    const disabled = action === "sending" || action === "stopping" || reason !== null || (action !== "stop" && !hasDraft);
    return { action, label: LABEL[action], disabled, reason: action === "sending" || action === "stopping" ? null : reason };
}
