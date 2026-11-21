// cards.tsx of Perch's stock screen "stock:terminal-suggestions", exported by scripts/export-stock-ui.mjs. A copy is yours to edit.
import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useState } from "react";
import { buttonClass as button, cn, Select } from "@perch/sdk";
/** One centred reading column, as the chat's (`look.ts` `CHAT_COLUMN`; a screen may import only its own files). */
const CHAT_COLUMN = "mx-auto flex w-full max-w-[46rem] flex-col";
const AGENTS = ["claude", "codex", "pi", "omp"].map((name) => ({ value: name, label: name }));
const FIELD = "rounded-ui bg-surface-1 px-2 py-1 text-inherit [border:0] [font:inherit]";
/** Where a started task's sub-session is, in Perch's words from its dispatch record. */
export function startedWords(dispatch) {
    switch (dispatch) {
        case "starting": return "Starting";
        case "running": return "Started";
        case "start_unknown": return "Start not confirmed; Perch is not sure it started";
        case "failed": return "Failed to start";
        case "stopping": return "Stopping";
        case "stop_unknown": return "Stop not confirmed";
        case "stopped": return "Stopped";
        case "exited": return "Finished";
        default: return "Started";
    }
}
/** What the task will run with, as the person would read it. */
export function optionsLine(item) {
    return [item.agent, item.model, item.effort ? `effort ${item.effort}` : undefined, item.worktree ? "own worktree" : undefined].filter(Boolean).join(" · ");
}
function Item({ item, efforts, busy, canAct, act, sendHere, onOpen, note }) {
    const [options, setOptions] = useState(false);
    const [agent, setAgent] = useState(item.agent);
    const [model, setModel] = useState(item.model ?? "");
    const [effort, setEffort] = useState(item.effort ?? "");
    const [worktree, setWorktree] = useState(item.worktree);
    const waiting = item.state === "pending";
    const answer = async (click) => {
        const result = await act({ ...click, suggestionId: item.id });
        note(result.outcome === "refused" ? result.reason || "Perch refused" : result.reason || "");
    };
    // Sent first and recorded after: a task that did not reach the lead stays on the card.
    const here = async () => {
        if (!sendHere)
            return;
        const sent = await sendHere(item.task);
        if (!sent.ok)
            note(sent.reason || "The message was not sent");
        else
            await answer({ action: "handed" });
    };
    return _jsxs("li", {
        className: "flex min-w-0 flex-col gap-1",
        "data-testid": "native-cli-suggestion",
        "data-suggestion": item.id,
        "data-state": item.state,
        children: [
            _jsx("p", {
                className: "m-0 whitespace-pre-wrap [overflow-wrap:anywhere]",
                "data-testid": "native-cli-suggestion-task",
                children: item.task
            }),
            _jsx("p", {
                className: "m-0 text-[0.78rem] text-subtext-0",
                "data-testid": "native-cli-suggestion-options",
                children: optionsLine(item)
            }),
            item.state === "starting" && _jsx("p", {
                className: "m-0 text-[0.8rem] text-subtext-0",
                role: "status",
                children: "Starting\u2026"
            }),
            item.state === "started" && _jsxs("p", {
                className: "m-0 flex items-center gap-2 text-[0.8rem] text-subtext-0",
                "data-testid": "native-cli-suggestion-started",
                "data-dispatch": item.dispatch,
                children: [
                    startedWords(item.dispatch),
                    item.reason ? ` (${item.reason})` : "",
                    item.childSessionId && _jsx("button", {
                        type: "button",
                        "data-testid": "native-cli-suggestion-open",
                        onClick: () => onOpen(item.childSessionId),
                        className: button({ size: "sm" }),
                        children: "Open"
                    })
                ]
            }),
            item.reason && waiting && _jsxs("p", {
                className: "m-0 text-[0.8rem] text-yellow",
                role: "alert",
                "data-testid": "native-cli-suggestion-reason",
                children: [
                    "Not started: ",
                    item.reason
                ]
            }),
            waiting && _jsxs("div", {
                className: "flex flex-wrap items-center gap-1",
                children: [
                    _jsx("button", {
                        type: "button",
                        disabled: !canAct || busy,
                        "data-testid": "native-cli-suggestion-start",
                        onClick: () => void answer({ action: "start" }),
                        className: button({ size: "sm", variant: "soft" }),
                        children: "Start"
                    }),
                    _jsx("button", {
                        type: "button",
                        disabled: !canAct || busy || !sendHere,
                        "data-testid": "native-cli-suggestion-here",
                        onClick: () => void here(),
                        className: button({ size: "sm" }),
                        children: "Do it here"
                    }),
                    _jsx("button", {
                        type: "button",
                        disabled: !canAct || busy,
                        "aria-expanded": options,
                        "data-testid": "native-cli-suggestion-options-toggle",
                        onClick: () => setOptions(!options),
                        className: button({ size: "sm" }),
                        children: "Options"
                    }),
                    _jsx("button", {
                        type: "button",
                        disabled: !canAct || busy,
                        "data-testid": "native-cli-suggestion-dismiss",
                        onClick: () => void answer({ action: "dismiss" }),
                        className: button({ size: "sm" }),
                        children: "Dismiss"
                    })
                ]
            }),
            waiting && options && _jsxs("div", {
                className: "flex flex-wrap items-center gap-2 text-[0.8rem]",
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
                    }) : _jsxs("span", {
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
                        disabled: !canAct || busy,
                        "data-testid": "native-cli-suggestion-start-options",
                        onClick: () => void answer({ action: "start", agent, model: model.trim(), effort: efforts[agent]?.includes(effort) ? effort : "", worktree }),
                        className: button({ size: "sm", variant: "soft" }),
                        children: "Start with these"
                    })
                ]
            })
        ]
    });
}
/** The suggested tasks a lead put in front of the person: a card per `perch suggest`, each task with Start,
 * Do it here, Options and Dismiss, and Start all for several. The core decides what each does and says why it
 * refused; nothing here starts anything by itself. */
export function SuggestionCards({ cards, canAct, onAct, onSendHere, onOpen }) {
    const [busy, setBusy] = useState(false);
    const [notes, setNotes] = useState({});
    if (!cards.length)
        return null;
    return _jsx("div", {
        className: "shrink-0 px-4 pb-1",
        "data-testid": "native-cli-suggestions",
        children: cards.map((card) => {
            const waiting = card.items.filter((item) => item.state === "pending");
            const say = (text) => setNotes((all) => ({ ...all, [card.id]: text }));
            const act = async (click) => {
                if (!onAct)
                    return { outcome: "refused", reason: "Take control of this chat first" };
                setBusy(true);
                try {
                    return await onAct(card.id, click);
                }
                finally {
                    setBusy(false);
                }
            };
            const startAll = async () => {
                const result = await act({ action: "start_all" });
                say(result.outcome === "started" ? "" : result.reason || (result.outcome === "partial" ? "Some tasks were not started" : "Nothing was started"));
            };
            return _jsxs("section", {
                "aria-label": "Suggested tasks",
                "data-testid": "native-cli-suggestion-card",
                "data-card": card.id,
                className: cn(CHAT_COLUMN, "mb-1 gap-2 rounded-soft bg-surface-0 px-3 py-2 text-[0.85rem] outline-1 outline-solid outline-accent"),
                children: [
                    _jsx("strong", {
                        className: "font-semibold",
                        children: card.items.length > 1 ? "Suggested tasks" : "Suggested task"
                    }),
                    _jsx("ul", {
                        className: "m-0 flex list-none flex-col gap-3 p-0",
                        children: card.items.map((item) => _jsx(Item, {
                            item: item,
                            efforts: card.efforts ?? {},
                            busy: busy,
                            canAct: canAct,
                            act: act,
                            sendHere: onSendHere,
                            onOpen: onOpen,
                            note: say
                        }, item.id))
                    }),
                    waiting.length > 1 && _jsxs("div", {
                        className: "flex items-center gap-1",
                        children: [
                            _jsxs("button", {
                                type: "button",
                                disabled: !canAct || busy,
                                "data-testid": "native-cli-suggestion-start-all",
                                onClick: () => void startAll(),
                                className: button({ size: "sm", variant: "soft" }),
                                children: [
                                    "Start all (",
                                    waiting.length,
                                    ")"
                                ]
                            }),
                            _jsx("button", {
                                type: "button",
                                disabled: !canAct || busy,
                                "data-testid": "native-cli-suggestion-dismiss-all",
                                onClick: () => void act({ action: "dismiss" }),
                                className: button({ size: "sm" }),
                                children: "Dismiss all"
                            })
                        ]
                    }),
                    notes[card.id] && _jsx("p", {
                        className: "m-0 text-[0.8rem] text-yellow",
                        role: "status",
                        "data-testid": "native-cli-suggestion-note",
                        children: notes[card.id]
                    }),
                    !canAct && waiting.length > 0 && _jsx("span", {
                        className: "text-[12px] text-subtext-0",
                        children: "Take control of this chat to answer a suggestion."
                    })
                ]
            }, card.id);
        })
    });
}
