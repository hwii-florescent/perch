// RunRow.tsx of Perch's stock screen "stock:chat", exported by scripts/export-stock-ui.mjs. A copy is yours to edit.
import { jsxs as _jsxs, jsx as _jsx } from "react/jsx-runtime";
import { memo } from "react";
import { DiffCard } from "./DiffCard.js";
import { cn } from "@perch/sdk";
import { WORKED_FOR } from "./look.js";
export const FIND_MARK = { none: "", hit: "bg-accent/10", current: "outline outline-2 outline-accent" };
/** A turn's tool calls and thinking as one row: open while the agent is still working, collapsed after.
 * Everything it says (the sentence, each call's verb and target, which calls failed) is the core's. */
export const RunRow = memo(function RunRow({ run, find }) {
    const { id, steps, live, summary, failed } = run;
    return _jsxs("details", {
        className: cn("message__worked-for", WORKED_FOR, FIND_MARK[find ?? "none"]),
        open: live || find === "current" || undefined,
        "data-testid": "native-cli-run",
        "data-native-run": steps.length,
        "data-native-turn": run.turn,
        "data-block-id": id,
        children: [
            _jsxs("summary", { children: [summary, failed > 0 && _jsxs("span", {
                        className: "text-red",
                        "data-testid": "native-cli-run-failed",
                        children: [
                            "\u00B7 ",
                            failed,
                            " failed"
                        ]
                    })] }),
            _jsx("div", {
                className: "ml-[0.55rem] flex flex-col",
                children: steps.map((step) => step.tool?.edit
                    // A landed edit is its file card, which opens by itself.
                    ? _jsx("div", {
                        "data-native-step": step.tool.state,
                        children: step.tool.edit.map((file, index) => _jsx(DiffCard, { file: file }, `${file.path}:${index}`))
                    }, step.id)
                    : _jsxs("details", {
                        className: cn("message__worked-for", WORKED_FOR),
                        "data-native-step": step.tool?.state ?? step.kind,
                        children: [
                            _jsx("summary", {
                                className: step.tool?.state === "failed" ? "text-red" : undefined,
                                children: step.label
                            }),
                            step.body && _jsx("pre", { children: step.body }),
                            step.tool?.output && _jsx("pre", {
                                "data-testid": "native-cli-tool-output",
                                children: step.tool.output
                            })
                        ]
                    }, step.id))
            })
        ]
    });
}, (before, after) => before.find === after.find && (before.run === after.run || JSON.stringify(before.run) === JSON.stringify(after.run)));
