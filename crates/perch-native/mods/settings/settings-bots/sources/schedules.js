// sources/schedules.tsx of Perch's stock screen "stock:settings-bots", exported by scripts/export-stock-ui.mjs. A copy is yours to edit.
import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
//! A bot's schedules in Settings > Bots (`stock:settings-bots`): saved prompts it runs at set times, each with its
//! days of the week, a local time, and the chat or channel of another of the bot's sources its reply is posted to
//! (docs/DECISIONS.md "2026-11-22 — Perch bots"). No cron syntax. The schedules are the `schedule` source's settings,
//! saved with the bot; the core checks them (`bots/sources/schedules.rs`) and says when each was last triggered.
import { buttonClass, Select, segmentClass, SettingRow, settingsClass } from "@perch/sdk";
/** 0 is Sunday, as the core counts them. */
export const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
/** The sources a schedule may post to, and what their id there is. */
const TARGETS = {
    telegram: { label: "Telegram", id: "Chat id" },
    slack: { label: "Slack", id: "Channel id" },
    fake: { label: "Test source", id: "Thread id" },
};
export function schedulesOf(draft) {
    const list = draft.sources?.find((source) => source.kind === "schedule")?.config?.schedules;
    return Array.isArray(list) ? list : [];
}
/** "Last triggered Thu, Nov 26, 9:00 AM", in this computer's locale, or "Not triggered yet": when Perch handed the run to the bot, which may not have started it. */
export function lastTriggered(at) {
    return at ? `Last triggered ${new Date(at).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}` : "Not triggered yet";
}
const newId = () => `s${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
export default function ScheduleFields({ draft, setDraft, lastRuns }) {
    const { inputWide, select, muted } = settingsClass;
    const schedules = schedulesOf(draft);
    const targets = (draft.sources ?? []).map((source) => source.kind).filter((kind) => kind in TARGETS);
    const put = (next) => setDraft({ ...draft, sources: (draft.sources ?? []).map((source) => source.kind === "schedule" ? { ...source, config: { ...source.config, schedules: next } } : source) });
    const change = (id, patch) => put(schedules.map((schedule) => schedule.id === id ? { ...schedule, ...patch } : schedule));
    const add = () => put([...schedules, { id: newId(), name: "", days: [1, 2, 3, 4, 5], time: "09:00", prompt: "", target: { source: targets[0] ?? "", threadId: "" } }]);
    return _jsxs("div", {
        "data-testid": "bot-schedules",
        children: [
            schedules.map((schedule, n) => {
                const name = schedule.name.trim() || `Schedule ${n + 1}`;
                const target = TARGETS[schedule.target.source];
                return _jsxs("div", {
                    "data-testid": `bot-schedule-${schedule.id}`,
                    className: "border-t border-surface-0",
                    children: [
                        _jsx(SettingRow, {
                            title: name,
                            description: _jsx("span", {
                                "data-testid": `bot-schedule-last-${schedule.id}`,
                                children: lastTriggered(lastRuns?.[schedule.id])
                            }),
                            children: _jsx("button", {
                                type: "button",
                                className: buttonClass({ size: "sm", tone: "danger" }),
                                onClick: () => put(schedules.filter((other) => other.id !== schedule.id)),
                                children: "Remove"
                            })
                        }),
                        _jsx(SettingRow, {
                            title: "Name",
                            description: "Its runs reach the bot as \u201CSchedule \u00B7 <name>\u201D.",
                            children: _jsx("input", {
                                type: "text",
                                className: inputWide,
                                "aria-label": `Name of ${name}`,
                                value: schedule.name,
                                onChange: (event) => change(schedule.id, { name: event.target.value })
                            })
                        }),
                        _jsx(SettingRow, {
                            title: "Days",
                            description: "A time missed while this computer slept runs once when it wakes.",
                            children: _jsx("div", {
                                className: "flex gap-[0.2rem]",
                                role: "group",
                                "aria-label": `Days of ${name}`,
                                children: DAYS.map((day, index) => {
                                    const on = schedule.days.includes(index);
                                    return _jsx("button", {
                                        type: "button",
                                        className: segmentClass({ active: on }),
                                        "aria-pressed": on,
                                        "aria-label": `${day} for ${name}`,
                                        onClick: () => change(schedule.id, { days: on ? schedule.days.filter((other) => other !== index) : [...schedule.days, index].sort() }),
                                        children: day
                                    }, day);
                                })
                            })
                        }),
                        _jsx(SettingRow, {
                            title: "Time",
                            description: "This computer\u2019s time.",
                            children: _jsx("input", {
                                type: "time",
                                className: inputWide,
                                "aria-label": `Time of ${name}`,
                                value: schedule.time,
                                onChange: (event) => change(schedule.id, { time: event.target.value })
                            })
                        }),
                        _jsx(SettingRow, {
                            title: "Prompt",
                            description: "What the bot is asked each time.",
                            children: _jsx("textarea", {
                                className: inputWide,
                                rows: 3,
                                "aria-label": `Prompt of ${name}`,
                                value: schedule.prompt,
                                onChange: (event) => change(schedule.id, { prompt: event.target.value })
                            })
                        }),
                        _jsxs(SettingRow, {
                            title: "Post to",
                            description: targets.length ? "Where Perch posts the bot’s reply." : "Turn on Telegram or Slack above to choose where its reply is posted.",
                            children: [
                                targets.length > 0 && _jsx(Select, {
                                    className: select,
                                    ariaLabel: `Post ${name} to`,
                                    value: schedule.target.source,
                                    onChange: (source) => change(schedule.id, { target: { ...schedule.target, source } }),
                                    options: targets.map((kind) => ({ value: kind, label: TARGETS[kind]?.label ?? kind }))
                                }),
                                targets.length > 0 && _jsx("input", {
                                    type: "text",
                                    className: inputWide,
                                    "aria-label": `${target?.id ?? "Chat id"} for ${name}`,
                                    placeholder: target?.id ?? "Chat id",
                                    value: schedule.target.threadId,
                                    onChange: (event) => change(schedule.id, { target: { ...schedule.target, threadId: event.target.value.trim() } })
                                })
                            ]
                        })
                    ]
                }, schedule.id);
            }),
            !schedules.length && _jsx("p", {
                className: muted,
                children: "No schedules yet."
            }),
            _jsx("div", {
                className: "flex justify-end",
                children: _jsx("button", {
                    type: "button",
                    className: buttonClass({ size: "sm" }),
                    "data-testid": "bot-schedule-add",
                    onClick: add,
                    children: "Add schedule"
                })
            })
        ]
    });
}
