// main.tsx of Perch's stock screen "stock:terminal-suggestions", exported by scripts/export-stock-ui.mjs. A copy is yours to edit.
import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
//! Terminal suggestions, the stock screen `stock:terminal-suggestions`: the suggested tasks a lead left for a person
//! (`perch suggest`), in a bar under the lead's terminal (at the bottom of its pane, as the chat's cards sit above its composer), where a lead shown as its terminal has no chat to carry them.
//! The window reserves the bar's height (the terminal shrinks by it, so nothing of the agent's output is covered): a
//! fixed `line` per row, at most `visible` rows before the bar scrolls, and a fixed `panel` under them while Options
//! is open. A row is one waiting task (its text, what it will run with, Start, Options and Dismiss); a card of
//! several has one more row with Start all and Dismiss all. Options (agent, model, reasoning effort, worktree) opens
//! for one task at a time, and the window keeps which. The core decides what each click does and says why it
//! refused; this screen draws what it is given and reports the click. The window answers under the terminal's own
//! input lease, so without it the buttons are disabled (the terminal's own chip offers Take control).
//!
//! This file is the source of a package: `scripts/export-stock-ui.mjs` turns it into the plain JS the app runs and
//! `perch mod clone stock:terminal-suggestions` copies. It may import only `react`, `react-dom`, `@perch/sdk` and files
//! beside it (docs/MOD-SDK.md).
import { useState } from "react";
import { buttonClass as button, cn, Select } from "@perch/sdk";
const AGENTS = ["claude", "codex", "pi", "omp"].map((name) => ({ value: name, label: name }));
const FIELD = "rounded-ui bg-surface-1 px-2 py-1 text-inherit [border:0] [font:inherit]";
/** What the task will run with, as the person would read it. */
export function optionsLine(item) {
    return [item.agent, item.model, item.effort ? `effort ${item.effort}` : undefined, item.worktree ? "own worktree" : undefined].filter(Boolean).join(" · ");
}
/** The rows of the bar, in order: each card's waiting tasks, then its Start all row when it has several. */
export function rowsOf(cards) {
    return cards.flatMap((card) => {
        const waiting = card.items.filter((item) => item.state === "pending");
        return [...waiting.map((item) => ({ card, item })), ...(waiting.length > 1 ? [{ card, all: waiting.length }] : [])];
    });
}
function OptionsPanel({ card, item, canAct, height, run }) {
    const efforts = card.efforts ?? {};
    const [agent, setAgent] = useState(item.agent);
    const [model, setModel] = useState(item.model ?? "");
    const [effort, setEffort] = useState(item.effort ?? "");
    const [worktree, setWorktree] = useState(item.worktree);
    return _jsxs("div", {
        className: "flex flex-wrap content-start items-center gap-2 overflow-y-auto px-3 py-2 text-[0.8rem]",
        style: { height },
        "data-testid": "native-cli-suggestion-options-form",
        children: [
            _jsxs("label", {
                className: "flex items-center gap-1",
                children: [
                    "Agent",
                    _jsx(Select, {
                        value: agent,
                        ariaLabel: "Agent",
                        testId: "native-cli-suggestion-agent",
                        onChange: setAgent,
                        options: AGENTS
                    })
                ]
            }),
            _jsxs("label", {
                className: "flex items-center gap-1",
                children: [
                    "Model",
                    _jsx("input", {
                        type: "text",
                        value: model,
                        placeholder: "the agent's default",
                        "aria-label": "Model",
                        "data-testid": "native-cli-suggestion-model",
                        onChange: (event) => setModel(event.target.value),
                        className: cn(FIELD, "w-40")
                    })
                ]
            }),
            efforts[agent] ? _jsxs("label", {
                className: "flex items-center gap-1",
                children: [
                    "Effort",
                    _jsx(Select, {
                        value: efforts[agent].includes(effort) ? effort : "",
                        ariaLabel: "Effort",
                        testId: "native-cli-suggestion-effort",
                        onChange: setEffort,
                        options: [
                            { value: "", label: "the agent's default" }, ...efforts[agent].map((level) => ({ value: level, label: level }))
                        ]
                    })
                ]
            })
                : _jsxs("span", {
                    className: "text-subtext-0",
                    "data-testid": "native-cli-suggestion-no-effort",
                    children: [
                        agent,
                        " has no effort setting"
                    ]
                }),
            _jsxs("label", {
                className: "flex items-center gap-1",
                children: [
                    _jsx("input", {
                        type: "checkbox",
                        checked: worktree,
                        "aria-label": "Own git worktree",
                        "data-testid": "native-cli-suggestion-worktree",
                        onChange: (event) => setWorktree(event.target.checked)
                    }),
                    "Own worktree"
                ]
            }),
            _jsx("button", {
                type: "button",
                disabled: !canAct,
                "data-testid": "native-cli-suggestion-start-options",
                onClick: () => run({ action: "start", agent, model: model.trim(), effort: efforts[agent]?.includes(effort) ? effort : "", worktree }),
                className: button({ size: "sm", variant: "soft" }),
                children: "Start with these"
            })
        ]
    });
}
export default function TerminalSuggestions({ cards, canAct, options, line, visible, panel, onAct, onOptions }) {
    const [busy, setBusy] = useState(false);
    const [notes, setNotes] = useState({});
    const rows = rowsOf(cards);
    const open = rows.find((row) => row.item && row.item.id === options);
    const act = async (key, cardId, click) => {
        setBusy(true);
        try {
            const result = await onAct(cardId, click);
            const ok = result.outcome === "started" || result.outcome === "dismissed" || result.outcome === "handed";
            setNotes((all) => ({ ...all, [key]: ok ? "" : result.reason || (result.outcome === "partial" ? "Some tasks were not started" : "Perch refused") }));
        }
        finally {
            setBusy(false);
        }
    };
    const off = !canAct || busy;
    return _jsxs("div", {
        className: "flex h-full flex-col overflow-hidden border-t border-solid border-surface-1 bg-panel-bg text-[0.8rem]",
        "data-testid": "terminal-suggestions",
        children: [
            _jsx("ul", {
                className: "m-0 min-h-0 list-none overflow-y-auto p-0",
                style: { height: Math.min(rows.length, visible) * line },
                "aria-label": "Suggested tasks",
                children: rows.map(({ card, item, all }) => {
                    const key = item ? item.id : `${card.id}:all`;
                    return _jsx("li", {
                        className: "flex items-center gap-2 overflow-hidden whitespace-nowrap px-3",
                        style: { height: line },
                        "data-testid": item ? "native-cli-suggestion" : "native-cli-suggestion-card",
                        "data-suggestion": item?.id,
                        children: item ? _jsxs(_Fragment, { children: [_jsx("span", {
                                    className: "min-w-0 flex-1 truncate",
                                    title: item.task,
                                    "data-testid": "native-cli-suggestion-task",
                                    children: item.task
                                }), notes[key] ? _jsx("span", {
                                    className: "max-w-[40%] truncate text-yellow",
                                    role: "status",
                                    title: notes[key],
                                    "data-testid": "native-cli-suggestion-note",
                                    children: notes[key]
                                })
                                    : _jsx("span", {
                                        className: "max-w-[30%] shrink-0 truncate text-subtext-0",
                                        "data-testid": "native-cli-suggestion-options",
                                        children: optionsLine(item)
                                    }), _jsx("button", {
                                    type: "button",
                                    disabled: off,
                                    "data-testid": "native-cli-suggestion-start",
                                    onClick: () => void act(key, card.id, { action: "start", suggestionId: item.id }),
                                    className: button({ size: "sm", variant: "soft" }),
                                    children: "Start"
                                }), _jsx("button", {
                                    type: "button",
                                    disabled: off,
                                    "aria-expanded": options === item.id,
                                    "data-testid": "native-cli-suggestion-options-toggle",
                                    onClick: () => onOptions(options === item.id ? null : item.id),
                                    className: button({ size: "sm" }),
                                    children: "Options"
                                }), _jsx("button", {
                                    type: "button",
                                    disabled: off,
                                    "data-testid": "native-cli-suggestion-dismiss",
                                    onClick: () => void act(key, card.id, { action: "dismiss", suggestionId: item.id }),
                                    className: button({ size: "sm" }),
                                    children: "Dismiss"
                                })] }) : _jsxs(_Fragment, { children: [_jsxs("span", {
                                    className: "min-w-0 flex-1 truncate text-subtext-0",
                                    children: [
                                        all,
                                        " tasks in one suggestion"
                                    ]
                                }), notes[key] && _jsx("span", {
                                    className: "max-w-[40%] truncate text-yellow",
                                    role: "status",
                                    "data-testid": "native-cli-suggestion-note",
                                    children: notes[key]
                                }), _jsxs("button", {
                                    type: "button",
                                    disabled: off,
                                    "data-testid": "native-cli-suggestion-start-all",
                                    onClick: () => void act(key, card.id, { action: "start_all" }),
                                    className: button({ size: "sm", variant: "soft" }),
                                    children: [
                                        "Start all (",
                                        all,
                                        ")"
                                    ]
                                }), _jsx("button", {
                                    type: "button",
                                    disabled: off,
                                    "data-testid": "native-cli-suggestion-dismiss-all",
                                    onClick: () => void act(key, card.id, { action: "dismiss" }),
                                    className: button({ size: "sm" }),
                                    children: "Dismiss all"
                                })] })
                    }, key);
                })
            }),
            open?.item && _jsx(OptionsPanel, {
                card: open.card,
                item: open.item,
                canAct: !off,
                height: panel,
                run: (click) => void act(open.item.id, open.card.id, { ...click, suggestionId: open.item.id })
            }, open.item.id)
        ]
    });
}
