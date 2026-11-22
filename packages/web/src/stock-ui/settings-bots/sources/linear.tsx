//! Settings > Bots, the Linear source: how to set it up, the team it reads and the label that hands it an issue. Both
//! are kept in the bot's source settings (`config.team`, `config.label`), checked by the core when the bot is saved.
import { SettingRow, settingsClass, type SettingsBotDraft } from "@perch/sdk";

export default function LinearSource({ draft, setDraft }: { draft: SettingsBotDraft; setDraft: (next: SettingsBotDraft) => void }) {
  const { input } = settingsClass;
  const config = draft.sources?.find((source) => source.kind === "linear")?.config ?? {};
  const value = (key: string) => (typeof config[key] === "string" ? config[key] : "");
  const set = (key: "team" | "label", text: string) => setDraft({
    ...draft,
    sources: (draft.sources ?? []).map((source) => source.kind === "linear" ? { ...source, config: { ...source.config, [key]: text } } : source),
  });
  return <>
    <SettingRow testId="bot-linear-help" title="Linear setup"
      description="Give Perch a personal API key of the Linear member the bot acts as (in Linear: Settings > Security & access); a member made for the bot keeps its comments apart from yours. The bot takes an issue assigned to that member or carrying its label, and a comment that mentions it, and answers with a comment. Perch checks Linear about every 10 seconds. To find someone's Linear user id, have them mention the bot before they are in Who can ask: Perch turns them away, and the refusal row in the bot's chat shows the user id to add." />
    <SettingRow title="Linear team" description="The team's key, as in its issue ids (ENG for ENG-123).">
      <input type="text" className={input} aria-label="Linear team" data-testid="bot-linear-team" placeholder="ENG" spellCheck={false}
        value={value("team")} onChange={(event) => set("team", event.target.value)} />
    </SettingRow>
    <SettingRow title="Linear label" description="Issues with this label go to the bot too. Leave it empty to use only assignment and mentions.">
      <input type="text" className={input} aria-label="Linear label" data-testid="bot-linear-label" placeholder="None" spellCheck={false}
        value={value("label")} onChange={(event) => set("label", event.target.value)} />
    </SettingRow>
  </>;
}
