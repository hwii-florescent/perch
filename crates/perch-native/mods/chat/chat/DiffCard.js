// DiffCard.tsx of Perch's stock screen "stock:chat", exported by scripts/export-stock-ui.mjs. A copy is yours to edit.
import { jsx as _jsx, Fragment as _Fragment, jsxs as _jsxs } from "react/jsx-runtime";
import { useState } from "react";
import { CHANGE_VERB, baseName, editFilePatchText, gutterChars, unifiedLineNumber } from "./editRows.js";
import { Chevron, cn, CopyButton } from "@perch/sdk";
/** One edited file: what changed and its rows, opened on demand. The core read the edit
 * (`native_ui/edits.rs`); this draws it. Follows Orca's `NativeChatDiffCard` (MIT, commit 308b5000). */
export function DiffCard({ file }) {
    const [open, setOpen] = useState(false);
    const hasRows = file.lines.length > 0;
    const gutter = gutterChars(file);
    return _jsxs("div", {
        className: "my-0.5 min-w-0 text-[0.83rem]",
        "data-testid": "native-cli-diff-card",
        children: [
            _jsxs("div", {
                className: "flex min-w-0 items-center gap-1",
                children: [
                    _jsxs("button", {
                        type: "button",
                        "aria-expanded": hasRows ? open : undefined,
                        disabled: !hasRows,
                        onClick: () => setOpen(!open),
                        className: "flex min-h-6 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-ui bg-transparent px-[0.4rem] text-left text-subtext-0 [border:0] enabled:hover:bg-surface-1 enabled:hover:text-fg disabled:cursor-default",
                        children: [
                            _jsx("span", {
                                className: "shrink-0",
                                children: CHANGE_VERB[file.changeKind]
                            }),
                            file.oldPath && _jsxs(_Fragment, { children: [_jsx("span", {
                                        className: "min-w-0 truncate line-through",
                                        title: file.oldPath,
                                        children: baseName(file.oldPath)
                                    }), _jsx("span", {
                                        "aria-hidden": true,
                                        children: "\u2192"
                                    })] }),
                            _jsx("span", {
                                className: "min-w-0 truncate text-fg",
                                title: file.path,
                                children: baseName(file.path)
                            }),
                            _jsxs("span", {
                                className: "shrink-0 tabular-nums",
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
                            }),
                            file.truncated && _jsx("span", {
                                className: "shrink-0 text-[0.75rem]",
                                children: "Diff truncated"
                            }),
                            hasRows && _jsx(Chevron, {
                                open: open,
                                className: "ml-auto shrink-0"
                            })
                        ]
                    }),
                    _jsx(CopyButton, {
                        text: editFilePatchText(file.lines),
                        label: "Copy diff"
                    })
                ]
            }),
            open && hasRows && _jsx("div", {
                tabIndex: 0,
                className: "mt-1 ml-[0.4rem] max-h-72 overflow-auto rounded-ui bg-surface-0 py-1 font-mono text-[0.78rem] leading-relaxed text-fg",
                "data-testid": "native-cli-diff-rows",
                children: file.lines.map((line, index) => line.kind === "gap"
                    ? _jsx("div", {
                        role: "separator",
                        "aria-label": "Lines not shown",
                        className: "select-none bg-surface-1 text-center text-subtext-0",
                        children: "\u22EF"
                    }, index)
                    : _jsxs("div", {
                        className: cn("flex items-start", line.kind === "add" && "bg-green/15", line.kind === "del" && "bg-red/15"),
                        children: [
                            gutter > 0 && _jsx("span", {
                                "aria-hidden": true,
                                className: "shrink-0 pr-1.5 text-right text-subtext-0 tabular-nums select-none",
                                style: { width: `${gutter}ch` },
                                children: unifiedLineNumber(line) ?? ""
                            }),
                            _jsx("span", {
                                "aria-hidden": true,
                                className: cn("w-3 shrink-0 text-center select-none", line.kind === "add" && "text-green", line.kind === "del" && "text-red"),
                                children: line.kind === "add" ? "+" : line.kind === "del" ? "-" : " "
                            }),
                            _jsx("span", {
                                className: "min-w-0 pr-2 whitespace-pre-wrap [overflow-wrap:anywhere]",
                                children: line.text
                            })
                        ]
                    }, index))
            })
        ]
    });
}
