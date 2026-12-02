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
import TelegramSource from "./sources/telegram";
import ScheduleFields from "./sources/schedules";
import GithubSource from "./sources/github";
import LinearSource from "./sources/linear";
import { buttonClass, cn, ConfirmDialog, MemoryDialog, Select, SettingRow, SettingsGroup, settingsClass, Switch, useResourceState, type BotsSettingsProps, type SettingsBot, type SettingsBotDraft } from "@perch/sdk";
import { SlackSetup } from "./sources/slack";

/** Why Start waits while Perch cannot tell whether the bot runs (the core refuses it with the same words). */
export const UNKNOWN_START = "Perch cannot tell whether this bot is running. Open its session, or stop it there, before starting it again.";

/** The connectors people can ask a bot on, in the decision's order, the tokens each needs, and the schedule source. */
export const SOURCES: { kind: string; label: string; slots: { slot: string; label: string }[]; idHint: string }[] = [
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
const STATE_LABEL: Record<SettingsBot["state"], string> = { running: "Running", stopped: "Stopped", unknown: "State unknown" };
const small = () => buttonClass({ size: "sm" });

/** The draft a new bot starts from: Ask and Post at once, as the decision sets the defaults, and no default Project. */
function blank(agents: BotsSettingsProps["agents"]): SettingsBotDraft {
  return { name: "", projectId: "", agent: agents[0]?.id ?? "", approval: "ask", posting: "now", allowlist: [], sources: [] };
}

function draftOf(bot: SettingsBot): SettingsBotDraft {
  const { id, name, projectId, agent, model, effort, approval, posting, allowlist, sources } = bot;
  return { id, name, projectId: projectId ?? "", agent, model, effort, approval, posting, allowlist, sources };
}

/** The ids typed for one source, split on commas and spaces. */
export function parseIds(text: string): string[] {
  return text.split(/[\s,]+/).filter(Boolean);
}

/** One write-only token: "Set" or "Not set", a field that is cleared once sent, Save and Clear. */
function TokenRow({ bot, source, slot, label, actions, disabled }: { bot: SettingsBot; source: string; slot: string; label: string; actions: BotsSettingsProps["actions"]; disabled: boolean }) {
  const [value, setValue] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const set = bot.secrets.some((entry) => entry.source === source && entry.slot === slot && entry.set);
  const { inputWide, muted } = settingsClass;
  const send = (next: string | null) => {
    setValue("");
    setNote(null);
    void actions.setSecret(bot.id, source, slot, next).then((answer) => setNote(answer.error ?? null));
  };
  return <SettingRow testId={`bot-token-${source}-${slot}`} title={label} description={<span>
    <span data-testid={`bot-token-state-${source}-${slot}`} className={set ? "text-green" : undefined}>{set ? "Set" : "Not set"}</span>
    {note && <span className={cn(muted, "text-red")} role="alert"> {note}</span>}
  </span>}>
    <input type="password" autoComplete="off" spellCheck={false} className={inputWide} aria-label={`${label} for ${source}`} placeholder={set ? "Replace token" : "Paste token"}
      value={value} disabled={disabled} onChange={(event) => setValue(event.target.value)} />
    <button type="button" className={small()} disabled={disabled || !value.trim()} onClick={() => send(value)}>Save</button>
    {set && <button type="button" className={buttonClass({ size: "sm", tone: "danger" })} disabled={disabled} onClick={() => send(null)}>Clear</button>}
  </SettingRow>;
}

/** The most a picked file may hold: what the longest soul or memory file can take (16,000 characters of up to four
 * bytes each), as the native window reads it. */
const PICKED_TEXT_BYTES = 64_000;

/** A button that opens the system's Open panel for one Markdown file (a file input, as the chat's attach does), and
 * hands on the text the client read from it: Import... for SOUL.md, Browse... for MEMORY.md. No path is typed. A file
 * that cannot be read as text says why (`onError`), beside the control. */
function PickText({ label, testId, disabled, onText, onError }: { label: string; testId: string; disabled: boolean; onText: (text: string) => void; onError: (why: string) => void }) {
  const picker = useRef<HTMLInputElement>(null);
  const read = (chosen: File) => {
    if (chosen.size > PICKED_TEXT_BYTES) return onError("The file is too long to read as text here.");
    void chosen.text().then(onText, (error: unknown) => onError(error instanceof Error ? error.message : String(error || "Perch could not read the file.")));
  };
  return <>
    <input ref={picker} type="file" accept=".md,.markdown,.txt,text/markdown,text/plain" hidden data-testid={`${testId}-input`}
      onChange={(event) => { const chosen = event.target.files?.[0]; event.target.value = ""; if (chosen) read(chosen); }} />
    <button type="button" className={small()} data-testid={testId} disabled={disabled} onClick={() => picker.current?.click()}>{label}</button>
  </>;
}

/** The editor of one bot: its settings, its soul and memory, its connectors with who may ask, its schedules and (once
 * saved) its tokens. */
function Editor({ draft, setDraft, unsaved, onSaved, saved, props, onDone }: { draft: SettingsBotDraft; setDraft: (next: SettingsBotDraft) => void; unsaved: boolean; onSaved: (sent: SettingsBotDraft, id: string | undefined, failed: boolean) => void; saved?: SettingsBot; props: BotsSettingsProps; onDone: () => void }) {
  const { connected, projects, agents, actions } = props;
  const [error, setError] = useState<string | null>(null);
  // Kept like the draft: the page left and opened again while a Save is out does not send a second one.
  const [busy, setBusy] = useResourceState("settings:bots:saving", false);
  const [open, setOpen] = useState(false);
  const [homeNote, setHomeNote] = useState<string | null>(null);
  const importText = (file: "soul" | "memory") => (text: string) => {
    if (!saved || !actions.importFile) return;
    setHomeNote(null);
    void actions.importFile(saved.id, file, text).then((answer) => setHomeNote(answer.error ?? null));
  };
  const { inputWide, select, muted } = settingsClass;
  const sources = draft.sources ?? [];
  const has = (kind: string) => sources.some((source) => source.kind === kind);
  const toggle = (kind: string, on: boolean) => setDraft({
    ...draft,
    sources: on ? [...sources, { kind }] : sources.filter((source) => source.kind !== kind),
    allowlist: on ? draft.allowlist : (draft.allowlist ?? []).filter((entry) => entry.source !== kind),
  });
  // An entry is shown by its name when it has one (a GitHub login; the core keeps the account id), and a name typed
  // again keeps its entry; anything else typed is new, for the core to check on Save.
  const shown = (entry: { userId: string; name?: string }) => entry.name ?? entry.userId;
  const idsOf = (kind: string) => (draft.allowlist ?? []).filter((entry) => entry.source === kind).map(shown).join(", ");
  const [known] = useState(() => draft.allowlist ?? []);
  const [idText, setIdText] = useState<Record<string, string>>(() => Object.fromEntries(SOURCES.map(({ kind }) => [kind, idsOf(kind)])));
  const setIds = (kind: string, text: string) => {
    setIdText({ ...idText, [kind]: text });
    const entryOf = (typed: string) => known.find((entry) => entry.source === kind && shown(entry) === typed) ?? { source: kind, userId: typed };
    setDraft({ ...draft, allowlist: [...(draft.allowlist ?? []).filter((entry) => entry.source !== kind), ...parseIds(text).map(entryOf)] });
  };
  const save = () => {
    setBusy(true);
    setError(null);
    void actions.save(draft).then((answer) => {
      setBusy(false);
      if (answer.error) setError(answer.error);
      onSaved(draft, answer.id, !!answer.error);
    });
  };
  // The model is the agent's own list (Settings > Notifications' list), with the agent's default first; any other name
  // may be typed. The effort is one of the agent's levels, and there is none to choose for an agent without them.
  const offered = props.models?.[draft.agent] ?? [];
  const models = [{ value: "", label: DEFAULT }, ...offered.map((model) => ({ value: model.id, label: model.label === model.id ? model.id : `${model.label} · ${model.id}`, text: `${model.label} ${model.id}` }))];
  const levels = props.efforts?.[draft.agent];
  const setAgent = (agent: string) => setDraft({ ...draft, agent, effort: props.efforts?.[agent]?.includes(draft.effort ?? "") ? draft.effort : undefined });
  const tokens = (kind: string, label: string, slots: { slot: string; label: string }[]) => slots.map(({ slot, label: slotLabel }) => saved && saved.sources.some((source) => source.kind === kind)
    ? <TokenRow key={slot} bot={saved} source={kind} slot={slot} label={`${label} ${slotLabel.toLowerCase()}`} actions={actions} disabled={!connected} />
    : <SettingRow key={slot} title={`${label} ${slotLabel.toLowerCase()}`} description="Save the bot first, then enter the token here." />);
  const problem = (kind: string, label: string) => has(kind) && saved?.sourceProblems?.[kind] && <SettingRow testId={`bot-problem-row-${kind}`} title={`${label} status`} description="What Perch's last read of it found wrong, in the core's words.">
    <span className={cn(muted, "max-w-[18rem] text-[0.75rem] text-red")} role="alert" data-testid={`bot-problem-${kind}`}>{saved.sourceProblems[kind]}</span>
  </SettingRow>;
  return <div data-testid="bot-editor">
    <SettingsGroup title={draft.id ? `Edit ${saved?.name ?? draft.name}` : "New bot"}>
      <SettingRow title="Name" description="How the bot is listed and how its session is named.">
        <input type="text" className={inputWide} aria-label="Name" data-testid="bot-field-name" value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
      </SettingRow>
      <SettingRow title="Agent" description="The agent CLI the bot runs, on your own sign-in.">
        <Select className={select} ariaLabel="Agent" testId="bot-field-agent" value={draft.agent}
          onChange={setAgent} options={agents.map((agent) => ({ value: agent.id, label: agent.label }))} />
      </SettingRow>
      <SettingRow title="Model" description="One of the agent's models, or any name it takes.">
        <Select freeText className={inputWide} ariaLabel="Model" testId="bot-field-model" placeholder={DEFAULT} value={draft.model ?? ""}
          onChange={(model) => setDraft({ ...draft, model: model.trim() || undefined })} options={models} />
      </SettingRow>
      {levels && levels.length > 0 && <SettingRow title="Effort" description="How hard the agent thinks.">
        <Select className={select} ariaLabel="Effort" testId="bot-field-effort" value={draft.effort ?? ""}
          onChange={(effort) => setDraft({ ...draft, effort: effort || undefined })} options={[{ value: "", label: DEFAULT }, ...levels.map((level) => ({ value: level, label: level }))]} />
      </SettingRow>}
      <SettingRow title="Default Project" description="The bot works in every Project. A job that names none runs here; with none, the bot asks.">
        <Select className={select} ariaLabel="Default Project" testId="bot-field-project" value={draft.projectId ?? ""}
          onChange={(projectId) => setDraft({ ...draft, projectId })} options={[{ value: "", label: "None" }, ...projects.map((project) => ({ value: project.id, label: project.name }))]} />
      </SettingRow>
      <SettingRow title="Approval" description="A job the bot starts with perch spawn: Ask makes each a Pending decision; Start lets the sub-session limits admit it.">
        <Select className={select} ariaLabel="Approval" testId="bot-field-approval" value={draft.approval ?? "ask"} onChange={(approval) => setDraft({ ...draft, approval })} options={APPROVALS} />
      </SettingRow>
      <SettingRow title="Posting" description="What Perch does with the bot's reply to a message.">
        <Select className={select} ariaLabel="Posting" testId="bot-field-posting" value={draft.posting ?? "now"} onChange={(posting) => setDraft({ ...draft, posting })} options={POSTINGS} />
      </SettingRow>
    </SettingsGroup>
    <SettingsGroup title="Soul and memory" ariaLabel="Soul and memory">
      {saved?.memoryId ? <>
        <SettingRow testId="bot-soul" title="Soul" description={`Who the bot is: SOUL.md in ${saved.home ?? "its home folder"}. You write it; the bot changes it only when you ask.`}>
          <button type="button" className={small()} data-testid="bot-soul-edit" onClick={() => setOpen(true)}>Edit</button>
          {actions.importFile && <PickText label="Import…" testId="bot-soul-import" disabled={!connected} onText={importText("soul")} onError={setHomeNote} />}
        </SettingRow>
        <SettingRow testId="bot-memory" title="Memory" description="What it remembers: MEMORY.md, one dated line per fact, given to it as data at the start of each session. The bot keeps it; Browse… preloads it from a .md file. What it holds goes to the agent's provider with each session: taking a line out later does not take back what was already sent.">
          {actions.importFile && <PickText label="Browse…" testId="bot-memory-browse" disabled={!connected} onText={importText("memory")} onError={setHomeNote} />}
        </SettingRow>
        {homeNote && <p className={cn(muted, "text-red")} role="alert" data-testid="bot-home-error">{homeNote}</p>}
      </> : <SettingRow title="Soul" description="Save the bot first: its home folder, with SOUL.md and MEMORY.md, is made then." />}
    </SettingsGroup>
    <SettingsGroup title="Connectors" ariaLabel="Connectors">
      <SettingRow testId="bot-connector-chat" title="Chat in Perch" description="Its own chat in Perch. Only you write there.">
        <span className={cn(muted, "text-[0.78rem]")}>Always on</span>
      </SettingRow>
      {CONNECTORS.map(({ kind, label, slots, idHint }) => <div key={kind} data-testid={`bot-source-${kind}`}>
        <SettingRow title={label} description={`People can ask it on ${label}.`}>
          <Switch checked={has(kind)} label={`People can ask it on ${label}`} testId={`bot-connector-${kind}`} onChange={(on) => toggle(kind, on)} />
        </SettingRow>
        {problem(kind, label)}
        {has(kind) && kind === "telegram" && <TelegramSource />}
        {has(kind) && kind === "github" && <GithubSource draft={draft} setDraft={setDraft} saved={saved} />}
        {has(kind) && kind === "linear" && <LinearSource draft={draft} setDraft={setDraft} />}
        {has(kind) && <SettingRow title={`Who can ask on ${label}`} description={`${idHint}, separated by commas. Anyone else gets a short note to ask you.`}>
          <input type="text" className={inputWide} aria-label={`Who can ask on ${label}`} data-testid={`bot-allow-${kind}`} value={idText[kind] ?? ""} onChange={(event) => setIds(kind, event.target.value)} />
        </SettingRow>}
        {has(kind) && kind === "slack" && <SlackSetup name={draft.name} />}
        {has(kind) && tokens(kind, label, slots)}
      </div>)}
      <p className={muted}>Perch keeps tokens in this Mac’s Keychain (macOS may ask once to allow it) or, on Linux, in a private file. Perch never shows a token again, and the agent never sees one.</p>
    </SettingsGroup>
    <SettingsGroup title="Schedules" ariaLabel="Schedules">
      <div data-testid="bot-source-schedule">
        <SettingRow title="Run on a schedule" description="Prompts the bot runs at set times.">
          <Switch checked={has("schedule")} label="Run on a schedule" testId="bot-connector-schedule" onChange={(on) => toggle("schedule", on)} />
        </SettingRow>
        {problem("schedule", "Schedule")}
        {has("schedule") && <ScheduleFields draft={draft} setDraft={setDraft} lastRuns={saved?.scheduleRuns} />}
      </div>
    </SettingsGroup>
    {error && <p className={cn(muted, "text-red")} role="alert" data-testid="bot-editor-error">{error}</p>}
    <div className="flex justify-end gap-2">
      <button type="button" className={small()} disabled={busy} onClick={onDone}>{draft.id && !unsaved ? "Done" : "Cancel"}</button>
      <button type="button" className={buttonClass({ variant: "primary", size: "sm" })} data-testid="bot-save" disabled={busy || !connected} onClick={save}>Save</button>
    </div>
    {open && saved?.memoryId && <MemoryDialog projectId={saved.memoryId} name={saved.name} only="SOUL.md" onClose={() => setOpen(false)} />}
  </div>;
}

export default function BotsSettings(props: BotsSettingsProps) {
  const { connected, available, bots, projects, agents, error, actions, open } = props;
  const [draft, setDraft] = useResourceState<SettingsBotDraft | null>("settings:bots:draft", null);
  const [asking, setAsking] = useState<{ bot: SettingsBot; action: "stop" | "delete" } | null>(null);
  // The editor is one per opening, not per id: a new bot that gets its id at Save keeps what the form shows (its error too).
  const [opened, setOpened] = useState(0);
  // What the editor opened with, or last saved: the draft holds unsaved changes while it says anything else. Not the core's
  // record, which keeps the same bot in its own form (ids resolved, settings filled in).
  const [from, setFrom] = useResourceState<SettingsBotDraft | null>("settings:bots:draft-from", null);
  const edit = (next: SettingsBotDraft) => { setOpened((n) => n + 1); setFrom(next); setDraft(next); };
  const unsaved = !!draft && JSON.stringify(draft) !== JSON.stringify(from);
  // The answer to a Save is for the draft that was sent: another bot's editor and what was typed since stay. A new bot
  // gets its id and its editor stays for its tokens, also when its home or tokens failed: the next Save edits it, never a
  // second bot.
  const onSaved = (sent: SettingsBotDraft, id: string | undefined, failed: boolean) => {
    const kept = { ...sent, id: sent.id ?? id };
    if (!failed) setFrom((now) => (now && now.id === sent.id ? kept : now));
    setDraft((now) => {
      if (!now || now.id !== sent.id) return now;
      if (!sent.id) return { ...now, id };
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
    if (!ready || (held.current && draft)) return;
    held.current = unsaved && !!target && draft?.id !== target.id;
    if (held.current) return;
    if (!unsaved) target ? edit(target) : setDraft(null);
    setWanted(undefined);
  }, [ready, !draft]); // eslint-disable-line react-hooks/exhaustive-deps -- the rest is read when one of these changes
  const { muted } = settingsClass;
  if (!available) return <p className={muted} role="status" data-testid="settings-bots">This computer’s Perch core does not run bots, or keeps them the older way. Update it to use them.</p>;
  // The question follows the list while it is open: a sub-session that starts or ends meanwhile changes it, and the
  // answer carries the count it showed, so the core refuses a choice made against another.
  const askedBot = asking && (bots?.find((bot) => bot.id === asking.bot.id) ?? asking.bot);
  const ask = (bot: SettingsBot, action: "stop" | "delete") => {
    if (action === "stop" && !bot.subSessions) actions.stop(bot.id, false, 0);
    else setAsking({ bot, action });
  };
  const answer = (stopSubSessions: boolean) => {
    if (!asking || !askedBot) return;
    const count = askedBot.subSessions ?? 0;
    if (asking.action === "stop") actions.stop(askedBot.id, stopSubSessions, count);
    else actions.remove(askedBot.id, stopSubSessions, count);
    if (asking.action === "delete" && draft?.id === askedBot.id) setDraft(null);
    setAsking(null);
  };
  const editing = draft && <Editor key={opened} draft={draft} setDraft={setDraft} unsaved={unsaved} onSaved={onSaved} saved={bots?.find((bot) => bot.id === draft.id)} props={props} onDone={() => setDraft(null)} />;
  const projectName = (id?: string) => !id ? "Every Project" : projects.find((project) => project.id === id)?.name ?? "A Project not on this computer";
  const agentName = (id: string) => agents.find((agent) => agent.id === id)?.label ?? id;
  const connectors = (bot: SettingsBot) => ["Chat in Perch", ...bot.sources.map((source) => SOURCES.find((known) => known.kind === source.kind)?.label ?? source.kind)].join(", ");
  return <div data-testid="settings-bots">
    {error && <p className={cn(muted, "text-red")} role="alert" data-testid="bots-error">{error}</p>}
    {ready && draft && target && draft.id !== target.id && <p className={muted} role="status" data-testid="bot-kept-draft">{unsaved ? `Unsaved changes to ${draft.name || "a new bot"}. Save or cancel them` : "Press Done"} to open {target.name || "a new bot"}.</p>}
    {editing || <>
      <SettingsGroup title={bots ? `Bots · ${bots.length}` : "Bots"} ariaLabel="Bots">
        {bots === null && <p className={muted} role="status">{connected ? "Asking Perch for its bots…" : "Not connected to Perch."}</p>}
        {bots?.length === 0 && <p className={muted} data-testid="bots-empty">No bots yet. A bot is your always-running session that people message from Perch, Telegram, Slack, GitHub, Linear or a schedule.</p>}
        {bots?.map((bot) => <SettingRow key={bot.id} testId={`bot-${bot.id}`} title={bot.name}
          description={[projectName(bot.projectId), agentName(bot.agent), connectors(bot)].join(" · ")}>
          {bot.state === "unknown" && <span className={cn(muted, "max-w-[16rem] text-[0.75rem]")} data-testid={`bot-unknown-${bot.id}`}>{UNKNOWN_START}</span>}
          <span className={cn("text-[0.75rem]", bot.state === "running" ? "text-green" : "text-subtext-0")} data-testid={`bot-state-${bot.id}`}>{STATE_LABEL[bot.state]}</span>
          {bot.state === "running"
            ? <button type="button" className={small()} disabled={!connected} onClick={() => ask(bot, "stop")}>Stop</button>
            : <button type="button" className={small()} disabled={!connected || bot.state === "unknown"} title={bot.state === "unknown" ? UNKNOWN_START : undefined} data-testid={`bot-start-${bot.id}`} onClick={() => actions.start(bot.id)}>Start</button>}
          <button type="button" className={small()} onClick={() => edit(draftOf(bot))}>Edit</button>
          <button type="button" className={small()} data-testid={`bot-delete-${bot.id}`} disabled={!connected} onClick={() => ask(bot, "delete")}>Delete…</button>
        </SettingRow>)}
      </SettingsGroup>
      <div className="flex justify-end">
        <button type="button" className={buttonClass({ variant: "primary", size: "sm" })} data-testid="bot-new" disabled={!connected || bots === null} onClick={() => edit(blank(agents))}>New bot</button>
      </div>
    </>}
    {asking && askedBot && (askedBot.subSessions
      ? <ConfirmDialog
          message={`${asking.action === "stop" ? "Stop" : "Delete"} "${askedBot.name}"?\n\nIt has ${askedBot.subSessions === 1 ? "1 sub-session" : `${askedBot.subSessions} sub-sessions`}: keep them running as sessions where it was, or close them too once it has stopped.`}
          confirmLabel="Keep them as sessions"
          onCancel={() => setAsking(null)}
          onConfirm={() => answer(false)}>
          <button type="button" className="mb-4 block text-sm underline" data-testid="bot-stop-sub-sessions" onClick={() => answer(true)}>Close all sub-sessions</button>
        </ConfirmDialog>
      : <ConfirmDialog
          message={`Delete "${askedBot.name}"?\n\nIts session, transcript and home folder stay; its tokens are removed from Perch.`}
          confirmLabel="Delete"
          onCancel={() => setAsking(null)}
          onConfirm={() => answer(false)} />)}
  </div>;
}
