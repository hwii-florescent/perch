// main.tsx of Perch's stock screen "stock:settings-bots", exported by scripts/export-stock-ui.mjs. A copy is yours to edit.
import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
//! Bots settings, the stock screen `stock:settings-bots`: the bots on this computer, each a named, always-running
//! session of the person's with its agent, approval and posting settings, its home's soul and memory, the connectors
//! people can ask it on, its schedules, who may ask it, and its tokens (docs/DECISIONS.md "2026-11-26 — A bot is the
//! person's" and "2026-11-22 — Perch bots"). A bot works in every Project; its default Project is optional. Settings > Bots shows it; or the person's package chosen for it
//! (`perch mod use stock:settings-bots <id>`) with the same props.
//!
//! Every fact and change is the core's (`bots`, `actions`): Save, Start, Stop and Delete answer with the whole list.
//! A token field is write-only: it is sent once, cleared, and afterwards the page knows only "Set" or "Not set".
//! The bot being edited is the person's unsent work, kept under `settings:bots:draft` until Save or Cancel. Stop and
//! Delete of a bot with sub-sessions ask what becomes of them, in the close guard's words. Opened at a bot (`open`), the
//! page never replaces a kept draft: while one holds unsaved changes it says so, and opens the bot asked for after.
//!
//! This file is the source of a package: `scripts/export-stock-ui.mjs` turns it into the plain JS the app runs and
//! `perch mod clone stock:settings-bots` copies. It may import only `react`, `react-dom`, `@perch/sdk` and files
//! beside it (docs/MOD-SDK.md).
import { useEffect, useRef, useState } from "react";
import TelegramSource from "./sources/telegram.js";
import ScheduleFields from "./sources/schedules.js";
import GithubSource from "./sources/github.js";
import LinearSource from "./sources/linear.js";
import { buttonClass, cn, ConfirmDialog, MemoryDialog, Select, SettingRow, SettingsGroup, settingsClass, Switch, useResourceState } from "@perch/sdk";
import { SlackSetup } from "./sources/slack.js";
/** Why Start waits while Perch cannot tell whether the bot runs (the core refuses it with the same words). */
export const UNKNOWN_START = "Perch cannot tell whether this bot is running. Open its session, or stop it there, before starting it again.";
/** The connectors people can ask a bot on, in the decision's order, the tokens each needs, and the schedule source. */
export const SOURCES = [
    { kind: "telegram", label: "Telegram", slots: [{ slot: "botToken", label: "Bot token" }], idHint: "Telegram user ids" },
    { kind: "slack", label: "Slack", slots: [{ slot: "appToken", label: "App-level token" }, { slot: "botToken", label: "Bot token" }], idHint: "Slack member ids" },
    { kind: "schedule", label: "Schedule", slots: [], idHint: "" },
    { kind: "github", label: "GitHub", slots: [{ slot: "token", label: "Access token" }], idHint: "GitHub logins" },
    { kind: "linear", label: "Linear", slots: [{ slot: "apiKey", label: "API key" }], idHint: "Linear user ids" },
];
const CONNECTORS = SOURCES.filter((source) => source.kind !== "schedule");
const APPROVALS = [
    { value: "ask", label: "Ask" },
    { value: "start", label: "Start" },
];
const POSTINGS = [
    { value: "now", label: "Post at once" },
    { value: "outbox", label: "Hold in an outbox" },
];
const DEFAULT = "The agent's default";
const STATE_LABEL = { running: "Running", stopped: "Stopped", unknown: "State unknown" };
const small = () => buttonClass({ size: "sm" });
/** The draft a new bot starts from: Ask and Post at once, as the decision sets the defaults, and no default Project. */
function blank(agents) {
    return { name: "", projectId: "", agent: agents[0]?.id ?? "", approval: "ask", posting: "now", allowlist: [], sources: [] };
}
function draftOf(bot) {
    const { id, name, projectId, agent, model, effort, approval, posting, allowlist, sources } = bot;
    return { id, name, projectId: projectId ?? "", agent, model, effort, approval, posting, allowlist, sources };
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
    const { inputWide, muted } = settingsClass;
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
                className: inputWide,
                "aria-label": `${label} for ${source}`,
                placeholder: set ? "Replace token" : "Paste token",
                value: value,
                disabled: disabled,
                onChange: (event) => setValue(event.target.value)
            }),
            _jsx("button", {
                type: "button",
                className: small(),
                disabled: disabled || !value.trim(),
                onClick: () => send(value),
                children: "Save"
            }),
            set && _jsx("button", {
                type: "button",
                className: buttonClass({ size: "sm", tone: "danger" }),
                disabled: disabled,
                onClick: () => send(null),
                children: "Clear"
            })
        ]
    });
}
/** The most a picked file may hold: what the longest soul or memory file can take (16,000 characters of up to four
 * bytes each), as the native window reads it. */
const PICKED_TEXT_BYTES = 64_000;
/** A button that opens the system's Open panel for one Markdown file (a file input, as the chat's attach does), and
 * hands on the text the client read from it: Import... for SOUL.md, Browse... for MEMORY.md. No path is typed. A file
 * that cannot be read as text says why (`onError`), beside the control. */
function PickText({ label, testId, disabled, onText, onError }) {
    const picker = useRef(null);
    const read = (chosen) => {
        if (chosen.size > PICKED_TEXT_BYTES)
            return onError("The file is too long to read as text here.");
        void chosen.text().then(onText, (error) => onError(error instanceof Error ? error.message : String(error || "Perch could not read the file.")));
    };
    return _jsxs(_Fragment, { children: [_jsx("input", {
                ref: picker,
                type: "file",
                accept: ".md,.markdown,.txt,text/markdown,text/plain",
                hidden: true,
                "data-testid": `${testId}-input`,
                onChange: (event) => { const chosen = event.target.files?.[0]; event.target.value = ""; if (chosen)
                    read(chosen); }
            }), _jsx("button", {
                type: "button",
                className: small(),
                "data-testid": testId,
                disabled: disabled,
                onClick: () => picker.current?.click(),
                children: label
            })] });
}
/** The editor of one bot: its settings, its soul and memory, its connectors with who may ask, its schedules and (once
 * saved) its tokens. */
function Editor({ draft, setDraft, unsaved, onSaved, saved, props, onDone }) {
    const { connected, projects, agents, actions } = props;
    const [error, setError] = useState(null);
    // Kept like the draft: the page left and opened again while a Save is out does not send a second one.
    const [busy, setBusy] = useResourceState("settings:bots:saving", false);
    const [open, setOpen] = useState(false);
    const [homeNote, setHomeNote] = useState(null);
    const importText = (file) => (text) => {
        if (!saved || !actions.importFile)
            return;
        setHomeNote(null);
        void actions.importFile(saved.id, file, text).then((answer) => setHomeNote(answer.error ?? null));
    };
    const { inputWide, select, muted } = settingsClass;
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
    const save = () => {
        setBusy(true);
        setError(null);
        void actions.save(draft).then((answer) => {
            setBusy(false);
            if (answer.error)
                setError(answer.error);
            onSaved(draft, answer.id, !!answer.error);
        });
    };
    // The model is the agent's own list (Settings > Notifications' list), with the agent's default first; any other name
    // may be typed. The effort is one of the agent's levels, and there is none to choose for an agent without them.
    const offered = props.models?.[draft.agent] ?? [];
    const models = [{ value: "", label: DEFAULT }, ...offered.map((model) => ({ value: model.id, label: model.label === model.id ? model.id : `${model.label} · ${model.id}`, text: `${model.label} ${model.id}` }))];
    const levels = props.efforts?.[draft.agent];
    const setAgent = (agent) => setDraft({ ...draft, agent, effort: props.efforts?.[agent]?.includes(draft.effort ?? "") ? draft.effort : undefined });
    const tokens = (kind, label, slots) => slots.map(({ slot, label: slotLabel }) => saved && saved.sources.some((source) => source.kind === kind)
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
        }, slot));
    const problem = (kind, label) => has(kind) && saved?.sourceProblems?.[kind] && _jsx(SettingRow, {
        testId: `bot-problem-row-${kind}`,
        title: `${label} status`,
        description: "What Perch's last read of it found wrong, in the core's words.",
        children: _jsx("span", {
            className: cn(muted, "max-w-[18rem] text-[0.75rem] text-red"),
            role: "alert",
            "data-testid": `bot-problem-${kind}`,
            children: saved.sourceProblems[kind]
        })
    });
    return _jsxs("div", {
        "data-testid": "bot-editor",
        children: [
            _jsxs(SettingsGroup, {
                title: draft.id ? `Edit ${saved?.name ?? draft.name}` : "New bot",
                children: [
                    _jsx(SettingRow, {
                        title: "Name",
                        description: "How the bot is listed and how its session is named.",
                        children: _jsx("input", {
                            type: "text",
                            className: inputWide,
                            "aria-label": "Name",
                            "data-testid": "bot-field-name",
                            value: draft.name,
                            onChange: (event) => setDraft({ ...draft, name: event.target.value })
                        })
                    }),
                    _jsx(SettingRow, {
                        title: "Agent",
                        description: "The agent CLI the bot runs, on your own sign-in.",
                        children: _jsx(Select, {
                            className: select,
                            ariaLabel: "Agent",
                            testId: "bot-field-agent",
                            value: draft.agent,
                            onChange: setAgent,
                            options: agents.map((agent) => ({ value: agent.id, label: agent.label }))
                        })
                    }),
                    _jsx(SettingRow, {
                        title: "Model",
                        description: "One of the agent's models, or any name it takes.",
                        children: _jsx(Select, {
                            freeText: true,
                            className: inputWide,
                            ariaLabel: "Model",
                            testId: "bot-field-model",
                            placeholder: DEFAULT,
                            value: draft.model ?? "",
                            onChange: (model) => setDraft({ ...draft, model: model.trim() || undefined }),
                            options: models
                        })
                    }),
                    levels && levels.length > 0 && _jsx(SettingRow, {
                        title: "Effort",
                        description: "How hard the agent thinks.",
                        children: _jsx(Select, {
                            className: select,
                            ariaLabel: "Effort",
                            testId: "bot-field-effort",
                            value: draft.effort ?? "",
                            onChange: (effort) => setDraft({ ...draft, effort: effort || undefined }),
                            options: [
                                { value: "", label: DEFAULT }, ...levels.map((level) => ({ value: level, label: level }))
                            ]
                        })
                    }),
                    _jsx(SettingRow, {
                        title: "Default Project",
                        description: "The bot works in every Project. A job that names none runs here; with none, the bot asks.",
                        children: _jsx(Select, {
                            className: select,
                            ariaLabel: "Default Project",
                            testId: "bot-field-project",
                            value: draft.projectId ?? "",
                            onChange: (projectId) => setDraft({ ...draft, projectId }),
                            options: [
                                { value: "", label: "None" }, ...projects.map((project) => ({ value: project.id, label: project.name }))
                            ]
                        })
                    }),
                    _jsx(SettingRow, {
                        title: "Approval",
                        description: "A job the bot starts with perch spawn: Ask makes each a Pending decision; Start lets the sub-session limits admit it.",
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
            _jsx(SettingsGroup, {
                title: "Soul and memory",
                ariaLabel: "Soul and memory",
                children: saved?.memoryId ? _jsxs(_Fragment, { children: [_jsxs(SettingRow, {
                            testId: "bot-soul",
                            title: "Soul",
                            description: `Who the bot is: SOUL.md in ${saved.home ?? "its home folder"}. You write it; the bot changes it only when you ask.`,
                            children: [
                                _jsx("button", {
                                    type: "button",
                                    className: small(),
                                    "data-testid": "bot-soul-edit",
                                    onClick: () => setOpen(true),
                                    children: "Edit"
                                }),
                                actions.importFile && _jsx(PickText, {
                                    label: "Import\u2026",
                                    testId: "bot-soul-import",
                                    disabled: !connected,
                                    onText: importText("soul"),
                                    onError: setHomeNote
                                })
                            ]
                        }), _jsx(SettingRow, {
                            testId: "bot-memory",
                            title: "Memory",
                            description: "What it remembers: MEMORY.md, one dated line per fact, given to it as data at the start of each session. The bot keeps it; Browse\u2026 preloads it from a .md file. What it holds goes to the agent's provider with each session: taking a line out later does not take back what was already sent.",
                            children: actions.importFile && _jsx(PickText, {
                                label: "Browse\u2026",
                                testId: "bot-memory-browse",
                                disabled: !connected,
                                onText: importText("memory"),
                                onError: setHomeNote
                            })
                        }), homeNote && _jsx("p", {
                            className: cn(muted, "text-red"),
                            role: "alert",
                            "data-testid": "bot-home-error",
                            children: homeNote
                        })] }) : _jsx(SettingRow, {
                    title: "Soul",
                    description: "Save the bot first: its home folder, with SOUL.md and MEMORY.md, is made then."
                })
            }),
            _jsxs(SettingsGroup, {
                title: "Connectors",
                ariaLabel: "Connectors",
                children: [
                    _jsx(SettingRow, {
                        testId: "bot-connector-chat",
                        title: "Chat in Perch",
                        description: "Its own chat in Perch. Only you write there.",
                        children: _jsx("span", {
                            className: cn(muted, "text-[0.78rem]"),
                            children: "Always on"
                        })
                    }),
                    CONNECTORS.map(({ kind, label, slots, idHint }) => _jsxs("div", {
                        "data-testid": `bot-source-${kind}`,
                        children: [
                            _jsx(SettingRow, {
                                title: label,
                                description: `People can ask it on ${label}.`,
                                children: _jsx(Switch, {
                                    checked: has(kind),
                                    label: `People can ask it on ${label}`,
                                    testId: `bot-connector-${kind}`,
                                    onChange: (on) => toggle(kind, on)
                                })
                            }),
                            problem(kind, label),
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
                            has(kind) && _jsx(SettingRow, {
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
                            has(kind) && tokens(kind, label, slots)
                        ]
                    }, kind)),
                    _jsx("p", {
                        className: muted,
                        children: "Perch keeps tokens in this Mac\u2019s Keychain (macOS may ask once to allow it) or, on Linux, in a private file. Perch never shows a token again, and the agent never sees one."
                    })
                ]
            }),
            _jsx(SettingsGroup, {
                title: "Schedules",
                ariaLabel: "Schedules",
                children: _jsxs("div", {
                    "data-testid": "bot-source-schedule",
                    children: [
                        _jsx(SettingRow, {
                            title: "Run on a schedule",
                            description: "Prompts the bot runs at set times.",
                            children: _jsx(Switch, {
                                checked: has("schedule"),
                                label: "Run on a schedule",
                                testId: "bot-connector-schedule",
                                onChange: (on) => toggle("schedule", on)
                            })
                        }),
                        problem("schedule", "Schedule"),
                        has("schedule") && _jsx(ScheduleFields, {
                            draft: draft,
                            setDraft: setDraft,
                            lastRuns: saved?.scheduleRuns
                        })
                    ]
                })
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
                        className: small(),
                        disabled: busy,
                        onClick: onDone,
                        children: draft.id && !unsaved ? "Done" : "Cancel"
                    }),
                    _jsx("button", {
                        type: "button",
                        className: buttonClass({ variant: "primary", size: "sm" }),
                        "data-testid": "bot-save",
                        disabled: busy || !connected,
                        onClick: save,
                        children: "Save"
                    })
                ]
            }),
            open && saved?.memoryId && _jsx(MemoryDialog, {
                projectId: saved.memoryId,
                name: saved.name,
                only: "SOUL.md",
                onClose: () => setOpen(false)
            })
        ]
    });
}
export default function BotsSettings(props) {
    const { connected, available, bots, projects, agents, error, actions, open } = props;
    const [draft, setDraft] = useResourceState("settings:bots:draft", null);
    const [asking, setAsking] = useState(null);
    // The editor is one per opening, not per id: a new bot that gets its id at Save keeps what the form shows (its error too).
    const [opened, setOpened] = useState(0);
    // What the editor opened with, or last saved: the draft holds unsaved changes while it says anything else. Not the core's
    // record, which keeps the same bot in its own form (ids resolved, settings filled in).
    const [from, setFrom] = useResourceState("settings:bots:draft-from", null);
    const edit = (next) => { setOpened((n) => n + 1); setFrom(next); setDraft(next); };
    const unsaved = !!draft && JSON.stringify(draft) !== JSON.stringify(from);
    // The answer to a Save is for the draft that was sent: another bot's editor and what was typed since stay. A new bot
    // gets its id and its editor stays for its tokens, also when its home or tokens failed: the next Save edits it, never a
    // second bot.
    const onSaved = (sent, id, failed) => {
        const kept = { ...sent, id: sent.id ?? id };
        if (!failed)
            setFrom((now) => (now && now.id === sent.id ? kept : now));
        setDraft((now) => {
            if (!now || now.id !== sent.id)
                return now;
            if (!sent.id)
                return { ...now, id };
            return !failed && JSON.stringify(now) === JSON.stringify(sent) ? null : now;
        });
    };
    // What the page was opened at, until it is in the editor. A kept draft with changes stays until it is closed.
    const [wanted, setWanted] = useState(open);
    const asked = wanted === "new" ? undefined : bots?.find((bot) => bot.id === wanted);
    const target = wanted === "new" ? blank(agents) : asked && draftOf(asked);
    // A new bot starts with the first agent, so its form waits for them.
    const ready = wanted !== undefined && !!bots && (wanted !== "new" || agents.length > 0);
    const held = useRef(false);
    useEffect(() => {
        if (!ready || (held.current && draft))
            return;
        held.current = unsaved && !!target && draft?.id !== target.id;
        if (held.current)
            return;
        if (!unsaved)
            target ? edit(target) : setDraft(null);
        setWanted(undefined);
    }, [ready, !draft]); // eslint-disable-line react-hooks/exhaustive-deps -- the rest is read when one of these changes
    const { muted } = settingsClass;
    if (!available)
        return _jsx("p", {
            className: muted,
            role: "status",
            "data-testid": "settings-bots",
            children: "This computer\u2019s Perch core does not run bots, or keeps them the older way. Update it to use them."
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
        unsaved: unsaved,
        onSaved: onSaved,
        saved: bots?.find((bot) => bot.id === draft.id),
        props: props,
        onDone: () => setDraft(null)
    }, opened);
    const projectName = (id) => !id ? "Every Project" : projects.find((project) => project.id === id)?.name ?? "A Project not on this computer";
    const agentName = (id) => agents.find((agent) => agent.id === id)?.label ?? id;
    const connectors = (bot) => ["Chat in Perch", ...bot.sources.map((source) => SOURCES.find((known) => known.kind === source.kind)?.label ?? source.kind)].join(", ");
    return _jsxs("div", {
        "data-testid": "settings-bots",
        children: [
            error && _jsx("p", {
                className: cn(muted, "text-red"),
                role: "alert",
                "data-testid": "bots-error",
                children: error
            }),
            ready && draft && target && draft.id !== target.id && _jsxs("p", {
                className: muted,
                role: "status",
                "data-testid": "bot-kept-draft",
                children: [
                    unsaved ? `Unsaved changes to ${draft.name || "a new bot"}. Save or cancel them` : "Press Done",
                    " to open ",
                    target.name || "a new bot",
                    "."
                ]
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
                                children: "No bots yet. A bot is your always-running session that people message from Perch, Telegram, Slack, GitHub, Linear or a schedule."
                            }),
                            bots?.map((bot) => _jsxs(SettingRow, {
                                testId: `bot-${bot.id}`,
                                title: bot.name,
                                description: [projectName(bot.projectId), agentName(bot.agent), connectors(bot)].join(" · "),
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
                                            className: small(),
                                            disabled: !connected,
                                            onClick: () => ask(bot, "stop"),
                                            children: "Stop"
                                        })
                                        : _jsx("button", {
                                            type: "button",
                                            className: small(),
                                            disabled: !connected || bot.state === "unknown",
                                            title: bot.state === "unknown" ? UNKNOWN_START : undefined,
                                            "data-testid": `bot-start-${bot.id}`,
                                            onClick: () => actions.start(bot.id),
                                            children: "Start"
                                        }),
                                    _jsx("button", {
                                        type: "button",
                                        className: small(),
                                        onClick: () => edit(draftOf(bot)),
                                        children: "Edit"
                                    }),
                                    _jsx("button", {
                                        type: "button",
                                        className: small(),
                                        "data-testid": `bot-delete-${bot.id}`,
                                        disabled: !connected,
                                        onClick: () => ask(bot, "delete"),
                                        children: "Delete\u2026"
                                    })
                                ]
                            }, bot.id))
                        ]
                    }), _jsx("div", {
                        className: "flex justify-end",
                        children: _jsx("button", {
                            type: "button",
                            className: buttonClass({ variant: "primary", size: "sm" }),
                            "data-testid": "bot-new",
                            disabled: !connected || bots === null,
                            onClick: () => edit(blank(agents)),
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
                    message: `Delete "${askedBot.name}"?\n\nIts session, transcript and home folder stay; its tokens are removed from Perch.`,
                    confirmLabel: "Delete",
                    onCancel: () => setAsking(null),
                    onConfirm: () => answer(false)
                }))
        ]
    });
}
