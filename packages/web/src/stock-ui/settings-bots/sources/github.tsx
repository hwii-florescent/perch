//! Settings > Bots, the GitHub source: how to make its token, the repositories the bot reads, the label that asks it
//! and whether a failed check does. These are the source's settings beside its token (the core takes only
//! `repositories`, `label` and `checks`, `crates/perch-core/src/bots/sources/github.rs`).
//! What its last read found wrong (a refused token, a repository the token cannot read, a spent rate limit) is the
//! source's status row (`main.tsx`).
import { useState } from "react";
import { SettingRow, settingsClass, Switch, type SettingsBot, type SettingsBotDraft } from "@perch/sdk";

type Config = { repositories?: string[]; label?: string; checks?: boolean };

/** The repositories typed, split on commas and spaces. */
export function parseRepositories(text: string): string[] {
  return text.split(/[\s,]+/).filter(Boolean);
}

export default function GithubSource({ draft, setDraft, saved }: { draft: SettingsBotDraft; setDraft: (next: SettingsBotDraft) => void; saved?: SettingsBot }) {
  const { inputWide } = settingsClass;
  const sources = draft.sources ?? [];
  const config = (sources.find((source) => source.kind === "github")?.config ?? {}) as Config;
  // Saved by login alone before Perch kept GitHub account ids: they match no one until added again.
  const legacy = (saved?.allowlist ?? []).filter((entry) => entry.source === "github" && !entry.name).map((entry) => entry.userId);
  const [repoText, setRepoText] = useState(() => (config.repositories ?? []).join(", "));
  const set = (next: Config) => {
    const merged: Config = { ...config, ...next };
    if (!merged.label?.trim()) delete merged.label;
    setDraft({ ...draft, sources: sources.map((source) => (source.kind === "github" ? { ...source, config: merged } : source)) });
  };
  return <>
    <SettingRow testId="bot-github-help" title="GitHub setup"
      description="Make a fine-grained personal access token for the repositories below: Issues, Pull requests and Contents read and write, Actions read. People ask by mentioning the token's account or adding the label; the bot answers with a comment. Set the token first: Save checks each login with GitHub." />
    {legacy.length > 0 && <SettingRow testId="bot-github-legacy" title="GitHub logins to add again"
      description={`${legacy.join(", ")}: saved before Perch kept GitHub account ids, so they match no one now. Take them out of the list and Save, then add them again.`} />}
    <SettingRow title="GitHub repositories" description="owner/name, separated by commas.">
      <input type="text" className={inputWide} aria-label="GitHub repositories" data-testid="bot-github-repositories" placeholder="octo/app" value={repoText}
        onChange={(event) => { setRepoText(event.target.value); set({ repositories: parseRepositories(event.target.value) }); }} />
    </SettingRow>
    <SettingRow title="GitHub label" description="Adding this label to an issue or pull request asks the bot. Leave empty for mentions only.">
      <input type="text" className={inputWide} aria-label="GitHub label" data-testid="bot-github-label" placeholder="None" value={config.label ?? ""}
        onChange={(event) => set({ label: event.target.value })} />
    </SettingRow>
    <SettingRow title="Failed checks" description="A failed GitHub Actions run that someone on the list started.">
      <Switch checked={config.checks ?? false} label="Failed checks ask the bot" testId="bot-github-checks" onChange={(checks) => set({ checks })} />
    </SettingRow>
  </>;
}
