// sources/github.tsx of Perch's stock screen "stock:settings-bots", exported by scripts/export-stock-ui.mjs. A copy is yours to edit.
import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
//! Settings > Bots, the GitHub source: how to make its token, the repositories the bot reads, the label that asks it
//! and whether a failed check does. These are the source's settings beside its token (the core takes only
//! `repositories`, `label` and `checks`, `crates/perch-core/src/bots/sources/github.rs`).
// TODO(bots-merge): show `bot.sourceProblems?.github` (a refused token, a repository the token cannot read, a spent
// rate limit) as the Telegram source does, once `sourceProblems` lands.
import { useState } from "react";
import { SettingRow, settingsClass } from "@perch/sdk";
/** The repositories typed, split on commas and spaces. */
export function parseRepositories(text) {
    return text.split(/[\s,]+/).filter(Boolean);
}
export default function GithubSource({ draft, setDraft, saved }) {
    const { input, inputWide } = settingsClass;
    const sources = draft.sources ?? [];
    const config = (sources.find((source) => source.kind === "github")?.config ?? {});
    // Saved by login alone before Perch kept GitHub account ids: they match no one until added again.
    const legacy = (saved?.allowlist ?? []).filter((entry) => entry.source === "github" && !entry.name).map((entry) => entry.userId);
    const [repoText, setRepoText] = useState(() => (config.repositories ?? []).join(", "));
    const set = (next) => {
        const merged = { ...config, ...next };
        if (!merged.label?.trim())
            delete merged.label;
        setDraft({ ...draft, sources: sources.map((source) => (source.kind === "github" ? { ...source, config: merged } : source)) });
    };
    return _jsxs(_Fragment, { children: [_jsx(SettingRow, {
                testId: "bot-github-help",
                title: "GitHub setup",
                description: "Make a fine-grained personal access token for only the repositories below, with Issues and Pull requests read and write, Contents read and write for answers on a commit (a failed push run), and Actions read for failed checks. A GitHub account of the bot's own keeps its comments apart from yours. People ask it by mentioning that account's login or by adding the label on an issue or pull request; Perch looks every 30 seconds and answers with a comment. Perch checks each login on the list with GitHub when you Save, so set the token first."
            }), legacy.length > 0 && _jsx(SettingRow, {
                testId: "bot-github-legacy",
                title: "GitHub logins to add again",
                description: `${legacy.join(", ")}: saved before Perch kept GitHub account ids, so they match no one now. Take them out of the list and Save, then add them again.`
            }), _jsx(SettingRow, {
                title: "GitHub repositories",
                description: "owner/name, separated by commas.",
                children: _jsx("input", {
                    type: "text",
                    className: inputWide,
                    "aria-label": "GitHub repositories",
                    "data-testid": "bot-github-repositories",
                    placeholder: "octo/app",
                    value: repoText,
                    onChange: (event) => { setRepoText(event.target.value); set({ repositories: parseRepositories(event.target.value) }); }
                })
            }), _jsx(SettingRow, {
                title: "GitHub label",
                description: "Adding this label to an issue or pull request asks the bot. Leave empty for mentions only.",
                children: _jsx("input", {
                    type: "text",
                    className: input,
                    "aria-label": "GitHub label",
                    "data-testid": "bot-github-label",
                    placeholder: "None",
                    value: config.label ?? "",
                    onChange: (event) => set({ label: event.target.value })
                })
            }), _jsx(SettingRow, {
                title: "Failed checks",
                description: "A failed GitHub Actions run that someone on the list started asks the bot.",
                children: _jsxs("label", {
                    className: "flex cursor-pointer items-center gap-[0.3rem] text-[0.78rem] text-subtext-0",
                    children: [
                        _jsx("input", {
                            type: "checkbox",
                            checked: config.checks ?? false,
                            "aria-label": "Failed checks",
                            "data-testid": "bot-github-checks",
                            onChange: (event) => set({ checks: event.target.checked })
                        }),
                        _jsx("span", { children: "Use" })
                    ]
                })
            })] });
}
