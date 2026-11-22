// sources/linear.tsx of Perch's stock screen "stock:settings-bots", exported by scripts/export-stock-ui.mjs. A copy is yours to edit.
import { jsx as _jsx, Fragment as _Fragment, jsxs as _jsxs } from "react/jsx-runtime";
//! Settings > Bots, the Linear source: how to set it up, the team it reads and the label that hands it an issue. Both
//! are kept in the bot's source settings (`config.team`, `config.label`), checked by the core when the bot is saved.
import { SettingRow, settingsClass } from "@perch/sdk";
export default function LinearSource({ draft, setDraft }) {
    const { input } = settingsClass;
    const config = draft.sources?.find((source) => source.kind === "linear")?.config ?? {};
    const value = (key) => (typeof config[key] === "string" ? config[key] : "");
    const set = (key, text) => setDraft({
        ...draft,
        sources: (draft.sources ?? []).map((source) => source.kind === "linear" ? { ...source, config: { ...source.config, [key]: text } } : source),
    });
    return _jsxs(_Fragment, { children: [_jsx(SettingRow, {
                testId: "bot-linear-help",
                title: "Linear setup",
                description: "Give Perch a personal API key of the Linear member the bot acts as (in Linear: Settings > Security & access); a member made for the bot keeps its comments apart from yours. The bot takes an issue assigned to that member or carrying its label, and a comment that mentions it, and answers with a comment. Perch checks Linear about every 10 seconds. To find someone's Linear user id, have them mention the bot before they are in Who can ask: Perch turns them away, and the refusal row in the bot's chat shows the user id to add."
            }), _jsx(SettingRow, {
                title: "Linear team",
                description: "The team's key, as in its issue ids (ENG for ENG-123).",
                children: _jsx("input", {
                    type: "text",
                    className: input,
                    "aria-label": "Linear team",
                    "data-testid": "bot-linear-team",
                    placeholder: "ENG",
                    spellCheck: false,
                    value: value("team"),
                    onChange: (event) => set("team", event.target.value)
                })
            }), _jsx(SettingRow, {
                title: "Linear label",
                description: "Issues with this label go to the bot too. Leave it empty to use only assignment and mentions.",
                children: _jsx("input", {
                    type: "text",
                    className: input,
                    "aria-label": "Linear label",
                    "data-testid": "bot-linear-label",
                    placeholder: "None",
                    spellCheck: false,
                    value: value("label"),
                    onChange: (event) => set("label", event.target.value)
                })
            })] });
}
