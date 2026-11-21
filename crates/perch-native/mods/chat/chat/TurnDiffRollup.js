// TurnDiffRollup.tsx of Perch's stock screen "stock:chat", exported by scripts/export-stock-ui.mjs. A copy is yours to edit.
import { jsxs as _jsxs, jsx as _jsx } from "react/jsx-runtime";
import { useState } from "react";
import { DiffCard } from "./DiffCard.js";
import { baseName } from "./editRows.js";
import { Chevron } from "@perch/sdk";
/** Orca shows this many files, then "Show n more". */
const FILE_LIMIT = 20;
/** What one turn's edits changed, once per file, each opening to its edits' cards. The core counted them
 * (`native_ui/turn_diffs.rs`); the cards are the run steps' own, found by `cards`. Follows Orca's
 * `NativeChatTurnDiffRollup` (MIT, commit 308b5000). */
export function TurnDiffRollup({ diff, cards }) {
    const [open, setOpen] = useState(new Set());
    const [all, setAll] = useState(false);
    const files = all ? diff.files : diff.files.slice(0, FILE_LIMIT);
    return _jsxs("section", {
        className: "rounded-soft bg-surface-0 px-3 py-2 text-[0.85rem]",
        "aria-label": "Files changed this turn",
        "data-testid": "native-cli-turn-rollup",
        children: [
            _jsxs("div", {
                className: "flex min-w-0 items-center gap-2 pb-1",
                children: [
                    _jsxs("strong", {
                        className: "min-w-0 truncate font-semibold",
                        children: [
                            diff.files.length,
                            " changed ",
                            diff.files.length === 1 ? "file" : "files"
                        ]
                    }),
                    _jsxs("span", {
                        className: "shrink-0 tabular-nums",
                        children: [
                            _jsxs("span", {
                                className: "text-green",
                                children: [
                                    "+",
                                    diff.added
                                ]
                            }),
                            " ",
                            _jsxs("span", {
                                className: "text-red",
                                children: [
                                    "\u2212",
                                    diff.removed
                                ]
                            })
                        ]
                    }),
                    diff.truncated && _jsx("span", {
                        className: "shrink-0 text-[0.75rem] text-subtext-0",
                        children: "Partial diff"
                    })
                ]
            }),
            files.map((file) => {
                const shown = open.has(file.path);
                return _jsxs("div", { children: [_jsxs("button", {
                            type: "button",
                            "aria-expanded": shown,
                            "aria-label": `${file.path} +${file.added} -${file.removed}`,
                            title: file.path,
                            onClick: () => setOpen((before) => { const next = new Set(before); if (!next.delete(file.path))
                                next.add(file.path); return next; }),
                            className: "flex min-h-6 w-full min-w-0 cursor-pointer items-center gap-2 rounded-ui bg-transparent px-[0.4rem] text-left text-subtext-0 [border:0] hover:bg-surface-1 hover:text-fg",
                            children: [
                                _jsx(Chevron, {
                                    open: shown,
                                    className: "shrink-0"
                                }),
                                _jsx("span", {
                                    className: "min-w-0 truncate font-mono text-fg",
                                    children: baseName(file.path)
                                }),
                                _jsxs("span", {
                                    className: "ml-auto shrink-0 tabular-nums",
                                    children: [
                                        _jsxs("span", {
                                            className: "text-green",
                                            children: [
                                                "+",
                                                file.added
                                            ]
                                        }),
                                        " ",
                                        _jsxs("span", {
                                            className: "text-red",
                                            children: [
                                                "\u2212",
                                                file.removed
                                            ]
                                        })
                                    ]
                                })
                            ]
                        }), shown && _jsx("div", {
                            className: "pl-2",
                            children: file.edits.map((edit, index) => {
                                const card = cards(edit.step, edit.fileIndex);
                                return card ? _jsx(DiffCard, { file: card }, `${edit.step}:${edit.fileIndex}:${index}`) : null;
                            })
                        })] }, file.path);
            }),
            diff.files.length > files.length && _jsxs("button", {
                type: "button",
                onClick: () => setAll(true),
                className: "cursor-pointer rounded-ui bg-transparent px-[0.4rem] text-subtext-0 [border:0] hover:text-fg",
                children: [
                    "Show ",
                    diff.files.length - files.length,
                    " more"
                ]
            })
        ]
    });
}
