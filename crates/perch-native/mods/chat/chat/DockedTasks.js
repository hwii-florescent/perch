// DockedTasks.tsx of Perch's stock screen "stock:chat", exported by scripts/export-stock-ui.mjs. A copy is yours to edit.
import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { cn } from "@perch/sdk";
import { CheckIcon } from "./icons.js";
import { CHAT_COLUMN } from "./look.js";
const STATUS_WORDS = { completed: "Completed", in_progress: "In progress", pending: "Pending" };
/** An in-progress task reads in its present tense when the agent gave one. */
const taskLabel = (task) => task.status === "in_progress" && task.activeForm ? task.activeForm : task.content;
function Marker({ status }) {
    if (status === "completed")
        return _jsx(CheckIcon, {
            size: 13,
            className: "mt-[0.2rem] shrink-0 text-green"
        });
    return _jsx("span", {
        "aria-hidden": true,
        className: cn("mt-[0.3rem] size-[0.6rem] shrink-0 rounded-full border border-solid", status === "in_progress" ? "border-accent bg-accent" : "border-subtext-0")
    });
}
/** The agent's own to-do list, kept above the composer while it works. The core reads it from the
 * agent's plan calls (`native_ui/tasks.rs`); this only draws it. */
export function DockedTasks({ list }) {
    const done = list.tasks.filter((task) => task.status === "completed").length;
    return _jsx("div", {
        className: "shrink-0 px-4 pb-1",
        "data-testid": "native-cli-tasks",
        children: _jsxs("details", {
            open: true,
            className: cn(CHAT_COLUMN, "rounded-soft bg-surface-0 px-3 py-1.5 text-[0.85rem] [&>summary]:cursor-pointer [&>summary]:select-none"),
            children: [
                _jsxs("summary", {
                    className: "font-semibold",
                    children: [
                        "Tasks ",
                        _jsxs("span", {
                            className: "font-normal text-subtext-0",
                            children: [
                                done,
                                " of ",
                                list.tasks.length,
                                " completed"
                            ]
                        })
                    ]
                }),
                _jsx("ul", {
                    "aria-label": "Tasks",
                    className: "m-0 flex list-none flex-col gap-1 p-0 pt-1",
                    children: list.tasks.map((task, index) => _jsxs("li", {
                        className: cn("flex items-start gap-1.5", task.status === "in_progress" && "font-medium"),
                        children: [
                            _jsx(Marker, { status: task.status }),
                            _jsxs("span", {
                                className: "sr-only",
                                children: [
                                    STATUS_WORDS[task.status],
                                    ": "
                                ]
                            }),
                            _jsx("span", {
                                className: cn("min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere]", task.status === "completed" && "text-subtext-0 line-through"),
                                children: taskLabel(task)
                            })
                        ]
                    }, `${task.content}:${index}`))
                })
            ]
        })
    });
}
