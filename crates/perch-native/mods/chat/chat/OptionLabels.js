// OptionLabels.tsx of Perch's stock screen "stock:chat", exported by scripts/export-stock-ui.mjs. A copy is yours to edit.
import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { Select, cn } from "@perch/sdk";
const TRIGGER = "max-w-[14rem] cursor-pointer truncate rounded-ui border-0 bg-transparent px-1 py-0 text-[12px] text-subtext-0 hover:bg-surface-1 hover:text-fg";
function PickerSelect({ picker, change }) {
    // Approvals off is the one setting worth a standing cue (Codex draws it the same way).
    const tone = picker.id === "mode" && picker.current === "full-access" ? "text-yellow" : undefined;
    const locked = !picker.settable ? "Wait for the turn or the prompt to finish." : !change.enabled ? "Take control to change this." : undefined;
    const title = [picker.label, locked, picker.note].filter(Boolean).join(" · ");
    return _jsx(Select, {
        className: cn(TRIGGER, tone),
        ariaLabel: picker.label,
        testId: `native-cli-pick-${picker.id}`,
        title: title,
        value: picker.current ?? "",
        placeholder: picker.label,
        disabled: !picker.settable || !change.enabled || change.busy,
        options: picker.choices.map((choice) => ({ value: choice.value, text: choice.label, label: _jsxs("span", { children: [_jsx("span", { children: choice.label }), choice.description && _jsx("span", {
                        className: "ml-2 text-subtext-0",
                        children: choice.description
                    })] }) })),
        onChange: (value) => { if (value !== picker.current)
            change.apply(picker.id, value); }
    });
}
/** The session's model, effort and permission mode. Where the core offers a picker (the value was read
 * back from the CLI) it is one; otherwise the option is plain text as the CLI last reported it, worded
 * by the core (`native_ui/session_options.rs`). */
export function OptionLabels({ options, change, only }) {
    const pickers = change ? options?.pickers ?? [] : [];
    const picked = (id) => pickers.find((picker) => picker.id === id);
    const effort = picked("effort"), mode = picked("mode");
    if (!options?.effort && !options?.permissionMode && !pickers.length)
        return null;
    return _jsxs(_Fragment, { children: [only !== "mode" && (effort && change ? _jsx(PickerSelect, {
                picker: effort,
                change: change
            })
                : options?.effort && _jsx("span", {
                    className: "text-[12px] text-subtext-0",
                    title: "Reasoning effort, as the CLI reports it",
                    "data-testid": "native-cli-effort",
                    children: options.effort
                })), only !== "effort" && (mode && change ? _jsx(PickerSelect, {
                picker: mode,
                change: change
            })
                : options?.permissionMode && _jsx("span", {
                    className: "text-[12px] text-subtext-0",
                    title: "Permission mode, as of the CLI's last report",
                    "data-testid": "native-cli-permission-mode",
                    children: options.permissionMode
                }))] });
}
/** The model picker, when the core offers one. */
export function ModelPicker({ options, change }) {
    const picker = change ? options?.pickers?.find((entry) => entry.id === "model") : undefined;
    return picker && change ? _jsx(PickerSelect, {
        picker: picker,
        change: change
    }) : null;
}
