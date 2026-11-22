// main.tsx of Perch's stock screen "stock:settings-bots", exported by scripts/export-stock-ui.mjs. A copy is yours to edit.
import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
//! Bots settings, the stock screen `stock:settings-bots`: the bots on this computer, each a named, always-running
//! session with its Project, agent, approval and posting settings, its sources, who may ask it, and its tokens
//! (docs/DECISIONS.md "2026-11-22 — Perch bots"). Settings > Bots shows it; or the person's package chosen for it
//! (`perch mod use stock:settings-bots <id>`) with the same props.
//!
//! Every fact and change is the core's (`bots`, `actions`): Save, Start, Stop and Delete answer with the whole list.
//! A token field is write-only: it is sent once, cleared, and afterwards the page knows only "Set" or "Not set".
//! The bot being edited is the person's unsent work, kept under `settings:bots:draft` until Save or Cancel. Stop and
//! Delete of a bot with sub-sessions ask what becomes of them, in the close guard's words.
//!
//! This file is the source of a package: `scripts/export-stock-ui.mjs` turns it into the plain JS the app runs and
//! `perch mod clone stock:settings-bots` copies. It may import only `react`, `react-dom`, `@perch/sdk` and files
//! beside it (docs/MOD-SDK.md).
import { useState } from "react";
import TelegramSource from "./sources/telegram.js";
import ScheduleFields from "./sources/schedules.js";
import GithubSource from "./sources/github.js";
import LinearSource from "./sources/linear.js";
import { cn, ConfirmDialog, Select, SettingRow, SettingsGroup, settingsClass, useResourceState } from "@perch/sdk";
import { SlackSetup } from "./sources/slack.js";
/** The sources a bot can have, in the decision's order, and the tokens each needs. */
/** Why Start waits while Perch cannot tell whether the bot runs (the core refuses it with the same words). */
export const UNKNOWN_START = "Perch cannot tell whether this bot is running. Open its session, or stop it there, before starting it again.";
export const SOURCES = [
    { kind: "telegram", label: "Telegram", slots: [{ slot: "botToken", label: "Bot token" }], idHint: "Telegram user ids" },
    { kind: "slack", label: "Slack", slots: [{ slot: "appToken", label: "App-level token" }, { slot: "botToken", label: "Bot token" }], idHint: "Slack member ids" },
    { kind: "schedule", label: "Schedule", slots: [], idHint: "" },
    { kind: "github", label: "GitHub", slots: [{ slot: "token", label: "Access token" }], idHint: "GitHub logins" },
    { kind: "linear", label: "Linear", slots: [{ slot: "apiKey", label: "API key" }], idHint: "Linear user ids" },
];
const APPROVALS = [
    { value: "ask", label: "Ask: each job is a Pending decision" },
    { value: "start", label: "Start: the sub-session limits admit it" },
];
const POSTINGS = [
    { value: "now", label: "Post at once" },
    { value: "outbox", label: "Hold in an outbox" },
];
const STATE_LABEL = { running: "Running", stopped: "Stopped", unknown: "State unknown" };
/** The draft a new bot starts from: Ask and Post at once, as the decision sets the defaults. */
function blank(projects, agents) {
    return { name: "", projectId: projects[0]?.id ?? "", agent: agents[0]?.id ?? "", approval: "ask", posting: "now", allowlist: [], sources: [] };
}
function draftOf(bot) {
    const { id, name, projectId, agent, model, effort, instructionsFile, approval, posting, allowlist, sources } = bot;
    return { id, name, projectId, agent, model, effort, instructionsFile, approval, posting, allowlist, sources };
}
/** The ids typed for one source, split on commas and spaces. */
export function parseIds(text) {
    return text.split(/[\s,]+/).filter(Boolean);
}
/** One write-only token: "Set" or "Not set", a field that is cleared once sent, Save and Clear. */
function TokenRow({ bot, source, slot, label, actions, disabled }) {
    const [value, setValue] = useState("");
    const [note, setNote] = useState(null);
    const set = bot.secrets.some((entry) => entry.source === source && entry.slot === slot && entry.set);
    const { input, select, danger, muted } = settingsClass;
    const send = (next) => {
        setValue("");
        setNote(null);
        void actions.setSecret(bot.id, source, slot, next).then((answer) => setNote(answer.error ?? null));
    };
    return _jsxs(SettingRow, {
        testId: `bot-token-${source}-${slot}`,
        title: label,
        description: _jsxs("span", { children: [_jsx("span", {
                    "data-testid": `bot-token-state-${source}-${slot}`,
                    className: set ? "text-green" : undefined,
                    children: set ? "Set" : "Not set"
                }), note && _jsxs("span", {
                    className: cn(muted, "text-red"),
                    role: "alert",
                    children: [
                        " ",
                        note
                    ]
                })] }),
        children: [
            _jsx("input", {
                type: "password",
                autoComplete: "off",
                spellCheck: false,
                className: input,
                "aria-label": `${label} for ${source}`,
                placeholder: set ? "Replace token" : "Paste token",
                value: value,
                disabled: disabled,
                onChange: (event) => setValue(event.target.value)
            }),
            _jsx("button", {
                type: "button",
                className: select,
                disabled: disabled || !value.trim(),
                onClick: () => send(value),
                children: "Save"
            }),
            set && _jsx("button", {
                type: "button",
                className: danger,
                disabled: disabled,
                onClick: () => send(null),
                children: "Clear"
            })
        ]
    });
}
/** The editor of one bot: its settings, its sources with who may ask, and (once saved) its tokens. */
function Editor({ draft, setDraft, saved, props, onDone }) {
    const { connected, projects, agents, actions } = props;
    const [error, setError] = useState(null);
    const [busy, setBusy] = useState(false);
    const { input, inputWide, select, primary, muted } = settingsClass;
    const sources = draft.sources ?? [];
    const has = (kind) => sources.some((source) => source.kind === kind);
    const toggle = (kind, on) => setDraft({
        ...draft,
        sources: on ? [...sources, { kind }] : sources.filter((source) => source.kind !== kind),
        allowlist: on ? draft.allowlist : (draft.allowlist ?? []).filter((entry) => entry.source !== kind),
    });
    // An entry is shown by its name when it has one (a GitHub login; the core keeps the account id), and a name typed
    // again keeps its entry; anything else typed is new, for the core to check on Save.
    const shown = (entry) => entry.name ?? entry.userId;
    const idsOf = (kind) => (draft.allowlist ?? []).filter((entry) => entry.source === kind).map(shown).join(", ");
    const [known] = useState(() => draft.allowlist ?? []);
    const [idText, setIdText] = useState(() => Object.fromEntries(SOURCES.map(({ kind }) => [kind, idsOf(kind)])));
    const setIds = (kind, text) => {
        setIdText({ ...idText, [kind]: text });
        const entryOf = (typed) => known.find((entry) => entry.source === kind && shown(entry) === typed) ?? { source: kind, userId: typed };
        setDraft({ ...draft, allowlist: [...(draft.allowlist ?? []).filter((entry) => entry.source !== kind), ...parseIds(text).map(entryOf)] });
    };
    const field = (key, label, description, placeholder = "") => _jsx(SettingRow, {
        title: label,
        description: description,
        children: _jsx("input", {
            type: "text",
            className: key === "instructionsFile" ? inputWide : input,
            "aria-label": label,
            "data-testid": `bot-field-${key}`,
            placeholder: placeholder,
            value: draft[key] ?? "",
            onChange: (event) => setDraft({ ...draft, [key]: event.target.value })
        })
    });
    const save = () => {
        setBusy(true);
        setError(null);
        void actions.save(draft).then((answer) => {
            setBusy(false);
            if (answer.error)
                setError(answer.error);
            else if (!draft.id && answer.id)
                setDraft({ ...draft, id: answer.id });
            else
                onDone();
        });
    };
    return _jsxs("div", {
        "data-testid": "bot-editor",
        children: [
            _jsxs(SettingsGroup, {
                title: draft.id ? `Edit ${saved?.name ?? draft.name}` : "New bot",
                children: [
                    field("name", "Name", "How the bot is listed and how its session is named."),
                    _jsx(SettingRow, {
                        title: "Project",
                        description: "The Project its session runs in; its jobs are sub-sessions in their own worktrees.",
                        children: _jsx(Select, {
                            className: select,
                            ariaLabel: "Project",
                            testId: "bot-field-project",
                            value: draft.projectId,
                            onChange: (projectId) => setDraft({ ...draft, projectId }),
                            options: projects.map((project) => ({ value: project.id, label: project.name }))
                        })
                    }),
                    _jsx(SettingRow, {
                        title: "Agent",
                        description: "The agent CLI the bot runs.",
                        children: _jsx(Select, {
                            className: select,
                            ariaLabel: "Agent",
                            testId: "bot-field-agent",
                            value: draft.agent,
                            onChange: (agent) => setDraft({ ...draft, agent }),
                            options: agents.map((agent) => ({ value: agent.id, label: agent.label }))
                        })
                    }),
                    field("model", "Model", "Leave empty for the agent's own default.", "Default"),
                    field("effort", "Effort", "Leave empty for the agent's own default.", "Default"),
                    field("instructionsFile", "Instructions file", "A file the bot reads first, relative to the Project's folder.", "BOT.md"),
                    _jsx(SettingRow, {
                        title: "Approval",
                        description: "What a job the bot starts with perch spawn does. This bot's own setting, in place of \u201CLeads may start without asking\u201D.",
                        children: _jsx(Select, {
                            className: select,
                            ariaLabel: "Approval",
                            testId: "bot-field-approval",
                            value: draft.approval ?? "ask",
                            onChange: (approval) => setDraft({ ...draft, approval }),
                            options: APPROVALS
                        })
                    }),
                    _jsx(SettingRow, {
                        title: "Posting",
                        description: "What Perch does with the bot's reply to a message.",
                        children: _jsx(Select, {
                            className: select,
                            ariaLabel: "Posting",
                            testId: "bot-field-posting",
                            value: draft.posting ?? "now",
                            onChange: (posting) => setDraft({ ...draft, posting }),
                            options: POSTINGS
                        })
                    })
                ]
            }),
            _jsxs(SettingsGroup, {
                title: "Sources",
                ariaLabel: "Sources",
                children: [
                    SOURCES.map(({ kind, label, slots, idHint }) => _jsxs("div", {
                        "data-testid": `bot-source-${kind}`,
                        children: [
                            _jsx(SettingRow, {
                                title: label,
                                description: kind === "schedule" ? "Jobs the bot runs on a timer." : `Messages from ${label}.`,
                                children: _jsxs("label", {
                                    className: "flex cursor-pointer items-center gap-[0.3rem] text-[0.78rem] text-subtext-0",
                                    children: [
                                        _jsx("input", {
                                            type: "checkbox",
                                            checked: has(kind),
                                            "aria-label": `Use ${label}`,
                                            onChange: (event) => toggle(kind, event.target.checked)
                                        }),
                                        _jsx("span", { children: "Use" })
                                    ]
                                })
                            }),
                            has(kind) && saved?.sourceProblems?.[kind] && _jsx(SettingRow, {
                                testId: `bot-problem-row-${kind}`,
                                title: `${label} status`,
                                description: "What Perch's last read of it found wrong, in the core's words.",
                                children: _jsx("span", {
                                    className: cn(muted, "max-w-[18rem] text-[0.75rem] text-red"),
                                    role: "alert",
                                    "data-testid": `bot-problem-${kind}`,
                                    children: saved.sourceProblems[kind]
                                })
                            }),
                            has(kind) && kind === "telegram" && _jsx(TelegramSource, {}),
                            has(kind) && kind === "github" && _jsx(GithubSource, {
                                draft: draft,
                                setDraft: setDraft,
                                saved: saved
                            }),
                            has(kind) && kind === "linear" && _jsx(LinearSource, {
                                draft: draft,
                                setDraft: setDraft
                            }),
                            has(kind) && idHint && _jsx(SettingRow, {
                                title: `Who can ask on ${label}`,
                                description: `${idHint}, separated by commas. Anyone else gets a short note to ask you.`,
                                children: _jsx("input", {
                                    type: "text",
                                    className: inputWide,
                                    "aria-label": `Who can ask on ${label}`,
                                    "data-testid": `bot-allow-${kind}`,
                                    value: idText[kind] ?? "",
                                    onChange: (event) => setIds(kind, event.target.value)
                                })
                            }),
                            has(kind) && kind === "slack" && _jsx(SlackSetup, { name: draft.name }),
                            has(kind) && kind === "schedule" && _jsx(ScheduleFields, {
                                draft: draft,
                                setDraft: setDraft,
                                lastRuns: saved?.scheduleRuns
                            }),
                            has(kind) && slots.map(({ slot, label: slotLabel }) => saved && saved.sources.some((source) => source.kind === kind)
                                ? _jsx(TokenRow, {
                                    bot: saved,
                                    source: kind,
                                    slot: slot,
                                    label: `${label} ${slotLabel.toLowerCase()}`,
                                    actions: actions,
                                    disabled: !connected
                                }, slot)
                                : _jsx(SettingRow, {
                                    title: `${label} ${slotLabel.toLowerCase()}`,
                                    description: "Save the bot first, then enter the token here."
                                }, slot))
                        ]
                    }, kind)),
                    _jsx("p", {
                        className: muted,
                        children: "Perch keeps tokens in this Mac\u2019s Keychain (macOS may ask once to allow it) or, on Linux, in a private file. Perch never shows a token again, and the agent never sees one."
                    })
                ]
            }),
            error && _jsx("p", {
                className: cn(muted, "text-red"),
                role: "alert",
                "data-testid": "bot-editor-error",
                children: error
            }),
            _jsxs("div", {
                className: "flex justify-end gap-2",
                children: [
                    _jsx("button", {
                        type: "button",
                        className: select,
                        onClick: onDone,
                        children: draft.id ? "Done" : "Cancel"
                    }),
                    _jsx("button", {
                        type: "button",
                        className: primary,
                        "data-testid": "bot-save",
                        disabled: busy || !connected,
                        onClick: save,
                        children: "Save"
                    })
                ]
            })
        ]
    });
}
export default function BotsSettings(props) {
    const { connected, available, bots, projects, agents, error, actions } = props;
    const [draft, setDraft] = useResourceState("settings:bots:draft", null);
    const [asking, setAsking] = useState(null);
    const { select, danger, muted, primary } = settingsClass;
    if (!available)
        return _jsx("p", {
            className: muted,
            role: "status",
            "data-testid": "settings-bots",
            children: "This computer\u2019s Perch core does not run bots. Update it to use them."
        });
    // The question follows the list while it is open: a sub-session that starts or ends meanwhile changes it, and the
    // answer carries the count it showed, so the core refuses a choice made against another.
    const askedBot = asking && (bots?.find((bot) => bot.id === asking.bot.id) ?? asking.bot);
    const ask = (bot, action) => {
        if (action === "stop" && !bot.subSessions)
            actions.stop(bot.id, false, 0);
        else
            setAsking({ bot, action });
    };
    const answer = (stopSubSessions) => {
        if (!asking || !askedBot)
            return;
        const count = askedBot.subSessions ?? 0;
        if (asking.action === "stop")
            actions.stop(askedBot.id, stopSubSessions, count);
        else
            actions.remove(askedBot.id, stopSubSessions, count);
        if (asking.action === "delete" && draft?.id === askedBot.id)
            setDraft(null);
        setAsking(null);
    };
    const editing = draft && _jsx(Editor, {
        draft: draft,
        setDraft: setDraft,
        saved: bots?.find((bot) => bot.id === draft.id),
        props: props,
        onDone: () => setDraft(null)
    }, draft.id ?? "new");
    const projectName = (id) => projects.find((project) => project.id === id)?.name ?? "A Project not on this computer";
    const agentName = (id) => agents.find((agent) => agent.id === id)?.label ?? id;
    return _jsxs("div", {
        "data-testid": "settings-bots",
        children: [
            error && _jsx("p", {
                className: cn(muted, "text-red"),
                role: "alert",
                "data-testid": "bots-error",
                children: error
            }),
            editing || _jsxs(_Fragment, { children: [_jsxs(SettingsGroup, {
                        title: bots ? `Bots · ${bots.length}` : "Bots",
                        ariaLabel: "Bots",
                        children: [
                            bots === null && _jsx("p", {
                                className: muted,
                                role: "status",
                                children: connected ? "Asking Perch for its bots…" : "Not connected to Perch."
                            }),
                            bots?.length === 0 && _jsx("p", {
                                className: muted,
                                "data-testid": "bots-empty",
                                children: "No bots yet. A bot is an always-running session that people message from Telegram, Slack, a schedule, GitHub or Linear."
                            }),
                            bots?.map((bot) => _jsxs(SettingRow, {
                                testId: `bot-${bot.id}`,
                                title: bot.name,
                                description: [projectName(bot.projectId), agentName(bot.agent), bot.sources.map((source) => SOURCES.find((known) => known.kind === source.kind)?.label ?? source.kind).join(", ") || "No sources"].join(" · "),
                                children: [
                                    bot.state === "unknown" && _jsx("span", {
                                        className: cn(muted, "max-w-[16rem] text-[0.75rem]"),
                                        "data-testid": `bot-unknown-${bot.id}`,
                                        children: UNKNOWN_START
                                    }),
                                    _jsx("span", {
                                        className: cn("text-[0.75rem]", bot.state === "running" ? "text-green" : "text-subtext-0"),
                                        "data-testid": `bot-state-${bot.id}`,
                                        children: STATE_LABEL[bot.state]
                                    }),
                                    bot.state === "running"
                                        ? _jsx("button", {
                                            type: "button",
                                            className: select,
                                            disabled: !connected,
                                            onClick: () => ask(bot, "stop"),
                                            children: "Stop"
                                        })
                                        : _jsx("button", {
                                            type: "button",
                                            className: select,
                                            disabled: !connected || bot.state === "unknown",
                                            title: bot.state === "unknown" ? UNKNOWN_START : undefined,
                                            "data-testid": `bot-start-${bot.id}`,
                                            onClick: () => actions.start(bot.id),
                                            children: "Start"
                                        }),
                                    _jsx("button", {
                                        type: "button",
                                        className: select,
                                        onClick: () => setDraft(draftOf(bot)),
                                        children: "Edit"
                                    }),
                                    _jsx("button", {
                                        type: "button",
                                        className: danger,
                                        disabled: !connected,
                                        onClick: () => ask(bot, "delete"),
                                        children: "Delete"
                                    })
                                ]
                            }, bot.id))
                        ]
                    }), _jsx("div", {
                        className: "flex justify-end",
                        children: _jsx("button", {
                            type: "button",
                            className: primary,
                            "data-testid": "bot-new",
                            disabled: !connected || bots === null,
                            onClick: () => setDraft(blank(projects, agents)),
                            children: "New bot"
                        })
                    })] }),
            asking && askedBot && (askedBot.subSessions
                ? _jsx(ConfirmDialog, {
                    message: `${asking.action === "stop" ? "Stop" : "Delete"} "${askedBot.name}"?\n\nIt has ${askedBot.subSessions === 1 ? "1 sub-session" : `${askedBot.subSessions} sub-sessions`}: keep them running as sessions where it was, or close them too once it has stopped.`,
                    confirmLabel: "Keep them as sessions",
                    onCancel: () => setAsking(null),
                    onConfirm: () => answer(false),
                    children: _jsx("button", {
                        type: "button",
                        className: "mb-4 block text-sm underline",
                        "data-testid": "bot-stop-sub-sessions",
                        onClick: () => answer(true),
                        children: "Close all sub-sessions"
                    })
                })
                : _jsx(ConfirmDialog, {
                    message: `Delete "${askedBot.name}"?\n\nIts session and transcript stay; its tokens are removed from Perch.`,
                    confirmLabel: "Delete",
                    onCancel: () => setAsking(null),
                    onConfirm: () => answer(false)
                }))
        ]
    });
}
