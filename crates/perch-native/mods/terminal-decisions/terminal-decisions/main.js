// main.tsx of Perch's stock screen "stock:terminal-decisions", exported by scripts/export-stock-ui.mjs. A copy is yours to edit.
import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
//! Terminal decisions, the stock screen `stock:terminal-decisions`: the dialog the Pending decisions chip under a lead's
//! terminal (`stock:terminal-suggestions`) opens. It lists every task the lead suggested that still waits, one row each
//! with its name, agent, model and effort, and Approve (start it) and Cancel (dismiss it). A press on a row opens its
//! details: the full task and the agent, model, effort and worktree it will run with once Approved, which can be changed
//! first. Approve all and Cancel all answer every waiting task. Enter approves the focused row, Escape closes (the
//! window gives the keyboard back to the terminal).
//!
//! The core decides what each click does and says why it refused; this screen draws what it is given and reports the
//! click. The window answers under the terminal's own input lease, so without it every button is disabled and the
//! dialog says why. It closes itself when nothing waits any more.
//!
//! This file is the source of a package: `scripts/export-stock-ui.mjs` turns it into the plain JS the app runs and
//! `perch mod clone stock:terminal-decisions` copies. It may import only `react`, `react-dom`, `@perch/sdk` and files
//! beside it (docs/MOD-SDK.md).
import { useEffect, useRef, useState } from "react";
import { buttonClass as button, cn, Dialog, Select } from "@perch/sdk";
const AGENTS = ["claude", "codex", "pi", "omp"].map((name) => ({ value: name, label: name }));
const FIELD = "rounded-ui bg-surface-1 px-2 py-1 text-inherit [border:0] [font:inherit]";
const NO_LEASE = "Another view holds this terminal's input. Take control of the terminal to answer these.";
const STOPPED = "This bot is stopped. Start it to approve a task or deliver a message.";
/** What the task will run with, as the person would read it. */
export function optionsLine(item) {
    // A bot's job names the Project its Start runs in, so the person sees which repository they approve.
    const project = item.projectId ? `in ${item.projectName ?? "a Project that is gone"}` : undefined;
    return [project, item.agent, item.model, item.effort ? `effort ${item.effort}` : undefined, item.worktree ? "own worktree" : undefined].filter(Boolean).join(" · ");
}
/** Who a held message is from. */
export function senderLine(message) {
    return [message.fromProvider, message.fromLabel && `“${message.fromLabel}”`].filter(Boolean).join(" ") || "another session";
}
const SOURCE_NAMES = { telegram: "Telegram", slack: "Slack", schedule: "Schedule", github: "GitHub", linear: "Linear", fake: "Test source" };
/** Where a bot's held reply goes: "<source> · <name>". */
export function outboxPlace(post) {
    const source = SOURCE_NAMES[post.source] ?? post.source;
    return [source, post.senderName].filter(Boolean).join(" · ");
}
/** A task's name in the list: the first line of its text. */
export function nameOf(item) {
    return item.task.trim().split("\n")[0] || "Task";
}
/** The waiting tasks, in order, each with the card it belongs to. */
export function rowsOf(cards) {
    return cards.flatMap((card) => card.items.filter((item) => item.state === "pending").map((item) => ({ card, item })));
}
function Details({ card, item, canAct, canCancel, back, run, here }) {
    const efforts = card.efforts ?? {};
    const [agent, setAgent] = useState(item.agent);
    const [model, setModel] = useState(item.model ?? "");
    const [effort, setEffort] = useState(item.effort ?? "");
    const [worktree, setWorktree] = useState(item.worktree);
    return _jsxs("div", {
        className: "grid gap-2 text-[0.8rem]",
        "data-testid": "native-cli-suggestion-details",
        children: [
            _jsx("div", {
                className: "max-h-48 overflow-y-auto whitespace-pre-wrap rounded-ui bg-surface-0 p-2",
                "data-testid": "native-cli-suggestion-task",
                children: item.task
            }),
            _jsxs("div", {
                className: "flex flex-wrap items-center gap-2",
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
                    })
                ]
            }),
            _jsxs("div", {
                className: "flex justify-end gap-2",
                children: [
                    _jsx("button", {
                        type: "button",
                        "data-testid": "native-cli-suggestion-back",
                        onClick: back,
                        className: button({ size: "sm" }),
                        children: "Back"
                    }),
                    here && _jsx("button", {
                        type: "button",
                        disabled: !canAct,
                        "data-testid": "native-cli-suggestion-here",
                        onClick: here,
                        className: button({ size: "sm" }),
                        children: "Do it here"
                    }),
                    _jsx("button", {
                        type: "button",
                        disabled: !canCancel,
                        "data-testid": "native-cli-suggestion-cancel",
                        onClick: () => run({ action: "dismiss" }),
                        className: button({ size: "sm" }),
                        children: "Cancel"
                    }),
                    _jsx("button", {
                        type: "button",
                        disabled: !canAct,
                        "data-testid": "native-cli-suggestion-approve",
                        onClick: () => run({ action: "start", agent, model: model.trim(), effort: efforts[agent]?.includes(effort) ? effort : "", worktree }),
                        className: button({ size: "sm", variant: "soft" }),
                        children: "Approve"
                    })
                ]
            })
        ]
    });
}
/** A bot's outbox: each reply it holds, where it goes, its text, and Post, Edit and Discard. Edit opens the text to
 * change; Post then posts what is written. The core decides and says why it refused. */
function Outbox({ posts, canAct, act }) {
    const [busy, setBusy] = useState(false);
    const [note, setNote] = useState("");
    const [editing, setEditing] = useState({});
    const off = !canAct || busy;
    const answer = async (click) => {
        setBusy(true);
        setNote("");
        try {
            const result = await act(click);
            if (result.outcome === "refused")
                setNote(result.reason || "Perch refused");
            else if ("postId" in click) {
                const id = click.postId;
                setEditing((all) => { const next = { ...all }; delete next[id]; return next; });
            }
        }
        finally {
            setBusy(false);
        }
    };
    return _jsxs("section", {
        "aria-label": "Replies waiting to be posted",
        className: "grid gap-1",
        "data-testid": "native-cli-outbox",
        children: [
            _jsx("h3", {
                className: "m-0 text-[0.8rem] font-semibold text-subtext-0",
                children: "Replies waiting to be posted"
            }),
            _jsx("ul", {
                className: "m-0 grid max-h-[40vh] list-none gap-1 overflow-y-auto p-0",
                children: posts.map((post) => {
                    const draft = editing[post.id];
                    return _jsxs("li", {
                        className: "grid gap-1 rounded-ui bg-surface-0 px-2 py-1 text-[0.8rem]",
                        "data-testid": "native-cli-outbox-post",
                        "data-post": post.id,
                        children: [
                            _jsxs("div", {
                                className: "flex items-center gap-2",
                                children: [
                                    _jsxs("span", {
                                        className: "min-w-0 flex-1 truncate text-subtext-0",
                                        "data-testid": "native-cli-outbox-to",
                                        children: [
                                            post.kind === "report" ? "Report to " : "Reply to ",
                                            outboxPlace(post)
                                        ]
                                    }),
                                    _jsx("button", {
                                        type: "button",
                                        disabled: off,
                                        "data-testid": "native-cli-outbox-post-button",
                                        onClick: () => void answer(draft === undefined ? { action: "post", postId: post.id } : { action: "post", postId: post.id, text: draft }),
                                        className: button({ size: "sm", variant: "soft" }),
                                        children: "Post"
                                    }),
                                    _jsx("button", {
                                        type: "button",
                                        disabled: off || draft !== undefined,
                                        "data-testid": "native-cli-outbox-edit",
                                        onClick: () => setEditing((all) => ({ ...all, [post.id]: post.text })),
                                        className: button({ size: "sm" }),
                                        children: "Edit"
                                    }),
                                    _jsx("button", {
                                        type: "button",
                                        disabled: off,
                                        "data-testid": "native-cli-outbox-discard",
                                        onClick: () => void answer({ action: "discard_post", postId: post.id }),
                                        className: button({ size: "sm" }),
                                        children: "Discard"
                                    })
                                ]
                            }),
                            draft === undefined
                                ? _jsx("p", {
                                    className: "m-0 max-h-24 overflow-y-auto whitespace-pre-wrap [overflow-wrap:anywhere]",
                                    "data-testid": "native-cli-outbox-text",
                                    children: post.text
                                })
                                : _jsx("textarea", {
                                    "aria-label": "Reply text",
                                    "data-testid": "native-cli-outbox-editor",
                                    value: draft,
                                    rows: 4,
                                    onChange: (event) => setEditing((all) => ({ ...all, [post.id]: event.target.value })),
                                    className: cn(FIELD, "w-full resize-y")
                                }),
                            post.file && _jsxs("span", {
                                className: "text-subtext-0",
                                children: [
                                    "File: ",
                                    _jsx("code", { children: post.file })
                                ]
                            })
                        ]
                    }, post.id);
                })
            }),
            note && _jsx("div", {
                className: "text-[0.8rem] text-yellow",
                role: "status",
                "data-testid": "native-cli-outbox-note",
                children: note
            })
        ]
    });
}
/** What became of a bot's post that needs an answer. */
export function unsentLine(post) {
    if (post.state === "unresolved")
        return `Message from ${outboxPlace(post)} may not have reached the bot`;
    const what = `${post.kind === "report" ? "Report" : "Reply"} to ${outboxPlace(post)}`;
    return post.state === "failed" ? `${what} not sent` : `${what} may not have been sent`;
}
/** A bot's replies that were not sent or may not have been, and the messages Perch cannot show reached it: send or
 * deliver again, or Dismiss. Perch never does either by itself. */
function Unsent({ posts, canAct, act }) {
    const [busy, setBusy] = useState(false);
    const [note, setNote] = useState("");
    const answer = async (click) => {
        setBusy(true);
        setNote("");
        try {
            const result = await act(click);
            if (result.outcome === "refused")
                setNote(result.reason || "Perch refused");
        }
        finally {
            setBusy(false);
        }
    };
    return _jsxs("section", {
        "aria-label": "Not sent or not confirmed",
        className: "grid gap-1",
        "data-testid": "native-cli-unsent",
        children: [
            _jsx("h3", {
                className: "m-0 text-[0.8rem] font-semibold text-subtext-0",
                children: "Not sent or not confirmed"
            }),
            _jsx("ul", {
                className: "m-0 grid max-h-[40vh] list-none gap-1 overflow-y-auto p-0",
                children: posts.map((post) => {
                    const again = post.state === "unresolved" ? "deliver_again" : "retry_post";
                    return _jsxs("li", {
                        className: "grid gap-1 rounded-ui bg-surface-0 px-2 py-1 text-[0.8rem]",
                        "data-testid": "native-cli-unsent-post",
                        "data-post": post.id,
                        "data-state": post.state,
                        children: [
                            _jsxs("div", {
                                className: "flex items-center gap-2",
                                children: [
                                    _jsx("span", {
                                        className: "min-w-0 flex-1 truncate text-subtext-0",
                                        title: post.reason,
                                        "data-testid": "native-cli-unsent-line",
                                        children: unsentLine(post)
                                    }),
                                    _jsx("button", {
                                        type: "button",
                                        disabled: !canAct || busy,
                                        "data-testid": "native-cli-unsent-again",
                                        onClick: () => void answer({ action: again, postId: post.id }),
                                        className: button({ size: "sm", variant: "soft" }),
                                        children: again === "retry_post" ? "Retry" : "Deliver again"
                                    }),
                                    _jsx("button", {
                                        type: "button",
                                        disabled: !canAct || busy,
                                        "data-testid": "native-cli-unsent-dismiss",
                                        onClick: () => void answer({ action: "dismiss_post", postId: post.id }),
                                        className: button({ size: "sm" }),
                                        children: "Dismiss"
                                    })
                                ]
                            }),
                            post.reason && _jsx("span", {
                                className: "text-yellow [overflow-wrap:anywhere]",
                                "data-testid": "native-cli-unsent-reason",
                                children: post.reason
                            }),
                            _jsx("p", {
                                className: "m-0 max-h-24 overflow-y-auto whitespace-pre-wrap [overflow-wrap:anywhere]",
                                "data-testid": "native-cli-unsent-text",
                                children: post.text
                            })
                        ]
                    }, post.id);
                })
            }),
            note && _jsx("div", {
                className: "text-[0.8rem] text-yellow",
                role: "status",
                "data-testid": "native-cli-unsent-note",
                children: note
            })
        ]
    });
}
/** The held messages' section: each with its sender, text, Open, Deliver and Discard, and both for all when several wait.
 * The core decides and says why it refused. */
function Held({ held, canAct, act, onOpen }) {
    const [busy, setBusy] = useState(false);
    const [note, setNote] = useState("");
    const off = !canAct || busy;
    const answer = async (click) => {
        setBusy(true);
        setNote("");
        try {
            const result = await act(click);
            if (result.outcome === "refused")
                setNote(result.reason || "Perch refused");
        }
        finally {
            setBusy(false);
        }
    };
    return _jsxs("section", {
        "aria-label": "Messages waiting for you",
        className: "grid gap-1",
        "data-testid": "native-cli-inbound",
        children: [
            _jsx("h3", {
                className: "m-0 text-[0.8rem] font-semibold text-subtext-0",
                children: "Messages waiting for you"
            }),
            _jsx("ul", {
                className: "m-0 grid max-h-[40vh] list-none gap-1 overflow-y-auto p-0",
                children: held.map((message) => _jsxs("li", {
                    className: "grid gap-1 rounded-ui bg-surface-0 px-2 py-1 text-[0.8rem]",
                    "data-testid": "native-cli-held",
                    "data-held": message.id,
                    children: [
                        _jsxs("div", {
                            className: "flex items-center gap-2",
                            children: [
                                _jsx("span", {
                                    className: "min-w-0 flex-1 truncate text-subtext-0",
                                    "data-testid": "native-cli-held-from",
                                    children: senderLine(message)
                                }),
                                _jsx("button", {
                                    type: "button",
                                    "data-testid": "native-cli-held-open",
                                    onClick: () => onOpen(message.fromSessionId),
                                    className: button({ size: "sm" }),
                                    children: "Open"
                                }),
                                _jsx("button", {
                                    type: "button",
                                    disabled: off,
                                    "data-testid": "native-cli-held-deliver",
                                    onClick: () => void answer({ action: "deliver", messageId: message.id }),
                                    className: button({ size: "sm", variant: "soft" }),
                                    children: "Deliver"
                                }),
                                _jsx("button", {
                                    type: "button",
                                    disabled: off,
                                    "data-testid": "native-cli-held-discard",
                                    onClick: () => void answer({ action: "discard", messageId: message.id }),
                                    className: button({ size: "sm" }),
                                    children: "Discard"
                                })
                            ]
                        }),
                        _jsxs("p", {
                            className: "m-0 max-h-24 overflow-y-auto whitespace-pre-wrap [overflow-wrap:anywhere]",
                            "data-testid": "native-cli-held-text",
                            children: [
                                message.text,
                                message.truncated ? " …" : ""
                            ]
                        })
                    ]
                }, message.id))
            }),
            note && _jsx("div", {
                className: "text-[0.8rem] text-yellow",
                role: "status",
                "data-testid": "native-cli-inbound-note",
                children: note
            }),
            held.length > 1 && _jsxs("div", {
                className: "flex justify-end gap-2",
                children: [
                    _jsx("button", {
                        type: "button",
                        disabled: off,
                        "data-testid": "native-cli-held-discard-all",
                        onClick: () => void answer({ action: "discard_all" }),
                        className: button({ size: "sm" }),
                        children: "Discard all"
                    }),
                    _jsxs("button", {
                        type: "button",
                        disabled: off,
                        "data-testid": "native-cli-held-deliver-all",
                        onClick: () => void answer({ action: "deliver_all" }),
                        className: button({ size: "sm", variant: "soft" }),
                        children: [
                            "Deliver all (",
                            held.length,
                            ")"
                        ]
                    })
                ]
            })
        ]
    });
}
export default function TerminalDecisions({ cards, canAct, onAct, onClose, inbound, onSendHere }) {
    const [busy, setBusy] = useState(false);
    const [notes, setNotes] = useState({});
    const [selected, setSelected] = useState(null);
    const rowRefs = useRef([]);
    const rows = rowsOf(cards);
    const open = rows.find((row) => row.item.id === selected);
    const held = inbound?.state.held ?? [];
    const outbox = (inbound?.state.posts ?? []).filter((post) => post.state === "held");
    // The core's count (`bots_waiting`): not the note to a refused sender.
    const unsent = (inbound?.state.posts ?? []).filter((post) => post.kind !== "refusal" && ["failed", "unconfirmed", "unresolved"].includes(post.state));
    const count = rows.length + held.length + outbox.length + unsent.length;
    // Nothing waits any more: the dialog has nothing left to say.
    useEffect(() => { if (!count)
        onClose(); }, [count, onClose]);
    const stopped = inbound?.state.stopped === true;
    const canAnswer = canAct || stopped;
    const off = !canAct || busy;
    const offCancel = !canAnswer || busy;
    const say = (key, result) => {
        const ok = result.outcome === "started" || result.outcome === "dismissed" || result.outcome === "handed";
        setNotes((all) => ({ ...all, [key]: ok ? "" : result.reason || (result.outcome === "partial" ? "Some tasks were not started" : "Perch refused") }));
    };
    const act = async (key, cardId, click) => {
        setBusy(true);
        try {
            say(key, await onAct(cardId, click));
        }
        finally {
            setBusy(false);
        }
    };
    /** One answer for every waiting task: each card that has one, in turn; the first refusal is what is shown. */
    const all = async (click) => {
        setBusy(true);
        try {
            let refused = "";
            for (const card of new Set(rows.map((row) => row.card))) {
                const result = await onAct(card.id, click);
                const ok = result.outcome === "started" || result.outcome === "dismissed" || result.outcome === "handed";
                if (!ok && !refused)
                    refused = result.reason || "Perch refused";
            }
            setNotes((now) => ({ ...now, all: refused }));
        }
        finally {
            setBusy(false);
        }
    };
    // Sent first and recorded after: a task that did not reach the lead stays waiting, with the reason.
    const here = async (cardId, item) => {
        if (!onSendHere)
            return;
        setBusy(true);
        try {
            const sent = await onSendHere(item.task);
            if (!sent.ok)
                setNotes((all) => ({ ...all, [item.id]: sent.reason || "The message was not sent" }));
            else
                say(item.id, await onAct(cardId, { action: "handed", suggestionId: item.id }));
        }
        finally {
            setBusy(false);
        }
    };
    return _jsxs(Dialog, {
        title: open ? "Pending decision" : `Pending decisions (${count})`,
        onClose: onClose,
        testId: "terminal-decisions",
        children: [
            !canAct && (!stopped || rows.length + held.length > 0) && _jsx("div", {
                className: "text-[0.8rem] text-yellow",
                role: "status",
                "data-testid": "native-cli-suggestion-lease",
                children: stopped ? STOPPED : NO_LEASE
            }),
            open ? _jsxs(_Fragment, { children: [notes[open.item.id] && _jsx("div", {
                        className: "text-[0.8rem] text-yellow",
                        role: "status",
                        "data-testid": "native-cli-suggestion-note",
                        children: notes[open.item.id]
                    }), _jsx(Details, {
                        card: open.card,
                        item: open.item,
                        canAct: !off,
                        canCancel: !offCancel,
                        back: () => setSelected(null),
                        run: (click) => void act(open.item.id, open.card.id, { ...click, suggestionId: open.item.id }),
                        here: onSendHere ? () => void here(open.card.id, open.item) : undefined
                    }, open.item.id)] }) : _jsxs(_Fragment, { children: [rows.length > 0 && _jsxs(_Fragment, { children: [_jsx("ul", {
                                className: "m-0 grid max-h-[50vh] list-none gap-1 overflow-y-auto p-0",
                                "aria-label": "Pending decisions",
                                children: rows.map(({ card, item }, index) => _jsxs("li", {
                                    ref: (el) => { rowRefs.current[index] = el; },
                                    tabIndex: 0,
                                    autoFocus: index === 0,
                                    "data-testid": "native-cli-suggestion",
                                    "data-suggestion": item.id,
                                    className: "flex items-center gap-2 rounded-ui bg-surface-0 px-2 py-1 text-[0.8rem] focus-visible:outline focus-visible:outline-1 focus-visible:outline-fg",
                                    onKeyDown: (event) => {
                                        if (event.nativeEvent.isComposing)
                                            return;
                                        if (event.key === "Enter" && event.target === event.currentTarget && !off) {
                                            event.preventDefault();
                                            void act(item.id, card.id, { action: "start", suggestionId: item.id });
                                        }
                                        else if (event.key === "ArrowDown") {
                                            event.preventDefault();
                                            rowRefs.current[index + 1]?.focus();
                                        }
                                        else if (event.key === "ArrowUp") {
                                            event.preventDefault();
                                            rowRefs.current[index - 1]?.focus();
                                        }
                                    },
                                    children: [
                                        _jsxs("button", {
                                            type: "button",
                                            title: item.task,
                                            "data-testid": "native-cli-suggestion-open",
                                            onClick: () => setSelected(item.id),
                                            className: "grid min-w-0 flex-1 gap-0.5 text-left text-inherit [background:none] [border:0] [font:inherit]",
                                            children: [
                                                _jsx("span", {
                                                    className: "truncate",
                                                    "data-testid": "native-cli-suggestion-name",
                                                    children: nameOf(item)
                                                }),
                                                notes[item.id] ? _jsx("span", {
                                                    className: "truncate text-yellow",
                                                    role: "status",
                                                    "data-testid": "native-cli-suggestion-note",
                                                    children: notes[item.id]
                                                })
                                                    : _jsx("span", {
                                                        className: "truncate text-subtext-0",
                                                        "data-testid": "native-cli-suggestion-options",
                                                        children: optionsLine(item)
                                                    })
                                            ]
                                        }),
                                        _jsx("button", {
                                            type: "button",
                                            disabled: off,
                                            "data-testid": "native-cli-suggestion-approve",
                                            onClick: () => void act(item.id, card.id, { action: "start", suggestionId: item.id }),
                                            className: button({ size: "sm", variant: "soft" }),
                                            children: "Approve"
                                        }),
                                        _jsx("button", {
                                            type: "button",
                                            disabled: offCancel,
                                            "data-testid": "native-cli-suggestion-cancel",
                                            onClick: () => void act(item.id, card.id, { action: "dismiss", suggestionId: item.id }),
                                            className: button({ size: "sm" }),
                                            children: "Cancel"
                                        })
                                    ]
                                }, item.id))
                            }), notes.all && _jsx("div", {
                                className: "text-[0.8rem] text-yellow",
                                role: "status",
                                "data-testid": "native-cli-suggestion-note",
                                children: notes.all
                            }), _jsxs("div", {
                                className: "flex justify-end gap-2",
                                children: [
                                    _jsx("button", {
                                        type: "button",
                                        disabled: offCancel,
                                        "data-testid": "native-cli-suggestion-cancel-all",
                                        onClick: () => void all({ action: "dismiss" }),
                                        className: button({ size: "sm" }),
                                        children: "Cancel all"
                                    }),
                                    _jsx("button", {
                                        type: "button",
                                        disabled: off,
                                        "data-testid": "native-cli-suggestion-approve-all",
                                        onClick: () => void all({ action: "start_all" }),
                                        className: button({ size: "sm", variant: "soft" }),
                                        children: "Approve all"
                                    })
                                ]
                            })] }), inbound && outbox.length > 0 && _jsx(Outbox, {
                        posts: outbox,
                        canAct: canAnswer,
                        act: inbound.act
                    }), inbound && unsent.length > 0 && _jsx(Unsent, {
                        posts: unsent,
                        canAct: canAnswer,
                        act: inbound.act
                    }), inbound && held.length > 0 && _jsx(Held, {
                        held: held,
                        canAct: canAct,
                        act: inbound.act,
                        onOpen: inbound.onOpen
                    })] })
        ]
    });
}
