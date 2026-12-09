/**
 * Wire protocol between the perch server and its clients (web/desktop).
 *
 * This file is a frozen contract: the web client depends on these exact
 * shapes. Every message carries a `type` discriminant so both unions can be
 * narrowed with a simple `switch (msg.type)`.
 */

// ---------------------------------------------------------------------------
// Shared value types
// ---------------------------------------------------------------------------

/** Captures are frozen view excerpts, never promises about current disk/Git. */
export type ContextSource =
  | { kind: "file"; path: string }
  | { kind: "editor"; path: string; text: string; startLine: number; endLine: number; dirty: boolean }
  | { kind: "diff"; path: string; text: string; revision: string; comparison: string }
  | { kind: "terminal"; sessionId: string; text: string }
  /** Notes the person wrote on one browser page (capability `context.bridge.browser.v1`); the core reads them. */
  | { kind: "browser"; pageId: string; noteIds: string[] };

export interface ContextPacket {
  workspaceId: string;
  markdown: string;
  digest: string;
}
export interface ContextAgent {
  sessionId: string;
  title: string;
  providerId: string;
  canSend: boolean;
  reason: string;
}
export interface ContextPreviewMessage {
  type: "context.preview";
  requestId: string;
  workspaceId: string;
  source: ContextSource;
  instruction: string;
}
export interface ContextSendMessage {
  type: "context.send";
  requestId: string;
  workspaceId: string;
  source: ContextSource;
  instruction: string;
  digest: string;
  targetSessionId: string;
  operationId: string;
}
export interface ContextPreviewResultMessage {
  type: "context.preview.result";
  requestId: string;
  packet: ContextPacket;
  agents: ContextAgent[];
}

export interface NativeUiTool {
  name: string;
  input: string;
  /** The provider's id for this call; its result names it in `toolCallId`. */
  id?: string;
  /** What the provider says about the call; absent when it says nothing. */
  state?: "running" | "completed" | "failed";
}
export interface NativeUiMessage {
  id: string;
  role: string;
  text: string;
  thinking: string;
  tools: NativeUiTool[];
  toolName?: string;
  model?: string;
  error?: string;
  /** On a `toolResult`: the `NativeUiTool.id` it answers. */
  toolCallId?: string;
  /** On a `toolResult`: the tool reported failure. */
  isError?: boolean;
  /** On a `toolResult` of a file edit: the provider's resolved hunks (Claude's `structuredPatch`). */
  editPatch?: NativeUiEditPatch;
  /** On a `user` message: the pictures the person sent with it, each the file the core staged for it
   * (`GET {base}upload?path=` serves it). A picture with no known staged file is not listed. */
  attachments?: NativeUiAttachment[];
}
/** A picture sent with a message: where the core staged it and its file name. */
export interface NativeUiAttachment {
  path: string;
  name: string;
}
export interface NativeUiEditPatch {
  filePath?: string;
  hunks: NativeUiEditHunk[];
}
/** One unified-diff hunk; `lines` keep their leading `+`, `-` or space. */
export interface NativeUiEditHunk {
  oldStart: number;
  oldLines: number;
  newStart: number;
  newLines: number;
  lines: string[];
}

/** What the chat draws, derived in Rust from `NativeUiSnapshot.messages` (`native_ui/transcript.rs`). */
export interface NativeUiTranscript {
  blocks: NativeUiBlock[];
  /** The live activity line while a turn runs and nothing waits on the person. */
  working?: string;
  /** The agent's own to-do list as of its latest plan call, docked above the composer; absent without one. */
  tasks?: NativeUiTaskList;
  /** What each turn's landed edits changed, once per file; drawn after the block named in `after`. */
  turnDiffs?: NativeUiTurnDiff[];
  /** The subagents each spawning turn started, one roster per turn, drawn after the block named in `after`. */
  subagents?: NativeUiSubagentGroup[];
  /** Pictures an agent put into this conversation (`perch show`; capability `chat.visuals.v1`), drawn after `after`. */
  visuals?: NativeUiVisual[];
}
/** A picture or page an agent showed in the chat (`perch show`). Its bytes are the core's copy, at `{base}visual?id=<id>`. */
export interface NativeUiVisual {
  id: string;
  /** The block it is drawn after; empty: after the last block. */
  after: string;
  /** "picture", "svg" or "html" (a page: a card that opens it in a sandboxed frame); a client draws any other kind as
   * a quiet row. */
  kind: string;
  /** Plain text, at most 120 characters. */
  title: string;
  width?: number;
  height?: number;
  /** The Workspace-relative path it was shown from, when it was in the Workspace. */
  path?: string;
}
/** One spawning turn's roster (`native_ui/subagents.rs`). */
export interface NativeUiSubagentGroup {
  /** The user message that opened the spawning turn; empty when its spawn call is not in the loaded history. */
  turn: string;
  /** The block this is drawn after. */
  after: string;
  working: boolean;
  /** "Kicked off 2 subagents" while any child works, else "Ran 2 subagents". */
  headline: string;
  verdictState: string;
  verdict: string;
  /** An adverse outcome already recorded while siblings still work. */
  alertState?: string;
  alert?: string;
  /** How long the settled group ran. */
  durationMs?: number;
  agents: NativeUiSubagentRow[];
}
export interface NativeUiSubagentRow {
  id: string;
  label: string;
  state: string;
  stateLabel: string;
  agentType?: string;
}
export interface NativeUiTurnDiff {
  /** The user message that opened the turn. */
  turn: string;
  /** The block this is drawn after: the last one of the turn. */
  after: string;
  files: NativeUiTurnDiffFile[];
  added: number;
  removed: number;
  truncated?: boolean;
}
export interface NativeUiTurnDiffFile {
  path: string;
  added: number;
  removed: number;
  truncated?: boolean;
  /** In the order the edits ran: the step that holds each card, and which of its cards. */
  edits: { step: string; fileIndex: number }[];
}
export interface NativeUiTaskList {
  tasks: NativeUiTask[];
  explanation?: string;
}
export interface NativeUiTask {
  content: string;
  status: "pending" | "in_progress" | "completed";
  /** Present-tense phrasing; shown only while the task is in progress. */
  activeForm?: string;
}
export type NativeUiBlock =
  /** `id` is the `NativeUiMessage` it draws. */
  | { kind: "message"; id: string; turn: string; live?: boolean; sender?: NativeUiEnvelope }
  | { kind: "run"; id: string; turn: string; live?: boolean; summary: string; calls: number; failed: number; steps: NativeUiStep[] };
/** A user row that is a banner Perch delivered; the chat draws a card from it instead of the row's text
 * (`agent_mail.rs::parse_envelope`). `sender`: `session` (another agent: `provider`, `label`, `session`),
 * `person` (the person, through the family strip) or `perch` (a roster of status notes). */
export interface NativeUiEnvelope {
  /** `external`: a message someone outside Perch sent a bot (`bots.v1`). */
  kind: "message" | "steer" | "note" | "status" | "external";
  /** `external`: `provider` is the bot's source (`telegram`, ...) and `label` the sender's name there. */
  sender: "session" | "person" | "perch" | "external";
  provider?: string;
  label?: string;
  session?: string;
  /** The header's `HH:MM UTC`. */
  at: string;
  /** The text that was sent, unquoted; for a body that went to a file, its preview. */
  body: string;
  fullTextPath?: string;
  chars?: number;
  messageId?: string;
}
export interface NativeUiStep {
  id: string;
  kind: "thinking" | "tool" | "result";
  label: string;
  body: string;
  tool?: {
    category: string;
    state: "running" | "completed" | "failed" | "unfinished";
    output?: string;
    /** What a landed file edit changed, one card per file (`native_ui/edits.rs`). */
    edit?: NativeUiEditFile[];
  };
}
export interface NativeUiEditFile {
  path: string;
  /** Set only when the change moved the file. */
  oldPath?: string;
  changeKind: "added" | "deleted" | "edited" | "renamed";
  lines: NativeUiEditLine[];
  added: number;
  removed: number;
  /** False when positions are snippet-relative: the rows then carry no numbers. */
  lineNumbersKnown: boolean;
  truncated?: boolean;
}
/** A removed row has no `newLineNumber`, an added one no `oldLineNumber`; a gap carries neither nor text. */
export interface NativeUiEditLine {
  kind: "context" | "add" | "del" | "gap";
  text: string;
  oldLineNumber?: number;
  newLineNumber?: number;
}
export interface NativeUiSnapshot {
  version: number;
  revision: number;
  pid: number;
  /** Empty on OpenCode's home view until the native TUI creates a conversation. */
  providerSessionId: string;
  cwd: string;
  model: string | null;
  /** The reasoning effort the provider reports, as it writes it (`high`). Codex only. */
  effort?: string;
  /** `ask`, `accept-edits`, `auto`, `full-access` or `plan`: Claude's last hook event, Codex's thread settings. */
  permissionMode?: string;
  running: boolean;
  /** The turn is paused on a human: a permission prompt or a question. Implies `running`. */
  blocked?: boolean;
  /** The numbered choices the CLI is waiting on, when its screen shows them. */
  request?: NativeUiRequest;
  /** How full the model's context is, when the provider reports it. */
  context?: NativeUiContext;
  messages: NativeUiMessage[];
  truncated: boolean;
  /** Older messages than `messages` hold can be loaded (`agent.ui.older`). Absent from older cores. */
  canLoadOlder?: boolean;
  /** Absent from older cores. */
  transcript?: NativeUiTranscript;
  /** The model, effort and mode worded for the toolbar, read-only. Absent from older cores. */
  options?: NativeUiOptions;
  /** The subagents the session started (raw; the transcript groups and words them). Claude only. */
  subagents?: NativeUiSubagent[];
}

export interface NativeUiSubagent {
  id: string;
  label: string;
  agentType?: string;
  /** The lead's spawn call, which places the row in the transcript. */
  toolUseId?: string;
  /** `working`, `completed` or `unverifiable`. */
  state: string;
  startedAt?: number;
  settledAt?: number;
}

/** Display text for the toolbar (`native_ui/session_options.rs`); never an instruction to change anything. */
export interface NativeUiOptions {
  /** "Haiku 4.5". */
  model?: string;
  /** "High". */
  effort?: string;
  /** "Accept edits". */
  permissionMode?: string;
  /** What the chat may change in the running CLI, each with the value last read back from it. */
  pickers?: NativeUiPicker[];
}

/** One option the chat can change: `model`, `effort` or `mode` (`native_ui/option_pickers.rs`). */
export interface NativeUiPicker {
  id: string;
  label: string;
  /** The choice value the CLI was last seen running with, never what was merely sent. */
  current?: string;
  choices: NativeUiPickerChoice[];
  /** False while a turn runs or the CLI waits on a person. */
  settable: boolean;
  /** A consequence worth knowing before choosing. */
  note?: string;
}
export interface NativeUiPickerChoice {
  value: string;
  label: string;
  description?: string;
}

/** Context use from the last model response. Never a cost or a quota. */
export interface NativeUiContext {
  usedTokens: number;
  windowTokens: number;
  /** The window size is a guess from the model name (Claude does not report it). */
  estimated?: boolean;
}

/** A permission prompt or question, answered by `agent.ui.answer` with an option key. */
export interface NativeUiRequest {
  /** Fingerprint of the prompt text; an answer only applies to this exact prompt. */
  id: string;
  title: string;
  detail: string;
  options: NativeUiRequestOption[];
}

export interface NativeUiRequestOption {
  key: string;
  label: string;
  detail?: string;
}

export interface AgentUiGetMessage {
  type: "agent.ui.get";
  requestId: string;
  sessionId: string;
  providerId: string;
}
export interface AgentUiFindMessage {
  type: "agent.ui.find";
  requestId: string;
  sessionId: string;
  providerId: string;
  query: string;
}
export interface AgentUiFoundMessage {
  type: "agent.ui.found";
  requestId: string;
  sessionId: string;
  /** Ids of the blocks that match, in transcript order. */
  blocks: string[];
}
/** The text half-typed on the CLI's own input line, if readable whole; answered by `agent.ui.drafted`. */
export interface AgentUiDraftMessage {
  type: "agent.ui.draft";
  requestId: string;
  sessionId: string;
  providerId: string;
}
/** Read one page further back; the longer snapshot follows as usual and `agent.ui.older.result` says what happened. */
export interface AgentUiOlderMessage {
  type: "agent.ui.older";
  requestId: string;
  sessionId: string;
  providerId: string;
}
export interface AgentUiOlderResultMessage {
  type: "agent.ui.older.result";
  requestId: string;
  sessionId: string;
  /** `applied`: more is loaded. `exhausted`: nothing older, or Perch will not load more. `unchanged`: the read added nothing. `failed`: it did not finish. */
  outcome: "applied" | "exhausted" | "unchanged" | "failed";
}
/** Change one option of the running CLI (capability `agent.ui.options`): typed or keyed at an idle, verified-empty prompt under the input lease. */
export interface AgentUiOptionMessage {
  type: "agent.ui.option";
  requestId: string;
  sessionId: string;
  providerId: string;
  generation: number;
  /** `NativeUiPicker.id`. */
  option: string;
  /** A `NativeUiPickerChoice.value`. */
  value: string;
}
export interface AgentUiOptionResultMessage {
  type: "agent.ui.option.result";
  requestId: string;
  sessionId: string;
  option: string;
  /** `unconfirmed`: the CLI never showed the change; the picker keeps the value read back before. */
  outcome: "applied" | "unconfirmed";
  /** The value read back from the CLI. */
  value?: string;
}
export interface AgentUiDraftedMessage {
  type: "agent.ui.drafted";
  requestId: string;
  sessionId: string;
  /** Absent when the line is empty or cannot be read whole. */
  text?: string;
}
export interface AgentUiPromptMessage {
  type: "agent.ui.prompt";
  requestId: string;
  sessionId: string;
  providerId: string;
  operationId: string;
  generation: number;
  text: string;
  /** The terminal draft this composer picked up: the core clears the CLI's line (if it still holds exactly this) before sending. */
  replaces?: string;
  /** How a message sent while a turn runs is delivered: "steer" into the running turn, or "queue" behind it. Absent is "queue". */
  delivery?: "steer" | "queue";
}
export interface AgentUiAnswerMessage {
  type: "agent.ui.answer";
  requestId: string;
  sessionId: string;
  providerId: string;
  generation: number;
  /** `NativeUiRequest.id` the user was looking at. */
  promptId: string;
  /** `NativeUiRequestOption.key` they chose. */
  key: string;
}
export interface AgentUiCancelMessage {
  type: "agent.ui.cancel";
  requestId: string;
  sessionId: string;
  providerId: string;
  generation: number;
}
export interface AgentUiSnapshotMessage {
  type: "agent.ui.snapshot";
  requestId?: string;
  sessionId: string;
  providerId: string;
  snapshot: NativeUiSnapshot;
}
export interface AgentUiResultMessage {
  type: "agent.ui.result";
  requestId: string;
  sessionId: string;
  accepted: boolean;
  /** The text was a built-in slash command, run in the CLI's terminal instead of sent as a message.
   * Its effect shows there, not in the transcript. */
  command?: boolean;
}

/** One invocable command/skill offered by an agent CLI in a given cwd, as
 * scraped by `commands.rs` and served in `commands.list`. `name` is bare (no
 * `/` or `$` sigil) — the client prepends whichever sigil the active agent
 * uses. Mirrors `CommandEntry` in `crates/perch-core/src/protocol.rs`. */
export interface CommandEntry {
  name: string;
  description?: string;
  /** Provider-authored argument sketch, e.g. `<provider/model>`. */
  argumentHint?: string;
  /** `builtin`, `skill`, `command` (a user's or plugin's), `extension` or `prompt`. */
  kind?: string;
}

// ---------------------------------------------------------------------------
// Stage D: Settings & SSH hosts value types
// ---------------------------------------------------------------------------

export type BrowserSearchEngine = "google" | "duckduckgo" | "bing" | "brave";
/** Where a web link from a terminal, chat or Markdown opens: the system's browser or a browser tab of the workspace. */
export type BrowserLinks = "system" | "perch";
/** A browser profile the person made: its own cookies, logins and site data. `id` names its store in every client. */
export interface BrowserProfile { id: string; name: string }

/** `off`: every mod is off (same as starting Perch with PERCH_MODS=off). */
export interface ModsPolicy {
  off: boolean;
}

export interface SettingsData {
  /** `null` means no default set (use process cwd). */
  defaultCwd: string | null;
  /** Selected theme name (key into the client's `THEMES` table).
   * Defaults to `"perch"`, perch's monotone look. */
  theme: string;
  /** Play a short WebAudio-generated tone when a session finishes a turn
   * unseen (done) or becomes blocked on an approval prompt (request).
   * Defaults to `false` (opt-in). */
  soundEnabled: boolean;
  /** How toast notifications are delivered: `"off"` (none), `"app"` (in-app
   * toast stack, the original behavior), or `"system"` (OS notifications via
   * the Web Notifications API, falling back to `"app"` when permission is
   * denied). Defaults to `"app"`. */
  toastDelivery: "off" | "app" | "system";
  /** One global view for every agent session: `"cli"` (xterm attached to the
   * agent's terminal) or `"ui"` (the native chat over the same process).
   * Defaults to `"cli"`. A core older than 2026-11-05 may still send
   * `"hosted"`; it means `"ui"`. */
  chatMode: "ui" | "cli";
  /** Lines of scrollback each terminal pane retains. Defaults to 10000 — the
   * value that used to be hardcoded in `xtermSetup.ts`, so an existing
   * settings file behaves exactly as before. Clamped client-side: xterm.js
   * allocates eagerly, so a pathological value is a browser OOM. */
  terminalScrollback: number;
  /** Spawn plain terminal panes as a **login** shell (`-l`) rather than a bare
   * interactive one. Off by default: it changes which rc files run, which can
   * visibly change the user's prompt and PATH. Does not affect agent-attach
   * (CLI-mode) panes, which spawn the CLI directly. */
  terminalLoginShell: boolean;
  /** Shell-escaped double quotes for dropped paths. Absent = off (single quotes). */
  droppedPathDoubleQuotes?: boolean;
  /** Provider id a click on a workspace with no sessions starts (e.g.
   * `"terminal"`). Empty (the default, and absent from older peers) shows
   * the start picker instead. */
  emptyWorkspaceAgent?: string;
  /** Shortcut overrides: action id → key combo (`"cmd+shift+t"`), `""` = no
   * shortcut; an absent id keeps the default. Absent from older peers. */
  keybindings?: Record<string, string>;
  /** Ask before closing a tab that runs an agent. Absent = true. */
  warnCloseAgent?: boolean;
  /** A single-clicked file opens as a replaceable preview tab. Absent = true. */
  previewTabs?: boolean;
  /** Tab corner style. Absent = "square" for older peers. */
  tabShape?: "square" | "round";
  /** Terminal text below this contrast ratio (1 to 21) is pushed toward black or white. Absent = 1 (off). */
  minimumContrast?: number;
  /** A terminal program may write the clipboard (OSC 52). Absent = true. */
  clipboardWrite?: boolean;
  /** A selection made in a terminal is copied at once (the native terminal's mouse selection). Absent = true. */
  copyOnSelect?: boolean;
  /** A terminal pane shows its scroll position thumb. Absent = true. */
  paneScrollbars?: boolean;
  /** Space between a terminal's edge and its text in px, `[x, y]`; a layout's own `terminalPadding` wins. */
  terminalPadding?: [number, number];
  /** 0.1 to 1; below 1 what is behind a terminal shows through. A layout's `terminalOpacity` wins. */
  terminalOpacity?: number;
  /** Option acts as Alt in terminals: "auto" and "on" do, "off" keeps the layout's characters. Absent = "auto". */
  optionAsAlt?: "auto" | "on" | "off" | "left" | "right";
  /** Notification sounds: a file under the folder that holds mods/ in place of the built-in tone. Absent or "" = the tone. */
  soundDone?: string;
  soundBlocked?: string;
  /** The desktop app also listens on the LAN for paired phones. Absent = off. */
  phoneAccess?: boolean;
  /** Relay address for phones on any network; empty or absent = off. */
  relayUrl?: string;
  /** Setup completed or skipped, not an OS grant. Absent = false. */
  permissionsSetupDismissed?: boolean;
  /** Address-bar search engine. Absent on older peers means Google. */
  browserSearchEngine?: BrowserSearchEngine;
  /** Address-bar suggestions from the search engine (what is typed is sent to it). Absent = off. */
  browserSearchSuggestions?: boolean;
  /** Safari's Web Inspector may attach to browser pages (macOS 13.3 and later). Absent = off. */
  browserWebInspector?: boolean;
  /** Where web links from terminals, chat and Markdown open; Cmd or Ctrl with the click opens the system browser, Shift the other place. Absent = perch. */
  browserLinks?: BrowserLinks;
  /** The browser profiles the person made (capability `browser.profiles.v1`). Absent = none. */
  browserProfiles?: BrowserProfile[];
  /** Plan-usage alert threshold in percent; 0 = off. Absent = 80. */
  usageLimitAlert?: number;
  /** Daily API-equivalent spend alert in dollars; 0 or absent = off. */
  usageDailyBudgetUsd?: number;
  /** A cheap model summarises a sub-session's finished turn. Absent = on. */
  reporterEnabled?: boolean;
  reporterClaudeModel?: string;
  reporterCodexModel?: string;
  /** Leads may start sub-sessions with `perch spawn` without a person's click. Absent = off: `perch spawn` becomes a suggested-task card. */
  leadsStartWithoutAsking?: boolean;
  /** How a new or changed mod is approved. Absent = `ask`. Its own policy, separate from sub-session permissions. */
  mods?: ModsPolicy;
  /** Pi's and OMP's reporter models (`provider/id`); absent or empty = that harness has none. */
  reporterPiModel?: string;
  reporterOmpModel?: string;
  /**
   * Per-run sub-session limits (Settings > Sub-sessions). Absent from an older core = today's defaults:
   * 4 live, 50 messages, 3 interrupts per sub-session, 10 waiting cards.
   */
  maxLiveSubSessions?: number;
  /** @deprecated Legacy field; a run has no total limit. */
  maxSubSessions?: number;
  maxMessagesPerRun?: number;
  /** @deprecated Legacy field; automatic lead deliveries are unlimited. */
  maxLeadWakesPerRun?: number;
  maxInterruptsPerSubSession?: number;
  maxWaitingSuggestions?: number;
}

/**
 * Patch for `settings.update`. Absent fields = no change.
 * - `defaultCwd` absent → unchanged; `null` → clear; string → set.
 * - `theme` absent → unchanged; string → set (no "clear" case).
 * - `soundEnabled` absent → unchanged; boolean → set.
 * - `toastDelivery` absent → unchanged; string → set.
 * - `chatMode` absent → unchanged; string → set (no "clear" case).
 */
export interface SettingsPatch {
  defaultCwd?: string | null;
  theme?: string;
  soundEnabled?: boolean;
  toastDelivery?: "off" | "app" | "system";
  chatMode?: "ui" | "cli";
  terminalScrollback?: number;
  terminalLoginShell?: boolean;
  droppedPathDoubleQuotes?: boolean;
  emptyWorkspaceAgent?: string;
  /** Replaces the whole override map. */
  keybindings?: Record<string, string>;
  warnCloseAgent?: boolean;
  previewTabs?: boolean;
  tabShape?: "square" | "round";
  minimumContrast?: number;
  clipboardWrite?: boolean;
  copyOnSelect?: boolean;
  paneScrollbars?: boolean;
  /** Space between a terminal's edge and its text in px, `[x, y]`; a layout's own `terminalPadding` wins. */
  terminalPadding?: [number, number];
  /** 0.1 to 1; below 1 what is behind a terminal shows through. A layout's `terminalOpacity` wins. */
  terminalOpacity?: number;
  optionAsAlt?: "auto" | "on" | "off" | "left" | "right";
  soundDone?: string;
  soundBlocked?: string;
  phoneAccess?: boolean;
  relayUrl?: string;
  permissionsSetupDismissed?: boolean;
  browserSearchEngine?: BrowserSearchEngine;
  browserSearchSuggestions?: boolean;
  browserWebInspector?: boolean;
  browserLinks?: BrowserLinks;
  /** The whole list; one with an empty or no id is new and gets one. */
  browserProfiles?: { id?: string; name: string }[];
  usageLimitAlert?: number;
  usageDailyBudgetUsd?: number;
  reporterEnabled?: boolean;
  reporterClaudeModel?: string;
  reporterCodexModel?: string;
  leadsStartWithoutAsking?: boolean;
  mods?: ModsPolicy;
  reporterPiModel?: string;
  reporterOmpModel?: string;
  maxLiveSubSessions?: number;
  /** @deprecated Accepted for compatibility and ignored; a run has no total limit. */
  maxSubSessions?: number;
  maxMessagesPerRun?: number;
  /** @deprecated Accepted for compatibility; does not limit delivery. */
  maxLeadWakesPerRun?: number;
  maxInterruptsPerSubSession?: number;
  maxWaitingSuggestions?: number;
}

export type HostMode = "perch" | "direct";

export interface SshHostEntry {
  id: string;
  name: string;
  sshHost: string;
  /** Defaults to 7788 when omitted. */
  remotePort: number;
  /** Defaults to true when omitted. */
  enabled: boolean;
  /**
   * How perch talks to this host. Defaults to `"perch"` when omitted, so
   * every pre-existing host entry keeps its exact current behaviour.
   *
   * - `"perch"` — classic federation: the remote runs its own perch instance,
   *   reached through an SSH tunnel; its sessions live in *its* database.
   * - `"direct"` — the remote has no perch at all, only `claude`/`codex` +
   *   `tmux`. perch drives the CLIs over SSH and runs every hosted turn
   *   detached, so work survives closing the laptop *and* quitting perch;
   *   the sessions live in the *local* database, tagged with this host's id.
   */
  mode: HostMode;
  /** If set, skip SSH tunnelling and connect directly to this WebSocket URL
   * (e.g. "ws://127.0.0.1:7800/ws").  Useful for LAN peers and e2e tests. */
  directUrl?: string;
  /** Shell command to auto-start the remote perch instance over SSH when it
   * is not already running.  The placeholder `{port}` is substituted with
   * the remote port.  Defaults to `~/perch/target/debug/perch-core --port {port}`. */
  remoteCmd?: string;
  /** Forward this computer's SSH agent to the host (`ssh -A`). Absent means off. */
  forwardAgent?: boolean;
}

// ---------------------------------------------------------------------------
// Stage F: Hub federation value types
// ---------------------------------------------------------------------------

/** Live connection state for a remote host managed by the hub. */
export type HostConnectionState = "connecting" | "connected" | "error" | "disabled";

/** Pushed by the server once per known host after `server.info` on connect,
 * and again on every state change.  The `hostname`, `platform`, `isSsh` fields are only present when the host
 * is in the `connected` state. */
export interface HostInfoMessage {
  type: "host.info";
  hostId: string;
  name: string;
  state: HostConnectionState;
  error?: string;
  hostname?: string;
  platform?: string;
  isSsh?: boolean;
  /** The remote's capabilities that the hub relays (`hub::RELAYED_CAPABILITIES`). */
  capabilities?: string[];
}

// ---------------------------------------------------------------------------
// Client -> Server
// ---------------------------------------------------------------------------

export interface SessionCreateMessage {
  type: "session.create";
  cwd?: string;
  /** If set to a non-"local" host id, create the session on that remote host.
   * Omit or set to "local" for the local instance. */
  hostId?: string;
}

export interface SessionSubscribeMessage {
  type: "session.subscribe";
  sessionId: string;
}

/** Resume a previously-known session (e.g. from `localStorage`) after a page
 * reload or PWA reopen. The server replies with `session.created` (echoing
 * the same id) if the session still exists in
 * the database, or `session.created` with a brand-new id if it doesn't. */
export interface SessionResumeMessage {
  type: "session.resume";
  sessionId: string;
}

/** Agents with a direct-host attach path. */
export type AgentKind = "claude" | "codex";

export interface AgentLifecycleKey {
  workspaceId: string;
  sessionId: string;
  agentId: string;
}

export interface AgentManifestSummary {
  id: string;
  displayName: string;
  supportedModes: string[];
  resumability: string;
  capabilities: string[];
  statusDetection: string;
  available: boolean;
  executable?: string;
  reason?: string;
  homepageUrl?: string;
  launchCommand?: string;
  enabled?: boolean;
  isDefault?: boolean;
  nativeUi?: boolean;
}

/** Connection-authenticated lease returned by the Rust runtime. */
export interface AgentControlLease {
  clientId: string;
  deviceId: string;
  generation: number;
  acquiredAtMs: number;
  lastActivityMs: number;
}

export interface AgentLifecycleStatus {
  key: AgentLifecycleKey;
  providerId: string;
  providerSessionId?: string;
  resumable: boolean;
  state: "working" | "blocked" | "done" | "idle" | "sleeping" | "exited" | "error" | "reconnecting";
  reason: string;
  lastTransitionMs: number;
  lastActivityMs: number;
  revision: number;
  transitionSequence: number;
  inputOwner?: AgentControlLease;
  resizeOwner?: AgentControlLease;
  /** perchd's id of the process this agent runs in (`runtime.relay.v1`). */
  runtimeIncarnation?: string;
  /** Sent on `agent.lifecycle` replies; "unknown" when perchd did not answer. */
  runtimeState?: "alive" | "exited" | "unknown";
}

// ---------------------------------------------------------------------------
// Session list / host info value types
// ---------------------------------------------------------------------------

export type SessionStatus = "running" | "idle";

export interface SessionSummary {
  id: string;
  title: string;
  cwd: string;
  createdAt: number;
  status: SessionStatus;
  /** Which hub host owns this session.  "local" (or absent) means the
   * session lives on the directly-connected server instance. */
  hostId?: string;
  /** Whether this session finished a turn while no connected client was
   * actively viewing it (herdr's `done` state = `Idle && !seen`). Cleared as
   * soon as any client subscribes/switches to the session. Defaults to false
   * when absent. */
  unseen?: boolean;
  /** Whether this session has ever been typed into in CLI mode (the server's
   * `cli_activity` flag). CLI mode uses it to decide whether to respawn the
   * agent PTY on its own: a session with prior CLI activity is resumed
   * automatically, while one without it waits for the user to pick a project
   * and press "New chat" rather than silently launching an agent. Defaults to
   * false when absent. */
  cliStarted?: boolean;
  /** Last explicitly selected CLI provider, independent of the Chat runner. */
  cliProviderId?: string;
  /** Observed foreground CLI identity, or "terminal" for a shell/other job.
   * Display only; never replaces the saved launch/resume provider. */
  currentProviderId?: string;
  /** The native-chat agent running in this terminal tab (started via Perch's
   * command shims); present only while it runs. The chat view follows it. */
  chatProviderId?: string;
  /** The lead this session is a sub-session of (local only). The sidebar nests it under that lead. */
  parentSessionId?: string;
  /** What this session does with messages from other sessions: `hold` (keep each for its person) or `refuse`; absent = accept. */
  inboundMode?: "hold" | "refuse";
  /** The name of the bot this session is the lead of (local only). The sidebar marks the row. */
  botName?: string;
  /** Where a local terminal's shell is now (follows `cd`) and that directory's
   * git branch (absent outside a repo). the Files/Git drawer follows these. */
  currentCwd?: string;
  currentBranch?: string;
  /** Whether the session's agent is waiting on the human (a permission
   * prompt or a question), from native CLI events, the OSC title, or as a
   * last resort an output pattern. Defaults to false when absent. */
  blocked?: boolean;
  /** Running or blocked, but with no status evidence for 30 minutes: read it
   * as idle. Display only; the turn is not over, so a later completion still
   * notifies. Defaults to false when absent. */
  stale?: boolean;
  /** Stable durable project association, absent for old remote peers. */
  projectId?: string;
  /** Stable durable workspace association, absent for old remote peers. */
  workspaceId?: string;
  /** A Run terminal's process (`workspace.run.v2`): `running` only while the lifecycle confirms it, `exited` only on a
   * confirmed exit, `unknown` otherwise. Absent for other sessions and older cores. */
  runState?: "running" | "exited" | "unknown";
}

/** A single directory entry returned by `fs.browse`. Directories only — the
 * browser is for picking a session's cwd, never individual files. */
export interface FsEntry {
  name: string;
  path: string;
  /** True when `path/.git` exists (one bounded check per visible entry at
   * the current level — never recursive). */
  isGitRepo: boolean;
}

/** Entry kinds used by the workspace file tree. Symbolic links are reported
 * as metadata and are never followed by the Rust filesystem service. */
export type FileEntryKind = "directory" | "file" | "symlink" | "other";

export interface FileMetadata {
  path: string;
  name: string;
  size: number;
  modifiedAtMs?: number;
  readonly: boolean;
  executable: boolean;
  kind: FileEntryKind;
  mediaType?: string;
}

export interface DirectoryEntry {
  name: string;
  path: string;
  kind: FileEntryKind;
  size: number;
  modifiedAtMs?: number;
  readonly: boolean;
  executable: boolean;
  mediaType?: string;
}

export interface FileRead {
  metadata: FileMetadata;
  content: string;
  version: string;
}

export interface WriteResult {
  metadata: FileMetadata;
  bytesWritten: number;
  version: string;
}

export type PreviewKind =
  | "text"
  | "markdown"
  | "json"
  | "html"
  | "image"
  | "binary"
  | "tooLarge";

export interface FilePreview {
  metadata: FileMetadata;
  version?: string;
  kind: PreviewKind;
  content?: string;
  mediaType?: string;
  requiresSandbox: boolean;
  truncated: boolean;
  message?: string;
}

/** Durable server-owned editor draft. `baseContent` stays available for a
 * compare/merge after an external edit or process restart. */
export interface FileBuffer {
  workspaceId: string;
  path: string;
  content: string;
  baseContent: string;
  baseVersion?: string;
  externalVersion?: string;
  revision: number;
  dirty: boolean;
  conflict: boolean;
  updatedAt: number;
}

/** Metadata-only form returned by the bounded buffer listing. */
export interface FileBufferSummary {
  workspaceId: string;
  path: string;
  baseVersion?: string;
  externalVersion?: string;
  revision: number;
  dirty: boolean;
  conflict: boolean;
  updatedAt: number;
}

/** One git worktree of a repo, as reported by `worktree.list.result`.
 * Mirrors `WorktreeEntry` in `crates/perch-core/src/protocol.rs`. */
export interface WorktreeEntry {
  path: string;
  /** Short branch name; absent for a detached HEAD. */
  branch?: string;
  /** Commit sha at the worktree's HEAD. */
  head?: string;
  /** The repo's main checkout (never removable — git refuses). */
  isPrimary: boolean;
  /** Has uncommitted or untracked files (drives the remove guard). */
  isDirty: boolean;
}

/** A branch kept by `worktree.remove { deleteBranch }` because git would not
 * prove it merged. Review `commits`, then `worktree.branch.delete` succeeds
 * only while the branch is still at `head`. */
export interface WorktreePreservedBranch {
  name: string;
  head: string;
  /** Up to 20 "<short sha> <subject>" lines on no other branch or remote. */
  commits: string[];
  /** Total number of such commits. */
  unmerged: number;
}

/** One background worktree create (`worktree.job.start`), as broadcast in
 * `worktree.jobs`. Mirrors `WorktreeJob` in `protocol.rs`. A job leaves the
 * list when it succeeds or once a cancel has cleaned up; a failed job stays,
 * with `error`, until retried or dismissed. A job started with `runSetup`
 * (`project.setup.v1`) stays once it succeeded, as `done` with its `setup`,
 * until dismissed. */
export interface WorktreeJob {
  jobId: string;
  repoPath: string;
  branch: string;
  /** Where the checkout is being created. */
  path: string;
  status: "running" | "cancelling" | "failed" | "done";
  /** Human-readable step, e.g. "Checking out". */
  phase: string;
  error?: string;
  startedAt: number;
  /** Set by a hub on a job relayed from that host (`jobId` is then qualified). */
  hostId?: string;
  /** A `done` job's setup command: what came of it. */
  setup?: WorktreeSetupOutcome;
}

/** What came of a new checkout's setup command (`project.setup.v1`). Mirrors `WorktreeSetupOutcome` in
 * `protocol.rs`: `started` in a new Run terminal (`sessionId`), `skipped` with nothing run (`reason`), or
 * `unknown`: admitted and its start not confirmed (`reason`, the kept `sessionId`); never retried. */
export interface WorktreeSetupOutcome {
  state: "started" | "skipped" | "unknown";
  sessionId?: string;
  reason?: string;
}

/** One leftover a storage scan found (`storage.state`, capability `storage.v1`). Mirrors
 * `StorageItem` in `protocol.rs`. `path` is for showing only: a clean names items by `id`, from
 * the latest scan, never by path. `lock` says why it cannot be cleaned now. */
export interface StorageItem {
  id: string;
  category: "build" | "apps" | "xcode" | "caches" | "perch";
  label: string;
  path: string;
  /** On-disk size, as `du` counts it. */
  bytes: number;
  /** The newest change inside it, in ms since the epoch; 0 when unknown. */
  modifiedMs: number;
  lock?: string;
  /** Why deleting it may disturb work (running Perch sessions in its project). It can still be
   * ticked: the person decides. */
  warning?: string;
  /** How many folders or files it is: a group of copies counts each. */
  parts: number;
}

/** A place a storage scan did not read, and why ("Needs Full Disk Access"). */
export interface StorageNote {
  path: string;
  reason: string;
}

/** Where a running storage scan is: step `done` of `total`, in `root`. */
export interface StorageProgress {
  root: string;
  done: number;
  total?: number;
}

/** What the latest clean did with one item. */
export interface StorageResult {
  id: string;
  ok: boolean;
  error?: string;
}

/** Git status state for one server-authorized workspace path. */
export type GitFileState =
  | "unmodified"
  | "modified"
  | "added"
  | "deleted"
  | "renamed"
  | "copied"
  | "typeChanged"
  | "untracked"
  | "ignored"
  | "conflicted"
  | { unknown: string };

export interface GitStatusEntry {
  path: string;
  originalPath?: string;
  index: GitFileState;
  worktree: GitFileState;
  staged: boolean;
  unstaged: boolean;
}

export interface GitStatus {
  workspaceId: string;
  root: string;
  branch?: string;
  head?: string;
  upstream?: string;
  ahead?: number;
  behind?: number;
  entries: GitStatusEntry[];
  /** Where HEAD left the default branch (on it, its upstream); absent when neither is known, and from older cores. */
  branchBase?: GitBranchBase;
}

/** The branch the review's Branch comparison is against (`main`, `origin/main`), and its merge base with HEAD. */
export interface GitBranchBase {
  name: string;
  commit: string;
}

export interface GitBranchRef {
  name: string;
  target: string;
  upstream?: string;
  remote: boolean;
}

/** Tagged diff target. Branch names are carried only by `compare`. */
export type GitDiffTarget =
  | { kind: "workingTree" }
  | { kind: "staged" }
  | { kind: "head" }
  | { kind: "compare"; base: string; head?: string };

export type GitDiffFileStatus =
  | "added"
  | "modified"
  | "deleted"
  | "renamed"
  | "copied"
  | "typeChanged"
  | "binary";

export type GitDiffLineKind = "context" | "addition" | "deletion";

export interface GitDiffLine {
  kind: GitDiffLineKind;
  content: string;
  oldLine?: number;
  newLine?: number;
}

export interface GitDiffHunk {
  oldStart: number;
  oldCount: number;
  newStart: number;
  newCount: number;
  header: string;
  lines: GitDiffLine[];
}

export interface GitDiffFile {
  oldPath?: string;
  newPath?: string;
  status: GitDiffFileStatus;
  hunks: GitDiffHunk[];
  isBinary: boolean;
  /** Listed without its patch (the whole comparison was past the core's bound): ask `git.diff` with its `path`
   * (and `oldPath`) when it is shown. */
  deferred?: boolean;
  /** This one file's patch is past the bound: listed, never shown. */
  tooLarge?: boolean;
  /** Bytes of each side of a binary or image file. */
  oldSize?: number;
  newSize?: number;
}

export interface GitActionReceipt {
  workspaceId: string;
  action: "stage" | "unstage" | "discard" | "commit";
  paths: string[];
  status: GitStatus;
  commitId?: string;
}

export interface GitPreviewReceipt {
  previewId: string;
  operation: string;
  workspaceId: string;
  paths: string[];
  status: GitStatus;
  message?: string;
  expiresAt: number;
}

export type GitDiscardMode = "worktree" | "staged" | "all";

export type ReviewSide = "old" | "new" | "file";

export interface ReviewLineRange {
  start: number;
  end: number;
}

export type ReviewAnchorConfidence = "none" | "low" | "medium" | "high" | "exact";
export type ReviewStatus = "unresolved" | "resolved" | "stale" | "orphaned";

export interface ReviewAnchor {
  path: string;
  side: ReviewSide;
  base: GitDiffTarget;
  baseRevision: string;
  range: ReviewLineRange;
  before: string[];
  selected: string[];
  after: string[];
}

export interface ReviewComment {
  id: string;
  workspaceId: string;
  sessionId?: string;
  agentId?: string;
  path: string;
  base: GitDiffTarget;
  baseRevision: string;
  side: ReviewSide;
  range: ReviewLineRange;
  body: string;
  anchor: ReviewAnchor;
  status: ReviewStatus;
  anchorConfidence: ReviewAnchorConfidence;
  createdAt: number;
  updatedAt: number;
  version: number;
}

export interface ReviewPacketComment {
  commentId: string;
  version: number;
  path: string;
  side: ReviewSide;
  range: ReviewLineRange;
  body: string;
  snippetBefore: string[];
  snippet: string[];
  snippetAfter: string[];
  anchorConfidence: ReviewAnchorConfidence;
}

export interface ReviewPacket {
  packetId: string;
  idempotencyKey: string;
  sendOperationId: string;
  workspaceId: string;
  targetSessionId?: string;
  targetAgentId?: string;
  currentRevision: string;
  comments: ReviewPacketComment[];
  markdown: string;
}

/** Requests that `terminal.create` spawn the given session's *interactive*
 * agent CLI (resumed from whatever conversation state that session already
 * has) instead of a plain shell. The client only names the session + agent;
 * the server alone resolves the provider-internal resume id (claude session
 * id / codex thread id) — that state never crosses the wire. */
export interface AgentAttach {
  sessionId: string;
  agent: AgentKind;
}

/** Ask the server which slash commands / skills the agent CLIs know about in
 * this session's cwd, for composer autocomplete. The server probes the CLIs
 * (cached per host+cwd for a few minutes) and answers with the server-side
 * `commands.list` (`CommandsListResponseMessage`). Note: "commands.list"
 * appears in both directions — the union context disambiguates. */
export interface CommandsListMessage {
  type: "commands.list";
  sessionId: string;
}

/** Server-owned shell identity; no client mount starts a replacement process. */
export interface WorkspaceTerminal {
  id: string;
  sessionId: string;
  workspaceId: string;
  paneId: string;
  cwd: string;
  cols: number;
  rows: number;
  backend: string;
  state: string;
  exitCode?: number;
  /** perchd's id of the shell process (`runtime.relay.v1`). */
  runtimeIncarnation?: string;
  /** Set by a hub on a terminal relayed from that host (`id` is then qualified). */
  hostId?: string;
}
export interface TerminalOpenMessage {
  type: "terminal.open";
  requestId: string;
  sessionId: string;
  paneId: string;
  viewId: string;
  cols: number;
  rows: number;
  /** Attach only to this exact process; never start one. */
  expectedIncarnation?: string;
  /** The owning host of a relayed session; the hub checks it agrees. */
  hostId?: string;
}
export interface TerminalListMessage {
  type: "terminal.list";
  requestId: string;
  sessionId: string;
  hostId?: string;
}
export interface TerminalReleaseMessage {
  type: "terminal.release";
  terminalId: string;
  viewId: string;
}
export interface TerminalCloseMessage {
  type: "terminal.close";
  requestId: string;
  sessionId: string;
  terminalId: string;
  /** A different process now in the pane is never stopped. */
  expectedIncarnation?: string;
  hostId?: string;
}
export interface TerminalOpenedMessage {
  type: "terminal.opened";
  requestId: string;
  terminal: WorkspaceTerminal;
  replay: string;
}
export interface TerminalListResultMessage {
  type: "terminal.list.result";
  requestId: string;
  sessionId: string;
  terminals: WorkspaceTerminal[];
}
export interface TerminalClosedMessage {
  type: "terminal.closed";
  requestId: string;
  sessionId: string;
  terminalId: string;
}

/** Canonical open resources (capability `surface.v1`). Identity is
 * host + workspace + kind + locator; files and diffs need no chat session.
 * Opening a file/diff adds a tab only for the opening viewer; terminals are
 * global runtimes that exist by being started (and are closed with
 * `terminal.close`). Nothing here starts a process or drops a draft. */
export type SurfaceKind = "terminal" | "file" | "diff";
/** File: `path` (workspace-relative). Diff: `diff`. Terminal: `sessionId`,
 * plus `paneId` for a shell pane (absent = the session's agent terminal). */
export interface SurfaceLocator {
  path?: string;
  sessionId?: string;
  paneId?: string;
  diff?: GitDiffTarget;
}
export interface SurfaceDescriptor {
  id: string;
  hostId: string;
  workspaceId: string;
  kind: SurfaceKind;
  locator: SurfaceLocator;
  /** Shell panes only: the pane's runtime and lifecycle (`starting`, `running`,
   * `exited`, `lost`). A view shows exited/lost as such and never relaunches.
   * An agent terminal carries none: its liveness is the lifecycle registry's. */
  runtime?: { id: string; state: string };
  createdAt: number;
}
/** One viewer's arrangement of one workspace. `order` already holds exactly
 * the existing resources; `layout` is the client's own versioned blob. */
export interface ViewerPresentation {
  viewerId: string;
  workspaceId: string;
  revision: number;
  order: string[];
  activeResourceId?: string;
  layout?: unknown;
  /** Verbatim pre-migration per-session layouts, by session id. */
  legacyLayouts?: Record<string, unknown>;
}
export interface PresentationUpdate {
  /** The `revision` this was made against; a stale one fails with `surface_conflict`. */
  baseRevision?: number;
  order: string[];
  activeResourceId?: string;
  layout?: unknown;
}
export interface SurfaceOpenMessage {
  type: "surface.open";
  requestId: string;
  viewerId: string;
  workspaceId: string;
  kind: SurfaceKind;
  locator?: SurfaceLocator;
}
export interface SurfaceListMessage {
  type: "surface.list";
  requestId: string;
  workspaceId: string;
}
export interface SurfaceCloseMessage {
  type: "surface.close";
  requestId: string;
  viewerId: string;
  workspaceId: string;
  resourceId: string;
}
export interface ViewerPresentationGetMessage {
  type: "viewer.presentation.get";
  requestId: string;
  viewerId: string;
  workspaceId: string;
}
export interface ViewerPresentationSetMessage {
  type: "viewer.presentation.set";
  requestId: string;
  viewerId: string;
  workspaceId: string;
  presentation: PresentationUpdate;
}
/** One-time import of this viewer's legacy file tabs / tab order; repeating it changes nothing. */
export interface SurfaceImportMessage {
  type: "surface.import";
  requestId: string;
  viewerId: string;
  workspaceId: string;
  files?: string[];
  sessionOrder?: string[];
}
export interface SurfaceOpenedMessage {
  type: "surface.opened";
  requestId: string;
  surface: SurfaceDescriptor;
}
export interface SurfaceListResultMessage {
  type: "surface.list.result";
  requestId: string;
  workspaceId: string;
  surfaces: SurfaceDescriptor[];
}
export interface SurfaceClosedMessage {
  type: "surface.closed";
  requestId: string;
  workspaceId: string;
  resourceId: string;
}
/** Reply to `viewer.presentation.get|set` and `surface.import`. */
export interface ViewerPresentationMessage {
  type: "viewer.presentation";
  requestId: string;
  presentation: ViewerPresentation;
}

/** Ask the core to hold one Run for the person to confirm (`workspace.run.v2`); it answers `workspace.run.asked` with
 * exactly what it will run. `workspaceId`, or before a project is added `folder` on `hostId`. Exactly one of
 * `command` (one line of shell source) and `argv` (a program and its arguments, run by no shell). */
export interface WorkspaceRunAskMessage {
  type: "workspace.run.ask";
  /** UUID; the same id confirms it (`workspace.run`). */
  requestId: string;
  workspaceId?: string;
  folder?: string;
  hostId?: string;
  command?: string;
  argv?: string[];
}
/** What a `workspace.run.ask` will run once confirmed: the host, the real folder, the command or argv. */
export interface WorkspaceRunAskedMessage {
  type: "workspace.run.asked";
  requestId: string;
  hostId: string;
  workspaceId?: string;
  folder: string;
  command?: string;
  argv?: string[];
}
/** The person confirmed the Run asked as `requestId` (`workspace.run.v2`): the core runs that approval once, in a new
 * owned terminal, only while the workspace is at the confirmed folder. Never PTY input. */
export interface WorkspaceRunMessage {
  type: "workspace.run";
  /** UUID; the core durably refuses to execute the same request twice. */
  requestId: string;
  workspaceId: string;
  command?: string;
  argv?: string[];
}
/** The person cancelled the Run asked as `requestId` (`workspace.run.cancel.v2`): the core drops what it held for it. No
 * reply. */
export interface WorkspaceRunCancelMessage {
  type: "workspace.run.cancel";
  requestId: string;
}
export interface WorkspaceRunStartedMessage {
  type: "workspace.run.started";
  requestId: string;
  sessionId: string;
}

export interface AgentTerminalOpenMessage {
  type: "agent.terminal.open";
  requestId: string;
  sessionId: string;
  providerId: string;
  viewId: string;
  cols: number;
  rows: number;
  /** Attach only to this exact process; never start one. */
  expectedIncarnation?: string;
  hostId?: string;
}
export interface AgentTerminalReleaseMessage {
  type: "agent.terminal.release";
  sessionId: string;
  providerId: string;
  viewId: string;
  hostId?: string;
}
export interface AgentTerminalOpenedMessage {
  type: "agent.terminal.opened";
  requestId: string;
  terminalId: string;
  status: AgentLifecycleStatus;
  replay: string;
}

export interface TerminalCreateMessage {
  type: "terminal.create";
  cols: number;
  rows: number;
  cwd?: string;
  agentAttach?: AgentAttach;
}

export interface TerminalInputMessage {
  type: "terminal.input";
  terminalId: string;
  data: string;
  /** Generation token when this terminal has explicit input ownership. */
  generation?: number;
  /** With terminal.sharedInput, type from a live attached view without taking the resize/stop lease. */
  shared?: boolean;
}

export interface TerminalResizeMessage {
  type: "terminal.resize";
  terminalId: string;
  cols: number;
  rows: number;
  /** Generation token when this terminal has explicit resize ownership. */
  generation?: number;
}

/** Force-terminate a single terminal's backing PTY/process. Used when a
 * CLI-mode (agentAttach) terminal is torn down — e.g. leaving CLI mode for
 * Hosted, or deleting the session it's attached to — so the spawned
 * `claude --resume`/`codex resume` process doesn't keep running (and
 * blocking a fresh attach) after the view that owned it is gone. */
export interface TerminalKillMessage {
  type: "terminal.kill";
  terminalId: string;
  /** A lead's sub-sessions are stopped too, once the lead's stop is confirmed; otherwise they keep running as
   * ordinary sessions. */
  stopSubSessions?: boolean;
  /** Correlated stop (`runtime.relay.v1`): answered with `terminal.kill.result` or an error. */
  requestId?: string;
  /** A different process now behind the terminal is never stopped. */
  expectedIncarnation?: string;
}

export interface AgentManifestListMessage {
  type: "agent.manifest.list";
  requestId: string;
  /** Omit for this Perch instance; set to a configured hub host id to query it. */
  hostId?: string;
}

/** The models each installed harness on this machine offers. Gated by `agent.models.list`. */
export interface AgentModelsListMessage {
  type: "agent.models.list";
  requestId: string;
}

/** One model a harness offers: `id` is what its `--model` takes. */
export interface HarnessModel {
  id: string;
  label: string;
}

/** An installed harness (`claude`, `codex`, `pi`, `omp`); `models` is empty when it could not be listed. */
export interface HarnessModels {
  id: string;
  models: HarnessModel[];
}

export interface AgentProviderConfigureMessage {
  type: "agent.provider.configure";
  requestId: string;
  hostId?: string;
  providerId: string;
  enabled?: boolean;
  isDefault?: boolean;
}

export interface AgentLifecycleGetMessage {
  type: "agent.lifecycle.get";
  requestId: string;
  sessionId: string;
  workspaceId?: string;
  agentId?: string;
}

export type AgentControlChannel = "input" | "resize";

export interface AgentControlAcquireMessage {
  type: "agent.control.acquire";
  requestId: string;
  sessionId: string;
  workspaceId?: string;
  agentId: string;
  channel: AgentControlChannel;
  /** With terminal.sharedInput, automatic recovery must not steal a lease. */
  ifUnowned?: boolean;
}

export interface AgentControlReleaseMessage {
  type: "agent.control.release";
  requestId: string;
  sessionId: string;
  workspaceId?: string;
  agentId: string;
  channel: AgentControlChannel;
  generation: number;
}

/** Request the server to push a fresh `session.list` response.
 * Note: "session.list" appears in both directions — as a client request here
 * and as a server response (SessionListResponseMessage). The union context
 * disambiguates which direction is intended. */
export interface SessionListMessage {
  type: "session.list";
  /** Sent by a hub: the reply also names sessions the list leaves out. */
  withUnlisted?: boolean;
}

/** Ask for the current `attention.snapshot` (capability `attention.v1`). */
export interface AttentionListMessage {
  type: "attention.list";
}

/** Mark attention events read, or (`dismiss`) hide them. A live question is
 * never dismissed: it clears when the agent is answered. */
export interface AttentionUpdateMessage {
  type: "attention.update";
  ids: string[];
  dismiss?: boolean;
}

/** Note a page shown in the built-in browser (capability `browser.history.v1`). `visit`
 * counts a new visit; otherwise only a non-empty `title` refreshes the entry. The core keeps
 * plain http(s) addresses only, without fragments. */
export interface BrowserHistoryRecordMessage {
  type: "browser.history.record";
  url: string;
  title?: string;
  visit?: boolean;
}

/** Address-bar suggestions: pages matching `query` (every word in the address or title), best
 * first; the most recent pages when `query` is empty. Answered with `browser.history.result`. */
export interface BrowserHistorySearchMessage {
  type: "browser.history.search";
  requestId: string;
  query?: string;
  limit?: number;
}

/** Address-bar search suggestions from the user's search engine, fetched by the core
 * (capability `browser.suggest.v1`). Answered with `browser.suggest.result`, empty unless the
 * `browserSearchSuggestions` setting is on and `query` is not an address. */
export interface BrowserSuggestMessage {
  type: "browser.suggest";
  requestId: string;
  query: string;
}

/** The notes of a workspace's page (`pageKey`, the window's key for it; none: every page of the workspace)
 * (capability `browser.notes.v1`). Answered with `browser.notes.result`. */
export interface BrowserNotesListMessage {
  type: "browser.notes.list";
  requestId: string;
  workspaceId: string;
  pageKey?: string;
}

/** Save a note: without `id`, a new one on the element the page script described (`element`, checked by the core)
 * with its `picture` (base64 PNG); with `id`, the person's changes (`comment`, `intent`, `strokes`). The core draws
 * the strokes on the picture. Answered with `browser.notes.result` for the page. */
export interface BrowserNotesSaveMessage {
  type: "browser.notes.save";
  requestId: string;
  workspaceId: string;
  pageKey: string;
  id?: string;
  url?: string;
  title?: string;
  element?: unknown;
  comment?: string;
  intent?: string;
  strokes?: BrowserNoteStroke[];
  picture?: string;
}

/** Delete notes and their pictures. Answered with `browser.notes.result`. */
export interface BrowserNotesDeleteMessage {
  type: "browser.notes.delete";
  requestId: string;
  workspaceId: string;
  noteIds: string[];
}

/** Share notes with the agents of their workspace (`perch browser notes`), or stop. Answered with
 * `browser.notes.result`. */
export interface BrowserNotesShareMessage {
  type: "browser.notes.share";
  requestId: string;
  workspaceId: string;
  noteIds: string[];
  shared: boolean;
}

/** A note's pictures. Answered with `browser.notes.picture.result`. */
export interface BrowserNotesPictureMessage {
  type: "browser.notes.picture";
  requestId: string;
  workspaceId: string;
  noteId: string;
}

/** The family of a session: the other members of its run and what each is doing (capability
 * `crew.v1`). Answered with `crew.state`; a session outside any run gets no rows. */
export interface CrewGetMessage {
  type: "crew.get";
  requestId: string;
  sessionId: string;
}

/** The threads of a Project grouped by state (capability `project.overview.v1`). Answered with
 * `project.overview`. */
export interface ProjectOverviewGetMessage {
  type: "project.overview.get";
  requestId: string;
  projectId: string;
}

/** The suggested-task cards of a lead's chat (capability `suggestions.v1`). Answered with `suggestions.state`. */
export interface SuggestionsGetMessage {
  type: "suggestions.get";
  requestId: string;
  sessionId: string;
}

/** A person's action on a suggested task (capability `suggestions.v1`): `start` (one task, with optional
 * `agent`, `model` and `worktree` chosen in Options), `start_all` (every waiting task of the card),
 * `handed` (the chat sent the task to the lead as the person's own message; this only records it) or
 * `dismiss` (one task, or the whole card without `suggestionId`). `generation` is the chat's input
 * lease, as for typing in it. Answered with `suggestion.act.result`. */
export interface SuggestionActMessage {
  type: "suggestion.act";
  requestId: string;
  sessionId: string;
  action: string;
  cardId: string;
  suggestionId?: string;
  /** None from a view that holds no lease: `dismiss` for a stopped bot's session needs none. */
  generation?: number;
  agent?: string;
  model?: string;
  /** The reasoning effort chosen in Options; empty means the agent's own default. */
  effort?: string;
  worktree?: boolean;
}

/** One task of a suggested-task card. `state` is `pending`, `starting`, `started` (then `childSessionId` and
 * `dispatch` say where its sub-session is), `handed` or `dismissed`; `reason` is why Start did not start it. */
export interface SuggestionItem {
  id: string;
  task: string;
  agent: string;
  model?: string;
  /** The reasoning effort asked for; absent means the agent's own default. */
  effort?: string;
  worktree: boolean;
  state: string;
  childSessionId?: string;
  dispatch?: string;
  reason?: string;
  /** A bot's job: the Project its Start runs in (resolved when the card was made), and that Project's name
   * now, with its folder when another Project has the same name; no name when the Project is gone, and Start
   * then refuses. */
  projectId?: string;
  projectName?: string;
}

/** The tasks one `perch suggest` put in front of the person. */
export interface SuggestionCard {
  id: string;
  items: SuggestionItem[];
  /** The effort levels each agent takes at launch; an agent not listed has no effort setting. */
  efforts?: Record<string, string[]>;
}

/** What a `suggestion.act` did to one task: `started`, `refused`, `handed` or `dismissed`. */
export interface SuggestionResult {
  suggestionId: string;
  outcome: string;
  reason?: string;
  childSessionId?: string;
}

/** Reply to `suggestions.get`: the cards still worth showing, oldest first. */
export interface SuggestionsStateMessage {
  type: "suggestions.state";
  requestId: string;
  sessionId: string;
  cards: SuggestionCard[];
  error?: string;
}

/** Reply to `suggestion.act`. `outcome`: `started` (every task asked for was started), `partial` (some were;
 * `results` says which and why not), `refused` (nothing was done; `reason` says why), `handed` or `dismissed`. */
export interface SuggestionActResultMessage {
  type: "suggestion.act.result";
  requestId: string;
  sessionId: string;
  action: string;
  outcome: string;
  reason?: string;
  results?: SuggestionResult[];
}

/** Broadcast when a lead's suggested-task cards changed; clients showing that chat ask again. */
export interface SuggestionsChangedMessage {
  type: "suggestions.changed";
  sessionId: string;
}

/** What a session does with messages from other sessions, and what it holds for its person (capability
 * `inbound.v1`). Answered with `inbound.state`. */
export interface InboundGetMessage {
  type: "inbound.get";
  requestId: string;
  sessionId: string;
  /** A client that knows bots (capability `bots.v1`) asks for a bot lead's posts with it; without it (and without a
   * `bots.list` on the connection) none are sent. */
  bots?: boolean;
}

/** A person's action on a session's inbound control: `set_mode` (with `mode`: `accept`, `hold` or `refuse`),
 * `deliver` or `discard` (one held message, `messageId`), `deliver_all` or `discard_all`. Delivering and
 * discarding need the chat's input lease (`generation`), as typing in it does; the mode does not. Answered
 * with `inbound.act.result`. */
export interface InboundActMessage {
  type: "inbound.act";
  requestId: string;
  sessionId: string;
  action: string;
  mode?: string;
  messageId?: string;
  generation?: number;
  /** A bot's lead (capability `bots.v1`): `post` (from the outbox, with `text` when edited), `discard_post` or
   * `retry_post`, each naming `postId`, under the lease; for a message Perch cannot show reached the bot (a post of
   * kind `delivery`, state `unresolved`), `deliver_again` or `dismiss_post`. */
  postId?: string;
  text?: string;
}

/** A message another session sent that this session's person has not answered. `text` is cut to a preview
 * when the message was long (`truncated`). */
export interface HeldMessage {
  id: string;
  fromSessionId: string;
  fromProvider: string;
  fromLabel: string;
  text: string;
  truncated?: boolean;
  at: number;
}

/** One post of a bot, for the bot's chat (capability `bots.v1`): a reply, a job's report or the note a stranger was
 * sent, with its receipt. `kind`: `reply`, `report` or `refusal`. `state`: `held` (in the outbox: Post, Edit,
 * Discard), `queued`, `posting`, `posted`, `failed`, `unconfirmed` (may have been posted; Retry), `discarded` or
 * `empty` (the turn left no reply). `kind` `delivery`: a message handed to the bot that Perch cannot show it read,
 * `unresolved` until the person delivers it again (`redelivered`) or dismisses it (`dismissed`). `mailId` is the message
 * it answers, whose banner the transcript shows. */
export interface BotPost {
  id: string;
  source: string;
  threadId: string;
  senderName: string;
  /** The sender's stable id there, so a refusal row shows whom to add to the bot's list. */
  senderId?: string;
  kind: string;
  text: string;
  file?: string;
  state: string;
  reason?: string;
  mailId?: string;
  at: number;
}

/** Reply to `inbound.get`: the session's mode (`accept`, `hold`, `refuse`) and what it holds, oldest first. A bot's
 * lead also gets the bot's latest posts, oldest first (`bots.v1`). */
export interface InboundStateMessage {
  type: "inbound.state";
  requestId: string;
  sessionId: string;
  mode: string;
  held: HeldMessage[];
  error?: string;
  posts?: BotPost[];
  /** The session leads a bot that is stopped: its posts are answered and its suggested tasks dismissed without the
   * input lease, which no view can hold then. */
  stopped?: boolean;
}

/** Reply to `inbound.act`. `outcome`: `done` or `refused` (nothing changed; `reason` says why); `count` is
 * how many messages the action moved. */
export interface InboundActResultMessage {
  type: "inbound.act.result";
  requestId: string;
  sessionId: string;
  action: string;
  outcome: string;
  reason?: string;
  count?: number;
}

/** Broadcast when a session's inbound mode or held messages changed; clients showing it ask again. */
export interface InboundChangedMessage {
  type: "inbound.changed";
  sessionId: string;
}

// ---- Bots (capability `bots.v1`) ------------------------------------------------------------------------------

/** Who may message a bot on one of its sources: the person's stable id there, never a display name. */
export interface BotAllowEntry {
  source: string;
  userId: string;
  /** The person's name there, only to show: on GitHub the login the account had when it was added (`userId` is its
   * numeric id). */
  name?: string;
}

/** One source of a bot (`telegram`, `slack`, `schedule`, `github`, `linear`) with its non-secret settings.
 * Its tokens are never here: they go through `bots.secret.set`. */
export interface BotSource {
  kind: string;
  config?: Record<string, unknown>;
}

/** A bot as a person saves it. Without `id` it is new. `approval`: `ask` (default) or `start`; `posting`:
 * `now` (default) or `outbox`. */
export interface BotDraft {
  id?: string;
  name: string;
  /** The default Project of a job that names none; absent: none. */
  projectId?: string;
  agent: string;
  model?: string;
  effort?: string;
  approval?: string;
  posting?: string;
  allowlist?: BotAllowEntry[];
  sources?: BotSource[];
  /** An older client's Instructions file, which a core with bot homes no longer reads: a draft with one is refused. Never sent by this client. */
  instructionsFile?: string;
}

/** Whether one secret of a bot's source is kept. The value never leaves the core. */
export interface BotSecretSlot {
  source: string;
  slot: string;
  set: boolean;
}

/** A bot as `bots.state` lists it. `state`: `running`, `stopped` or `unknown`; Perch never starts one on its
 * own. `subSessions` counts its lead's live sub-sessions. */
export interface BotInfo {
  id: string;
  name: string;
  /** The default Project of a job that names none; empty: none. */
  projectId: string;
  agent: string;
  model?: string;
  effort?: string;
  /** The bot's home folder, where its lead runs (`SOUL.md`, `MEMORY.md`). */
  home?: string;
  /** What `memory.*` takes as `projectId` for the home's files (`bot:<slug>`). */
  memoryId?: string;
  approval: string;
  posting: string;
  allowlist: BotAllowEntry[];
  sources: BotSource[];
  leadSessionId?: string;
  state: "running" | "stopped" | "unknown";
  secrets: BotSecretSlot[];
  subSessions?: number;
  /** What a source's last read found wrong (a webhook on the token, a refused token), by kind. */
  sourceProblems?: Record<string, string>;
  /** When Perch last handed each schedule's run to the bot (ms since the epoch), by schedule id; none never triggered. */
  scheduleRuns?: Record<string, number>;
}

/** This core's bots. Answered with `bots.state`. */
export interface BotsListMessage {
  type: "bots.list";
  requestId: string;
}

/** Create or change a bot. Answered with `bots.state` (`saved` names it, or `error`). */
export interface BotsSaveMessage {
  type: "bots.save";
  requestId: string;
  bot: BotDraft;
}

/** Keep (`value`) or remove (no `value`) one secret. Write-only: answered with `bots.secret.state`. */
export interface BotsSecretSetMessage {
  type: "bots.secret.set";
  requestId: string;
  botId: string;
  source: string;
  slot: string;
  value?: string;
}

/** Copy `text`, a file the person chose (read by the client), once into the bot's `SOUL.md` (`file` "soul", Import...)
 * or `MEMORY.md` ("memory", Browse...) (capability `bots.home.v1`). Answered with `bots.state`. */
export interface BotsHomeImportMessage {
  type: "bots.home.import";
  requestId: string;
  botId: string;
  file: "soul" | "memory";
  text: string;
}

/** Start a stopped bot's lead. Answered with `bots.state`. */
export interface BotsStartMessage {
  type: "bots.start";
  requestId: string;
  botId: string;
}

/** Stop a bot's lead; with `stopSubSessions` its sub-sessions too. Answered with `bots.state`. */
export interface BotsStopMessage {
  type: "bots.stop";
  requestId: string;
  botId: string;
  stopSubSessions?: boolean;
  /** How many live sub-sessions the choice was made against (the listing's `subSessions`); a different count now
   * refuses it, so the person chooses again. */
  subSessions?: number;
}

/** Stop a bot and forget it and its secrets; refused while the stop is not confirmed. Answered with `bots.state`. */
export interface BotsDeleteMessage {
  type: "bots.delete";
  requestId: string;
  botId: string;
  stopSubSessions?: boolean;
  /** How many live sub-sessions the choice was made against (the listing's `subSessions`); a different count now
   * refuses it, so the person chooses again. */
  subSessions?: number;
}

/** Reply to every `bots.*` request but `bots.secret.set`: all bots, `saved` (the id a save kept) and `error`. */
export interface BotsStateMessage {
  type: "bots.state";
  requestId: string;
  bots: BotInfo[];
  /** The effort levels each agent takes; an agent not listed has no effort setting. */
  efforts?: Record<string, string[]>;
  saved?: string;
  error?: string;
  /** The Projects a bot's job can run in (each a Git repository on this computer), by id; the form lists only these. Absent from an older core. */
  jobProjects?: string[];
}

/** Reply to `bots.secret.set`: whether the slot now holds a secret, never the secret. */
export interface BotsSecretStateMessage {
  type: "bots.secret.state";
  requestId: string;
  botId: string;
  source: string;
  slot: string;
  set: boolean;
  error?: string;
}

/** Broadcast when a bot was saved, started, stopped or deleted; clients showing bots ask again. */
export interface BotsChangedMessage {
  type: "bots.changed";
}

/** One member of a session's run for the family strip. What it is doing is four records, never one
 * status word: `lifecycle` (Perch's runtime), `needsYou` (a pending approval or question),
 * `latest.receipt` (the delivery state of the last message) and `report` (the agent's own claim). */
export interface CrewRow {
  sessionId: string;
  /** `manager`, `worker` or `peer`: how it relates to the session asked about. */
  role: string;
  title: string;
  provider: string;
  /** `working`, `idle`, `done`, `blocked`, `exited`, … or `unknown` (not idle). */
  lifecycle: string;
  /** A child's dispatch record: `running`, `stopped`, `exited`, `start_unknown`, … */
  dispatch?: string;
  /** What a child was asked to do. */
  task?: string;
  needsYou?: CrewNeedsYou;
  report?: CrewReport;
  latest?: CrewLatest;
  /** What a child was asked to start as (harness, model, effort), so a lead can check what began. */
  requested?: CrewLaunch;
  /** What the provider reports the child runs as now; a field it does not report is absent. */
  effective?: CrewLaunch;
  /** A message to it would be accepted now. */
  canMessage: boolean;
  /** A child of an earlier conversation of the lead's tab: still running, not the current lead's. */
  previousRun?: boolean;
  /** What a person may do to this child from the strip, each with the reason it is not offered
   * (capability `crew.actions.v1`). Only a lead's `worker` rows have it. */
  actions?: CrewActions;
  /** The branch checked out in the member's Workspace (capability `crew.pr.v1`). Absent for a remote
   * session, outside a repository, or on a detached HEAD. */
  branch?: string;
  /** The pull request `gh` reports for that branch. Absent means unknown or none, never "no PR". */
  pr?: CrewPr;
}

/** A pull request for a member's branch (`crew.pr.v1`). */
export interface CrewPr {
  number: number;
  /** `open`, `draft`, `merged` or `closed`. */
  state: string;
  url: string;
}

/** The four family-strip actions on a child and whether each is available now. */
export interface CrewActions {
  message: CrewActionState;
  steer: CrewActionState;
  interrupt: CrewActionState;
  stop: CrewActionState;
}

export interface CrewActionState {
  ok: boolean;
  /** Why it is not available; absent when it is. */
  reason?: string;
}

export interface CrewNeedsYou {
  preview: string;
  at: number;
}

/** A sub-session's harness, model and reasoning effort; a field left out is unknown or the agent's own
 * default. */
export interface CrewLaunch {
  agent?: string;
  model?: string;
  effort?: string;
}

/** An agent's own claim, never proof. `source` is `report` (its `perch report`) or `last-message`
 * (a fallback: the start of its last message). */
export interface CrewReport {
  text: string;
  /** `report` (its own), `summary` (a cheap model's, named in `model`) or `last-message`. */
  source: string;
  at: number;
  model?: string;
  /** What `perch report --outcome` said: `succeeded`, `failed` or `blocked`. The agent's claim. */
  outcome?: string;
  /** The files `perch report --files` named. */
  files?: string[];
}

/** The newest message between the two, with its receipt (`queued`, `delivering`, `delivered`,
 * `unconfirmed`, `undelivered` and, when it waits or failed, why). */
export interface CrewLatest {
  /** `to` when the asked-about session sent it, `from` when it received it. */
  direction: string;
  preview: string;
  at: number;
  receipt: string;
  reason: string;
  /** How a delivered message reached the agent: `queued_in_agent` (in its CLI's follow-up queue) or
   * `steered`; absent when it started a turn, and from an older core. */
  handoff?: string;
  /** `message` or `steer`; absent from an older core, which means `message`. */
  kind?: string;
}

/** Act on one of a lead's sub-sessions from its family strip (capability `crew.actions.v1`):
 * `message` (handed over at once: an idle agent starts a turn, a busy one's follow-up queue takes it),
 * `steer` (into its running turn), `interrupt` (stop its current
 * turn) or `stop` (confirmed). `sessionId` is the lead whose chat shows the strip and `generation`
 * that chat's input lease, as for typing in it. Answered with `crew.act.result` (a `sent` result may
 * precede the final one). Nothing here is ever retried. */
export interface CrewActMessage {
  type: "crew.act";
  requestId: string;
  sessionId: string;
  childSessionId: string;
  action: string;
  generation: number;
  text?: string;
}

/** Reply to `crew.act`. `outcome`: `queued`, `sent` (handed to the provider, its answer awaited, not
 * final), `confirmed`, `not_confirmed` (it may have taken effect; never retried) or `refused`
 * (nothing was done; `reason` says why). `done` is false only for `sent`. */
export interface CrewActResultMessage {
  type: "crew.act.result";
  requestId: string;
  sessionId: string;
  childSessionId: string;
  action: string;
  outcome: string;
  reason?: string;
  done: boolean;
}

/** One state-group of a Project's threads (`project.overview.v1`). `key` is `needs_you`, `working`,
 * `ready_for_review`, `landing`, `idle`, `unknown` or `resolved`; `label` is its words. */
export interface OverviewGroup {
  key: string;
  label: string;
  threads: OverviewThread[];
}

/** A sub-session of one of the Project's leads, with the same row the family strip shows. */
export interface OverviewThread {
  leadSessionId: string;
  row: CrewRow;
}

/** Reply to `project.overview.get`: the non-empty groups in display order; `error` explains a refusal. */
export interface ProjectOverviewMessage {
  type: "project.overview";
  requestId: string;
  projectId: string;
  groups: OverviewGroup[];
  error?: string;
}

/** Reply to `crew.get`: the session's family, newest traffic first. */
export interface CrewStateMessage {
  type: "crew.state";
  requestId: string;
  sessionId: string;
  rows: CrewRow[];
  error?: string;
}

/** Who wrote a memory file: `person`, `agent` (`session` is its session id) or `outside` (the
 * content on disk is not what Perch recorded: edited outside Perch). */
export interface MemoryAuthor {
  kind: "person" | "agent" | "mod" | "perch" | "outside";
  session?: string;
  label: string;
}

/** One file in a Project's memory index. `revision` is a short content hash; `updatedAt` is in
 * milliseconds; `summary` is the first non-empty line, cut short. */
export interface MemoryEntry {
  name: string;
  size: number;
  revision: string;
  author: MemoryAuthor;
  updatedAt: number;
  summary: string;
}

export interface MemoryFile {
  entry: MemoryEntry;
  text: string;
}

/** The mods on this core (capability `mods.v1`). Answered with `mods.state`. `accepts` names the
 * mod formats this page loads (`esm`, capability `mods.package.v1`); a page that leaves it out is
 * never shown a package, in this reply or any later `mods.set` reply. */
export interface ModsListMessage {
  type: "mods.list";
  requestId: string;
  accepts?: string[];
}

/** A person's change to one mod: `enable` or `disable`; `layout` chooses the layout named `id` (an
 * empty `id` goes back to stock Perch); `remove-mod` / `remove-layout` move it to `mods-removed/`.
 * Answered with `mods.state`. */
export interface ModsSetMessage {
  type: "mods.set";
  requestId: string;
  id: string;
  op: "enable" | "disable" | "layout" | "use" | "clone" | "remove-mod" | "remove-layout";
  /** For `clone`: the new id (default `<id>-copy`). */
  as?: string;
  /** For `use`: the person's package to show wherever Perch shows the stock screen `id` (`stock:<name>`);
   * absent or empty shows the stock screen again. */
  target?: string;
}

/** The person's page says whether it loaded a mod's `revision` (capability `mods.report.v1`);
 * `error` is why not. No reply: `perch mod check` reads it. */
export interface ModsReportMessage {
  type: "mods.report";
  id: string;
  revision: string;
  error?: string | null;
  /** Which copy of the mod (its place on screen), with capability `mods.report.v2`. The core files
   * the report under the connection it came on; a page never names its own viewer. */
  instance?: string;
  /** `load`, `render`, `callback`, `disposal` or `swap` (capability `mods.report.v2`). */
  phase?: ModReportPhase;
}

export type ModReportPhase = "load" | "render" | "callback" | "disposal" | "swap";

/** The index of a Project's memory files on this core (capability `memory.v1`). Answered with
 * `memory.state`. */
export interface MemoryListMessage {
  type: "memory.list";
  requestId: string;
  projectId: string;
}

/** One memory file's text. Answered with `memory.file`. */
export interface MemoryGetMessage {
  type: "memory.get";
  requestId: string;
  projectId: string;
  name: string;
}

/** Create or replace one memory file as a person. `baseRevision` is the revision that was read;
 * absent means the file must not exist yet. A stale base is refused with `conflict`, never
 * overwritten. Answered with `memory.state`. */
export interface MemorySetMessage {
  type: "memory.set";
  requestId: string;
  projectId: string;
  name: string;
  text: string;
  baseRevision?: string;
}

/** Delete one memory file as a person, only if it is still at `baseRevision`. Answered with
 * `memory.state`. */
export interface MemoryDeleteMessage {
  type: "memory.delete";
  requestId: string;
  projectId: string;
  name: string;
  baseRevision: string;
}

/** Let a Project's agents use its memory (`enabled`) or not (capability `memory.off.v1`). The files
 * stay and people keep editing them. Answered with `memory.state`. */
export interface MemoryEnableMessage {
  type: "memory.enable";
  requestId: string;
  projectId: string;
  enabled: boolean;
}

/** Read the Instructions of a Project (`scope: "project"`) or Workspace (`"workspace"`) on this core
 * (capability `instructions.v1`). Answered with `instructions.state`. */
export interface InstructionsGetMessage {
  type: "instructions.get";
  requestId: string;
  scope: string;
  id: string;
}

/** Save a Project's or Workspace's Instructions (text and reference folders). New sessions there
 * launch with them; running sessions keep what they started with. Answered with
 * `instructions.state`, which carries `error` and the unchanged content when refused. */
export interface InstructionsSetMessage {
  type: "instructions.set";
  requestId: string;
  scope: string;
  id: string;
  text: string;
  folders?: string[];
}

/** Forget one page. */
export interface BrowserHistoryRemoveMessage {
  type: "browser.history.remove";
  url: string;
}

/** Forget every page. */
export interface BrowserHistoryClearMessage {
  type: "browser.history.clear";
}

// Stage D — settings & hosts client messages

/**
 * One device paired with this host. Only the token's hash is ever stored, so
 * this summary is safe to show to any authorized client.
 */
export interface DeviceSummary {
  id: string;
  name: string;
  createdAt: number;
  lastSeenAt: number;
}

/** Offer a pairing code another device can claim at `POST {base}pair`. */
export interface DevicePairStartMessage {
  type: "device.pair.start";
  requestId: string;
}
export interface DevicePairCancelMessage {
  type: "device.pair.cancel";
  requestId: string;
}
export interface DeviceListMessage {
  type: "device.list";
  requestId: string;
}
/** Ask whether phones can reach this host, and where. */
export interface PhoneAccessGetMessage {
  type: "phone.access.get";
  requestId: string;
}
/** The host names `~/.ssh/config` offers. */
export interface MachineHostsMessage {
  type: "machine.hosts";
  requestId: string;
}
/** Look at a computer over ssh: its system, tmux, and whether `perch-core` is there. */
export interface MachineProbeMessage {
  type: "machine.probe";
  requestId: string;
  sshHost: string;
}
/** Put `perch-core` on that computer (replacing a copy that is there), then look again. */
export interface MachineInstallMessage {
  type: "machine.install";
  requestId: string;
  sshHost: string;
}
/** What a probe found on a computer. */
export interface MachineProbe {
  os: "linux" | "macos";
  arch: "x86_64" | "aarch64";
  home: string;
  tmux: boolean;
  corePath?: string;
  coreVersion?: string;
}
/** Something went wrong with a computer, and what to do next. `needs_login`: ssh wants a person (run `loginArgv` in a terminal). */
export interface MachineFault {
  kind: "needs_login" | "unreachable" | "failed";
  message: string;
  hint: string;
}
export interface MachineHostsResultMessage {
  type: "machine.hosts";
  requestId: string;
  hosts: string[];
}
/** The answer to `machine.probe` and `machine.install`. */
export interface MachineResultMessage {
  type: "machine.result";
  requestId: string;
  sshHost: string;
  probe?: MachineProbe;
  /** Where the core was put, for an install. */
  installedPath?: string;
  error?: MachineFault;
  /** The command to run in a terminal when `error.kind` is `needs_login`. */
  loginArgv?: string[];
}
/** One URL a phone can open to reach this host: the same Wi-Fi (`lan`), the
 * tailnet, or the relay (`relay`: carries a #fragment key, so a pairing code is
 * appended with `&pair=`, not `#pair=`). */
export interface PhoneAddress {
  kind: "lan" | "tailscale" | "relay";
  url: string;
}
/** The relay connection; absent while no relay address is set. */
export interface RelayInfo {
  state: "connecting" | "online" | "error";
  message?: string;
}
/** Whether phones can reach this host and where. `alwaysOn`: the main
 * listener already serves the LAN (headless), so there is no switch.
 * `addresses` is empty while access is off; an empty `requestId` is a push
 * after the setting changed. */
export interface PhoneAccessStatusMessage {
  type: "phone.access.status";
  requestId: string;
  enabled: boolean;
  alwaysOn: boolean;
  addresses: PhoneAddress[];
  /** This machine's Tailscale; absent while access is off (and from older cores). */
  tailscale?: "missing" | "needsLogin" | "stopped" | "running";
  /** The relay, when an address is set; its link is also in `addresses`. Absent from older cores. */
  relay?: RelayInfo;
  /** The relay this build offers behind one switch; absent when it has none. */
  defaultRelay?: string;
  error?: string;
}
/** Revoke one paired device; its token stops working immediately. */
export interface DeviceRevokeMessage {
  type: "device.revoke";
  requestId: string;
  deviceId: string;
}
export interface DevicePairCodeMessage {
  type: "device.pair.code";
  requestId: string;
  code: string;
  expiresInMs: number;
}
export interface DeviceListResultMessage {
  type: "device.list.result";
  requestId: string;
  devices: DeviceSummary[];
}

export interface SettingsGetMessage {
  type: "settings.get";
}

export interface SettingsUpdateMessage {
  type: "settings.update";
  patch: SettingsPatch;
}

export interface HostsListMessage {
  type: "hosts.list";
}

export interface HostsUpsertMessage {
  type: "hosts.upsert";
  host: SshHostEntry;
}

export interface HostsDeleteMessage {
  type: "hosts.delete";
  id: string;
}

/** Permanently delete a session: its messages, its DB row, any in-flight
 * turn, its agent and its shells. Closing a tab sends this. A lead's live
 * sub-sessions are stopped too only with `stopSubSessions`; otherwise (and
 * from an older client) they become ordinary sessions in its place. */
export interface SessionDeleteMessage {
  type: "session.delete";
  sessionId: string;
  stopSubSessions?: boolean;
}

/** Request the persisted dockview layout blob for a session (Phase 3:
 * Workspace → Tab → Pane model). The server never interprets this JSON — it
 * is an opaque `dockview` `api.toJSON()` snapshot, only persisted/echoed. */
export interface SessionLayoutGetMessage {
  type: "session.layout.get";
  sessionId: string;
}

/** Persist a session's dockview layout blob. Callers should debounce (see
 * `store.ts`'s `saveSessionLayout`). */
export interface SessionLayoutSetMessage {
  type: "session.layout.set";
  sessionId: string;
  layout: unknown;
}

/** User-set title override for a session (see `db.rs`'s `title_override`
 * column). Persists across the auto-title-from-first-message logic — once
 * set, the user title always wins. */
export interface SessionRenameMessage {
  type: "session.rename";
  sessionId: string;
  title: string;
}

/** Ask the local server for plan usage; reply is `usage.result`.
 * `force` bypasses the short server cache for a user-requested refresh. */
export interface UsageGetMessage {
  type: "usage.get";
  force?: boolean;
}

/** Spend one banked Codex reset on the account with this `accountId`; reply
 * is `usage.redeemResult`. Refused for paired phones. */
export interface UsageRedeemResetMessage {
  type: "usage.redeemReset";
  accountId: string;
}

/** One rolling rate-limit window. `label` is derived from the duration
 * ("5h", "7d"). `resetsAt` is an ISO string (Claude) or epoch seconds
 * (Codex), as the provider reported it. */
export interface UsageWindow {
  label: string;
  usedPercent: number;
  windowMinutes: number;
  resetsAt?: string | number;
  /** What a narrower limit applies to (a model name); absent for the
   * account-wide window. */
  scope?: string;
}

/** One provider login. `label` tells accounts apart (email, dir suffix, or
 * configured in `~/.perch/usage-accounts.json`). */
export interface AccountUsage {
  provider: string;
  label?: string;
  /** Subscription tier, e.g. "Max 5×" or "Plus". */
  plan?: string;
  /** The plan's monthly price in US dollars, when the price list knows it. */
  planMonthlyUsd?: number;
  windows: UsageWindow[];
  /** Banked Codex rate-limit resets still redeemable. */
  resetCredits?: number;
  /** Stable id of the account (`codex:<12 hex>`); what `usage.redeemReset` names. */
  accountId?: string;
  error?: string;
}

/** A provider, model or project's part of the spend in a period. */
export interface SpendShare {
  name: string;
  /** Set on model shares. */
  provider?: string;
  costUsd: number;
  tokens: number;
}

/** API-equivalent spend over the last `days` local calendar days (today included). */
export interface SpendPeriod {
  days: number;
  costUsd: number;
  /** Dollars the cache reads avoided versus plain input rates. */
  savedUsd: number;
  /** Input, cache and output tokens (reasoning not added). */
  tokens: number;
  /** Records with neither a list price nor a recorded cost. */
  unpriced: number;
  providers: SpendShare[];
  /** Top 5. */
  models: SpendShare[];
  /** Top 5. */
  projects: SpendShare[];
}

/** The Claude 5-hour block still open; epoch seconds. */
export interface SpendBlock {
  start: number;
  end: number;
  costUsd: number;
  tokens: number;
}

/** What local agent logs say was used, priced at API list prices. */
export interface SpendSummary {
  periods: SpendPeriod[];
  block?: SpendBlock;
  /** API-equivalent dollars per hour at the last 30 minutes' pace. */
  burnPerHourUsd?: number;
  /** `updated` day of the price list used. */
  pricesUpdated: string;
}

/** Reply to `usage.get`; a provider whose fetch failed carries an account error. */
export interface UsageResultMessage {
  type: "usage.result";
  accounts: AccountUsage[];
  /** Absent from older cores. */
  spend?: SpendSummary;
}

/** A usage threshold event, broadcast once to every client (capability
 * `usage.alert.v1`). `kind`: `limit`, `reset` or `budget`. */
export interface UsageAlertMessage {
  type: "usage.alert";
  kind: string;
  title: string;
  body: string;
}

/** The terminal host (perchd) stopped answering or reports stuck locks,
 * and later recovered (capability `daemon.health.v1`). Also sent to a client
 * that connects while it lasts. Terminals are never restarted over it. */
export interface DaemonHealthMessage {
  type: "daemon.health";
  healthy: boolean;
  problem?: string;
}

/** Reply to `usage.redeemReset`: `reset`, `nothingToReset`, `noCredit`,
 * `alreadyRedeemed`, else `error` with an optional explanation. */
export interface UsageRedeemResultMessage {
  type: "usage.redeemResult";
  accountId: string;
  outcome: string;
  message?: string;
}

/** List directories at `path` (or the user's home directory when absent) on
 * the given host (local when absent/`"local"`), for the new-session cwd
 * picker. `requestId` is echoed back on `FsBrowseResultMessage` so the client
 * can match replies to in-flight requests. */
export interface FsBrowseMessage {
  type: "fs.browse";
  requestId: string;
  hostId?: string;
  path?: string;
}

/** List one lazy level of an already-authorized durable workspace. `path` is
 * always relative to that workspace; callers never provide a filesystem root. */
export interface FsTreeMessage {
  type: "fs.tree";
  requestId: string;
  workspaceId: string;
  path?: string;
}

export interface FsSearchMessage {
  type: "fs.search";
  requestId: string;
  workspaceId: string;
  query: string;
  /** This viewer's recently opened files, most recent first: ranking ties and an empty query (`fs.search.recent.v1`). */
  recent?: string[];
}

export interface FsExtractMessage {
  type: "fs.extract";
  requestId: string;
  workspaceId: string;
  path: string;
}

export type FsMutateOp = "createFile" | "createDir" | "rename" | "copy" | "delete";

/** Create / rename / delete one workspace entry; never overwrites. `to` is the
 * new path of a `rename` or `copy`. Failures come back as `fs.error`. */
export interface FsMutateMessage {
  type: "fs.mutate";
  requestId: string;
  workspaceId: string;
  op: FsMutateOp;
  path: string;
  to?: string;
}

export interface FsReadMessage {
  type: "fs.read";
  requestId: string;
  workspaceId: string;
  path: string;
}

/** One bounded chunk (at most 1 MiB) of a regular workspace file (`fs.content.v1`). */
export interface FsContentReadMessage {
  type: "fs.content.read";
  requestId: string;
  workspaceId: string;
  path: string;
  offset: number;
  length: number;
  expectedVersion?: string;
}

export interface FsPreviewMessage {
  type: "fs.preview";
  requestId: string;
  workspaceId: string;
  path: string;
}

/** Which of a chat message's link targets (`hrefs`, as written) name an existing regular file inside
 * the workspace (capability `fs.links`). Answered with `fs.links.result`. */
export interface FsLinksMessage {
  type: "fs.links";
  requestId: string;
  workspaceId: string;
  hrefs: string[];
}

/** Save bounded text only when `expectedVersion` still names the bytes the
 * editor opened. Omitting it is create-only and cannot clobber an existing file. */
export interface FsWriteMessage {
  type: "fs.write";
  requestId: string;
  workspaceId: string;
  path: string;
  content: string;
  expectedVersion?: string;
  expectedBufferRevision?: number;
}

export interface FsBufferListMessage {
  type: "fs.buffer.list";
  requestId: string;
  workspaceId: string;
}

export interface FsBufferGetMessage {
  type: "fs.buffer.get";
  requestId: string;
  workspaceId: string;
  path: string;
}

export interface FsBufferSetMessage {
  type: "fs.buffer.set";
  requestId: string;
  workspaceId: string;
  path: string;
  content: string;
  baseContent?: string;
  expectedBufferRevision?: number;
}

export interface FsBufferCloseMessage {
  type: "fs.buffer.close";
  requestId: string;
  workspaceId: string;
  path: string;
  expectedBufferRevision?: number;
  discard?: boolean;
}

export interface GitStatusMessage {
  type: "git.status";
  requestId: string;
  workspaceId: string;
  /** Restrict lastAgentTurn to this session within the workspace. */
  sessionId?: string;
  hostId?: string;
  includeIgnored?: boolean;
}

export interface GitRefsMessage {
  type: "git.refs";
  requestId: string;
  workspaceId: string;
  hostId?: string;
}

export interface GitDiffMessage {
  type: "git.diff";
  requestId: string;
  workspaceId: string;
  hostId?: string;
  target: GitDiffTarget;
  includeUntracked?: boolean;
  ignoreWhitespace?: boolean;
  contextLines?: number;
  path?: string;
  /** With `path`: a renamed file's old path, so it reads as one rename. */
  oldPath?: string;
}

export interface GitStageMessage {
  type: "git.stage";
  requestId: string;
  workspaceId: string;
  hostId?: string;
  paths?: string[];
  patch?: string;
}

export interface GitUnstageMessage {
  type: "git.unstage";
  requestId: string;
  workspaceId: string;
  hostId?: string;
  paths?: string[];
  patch?: string;
}

export interface GitDiscardPreviewMessage {
  type: "git.discard.preview";
  requestId: string;
  workspaceId: string;
  hostId?: string;
  mode: GitDiscardMode;
  paths: string[];
}

export interface GitDiscardMessage {
  type: "git.discard";
  requestId: string;
  workspaceId: string;
  hostId?: string;
  previewId: string;
}

export interface GitCommitPreviewMessage {
  type: "git.commit.preview";
  requestId: string;
  workspaceId: string;
  hostId?: string;
  message: string;
}

export interface GitCommitMessage {
  type: "git.commit";
  requestId: string;
  workspaceId: string;
  hostId?: string;
  previewId: string;
  message: string;
}

export interface ReviewListMessage {
  type: "review.list";
  requestId: string;
  workspaceId: string;
  hostId?: string;
}

export interface ReviewCreateMessage {
  type: "review.create";
  requestId: string;
  workspaceId: string;
  hostId?: string;
  id: string;
  sessionId?: string;
  agentId?: string;
  path: string;
  base: GitDiffTarget;
  baseRevision: string;
  side: ReviewSide;
  range: ReviewLineRange;
  body: string;
}

export interface ReviewUpdateMessage {
  type: "review.update";
  requestId: string;
  workspaceId: string;
  hostId?: string;
  commentId: string;
  body: string;
  expectedVersion: number;
}

export interface ReviewResolveMessage {
  type: "review.resolve";
  requestId: string;
  workspaceId: string;
  hostId?: string;
  commentId: string;
  resolved: boolean;
  expectedVersion: number;
}

export interface ReviewDeleteMessage {
  type: "review.delete";
  requestId: string;
  workspaceId: string;
  hostId?: string;
  commentId: string;
  expectedVersion: number;
}

export interface ReviewBatchPreviewMessage {
  type: "review.batch.preview";
  requestId: string;
  workspaceId: string;
  hostId?: string;
  sendOperationId: string;
  targetSessionId?: string;
  targetAgentId?: string;
  currentRevision?: string;
  instruction?: string;
}

export interface ReviewBatchSendMessage {
  type: "review.batch.send";
  requestId: string;
  workspaceId: string;
  hostId?: string;
  packetId: string;
  sendOperationId: string;
}

/** List every git worktree of the repo containing `repoPath` (Wave 2 — ported
 * from herdr, see `crates/perch-core/src/worktree.rs`). Request-correlated
 * exactly like `fs.browse`: `requestId` comes back on
 * `WorktreeListResultMessage`, hub-relayed for federated hosts. */
export interface WorktreeListMessage {
  type: "worktree.list";
  requestId: string;
  hostId?: string;
  repoPath: string;
}

/** Create a linked worktree for `branch`. Capability `worktree.startFrom`
 * adds: an empty `branch` derived from `name` (the task name, suffixed `-2`…
 * on conflict), and `startFrom`, the new branch's start point (local branch,
 * `remote/branch` — fetched first — or commit; absent = the repo's base ref).
 * `newBranch` is a hint: when the
 * branch already exists locally the existing-branch form is used anyway.
 * `path` overrides the default `~/.perch/worktrees/<repo-name>/<branch-slug>`
 * location. Replies with `worktree.done` or `worktree.error`. */
export interface WorktreeCreateMessage {
  type: "worktree.create";
  requestId: string;
  hostId?: string;
  repoPath: string;
  branch?: string;
  newBranch?: boolean;
  path?: string;
  name?: string;
  startFrom?: string;
  /** Nest the new workspace under this one (capability `workspace.nest`). */
  parentWorkspaceId?: string;
  /** Run the project's setup command in the new checkout (`project.setup.v1`): the command exactly as the form
   * showed it. A saved command that differs runs nothing. */
  runSetup?: string;
  /** With `runSetup`: the folder the form showed it running in. A checkout made anywhere else runs nothing. */
  setupFolder?: string;
}

/** Remove the worktree checked out at `path`. Refused with
 * `worktree.error { dirty: true }` when the checkout has uncommitted or
 * untracked files and `force` is false (herdr's dirty guard). */
export interface WorktreeRemoveMessage {
  type: "worktree.remove";
  requestId: string;
  hostId?: string;
  repoPath: string;
  path: string;
  force?: boolean;
  /** Also delete the checkout's branch (capability `worktree.delete`);
   * unmerged work comes back as `preservedBranch`. */
  deleteBranch?: boolean;
}

/** Force-delete a branch a delete preserved, after review. Refused when the
 * branch moved off `expectedHead` or is checked out. */
export interface WorktreeBranchDeleteMessage {
  type: "worktree.branch.delete";
  requestId: string;
  hostId?: string;
  repoPath: string;
  branch: string;
  expectedHead: string;
}

/** Start a background create (capability `worktree.job`; a hub relays it to `hostId`).
 * Same inputs as `worktree.create`; replies at once with
 * `worktree.job.started` or `worktree.error`, then progress arrives as
 * `worktree.jobs` broadcasts. */
export interface WorktreeJobStartMessage {
  type: "worktree.job.start";
  requestId: string;
  repoPath: string;
  branch?: string;
  newBranch?: boolean;
  path?: string;
  name?: string;
  startFrom?: string;
  parentWorkspaceId?: string;
  /** A remote host's job: routed there by the hub, never run here. */
  hostId?: string;
  /** As `worktree.create`'s: the setup command the form showed (`project.setup.v1`). */
  runSetup?: string;
  /** As `worktree.create`'s: the folder the form showed setup running in. */
  setupFolder?: string;
}

/** Cancel a running job: git is killed and anything the job created is removed. */
export interface WorktreeJobCancelMessage {
  type: "worktree.job.cancel";
  jobId: string;
}

/** Re-run a failed job with the same inputs. */
export interface WorktreeJobRetryMessage {
  type: "worktree.job.retry";
  jobId: string;
}

/** Drop a failed job from the list. */
export interface WorktreeJobDismissMessage {
  type: "worktree.job.dismiss";
  jobId: string;
}

/** Scan this computer for leftovers (capability `storage.v1`, a person's own computer only).
 * Starts a scan, or a new one after one finished; ignored while one runs. Progress and the result
 * arrive as `storage.state`. */
export interface StorageScanMessage {
  type: "storage.scan";
}

/** Stop a running scan. The last finished scan stays. */
export interface StorageCancelMessage {
  type: "storage.cancel";
}

/** Delete these items of the latest scan, each checked again just before. Ids only, never paths;
 * an id the latest scan does not have is refused. */
export interface StorageCleanMessage {
  type: "storage.clean";
  ids: string[];
}

// ---------------------------------------------------------------------------
// Project/workspace foundation
// ---------------------------------------------------------------------------

/** Durable project identity, scoped by host and canonical filesystem path. */
export interface ProjectSummary {
  id: string;
  hostId: string;
  name: string;
  path: string;
  repoPath?: string;
  defaultBranch?: string;
  favorite: boolean;
  settings?: Record<string, unknown>;
  createdAt: number;
  updatedAt: number;
  /** Its core's Quickchat: the project at that computer's home folder, where sessions started
   * without a project run. Absent from older cores. */
  quickchat?: boolean;
}

/** Durable workspace identity. The initial slice creates one workspace per
 * imported project path; worktree/editor work can add more later. */
export interface WorkspaceSummary {
  id: string;
  projectId: string;
  hostId: string;
  path: string;
  name: string;
  branch?: string;
  baseBranch?: string;
  dirty: boolean;
  startSnapshot?: string;
  parentWorkspaceId?: string;
  state: "active" | "sleeping" | "archived";
  createdAt: number;
  updatedAt: number;
  /** Kept at the top of its project (`workspace.pin`). */
  pinned?: boolean;
  /** A worktree perch discovered but did not create, left out of the
   * sidebar until shown (`workspace.visibility`). */
  hidden?: boolean;
}

export interface ProjectListMessage {
  type: "project.list";
  requestId: string;
  hostId?: string;
}

export interface ProjectCreateMessage {
  type: "project.create";
  requestId: string;
  hostId?: string;
  path: string;
  name?: string;
}

/** Replace the project's saved Run commands (`project.commands.v1`), kept in its `settings.commands`. Runs nothing. */
export interface ProjectCommandsMessage {
  type: "project.commands";
  requestId: string;
  projectId: string;
  commands: string[];
}

/** Set the project's worktree setup command (`project.setup.v1`), kept in its `settings.worktreeSetup`
 * (`{command, forAgents}`); no `command` clears it. Runs nothing. A new checkout runs it when its create form showed
 * it, and, with `forAgents`, for `perch spawn --worktree`. Replies with `project.updated`. */
export interface ProjectSetupMessage {
  type: "project.setup";
  requestId: string;
  projectId: string;
  command?: string | null;
  forAgents?: boolean;
}

export interface ProjectRenameMessage {
  type: "project.rename";
  requestId: string;
  projectId: string;
  name: string;
}

/** Delete a project and its sessions; the folder stays on disk. */
export interface ProjectRemoveMessage {
  type: "project.remove";
  requestId: string;
  projectId: string;
}

export interface ProjectFocusMessage {
  type: "project.focus";
  requestId: string;
  projectId: string;
}

export interface WorkspaceSnapshotMessage {
  type: "workspace.snapshot";
  requestId: string;
  hostId?: string;
  projectId?: string;
}

export interface WorkspaceFocusMessage {
  type: "workspace.focus";
  requestId: string;
  workspaceId: string;
}

export interface WorkspaceRenameMessage {
  type: "workspace.rename";
  requestId: string;
  workspaceId: string;
  name: string;
}

/** Pin a workspace to the top of its project, or unpin it. */
export interface WorkspacePinMessage {
  type: "workspace.pin";
  requestId: string;
  workspaceId: string;
  pinned: boolean;
}

/** Show or hide a linked worktree's workspace in the sidebar. */
export interface WorkspaceVisibilityMessage {
  type: "workspace.visibility";
  requestId: string;
  workspaceId: string;
  hidden: boolean;
}

/** Nest a linked worktree's workspace under another of the same project
 * (sidebar grouping only); absent `parentWorkspaceId` = top level. */
export interface WorkspaceNestMessage {
  type: "workspace.nest";
  requestId: string;
  workspaceId: string;
  parentWorkspaceId?: string;
}

/** Replace a local workspace's shared tabs (capability `workspace.tabs.v1`):
 * its strip of tab ids and its split sets (`SplitSet[]`). With `baseRevision`
 * not current nothing is stored and only the sender gets the current row
 * (`conflict`); else a `workspace.tabs` broadcast answers it. */
export interface WorkspaceTabsSetMessage {
  type: "workspace.tabs.set";
  requestId: string;
  workspaceId: string;
  baseRevision?: number;
  strip: string[];
  sets: unknown[];
}

/** Replace the core's sidebar order (capability `workspace.order.v1`). Each
 * list that is present replaces the stored one (last write wins); absent
 * lists are untouched. Answered by a `workspace.order` broadcast. */
export interface WorkspaceOrderSetMessage {
  type: "workspace.order.set";
  requestId: string;
  hostId?: string;
  projects?: string[];
  sessions?: string[];
}

export interface WorkspaceRestoreMessage {
  type: "workspace.restore";
  requestId: string;
  workspaceId: string;
}

export type ClientMessage =
  | ContextPreviewMessage
  | ContextSendMessage
  | SessionCreateMessage
  | SessionSubscribeMessage
  | SessionResumeMessage
  | SessionListMessage
  | AttentionListMessage
  | BrowserHistoryRecordMessage
  | BrowserHistorySearchMessage
  | BrowserSuggestMessage
  | BrowserNotesListMessage
  | BrowserNotesSaveMessage
  | BrowserNotesDeleteMessage
  | BrowserNotesShareMessage
  | BrowserNotesPictureMessage
  | InstructionsGetMessage
  | ModsListMessage
  | ModsSetMessage
  | ModsReportMessage
  | ModsSnapshotMessage
  | BrowserPagesMessage
  | BrowserResultMessage
  | AgentConsentWatchMessage
  | AgentConsentAnswerMessage
  | AgentConsentRevokeMessage
  | MemoryListMessage
  | MemoryGetMessage
  | CrewGetMessage
  | ProjectOverviewGetMessage
  | CrewActMessage
  | SuggestionsGetMessage
  | SuggestionActMessage
  | InboundGetMessage
  | InboundActMessage
  | BotsListMessage
  | BotsSaveMessage
  | BotsSecretSetMessage
  | BotsHomeImportMessage
  | BotsStartMessage
  | BotsStopMessage
  | BotsDeleteMessage
  | InstructionsSetMessage
  | MemorySetMessage
  | MemoryDeleteMessage
  | MemoryEnableMessage
  | BrowserHistoryRemoveMessage
  | BrowserHistoryClearMessage
  | AttentionUpdateMessage
  | CommandsListMessage
  | TerminalOpenMessage
  | TerminalListMessage
  | TerminalReleaseMessage
  | TerminalCloseMessage
  | SurfaceOpenMessage
  | SurfaceListMessage
  | SurfaceCloseMessage
  | ViewerPresentationGetMessage
  | ViewerPresentationSetMessage
  | SurfaceImportMessage
  | AgentTerminalOpenMessage
  | AgentTerminalReleaseMessage
  | TerminalCreateMessage
  | TerminalInputMessage
  | TerminalResizeMessage
  | TerminalKillMessage
  | AgentManifestListMessage
  | AgentModelsListMessage
  | AgentProviderConfigureMessage
  | AgentUiGetMessage
  | AgentUiFindMessage
  | AgentUiDraftMessage
  | AgentUiOlderMessage
  | AgentUiOptionMessage
  | AgentUiPromptMessage
  | AgentUiAnswerMessage
  | AgentUiCancelMessage
  | AgentLifecycleGetMessage
  | AgentControlAcquireMessage
  | AgentControlReleaseMessage
  | DevicePairStartMessage
  | DevicePairCancelMessage
  | DeviceListMessage
  | PhoneAccessGetMessage
  | MachineHostsMessage
  | MachineProbeMessage
  | MachineInstallMessage
  | DeviceRevokeMessage
  | SettingsGetMessage
  | SettingsUpdateMessage
  | HostsListMessage
  | HostsUpsertMessage
  | HostsDeleteMessage
  | SessionDeleteMessage
  | SessionLayoutGetMessage
  | SessionLayoutSetMessage
  | SessionRenameMessage
  | FsBrowseMessage
  | UsageGetMessage
  | UsageRedeemResetMessage
  | FsTreeMessage
  | WorkspaceRunAskMessage
  | WorkspaceRunMessage
  | WorkspaceRunCancelMessage
  | FsSearchMessage
  | FsExtractMessage
  | FsMutateMessage
  | FsReadMessage
  | FsContentReadMessage
  | FsPreviewMessage
  | FsLinksMessage
  | FsWriteMessage
  | FsBufferListMessage
  | FsBufferGetMessage
  | FsBufferSetMessage
  | FsBufferCloseMessage
  | GitStatusMessage
  | GitRefsMessage
  | GitDiffMessage
  | GitStageMessage
  | GitUnstageMessage
  | GitDiscardPreviewMessage
  | GitDiscardMessage
  | GitCommitPreviewMessage
  | GitCommitMessage
  | ReviewListMessage
  | ReviewCreateMessage
  | ReviewUpdateMessage
  | ReviewResolveMessage
  | ReviewDeleteMessage
  | ReviewBatchPreviewMessage
  | ReviewBatchSendMessage
  | WorktreeListMessage
  | WorktreeCreateMessage
  | WorktreeRemoveMessage
  | WorktreeJobStartMessage
  | WorktreeBranchDeleteMessage
  | WorkspacePinMessage
  | WorkspaceVisibilityMessage
  | WorkspaceNestMessage
  | WorkspaceOrderSetMessage
  | WorkspaceTabsSetMessage
  | WorktreeJobCancelMessage
  | WorktreeJobRetryMessage
  | WorktreeJobDismissMessage
  | StorageScanMessage
  | StorageCancelMessage
  | StorageCleanMessage
  | ProjectListMessage
  | ProjectCreateMessage
  | ProjectCommandsMessage
  | ProjectSetupMessage
  | ProjectRenameMessage
  | ProjectRemoveMessage
  | ProjectFocusMessage
  | WorkspaceSnapshotMessage
  | WorkspaceFocusMessage
  | WorkspaceRenameMessage
  | WorkspaceRestoreMessage;

// ---------------------------------------------------------------------------
// Server -> Client
// ---------------------------------------------------------------------------

export interface SessionCreatedMessage {
  type: "session.created";
  sessionId: string;
}

/** Reply to the client `commands.list` — the slash commands / skills each CLI
 * knows about in this session's cwd. Either list may be empty (probe failed,
 * CLI not installed, …); the client just shows fewer suggestions. Note:
 * "commands.list" appears in both directions; here it is the server response
 * form. */
export interface CommandsListResponseMessage {
  type: "commands.list";
  sessionId: string;
  claude: CommandEntry[];
  codex: CommandEntry[];
  /** Read from the running CLI, so built-ins only until it is up. Absent from older cores. */
  pi?: CommandEntry[];
  omp?: CommandEntry[];
}

export interface AgentManifestListResponseMessage {
  type: "agent.manifest.list";
  requestId: string;
  /** Authenticated origin host; local replies use `local`. */
  hostId?: string;
  manifests: AgentManifestSummary[];
  revision?: number;
}

export interface AgentModelsListResponseMessage {
  type: "agent.models.list";
  requestId: string;
  harnesses: HarnessModels[];
}

export interface AgentLifecycleMessage {
  type: "agent.lifecycle";
  requestId: string;
  status: AgentLifecycleStatus;
}

export interface AgentLifecycleChangedMessage {
  type: "agent.lifecycle.changed";
  hostId: string;
  status: AgentLifecycleStatus;
}

export interface AgentControlMessage {
  type: "agent.control";
  requestId: string;
  sessionId: string;
  agentId: string;
  channel: AgentControlChannel;
  lease?: AgentControlLease;
  status?: AgentLifecycleStatus;
}

export interface TerminalCreatedMessage {
  type: "terminal.created";
  terminalId: string;
}

export interface TerminalDataMessage {
  type: "terminal.data";
  terminalId: string;
  data: string;
  /** The one persistent shell view this frame is for, when it is for one. */
  viewId?: string;
}

export interface TerminalExitMessage {
  type: "terminal.exit";
  terminalId: string;
  code: number;
  viewId?: string;
}

/** Reply to a correlated `terminal.kill`: the stop is confirmed. */
export interface TerminalKillResultMessage {
  type: "terminal.kill.result";
  requestId: string;
  terminalId: string;
  outcome: "stopped" | "alreadyExited";
}

export interface StatusUpdateMessage {
  type: "status.update";
  cwd: string;
  branch: string;
  contextTokens?: number;
  costUsd?: number;
}

export interface ErrorMessage {
  type: "error";
  message: string;
  requestId?: string;
  code?: string;
  retryable?: boolean;
}

/** Server response to a client `session.list` request — carries the full
 * list of sessions known to the server. Note: "session.list" appears in
 * both directions; here it is the server response form. */
export interface SessionListResponseMessage {
  type: "session.list";
  sessions: SessionSummary[];
  /** Only for a hub that asked (`withUnlisted`): ids of sessions not listed because nothing
   * has run in them yet, for routing only. */
  unlistedSessionIds?: string[];
  /** Only on a hub's broadcast: the host whose own fresh list it carries. Other hosts' rows in it
   * may be from before a disconnect, so only this host's are current. */
  refreshedHostId?: string;
}

/** Pushed by the server whenever a session's metadata changes (e.g. status
 * transitions idle→running). Also sent after session.created. */
export interface SessionUpdatedMessage {
  type: "session.updated";
  session: SessionSummary;
}

/** One durable attention event (`server/attention.rs`). `kind`: `question`
 * (Needs You until answered), `failed` (Needs You until the next turn),
 * `finished` / `exited` (Recent updates), `bot` (Needs You while anything waits for the person at a bot;
 * `summary` says what, and it is never stored). `certainty`: `verified`,
 * `heuristic` (title/output guess) or `unconfirmed` (evidence predates a
 * restart). Read is not resolved. */
export interface AttentionEvent {
  id: string;
  sessionId: string;
  workspaceId?: string;
  projectId?: string;
  agentId: string;
  kind: "question" | "failed" | "finished" | "exited" | (string & {});
  requiresAction: boolean;
  certainty: "verified" | "heuristic" | "unconfirmed" | (string & {});
  summary: string;
  occurredAt: number;
  /** Unread turns folded into this row. */
  count: number;
  read: boolean;
  /** Files the agent's last recorded turn changed (finished events only). */
  changedPathCount?: number;
  changedPaths?: string[];
}

/** One remembered page of the built-in browser. */
export interface BrowserHistoryEntry {
  url: string;
  title: string;
}

/** A note the person wrote on one element of a browser page in Design mode (capability `browser.notes.v1`).
 * `comment`, `intent` and `strokes` are the person's; `url`, `title`, `origin` and `element` came from the page
 * and are untrusted. An agent sees a note only once the person sent or shared it. */
export interface BrowserNote {
  id: string;
  workspaceId: string;
  /** The page's id, as agents know it. */
  pageId: string;
  /** The page's address when picked, redacted. */
  url: string;
  title: string;
  origin: string;
  element: BrowserNoteElement;
  comment: string;
  intent: "fix" | "change" | "question";
  strokes: BrowserNoteStroke[];
  /** Likely source files, from a workspace search: a guess. */
  hints: BrowserNoteHint[];
  hasPicture: boolean;
  hasDrawing: boolean;
  /** Readable by `perch browser notes` in this workspace. */
  shared: boolean;
  /** Sent to an agent through Context Bridge. */
  sent: boolean;
  createdAt: number;
  updatedAt: number;
}

/** The element a note points at, as the core checked it. */
export interface BrowserNoteElement {
  tag: string;
  role: string;
  name: string;
  selector: string;
  text: string;
  html: string;
  styles: Record<string, string>;
  attributes: Record<string, string>;
  /** `[x, y, width, height]` in the page's CSS pixels. */
  box: [number, number, number, number];
  /** A password, card or one-time-code field: no name, text or HTML is kept. */
  secret: boolean;
}

/** One stroke on a note's picture: `pen` through `points`, `arrow` or `box` from the first point to the second;
 * points are `[x, y]` between 0 and 1 of the picture's size. */
export interface BrowserNoteStroke {
  tool: "pen" | "arrow" | "box";
  points: [number, number][];
}

/** A likely source file of a note's element: a guess, never used to edit. */
export interface BrowserNoteHint {
  path: string;
  line: number;
}

/** Reply to `browser.suggest`: the engine's completions, best first. */
export interface BrowserSuggestResultMessage {
  type: "browser.suggest.result";
  requestId: string;
  suggestions: string[];
}

/** Reply to `browser.notes.list`, `.save`, `.delete` and `.share`: the notes of the page asked about (`pageId`),
 * or of the whole workspace, oldest first. `saved` names the note a save made or changed. */
export interface BrowserNotesResultMessage {
  type: "browser.notes.result";
  requestId: string;
  workspaceId: string;
  pageId?: string;
  notes: BrowserNote[];
  saved?: string;
}

/** Reply to `browser.notes.picture`: the note's picture and drawing as base64 PNG, when it has them. */
export interface BrowserNotesPictureResultMessage {
  type: "browser.notes.picture.result";
  requestId: string;
  noteId: string;
  picture?: string;
  drawing?: string;
}

/** A mod: a folder with a `main.js` that Perch's own page runs with the person's full access. */
export interface ModInfo {
  id: string;
  name: string;
  description: string;
  /** Where it shows: docked as a pane, over the app, nowhere (it only runs), or only where a layout
   * block or Perch itself puts it (`layout`: stock screens and their clones; never run hidden). */
  place: "dock" | "overlay" | "none" | "layout";
  enabled: boolean;
  /** Changes whenever the mod's files do, so an open mod reloads when it is edited. */
  revision: string;
  /** Why the folder cannot be loaded, if it cannot. */
  error: string | null;
  /** Font files in the mod's `fonts/` folder; the page loads each as the file name without its extension. */
  fonts?: string[];
  /** `esm` for a package (ES modules, CSS and assets loaded from `mods/package`); absent for a single-file mod. */
  format?: "esm";
  /** The host API range a package was written for (`mod.json` `api`), as written. */
  api?: string;
  /** A package's entry module (default `main.js`). */
  entry?: string;
  /** Every file of a package's current `revision`, sorted: the only paths `mods/package` serves. */
  files?: string[];
  /** Where this copy came from (`clone` for `perch mod clone`, `stock` for a shipped `stock:<id>` screen), as recorded in `mod.json`. */
  origin?: string;
  /** The package's own version (`mod.json` `version`), as written. */
  version?: string;
  /** The mod a clone was copied from, and that mod's revision at the time. */
  clonedFrom?: ModClonedFrom;
  /** Who published the package (`mod.json` `publisher`), as written. */
  publisher?: string;
  /** Where `perch mod install` took it from, and the digest of what it copied. */
  installedFrom?: ModInstalledFrom;
}

export interface ModInstalledFrom {
  /** `folder` or `git` (a registry would be another kind). */
  kind: string;
  /** The folder or the public git URL as given. */
  location: string;
  /** The git commit installed. */
  commit?: string;
  /** `sha256:<hex>` of the files as installed (sorted paths, each path and its bytes length-prefixed). */
  digest: string;
}

export interface ModClonedFrom {
  id: string;
  revision: string;
  /** The source's `mod.json` `version`, when it had one (a stock screen always does). */
  version?: string;
}

/** `{px}` (fixed) or `{weight}` (a share of what fixed siblings leave; default 1). */
export interface LayoutSize {
  px?: number;
  weight?: number;
  /** Along the parent's direction, px. */
  min?: number;
  max?: number;
}

/** A window layout, as in herdr's desktop app: a tree of rows, columns and blocks. A block's
 * `content` is `sidebar`, `tabs`, `canvas`, `files`, `git`, `status`, `mod:<id>` or `terminal:<session id>`. */
export type LayoutNode =
  | (LayoutLook & LayoutChrome & { type: "row" | "column"; size?: LayoutSize | null; hidden?: boolean; gap?: number; padding?: number; divider?: { width: number; color?: string }; resizable?: boolean; children: LayoutNode[] })
  | (LayoutLook & LayoutChrome & { type: "block"; size?: LayoutSize | null; hidden?: boolean; padding?: number; content: string; props?: Record<string, unknown> })
  | (LayoutLook & LayoutChrome & { type: "stack"; size?: LayoutSize | null; hidden?: boolean; padding?: number; active?: string; header?: string; children: LayoutNode[] });

/** What any node may carry besides its look. `id` names it for the `layout.toggle` and `layout.stack`
 * commands and, in a stack, `title` is its tab. `windowDrag` makes dragging it move the desktop
 * window; on the root, `titlebar: "none"` hides the system title bar and `preview` names the picture
 * (`.svg`/`.png` beside the layout file) Settings shows. */
export interface LayoutChrome {
  id?: string;
  title?: string;
  windowDrag?: boolean;
  titlebar?: "none";
  /** Root only: where macOS draws the window buttons, px from the window's top-left. */
  trafficLights?: [number, number];
  preview?: string;
}

/** A node's look; the nearest one up the tree wins (the root's restyles the whole app). `theme` is a
 * name from the app's themes, `colors` overrides palette tokens (`accent`, `panelBg`, `surface0`,
 * `surface1`, `surfaceDim`, `overlay0`, `overlay1`, `text`, `subtext0`, `mauve`, `green`, `yellow`,
 * `red`, `blue`, `teal`, `peach`, and the window `backdrop`) with `#rrggbb`, `font` is a CSS
 * font-family, `radius` rounds cards and `border` outlines them (px). */
export interface LayoutLook {
  /** A theme name, or one for each system appearance. */
  theme?: string | { light: string; dark: string };
  colors?: Record<string, string>;
  font?: string;
  radius?: number;
  border?: number;
  /** A CSS color or gradient behind the node (no `url()`). */
  background?: string;
  /** `sm`, `md` or `lg`: a shadow under the cards. */
  shadow?: "sm" | "md" | "lg";
  /** Space around every terminal under this node, px. */
  terminalPadding?: number;
  /** 0.1 to 1: below 1 a terminal fades into what is behind it. */
  terminalOpacity?: number;
  /** Pane frames in the canvas: corner radius, outline width (px) and the focused pane's outline color. */
  paneRadius?: number;
  paneBorder?: number;
  paneFocus?: string;
  /** Space between the canvas's panes (px, at most 48), and whether a tab's only pane is framed too. */
  paneGap?: number;
  paneLone?: boolean;
  /** A pane's background, and its header: `top`|`bottom`, `always`|`hover` (over the terminal), height 16 to 64 px. */
  paneBackground?: string;
  paneHeaderAt?: "top" | "bottom";
  paneHeaderReveal?: "always" | "hover";
  paneHeaderHeight?: number;
  /** `false` takes away the grip that drags a pane to another place in a split (default true). */
  movable?: boolean;
  /** Takes the node out of the flow and draws it over the window at this place and size (px). */
  float?: {
    x: number; y: number; width: number; height: number;
    /** Docks to a window edge 12 px in, along it at `align`, instead of sitting at `x`, `y`. */
    edge?: "top" | "right" | "bottom" | "left"; align?: "start" | "center" | "end";
    /** A drawer: on a left or right edge only this many px show until it is hovered. */
    peek?: number;
  };
}

/** A file in `themes/`: Perch's shape (`colors`, from a `base` theme) or herdr's terminal one
 * (`background`, `foreground`, `ansi`), from which the page derives the palette. */
export interface ThemeFile {
  name?: string;
  base?: string;
  colors?: Record<string, string>;
  background?: string;
  foreground?: string;
  selection?: string;
  cursor?: string;
  ansi?: string[];
}
export interface ThemeInfo {
  id: string;
  name: string;
  theme: ThemeFile | null;
  error: string | null;
}

export interface LayoutInfo {
  id: string;
  name: string;
  root: LayoutNode | null;
  /** The root's `preview` picture as a data URI. */
  preview?: string;
  /** Why the file cannot be used, if it cannot. */
  error: string | null;
  /** What this layout is a copy of (`perch mod clone`): a stock layout (`stock:main`) and its version, or another
   * layout's id. Absent on a file nobody copied, and from older cores. */
  clonedFrom?: { id: string; version?: string };
}

/** Broadcast when the mods folder or a mod's state changed; clients ask again with `mods.list`. */
export interface ModsChangedMessage {
  type: "mods.changed";
}

/** Broadcast when `perch mod dom` wants to see what a mod (or `app`, the whole page) drew; the
 * page answers with `mods.snapshot` (capability `mods.snapshot.v1`). */
export interface ModsSnapshotRequestMessage {
  type: "mods.snapshot.request";
  requestId: string;
  /** A mod's id, or `app` for the whole page. */
  modId: string;
  /** `perch mod do`: run this app command with `args` instead (`list` answers with the commands as
   * JSON in `text`). */
  command?: string;
  args?: unknown;
  /** The one connection this request is for (capability `mods.report.v2`); the core sends it only there. */
  viewer?: string;
  /** One copy of the mod; a page that does not show it stays silent. */
  instance?: string;
}

/** The page's answer to `mods.snapshot.request` (capability `mods.snapshot.v1`). `instance` repeats
 * the request's, when it named one; the core takes answers only from connections the request was for. */
export interface ModsSnapshotMessage {
  type: "mods.snapshot";
  requestId: string;
  html?: string;
  text?: string;
  error?: string | null;
  instance?: string;
}

/** One browser page a window holds (`browser.pages`, capability `browser.agent.v1`). Only pages with an address are
 * reported; whether one has a live view is the window's to say when a command comes (`page_not_shown`). */
export interface BrowserPageReport {
  /** The window's key for the page: a browser tab's id or `drawer\n<id>`. Agents never see it; the core derives the
   * page id they use from it. */
  key: string;
  workspaceId: string;
  url?: string;
  title?: string;
  onScreen?: boolean;
  /** When the page last came on screen in this window, in milliseconds since the epoch. */
  focusedAt?: number;
  /** The engine that runs the page script (`webkit`); absent where none can. */
  engine?: string;
  /** The page has a live view, on screen or not: it can be read and acted on. An older window never says so. */
  live?: boolean;
  /** The key of the page that opened this one as a popup, when it was one. */
  opener?: string;
}

/** The window's browser pages, whole on every change (capability `browser.agent.v1`: sent only to a core that
 * advertises it). Sending it also subscribes the connection to `browser.activity`. */
export interface BrowserPagesMessage {
  type: "browser.pages";
  pages?: BrowserPageReport[];
  /** What the window does beyond reading: `browser.capture.v1` (it records its pages' console and requests and makes
   * PDFs) and `browser.act.v1` (it carries out agents' actions with their safeguards). An older window says none and
   * is sent no `console`, `network`, `pdf` or action. `browser.background.v1`: it keeps the pages agents open live out
   * of sight, gives a fresh one a store of its own, and is asked before one is closed. */
  capabilities?: string[];
}

/** The window's answer to `browser.command`: the page script's answer (`value`) or a refusal code (`error`). */
export interface BrowserResultMessage {
  type: "browser.result";
  requestId: string;
  ok?: boolean;
  value?: unknown;
  error?: string | null;
}

/** One agent command for one page, sent only to the connection that reported it (capability `browser.agent.v1`).
 * The window runs `script` in the page's isolated content world `perch-agent` and answers `browser.result`; it never
 * makes a view for it (`page_not_shown`). A window that runs only the page script it ships
 * (`browser.own-scripts.v1`) is sent the script's JSON call as `args.call` and no `script`. */
export interface BrowserCommandMessage {
  type: "browser.command";
  requestId: string;
  pageId: string;
  /** The window's own key for the page, as its `browser.pages` named it. */
  key: string;
  verb: string;
  args: unknown;
  script?: string;
  /** The agent's session it is for: a window that saw that session stopped runs nothing of it (`stopped`). */
  sessionId?: string;
}

/** The core took a Stop of `sessionId`'s runs (every run's, without one), told to each window that acts behind every
 * `browser.command` it sent that window before: a window that holds the session's commands since its own Stop lets
 * later ones run, which the core sent only once the person allowed the run again. */
export interface BrowserStoppedMessage {
  type: "browser.stopped";
  sessionId?: string;
}

/** What an agent did in a page, for windows that sent `browser.pages`. */
export interface BrowserActivityMessage {
  type: "browser.activity";
  pageId: string;
  sessionId: string;
  agent: string;
  verb: string;
  summary: string;
  at: number;
}

/** What a consent card asks about (`agent.consent.v1`): `local_pages` (every loopback page of the workspace),
 * `origin` (one site), `pictures` (one site's pictures and PDFs, which Perch cannot fully check), or
 * `upload` (one file to one site, asked every time). */
export interface ConsentTarget {
  kind: string;
  origin?: string;
  file?: string;
}

/** One grant a run holds until it ends or the person presses Stop. */
export interface ConsentGrant {
  sessionId: string;
  agent: string;
  workspaceId: string;
  target: ConsentTarget;
  since: number;
}

/** A Project, as a consent card and Settings name it. */
export interface ConsentProject {
  id: string;
  name: string;
}

/** This connection shows consent cards and agent bars: it is sent the waiting cards and the grants, then every change.
 * A phone is not (capability `agent.consent.v1`). */
export interface AgentConsentWatchMessage {
  type: "agent.consent.watch";
  /** `agent.consent.project.v1`: it offers a local page's card's third answer (`allow_project`) and keeps it. A viewer
   * without it is told of no Project. */
  capabilities?: string[];
}

/** The person answered a card: `allow`, `not_now` or, where the card names a `project`, `allow_project` (local pages
 * for every run of that Project until this viewer goes, Stop or Settings ends it). The first answer from any window
 * wins. */
export interface AgentConsentAnswerMessage {
  type: "agent.consent.answer";
  requestId: string;
  answer: string;
}

/** Stop on an agent bar: the session's grants (every session's, without one) end at once, and so does its Project's
 * answer. With `projectId` (Settings) only that Project's answer ends, with what it gave. */
export interface AgentConsentRevokeMessage {
  type: "agent.consent.revoke";
  sessionId?: string | null;
  projectId?: string;
}

/** A card waits on the person: the host draws it (never a page or a stock screen) and it never takes focus. */
export interface AgentConsentRequestMessage {
  type: "agent.consent.request";
  requestId: string;
  sessionId: string;
  agent: string;
  workspaceId: string;
  target: ConsentTarget;
  /** `observe`, `act`, `upload` or `pictures`. */
  class: string;
  title: string;
  detail: string;
  allowLabel: string;
  /** When the card stops waiting (`not_answered`), in milliseconds since the epoch. */
  expiresAt: number;
  /** The card may be answered `allow_project`, for this Project: a local page's card, told only to a viewer with
   * `agent.consent.project.v1`. */
  project?: ConsentProject;
}

/** A card ended: `allowed`, `not_now`, `not_answered` or `stopped`. */
export interface AgentConsentClosedMessage {
  type: "agent.consent.closed";
  requestId: string;
  outcome: string;
}

/** Every grant held now, whole on every change. */
export interface AgentConsentGrantsMessage {
  type: "agent.consent.grants";
  grants?: ConsentGrant[];
  /** The Projects whose runs may use local pages without a card, for a viewer with `agent.consent.project.v1`. */
  projects?: ConsentProject[];
}

/** An agent opened a page (`perch browser open`): the window makes the page with `key` at `url`, in a data store of
 * its own, when the shared tabs add it. For windows that sent `browser.pages` with `browser.act.v1` (and again to one that
 * first sends it later). */
export interface BrowserAgentOpenMessage {
  type: "browser.agent.open";
  key: string;
  workspaceId: string;
  sessionId: string;
  url: string;
  /** The window answers `browser.result` under it: ok when it makes the page, else why not. Absent for a window
   * told later. */
  requestId?: string;
}

/** Broadcast when an agent's `perch open` asks the window to show a file of its Workspace (`path`, at
 * `line` when given) or, with `diff`, its changes (narrowed to `path`). Capability `open.v1`. A
 * client that does not know the message ignores it. */
export interface OpenRequestMessage {
  type: "open.request";
  workspaceId: string;
  sessionId: string;
  /** Relative to the Workspace's folder. */
  path?: string;
  line?: number;
  diff?: boolean;
}

/** Broadcast when `perch mod open` asks this screen to show a mod. */
export interface ModsOpenMessage {
  type: "mods.open";
  modId: string;
}

/** Reply to `mods.list` and `mods.set`: every mod, the setting, whether mods are off, and the mods
 * folder. `error` explains a refusal. */
export interface ModsStateMessage {
  type: "mods.state";
  requestId: string;
  mods: ModInfo[];
  /** The layouts in `layouts/`, and the one chosen (absent: stock Perch). */
  layouts?: LayoutInfo[];
  layout?: string;
  /** Stock screens the person replaced with one of their packages: `stock:<name>` → mod id. Empty while mods are off. */
  uses?: Record<string, string>;
  /** The theme files in `themes/`, offered to layouts and Settings by file name. */
  themes?: ThemeInfo[];
  policy: ModsPolicy;
  safeMode: boolean;
  folder: string;
  /** The core computer's home folder (empty when unknown). */
  home?: string;
  /** `keys.json` and `programs.json` beside `mods/` (checked), and why one was refused. */
  keys?: Record<string, Record<string, unknown>>;
  keysError?: string;
  programs?: { programs?: Record<string, Record<string, unknown>>; shells?: string[]; interpreters?: string[] };
  programsError?: string;
  error?: string;
}

/** Reply to `memory.list`, `memory.set` and `memory.delete`: the Project's memory index, by name,
 * after the request. `name` repeats the file a set or delete was about; `conflict` is true when
 * it was refused because the file is not at the base revision (read it again); `error` explains
 * any refusal. */
export interface MemoryStateMessage {
  type: "memory.state";
  requestId: string;
  projectId: string;
  files: MemoryEntry[];
  maxFiles: number;
  maxChars: number;
  name?: string;
  conflict?: boolean;
  /** True when the Project's agents are not to use its memory; absent means on. */
  off?: boolean;
  error?: string;
}

/** Reply to `memory.get`: the file, or `error` (no such file, or the Project is not here). */
export interface MemoryFileMessage {
  type: "memory.file";
  requestId: string;
  projectId: string;
  name: string;
  file?: MemoryFile;
  error?: string;
}

/** Reply to `instructions.get` and `instructions.set`: what is stored for the scope.
 * `revision` is 0 until something was saved; `error` explains a refused request. */
export interface InstructionsStateMessage {
  type: "instructions.state";
  requestId: string;
  scope: string;
  id: string;
  text: string;
  folders: string[];
  revision: number;
  maxChars: number;
  error?: string;
}

/** Reply to `browser.history.search`, best match first. */
export interface BrowserHistoryResultMessage {
  type: "browser.history.result";
  requestId: string;
  entries: BrowserHistoryEntry[];
}

/** Every unresolved, undismissed attention event of the last week, newest
 * first (at most 100). Broadcast on change and in reply to `attention.list`. */
export interface AttentionSnapshotMessage {
  type: "attention.snapshot";
  events: AttentionEvent[];
}

/** Broadcast to every connection (mirrors HostsUpdatedMessage's fan-out) when
 * a session is permanently deleted, since the row backing a normal
 * `session.updated` no longer exists to look up. Client state removes the
 * session from its local list on receipt regardless of which tab/connection
 * issued the `session.delete`. */
export interface SessionDeletedMessage {
  type: "session.deleted";
  sessionId: string;
}

/** Sent once per connection after the WS handshake so the client knows
 * where it is connected and can display the correct environment badge.
 * Also carries the server-discovered model lists — clients must populate
 * their model dropdowns from these rather than any hardcoded catalogue. */
/** The user's real terminal appearance, read from their iTerm2 default
 * profile (see `iterm_profile.rs`). CLI-mode panes render with this so the
 * agent CLIs look exactly as they do in the user's own terminal, instead of
 * being restyled by perch's UI theme. Every field is optional: whatever is
 * absent falls through to xterm.js's stock default — never to a perch token. */
export interface TerminalProfile {
  /** CSS font family, e.g. `MesloLGS NF`. */
  fontFamily?: string;
  fontSize?: number;
  /** xterm `ITheme` keys (`background`, `red`, `brightBlue`, …) to `#rrggbb`. */
  theme?: Record<string, string>;
  /** Appearance-specific palettes, when the source terminal defines them
   * (iTerm2's `… (Light)`/`… (Dark)` key variants, Ghostty's light/dark theme
   * pair). Absent when the terminal has a single palette — the common case,
   * which is why `theme` stays the unconditional fallback. Clients pick by
   * `prefers-color-scheme` and fall back to `theme`. */
  themeLight?: Record<string, string>;
  themeDark?: Record<string, string>;
  /** Cursor shape, in xterm.js's own vocabulary. Absent → xterm's default
   * (`block`); perch never picks a shape of its own, same rule as the palette. */
  cursorStyle?: "block" | "underline" | "bar";
  /** Whether the cursor blinks. Absent → xterm's default (`false`). */
  cursorBlink?: boolean;
}

export interface ServerInfoMessage {
  type: "server.info";
  hostname: string;
  isSsh: boolean;
  platform: string;
  /** Absent when the server couldn't read one. */
  terminalProfile?: TerminalProfile;
  /** Additive protocol capability discovery for newer clients. */
  protocolVersion?: number;
  capabilities?: string[];
  snapshotEpoch?: string;
  snapshotRevision?: number;
}

// Stage D — settings & hosts server messages

/** Sent in response to `settings.get` and `settings.update`. */
export interface SettingsCurrentMessage {
  type: "settings.current";
  settings: SettingsData;
}

/** Sent in response to `hosts.list`. */
export interface HostsListResponseMessage {
  type: "hosts.list";
  hosts: SshHostEntry[];
}

/** Sent after `hosts.upsert` or `hosts.delete` — contains the full updated list. */
export interface HostsUpdatedMessage {
  type: "hosts.updated";
  hosts: SshHostEntry[];
}

/** Reply to `session.layout.get`. `layout` is absent when the session has
 * never had a layout saved — the client falls back to its default
 * single-Chat-panel layout in that case. */
export interface SessionLayoutMessage {
  type: "session.layout";
  sessionId: string;
  layout?: unknown;
}

/** Git branch + ahead/behind status for a project (host, cwd) pair. Pushed
 * whenever the computed value changes for a local session's cwd, and once to
 * every newly-connected client per known cwd (cached snapshot). For
 * federated hosts, `hostId` is rewritten by the hub to the federated host's
 * id before this reaches the browser. */
export interface WorkspaceGitMessage {
  type: "workspace.git";
  hostId: string;
  cwd: string;
  branch?: string;
  ahead: number;
  behind: number;
}

/**
 * How much of a recorded turn is actually reviewable. A turn's boundary is two
 * separate writes, so the newest row is often not a finished comparison.
 *
 * - `"complete"` — `beforeRef`..`afterRef` is the turn.
 * - `"running"` — the agent is still working; `afterRef` is absent on purpose,
 *   so compare `beforeRef` against the working tree.
 * - `"unavailable"` — the after side will never arrive (a failed capture, or a
 *   core restart mid-turn). There is no comparison here; say so rather than
 *   offering an older turn under this turn's name.
 */
export type AgentTurnState = "complete" | "running" | "unavailable";

/**
 * The newest recorded agent turn for a workspace — not necessarily a finished
 * one, see `state`. `beforeRef` / `afterRef` are server-recorded content
 * commits (they include uncommitted and untracked work, so they are not
 * necessarily branch HEADs); use them as a `compare` diff target and do not
 * interpret them otherwise. `beforeRef` is empty exactly when `state` is
 * `"unavailable"` and even the before side was never recorded.
 */
export interface AgentTurnSummary {
  snapshotId: string;
  sessionId: string;
  agent: string;
  beforeRef: string;
  afterRef?: string;
  changedPaths: string[];
  /** Exact total; absent when only the bounded list's lower bound is known. */
  changedPathCount?: number;
  completedAt?: number;
  /** Absent from a peer predating this field; treat that as `"complete"`. */
  state?: AgentTurnState;
}

export interface GitStatusResultMessage {
  type: "git.status.result";
  requestId: string;
  workspaceId: string;
  status: GitStatus;
  /**
   * The newest recorded turn in the workspace, restricted to the requested
   * session when supplied. **Always present**, including as `null`:
   * a client caches this between statuses, and only an explicit `null` can
   * tell it the server no longer has a turn to offer. Absent only from a peer
   * predating that guarantee, which must leave any cached summary alone.
   */
  lastAgentTurn?: AgentTurnSummary | null;
}

export interface GitRefsResultMessage {
  type: "git.refs.result";
  requestId: string;
  workspaceId: string;
  refs: GitBranchRef[];
}

export interface GitDiffResultMessage {
  type: "git.diff.result";
  requestId: string;
  workspaceId: string;
  target: GitDiffTarget;
  files: GitDiffFile[];
  hunkCount: number;
  truncated: boolean;
  /** Revision of all visible diff sources, for a batch review snapshot. */
  sourceRevision?: string;
  /** Exact server-issued revision per `<path>:<side>` source. */
  sourceRevisions?: Record<string, string>;
}

export interface GitActionResultMessage {
  type: "git.action.result";
  requestId: string;
  workspaceId: string;
  receipt: GitActionReceipt;
}

export interface GitPreviewResultMessage {
  type: "git.preview.result";
  requestId: string;
  preview: GitPreviewReceipt;
}

export interface ReviewListResultMessage {
  type: "review.list.result";
  requestId: string;
  workspaceId: string;
  comments: ReviewComment[];
}

export interface ReviewCommentResultMessage {
  type: "review.comment.result";
  requestId: string;
  workspaceId: string;
  comment: ReviewComment;
}

export interface ReviewDeleteResultMessage {
  type: "review.delete.result";
  requestId: string;
  workspaceId: string;
  commentId: string;
  deleted: boolean;
}

export interface ReviewBatchPreviewResultMessage {
  type: "review.batch.preview.result";
  requestId: string;
  packet: ReviewPacket;
}

export type ReviewDelivery = "queued" | "claimed" | "delivered" | "unconfirmed";

export interface ReviewBatchSendResultMessage {
  type: "review.batch.send.result";
  requestId: string;
  workspaceId: string;
  packetId: string;
  sendOperationId: string;
  delivery: ReviewDelivery;
  targetSessionId?: string;
  targetAgentId?: string;
}

/** Durable provider acceptance, pushed without requiring another send. */
export interface ReviewBatchDeliveryMessage {
  type: "review.batch.delivery";
  workspaceId: string;
  packetId: string;
  sendOperationId: string;
  delivery: ReviewDelivery;
  hostId?: string;
  targetSessionId?: string;
  targetAgentId?: string;
}

/** Reply to `fs.browse`. `parent` is absent when `path` is already the
 * filesystem root. `home` is always the resolved home directory for the
 * target host, so the client can offer a "home" shortcut regardless of where
 * the current listing is. */
export interface FsBrowseResultMessage {
  type: "fs.browse.result";
  requestId: string;
  hostId: string;
  path: string;
  parent?: string;
  home: string;
  entries: FsEntry[];
}

export interface FsTreeResultMessage {
  type: "fs.tree.result";
  requestId: string;
  workspaceId: string;
  path: string;
  entries: DirectoryEntry[];
  truncated: boolean;
}

export interface FsSearchResultMessage {
  type: "fs.search.result";
  requestId: string;
  workspaceId: string;
  query: string;
  entries: DirectoryEntry[];
  truncated: boolean;
}

export interface FsExtractResultMessage {
  type: "fs.extract.result";
  requestId: string;
  workspaceId: string;
  path: string;
  destination: string;
}

export interface FsMutateResultMessage {
  type: "fs.mutate.result";
  requestId: string;
  workspaceId: string;
  op: FsMutateOp;
  path: string;
  to?: string;
}

export interface FsReadResultMessage {
  type: "fs.read.result";
  requestId: string;
  workspaceId: string;
  metadata: FileMetadata;
  content: string;
  version: string;
}

/** Reply to `fs.content.read`: `size` is the whole file's; `data` is base64. */
export interface FsContentChunkMessage {
  type: "fs.content.chunk";
  requestId: string;
  workspaceId: string;
  path: string;
  offset: number;
  size: number;
  version: string;
  mediaType?: string;
  data: string;
  eof: boolean;
}

/** A chat link target that names an existing file in the workspace. */
export interface FsLink {
  /** The target exactly as the message wrote it. */
  href: string;
  /** The file's workspace-relative path. */
  path: string;
  line?: number;
  column?: number;
}

/** Reply to `fs.links`: only the targets that resolved to an existing file in the workspace. */
export interface FsLinksResultMessage {
  type: "fs.links.result";
  requestId: string;
  workspaceId: string;
  links: FsLink[];
}

export interface FsPreviewResultMessage {
  type: "fs.preview.result";
  requestId: string;
  workspaceId: string;
  metadata: FileMetadata;
  version?: string;
  kind: PreviewKind;
  content?: string;
  mediaType?: string;
  requiresSandbox: boolean;
  truncated: boolean;
  message?: string;
}

export interface FsWriteResultMessage {
  type: "fs.write.result";
  requestId: string;
  workspaceId: string;
  metadata: FileMetadata;
  bytesWritten: number;
  version: string;
  bufferRevision?: number;
}

export interface FsBufferListResultMessage {
  type: "fs.buffer.list.result";
  requestId: string;
  workspaceId: string;
  buffers: FileBufferSummary[];
  truncated: boolean;
}

export interface FsBufferResultMessage {
  type: "fs.buffer.result";
  requestId: string;
  workspaceId: string;
  buffer: FileBuffer;
}

export interface FsBufferCloseResultMessage {
  type: "fs.buffer.close.result";
  requestId: string;
  workspaceId: string;
  path: string;
  removed: boolean;
}

export interface FsChangedMessage {
  type: "fs.changed";
  workspaceId: string;
  path: string;
  version?: string;
  kind: string;
  metadata?: FileMetadata;
  bufferRevision?: number;
  conflict?: boolean;
}

/** Structured filesystem failure. Conflicts include the current version and
 * metadata so the editor can compare/reload before an explicit overwrite. */
export interface FsErrorMessage {
  type: "fs.error";
  requestId: string;
  workspaceId: string;
  code: string;
  message: string;
  path?: string;
  metadata?: FileMetadata;
  expectedVersion?: string;
  actualVersion?: string;
  current?: FileMetadata;
  expectedBufferRevision?: number;
  actualBufferRevision?: number;
  currentBuffer?: FileBuffer;
}

/** Reply to `worktree.list`. `repoPath` echoes the request so the client can
 * key its cache by `${hostId}:${repoPath}`. `defaultRoot` is
 * `~/.perch/worktrees/<repo-name>` on the *target* host, letting the create
 * form prefill a sensible custom-path default. */
export interface WorktreeListResultMessage {
  type: "worktree.list.result";
  requestId: string;
  hostId: string;
  repoPath: string;
  defaultRoot: string;
  worktrees: WorktreeEntry[];
  /** The repo's base ref (`origin/main`) when `origin/HEAD` is set. */
  baseRef?: string;
  /** Local and remote branch names for the start-from picker. */
  refs?: string[];
}

/** Success reply to `worktree.create` / `worktree.remove`. `path` is the
 * created checkout (create) or the removed checkout (remove). */
export interface WorktreeDoneMessage {
  type: "worktree.done";
  requestId: string;
  hostId: string;
  action: "create" | "remove" | "branchDelete";
  path: string;
  /** Durable workspace created for a linked checkout, when available. */
  workspace?: WorkspaceSummary;
  /** Remove with `deleteBranch`: the branch git would not delete. */
  preservedBranch?: WorktreePreservedBranch;
  /** A create sent with `runSetup`: what came of the setup command. */
  setup?: WorktreeSetupOutcome;
}

/** Failure reply to any `worktree.*` request. `dirty` is true only when the
 * operation was refused by the dirty-checkout guard — the client escalates
 * that into a "force remove?" confirmation rather than showing it as a hard
 * error (herdr's `force_confirmation` two-step). */
export interface WorktreeErrorMessage {
  type: "worktree.error";
  requestId: string;
  hostId: string;
  message: string;
  dirty?: boolean;
}

/** Reply to `worktree.job.start`: the job was accepted. */
export interface WorktreeJobStartedMessage {
  type: "worktree.job.started";
  requestId: string;
  job: WorktreeJob;
}

/** Every background worktree job on this host. Sent on connect and after
 * every change; the list replaces the previous one. */
export interface WorktreeJobsMessage {
  type: "worktree.jobs";
  jobs: WorktreeJob[];
  /** Set by a hub on a list relayed from that host; one list per host. */
  hostId?: string;
}

/** This computer's storage scan, whole: sent on connect once there is one, and after every change
 * (at most every 250 ms while scanning). `results` and `freedBytes` are the latest clean's. Never
 * relayed to another computer's hub. */
export interface StorageStateMessage {
  type: "storage.state";
  scanning: boolean;
  cleaning: boolean;
  progress?: StorageProgress;
  items: StorageItem[];
  notScanned: StorageNote[];
  freedBytes: number;
  results: StorageResult[];
  /** When the items were found, ms since the epoch. */
  scannedAt?: number;
  error?: string;
}

/** A local workspace's shared tabs: sent on connect for each workspace that
 * has them, broadcast after each change (the writer's copy echoes
 * `requestId`), and sent to a stale writer alone with `conflict`. */
export interface WorkspaceTabsMessage {
  type: "workspace.tabs";
  requestId?: string;
  workspaceId: string;
  revision: number;
  strip: string[];
  sets: unknown[];
  conflict?: boolean;
}

/** The core's sidebar order: project ids and session ids, first to last.
 * Sent on connect and broadcast to every viewer after each change (the
 * requester's copy echoes `requestId`). Ids may be stale or unknown. Through
 * a hub, `hostId` names the owning remote and project ids are host-qualified. */
export interface WorkspaceOrderMessage {
  type: "workspace.order";
  requestId?: string;
  hostId: string;
  projects: string[];
  sessions: string[];
}

export interface ProjectListResponseMessage {
  type: "project.list";
  requestId: string;
  hostId: string;
  snapshotEpoch: string;
  snapshotRevision: number;
  projects: ProjectSummary[];
}

export interface ProjectUpdatedMessage {
  type: "project.updated";
  requestId?: string;
  project: ProjectSummary;
  snapshotEpoch: string;
  snapshotRevision: number;
}

export interface ProjectDeletedMessage {
  type: "project.deleted";
  requestId?: string;
  projectId: string;
  hostId: string;
  snapshotEpoch: string;
  snapshotRevision: number;
}

export interface WorkspaceSnapshotResponseMessage {
  type: "workspace.snapshot";
  requestId: string;
  hostId: string;
  snapshotEpoch: string;
  snapshotRevision: number;
  projects: ProjectSummary[];
  workspaces: WorkspaceSummary[];
  activeProjectId?: string;
  activeWorkspaceId?: string;
  /** The answer to `project.create`: the project it made (or kept) and its default workspace, so the request completes
   * from this one reply whatever order the row broadcasts arrive in. Absent otherwise and from older cores. */
  createdProjectId?: string;
  createdWorkspaceId?: string;
}

export interface WorkspaceUpdatedMessage {
  type: "workspace.updated";
  requestId?: string;
  workspace: WorkspaceSummary;
  snapshotEpoch: string;
  snapshotRevision: number;
}

export interface WorkspaceFocusResponseMessage {
  type: "workspace.focus";
  requestId: string;
  hostId: string;
  snapshotEpoch: string;
  snapshotRevision: number;
  activeProjectId?: string;
  activeWorkspaceId?: string;
}

export type ServerMessage =
  | ContextPreviewResultMessage
  | WorkspaceRunAskedMessage
  | WorkspaceRunStartedMessage
  | SessionCreatedMessage
  | SessionListResponseMessage
  | SessionUpdatedMessage
  | AttentionSnapshotMessage
  | BrowserHistoryResultMessage
  | BrowserSuggestResultMessage
  | BrowserNotesResultMessage
  | BrowserNotesPictureResultMessage
  | InstructionsStateMessage
  | MemoryStateMessage
  | ModsStateMessage
  | ModsChangedMessage
  | ModsOpenMessage
  | OpenRequestMessage
  | ModsSnapshotRequestMessage
  | BrowserCommandMessage
  | BrowserStoppedMessage
  | BrowserActivityMessage
  | BrowserAgentOpenMessage
  | AgentConsentRequestMessage
  | AgentConsentClosedMessage
  | AgentConsentGrantsMessage
  | MemoryFileMessage
  | CrewStateMessage
  | ProjectOverviewMessage
  | CrewActResultMessage
  | SuggestionsStateMessage
  | SuggestionActResultMessage
  | SuggestionsChangedMessage
  | InboundStateMessage
  | InboundActResultMessage
  | InboundChangedMessage
  | BotsStateMessage
  | BotsSecretStateMessage
  | BotsChangedMessage
  | SessionDeletedMessage
  | ServerInfoMessage
  | CommandsListResponseMessage
  | AgentManifestListResponseMessage
  | AgentModelsListResponseMessage
  | AgentUiSnapshotMessage
  | AgentUiResultMessage
  | AgentUiFoundMessage
  | AgentUiDraftedMessage
  | AgentUiOlderResultMessage
  | AgentUiOptionResultMessage
  | AgentLifecycleMessage
  | AgentLifecycleChangedMessage
  | AgentControlMessage
  | TerminalOpenedMessage
  | TerminalListResultMessage
  | TerminalClosedMessage
  | SurfaceOpenedMessage
  | SurfaceListResultMessage
  | SurfaceClosedMessage
  | ViewerPresentationMessage
  | AgentTerminalOpenedMessage
  | TerminalCreatedMessage
  | TerminalDataMessage
  | TerminalKillResultMessage
  | TerminalExitMessage
  | StatusUpdateMessage
  | ErrorMessage
  | SettingsCurrentMessage
  | HostsListResponseMessage
  | HostsUpdatedMessage
  | HostInfoMessage
  | SessionLayoutMessage
  | WorkspaceGitMessage
  | DevicePairCodeMessage
  | DeviceListResultMessage
  | PhoneAccessStatusMessage
  | MachineHostsResultMessage
  | MachineResultMessage
  | GitStatusResultMessage
  | GitRefsResultMessage
  | GitDiffResultMessage
  | GitActionResultMessage
  | GitPreviewResultMessage
  | ReviewListResultMessage
  | ReviewCommentResultMessage
  | ReviewDeleteResultMessage
  | ReviewBatchPreviewResultMessage
  | ReviewBatchSendResultMessage
  | ReviewBatchDeliveryMessage
  | FsBrowseResultMessage
  | UsageResultMessage
  | UsageAlertMessage
  | DaemonHealthMessage
  | UsageRedeemResultMessage
  | FsTreeResultMessage
  | FsSearchResultMessage
  | FsExtractResultMessage
  | FsMutateResultMessage
  | FsReadResultMessage
  | FsContentChunkMessage
  | FsPreviewResultMessage
  | FsLinksResultMessage
  | FsWriteResultMessage
  | FsBufferListResultMessage
  | FsBufferResultMessage
  | FsBufferCloseResultMessage
  | FsChangedMessage
  | FsErrorMessage
  | WorktreeListResultMessage
  | WorktreeDoneMessage
  | WorktreeErrorMessage
  | WorktreeJobStartedMessage
  | WorktreeJobsMessage
  | StorageStateMessage
  | WorkspaceOrderMessage
  | WorkspaceTabsMessage
  | ProjectListResponseMessage
  | ProjectUpdatedMessage
  | ProjectDeletedMessage
  | WorkspaceSnapshotResponseMessage
  | WorkspaceUpdatedMessage
  | WorkspaceFocusResponseMessage;
