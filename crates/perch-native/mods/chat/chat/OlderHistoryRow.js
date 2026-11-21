// OlderHistoryRow.tsx of Perch's stock screen "stock:chat", exported by scripts/export-stock-ui.mjs. A copy is yours to edit.
import { jsx as _jsx } from "react/jsx-runtime";
/** The top of a transcript with more behind it. The sentinel sits right here, so the observer sees the top;
 * the button is offered only when automatic loading has stopped. Follows Orca's `NativeChatOlderHistoryRow`
 * (MIT, commit 308b5000). */
export function OlderHistoryRow({ older }) {
    return _jsx("div", {
        ref: older.sentinelRef,
        className: "flex min-h-6 items-center justify-center text-[12px] text-subtext-0",
        "data-testid": "native-cli-older",
        children: older.auto
            ? _jsx("span", {
                role: "status",
                "aria-live": "polite",
                children: older.loading ? "Loading earlier messages…" : ""
            })
            : _jsx("button", {
                type: "button",
                disabled: older.loading,
                onClick: older.loadNow,
                className: "cursor-pointer rounded-ui bg-transparent px-2 py-0.5 text-subtext-0 [border:0] hover:bg-surface-1 hover:text-fg",
                children: older.loading ? "Loading…" : "Load earlier messages"
            })
    });
}
