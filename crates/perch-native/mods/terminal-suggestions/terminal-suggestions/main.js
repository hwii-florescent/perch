// main.tsx of Perch's stock screen "stock:terminal-suggestions", exported by scripts/export-stock-ui.mjs. A copy is yours to edit.
import { jsxs as _jsxs, jsx as _jsx } from "react/jsx-runtime";
//! Terminal suggestions, the stock screen `stock:terminal-suggestions`: the one compact line a lead's terminal carries
//! while tasks it suggested (`perch suggest`) wait for a person: a small chip, "Pending decisions (N)", right-aligned
//! at the bottom of the lead's pane. The window reserves its one row of height (the terminal shrinks by it, so nothing
//! of the agent's output is covered) and shows nothing at all when nothing waits. Clicking it opens the decisions
//! dialog (`stock:terminal-decisions`), where each task is answered; this screen only counts and opens it.
//!
//! This file is the source of a package: `scripts/export-stock-ui.mjs` turns it into the plain JS the app runs and
//! `perch mod clone stock:terminal-suggestions` copies. It may import only `react`, `react-dom`, `@perch/sdk` and files
//! beside it (docs/MOD-SDK.md).
import { buttonClass as button } from "@perch/sdk";
export default function TerminalSuggestions({ count, onOpen }) {
    return _jsx("div", {
        className: "flex h-full w-full items-center justify-end overflow-hidden border-t border-solid border-surface-1 bg-panel-bg px-3",
        "data-testid": "terminal-suggestions",
        children: _jsxs("button", {
            type: "button",
            "data-testid": "terminal-suggestions-chip",
            onClick: onOpen,
            className: button({ size: "sm", variant: "soft" }),
            children: [
                "Pending decisions (",
                count,
                ")"
            ]
        })
    });
}
