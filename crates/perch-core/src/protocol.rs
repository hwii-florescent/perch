//! Wire protocol between perch-core and its clients (web/desktop).
//!
//! Mirrors `packages/shared/src/protocol.ts` exactly — same `type` strings,
//! same field names (camelCase on the wire). Both enums are internally
//! tagged by `type` so a client/server can dispatch with a single match.
//!
//! Note: `rename_all` on an enum only affects variant-name casing, not the
//! field names inside struct variants — so each variant below repeats
//! `rename_all = "camelCase"` to get its fields onto the wire correctly.

use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::BTreeMap;

use crate::context_bridge::{ContextAgent, ContextPacket, ContextSource};
use crate::filesystem::{DirectoryEntry, FileMetadata, PreviewKind};
use crate::iterm_profile::TerminalProfile;
use crate::memory::{Entry as MemoryEntry, File as MemoryFile};
use crate::review::{ReviewComment, ReviewPacket};
use crate::source_control::{
    BranchRef, DiffFile, DiffTarget, DiscardMode, GitActionReceipt, GitStatus,
};

/// Version of the additive project/workspace wire contract.  Existing
/// clients can continue using the legacy message families; clients that
/// understand the new families gate them on `server.info.capabilities`.
pub const PROTOCOL_VERSION: u32 = 1;

// ---------------------------------------------------------------------------
// Settings & hosts value types (Stage D)
// ---------------------------------------------------------------------------

/// Settings sent to / received from the client over the wire.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SettingsData {
    pub default_cwd: Option<String>,
    /// Selected theme name (key into the client's `THEMES` table). Defaults
    /// to `"perch"`, perch's monotone look.
    #[serde(default = "default_theme")]
    pub theme: String,
    /// Play a short WebAudio-generated tone when a session finishes a turn
    /// unseen (done) or becomes blocked on an approval prompt (request).
    /// Defaults to `false` (opt-in).
    #[serde(default)]
    pub sound_enabled: bool,
    /// How toast notifications are delivered: `"off"` (none), `"app"`
    /// (in-app toast stack, the original behavior), or `"system"` (OS
    /// notifications via the Web Notifications API, falling back to `"app"`
    /// when permission is denied). Defaults to `"app"`.
    #[serde(default = "default_toast_delivery")]
    pub toast_delivery: String,
    /// One global view for every agent session: `"cli"` (terminal, the
    /// default) or `"ui"` (native chat over the same agent process).
    #[serde(default = "default_chat_mode")]
    pub chat_mode: String,
    /// Lines of scrollback each terminal pane retains. Defaults to 10000 —
    /// the value that used to be hardcoded in `xtermSetup.ts`, so an existing
    /// settings file behaves exactly as before. Clamped client-side, because
    /// xterm.js allocates eagerly and a pathological value is a browser OOM,
    /// not a server problem.
    #[serde(default = "default_terminal_scrollback")]
    pub terminal_scrollback: u32,
    /// Spawn plain terminal panes as a **login** shell (`-l`) rather than a
    /// bare interactive one. Off by default: it changes which rc files run,
    /// which can visibly change the user's prompt and PATH. Does not affect
    /// agent-attach (CLI-mode) panes, which spawn the CLI directly.
    #[serde(default)]
    pub terminal_login_shell: bool,
    /// Use shell-escaped double quotes for dropped paths. Missing means off.
    #[serde(default)]
    pub dropped_path_double_quotes: bool,
    /// Provider id a click on a workspace with no sessions starts (e.g.
    /// `"terminal"`). Empty (the default) shows the start picker instead.
    #[serde(default)]
    pub empty_workspace_agent: String,
    /// Shortcut overrides: action id → key combo, `""` = no shortcut.
    #[serde(default)]
    pub keybindings: std::collections::BTreeMap<String, String>,
    /// Ask before closing a tab that runs an agent. Defaults to `true`.
    #[serde(default = "default_true")]
    pub warn_close_agent: bool,
    /// A single-clicked file opens as a replaceable preview tab. Defaults to `true`.
    #[serde(default = "default_true")]
    pub preview_tabs: bool,
    /// Tab corner style: "square" or "round". Defaults to square.
    #[serde(default = "default_tab_shape")]
    pub tab_shape: String,
    /// Terminal text below this contrast ratio (1 to 21) is pushed toward black or white. `1` leaves
    /// program colors alone. Defaults to `1`.
    #[serde(default = "default_minimum_contrast")]
    pub minimum_contrast: f64,
    /// A terminal program may write the clipboard (OSC 52). Defaults to `true`.
    #[serde(default = "default_true")]
    pub clipboard_write: bool,
    /// A selection made in a terminal is copied at once. Defaults to `true`.
    #[serde(default = "default_true")]
    pub copy_on_select: bool,
    /// A terminal pane shows its scroll position thumb. Defaults to `true`.
    #[serde(default = "default_true")]
    pub pane_scrollbars: bool,
    /// Space between a terminal's edge and its text, in px: `[x, y]`, each 0 to 64. A layout's own
    /// `terminalPadding` wins. Defaults to `[0, 0]`.
    #[serde(default)]
    pub terminal_padding: [f64; 2],
    /// 0.1 to 1: below 1, what is behind a terminal shows through. A layout's `terminalOpacity` wins.
    /// Defaults to 1.
    #[serde(default = "default_terminal_opacity")]
    pub terminal_opacity: f64,
    /// Option acts as Alt in terminals (`"auto"` and `"on"` do; `"off"` keeps the keyboard layout's
    /// characters). Defaults to `"auto"`.
    #[serde(default = "default_option_as_alt")]
    pub option_as_alt: String,
    /// Notification sounds: a file under the folder that holds `mods/` (mp3, wav, ogg, m4a, flac;
    /// up to 2 MiB) in place of the built-in tone. Empty keeps the tone.
    #[serde(default)]
    pub sound_done: String,
    #[serde(default)]
    pub sound_blocked: String,
    /// Also listen on the LAN for paired phones (desktop app; see `phone_access.rs`).
    #[serde(default)]
    pub phone_access: bool,
    /// Relay address for phones on any network; empty = off (`relay/`).
    #[serde(default)]
    pub relay_url: String,
    /// Setup completed or skipped, not an OS permission grant.
    #[serde(default)]
    pub permissions_setup_dismissed: bool,
    /// Address-bar search engine. Missing on older peers means Google.
    #[serde(default = "crate::settings::default_browser_search_engine")]
    pub browser_search_engine: String,
    /// Address-bar search suggestions from the search engine. Missing means off.
    #[serde(default)]
    pub browser_search_suggestions: bool,
    /// Safari's Web Inspector may attach to browser pages (macOS 13.3 and later). Missing means off.
    #[serde(default)]
    pub browser_web_inspector: bool,
    /// Where web links from terminals, chat and Markdown open: "system" or "perch". Missing means perch.
    #[serde(default = "crate::settings::default_browser_links")]
    pub browser_links: String,
    /// The browser profiles the person made (capability `browser.profiles.v1`). Missing means none.
    #[serde(default)]
    pub browser_profiles: Vec<crate::settings::BrowserProfile>,
    /// Plan-usage alert threshold in percent; 0 = off. Missing on older peers means 80.
    #[serde(default = "crate::settings::default_usage_limit_alert")]
    pub usage_limit_alert: u8,
    /// Daily API-equivalent spend alert in dollars; 0 or missing = off.
    #[serde(default)]
    pub usage_daily_budget_usd: f64,
    /// A cheap model summarises a sub-session's finished turn. Missing means on.
    #[serde(default = "crate::settings::default_reporter_enabled")]
    pub reporter_enabled: bool,
    #[serde(default = "crate::settings::default_reporter_claude_model")]
    pub reporter_claude_model: String,
    #[serde(default = "crate::settings::default_reporter_codex_model")]
    pub reporter_codex_model: String,
    /// Leads may start sub-sessions with `perch spawn` without a person's click. Missing means off:
    /// `perch spawn` becomes a suggested-task card.
    #[serde(default)]
    pub leads_start_without_asking: bool,
    /// How a new or changed mod is approved; missing means `ask` (`mods.rs`).
    #[serde(default)]
    pub mods: crate::mods::Policy,
    /// Pi's reporter model (`provider/id`); missing or empty means Pi has none.
    #[serde(default)]
    pub reporter_pi_model: String,
    /// OMP's reporter model (`provider/id`); missing or empty means OMP has none.
    #[serde(default)]
    pub reporter_omp_model: String,
    /// The per-run limits (Settings > Sub-sessions); absent from an older core, which means today's
    /// defaults (4 live, 50 messages, 3 interrupts, 10 waiting cards).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub max_live_sub_sessions: Option<u32>,
    /// Legacy field, no longer emitted or enforced; a run has no total limit.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub max_sub_sessions: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub max_messages_per_run: Option<u32>,
    /// Legacy field, no longer emitted or enforced; automatic lead deliveries are unlimited.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub max_lead_wakes_per_run: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub max_interrupts_per_sub_session: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub max_waiting_suggestions: Option<u32>,
}

fn default_theme() -> String {
    "perch".to_string()
}

fn default_terminal_scrollback() -> u32 {
    10_000
}

fn default_toast_delivery() -> String {
    "app".to_string()
}

fn default_chat_mode() -> String {
    "cli".to_string()
}

fn default_option_as_alt() -> String {
    "auto".into()
}

fn default_minimum_contrast() -> f64 {
    1.0
}

fn default_terminal_opacity() -> f64 {
    1.0
}

fn default_tab_shape() -> String {
    "square".to_string()
}

fn default_true() -> bool {
    true
}

/// Patch applied via `settings.update`. Fields absent from JSON → no change.
/// `defaultCwd: null` → clear; `defaultCwd: "path"` → set.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SettingsPatch {
    /// Outer `None` = field absent (no change).
    /// `Some(None)` = field present as `null` (clear).
    /// `Some(Some(_))` = field present with a value (set).
    #[serde(default, deserialize_with = "deserialize_some")]
    pub default_cwd: Option<Option<String>>,
    /// Absent = unchanged; present = set. No "clear" case needed — a theme
    /// name is never nullable, unlike `default_cwd`.
    pub theme: Option<String>,
    /// Absent = unchanged; present = set.
    pub sound_enabled: Option<bool>,
    /// Absent = unchanged; present = set. No "clear" case needed.
    pub toast_delivery: Option<String>,
    /// Absent = unchanged; present = set. No "clear" case needed — a chat
    /// mode is never nullable, unlike `default_cwd`.
    pub chat_mode: Option<String>,
    /// Absent = unchanged; present = set. No "clear" case needed.
    pub terminal_scrollback: Option<u32>,
    /// Absent = unchanged; present = set. No "clear" case needed.
    pub terminal_login_shell: Option<bool>,
    #[serde(default)]
    pub dropped_path_double_quotes: Option<bool>,
    /// Absent = unchanged; present = set; `""` = back to the picker.
    #[serde(default)]
    pub empty_workspace_agent: Option<String>,
    /// Absent = unchanged; present = replace the whole map.
    #[serde(default)]
    pub keybindings: Option<std::collections::BTreeMap<String, String>>,
    /// Absent = unchanged; present = set.
    #[serde(default)]
    pub warn_close_agent: Option<bool>,
    #[serde(default)]
    pub preview_tabs: Option<bool>,
    #[serde(default)]
    pub tab_shape: Option<String>,
    #[serde(default)]
    pub minimum_contrast: Option<f64>,
    #[serde(default)]
    pub clipboard_write: Option<bool>,
    #[serde(default)]
    pub copy_on_select: Option<bool>,
    #[serde(default)]
    pub pane_scrollbars: Option<bool>,
    #[serde(default)]
    pub terminal_padding: Option<[f64; 2]>,
    #[serde(default)]
    pub terminal_opacity: Option<f64>,
    #[serde(default)]
    pub option_as_alt: Option<String>,
    #[serde(default)]
    pub sound_done: Option<String>,
    #[serde(default)]
    pub sound_blocked: Option<String>,
    #[serde(default)]
    pub phone_access: Option<bool>,
    #[serde(default)]
    pub relay_url: Option<String>,
    #[serde(default)]
    pub permissions_setup_dismissed: Option<bool>,
    #[serde(default)]
    pub browser_search_engine: Option<String>,
    #[serde(default)]
    pub browser_search_suggestions: Option<bool>,
    #[serde(default)]
    pub browser_web_inspector: Option<bool>,
    #[serde(default)]
    pub browser_links: Option<String>,
    /// The whole list; one with no id is new and gets one.
    #[serde(default)]
    pub browser_profiles: Option<Vec<crate::settings::BrowserProfile>>,
    #[serde(default)]
    pub usage_limit_alert: Option<u8>,
    #[serde(default)]
    pub usage_daily_budget_usd: Option<f64>,
    #[serde(default)]
    pub reporter_enabled: Option<bool>,
    #[serde(default)]
    pub reporter_claude_model: Option<String>,
    #[serde(default)]
    pub reporter_codex_model: Option<String>,
    #[serde(default)]
    pub leads_start_without_asking: Option<bool>,
    #[serde(default)]
    pub mods: Option<crate::mods::Policy>,
    #[serde(default)]
    pub reporter_pi_model: Option<String>,
    #[serde(default)]
    pub reporter_omp_model: Option<String>,
    #[serde(default)]
    pub max_live_sub_sessions: Option<u32>,
    /// Legacy field accepted for compatibility and ignored; a run has no total limit.
    #[serde(default)]
    pub max_sub_sessions: Option<u32>,
    #[serde(default)]
    pub max_messages_per_run: Option<u32>,
    /// Legacy field accepted for compatibility, with no delivery limit effect.
    #[serde(default)]
    pub max_lead_wakes_per_run: Option<u32>,
    #[serde(default)]
    pub max_interrupts_per_sub_session: Option<u32>,
    #[serde(default)]
    pub max_waiting_suggestions: Option<u32>,
}

/// Deserialize a JSON field where absent, null, and a value are all distinct.
/// Used for `SettingsPatch::default_cwd`.
fn deserialize_some<'de, T, D>(deserializer: D) -> Result<Option<T>, D::Error>
where
    T: Deserialize<'de>,
    D: serde::Deserializer<'de>,
{
    Deserialize::deserialize(deserializer).map(Some)
}

/// A single SSH host entry on the wire.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct SshHostEntry {
    pub id: String,
    pub name: String,
    pub ssh_host: String,
    #[serde(default = "default_remote_port")]
    pub remote_port: u16,
    #[serde(default = "default_enabled")]
    pub enabled: bool,
    /// `"perch"` (default) or `"direct"`.
    ///
    /// `"perch"` is classic federation: the remote runs its own perch, reached
    /// through an ssh tunnel. `"direct"` requires **only** `claude`/`codex` +
    /// `tmux` on the remote — perch drives the CLIs over ssh with each hosted
    /// turn detached (so it survives both the laptop closing and perch
    /// quitting), and the sessions live in the *local* DB tagged with this
    /// host's id. Absent on the wire ⇒ `"perch"`, so older clients and older
    /// `hosts.json` files keep their exact current behaviour.
    #[serde(default = "default_mode")]
    pub mode: String,
    /// Skip SSH tunnel; connect directly to this WS URL (e.g. `ws://127.0.0.1:7800/ws`).
    /// Used in e2e tests and LAN scenarios where an SSH tunnel is unnecessary.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub direct_url: Option<String>,
    /// Command used to auto-start the remote perch binary when it's not already
    /// running.  The literal `{port}` is replaced with the remote port.
    /// Default: the `perch-core` that Add machine installs (else `~/perch/target/debug/perch-core`), `--port {port}`.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub remote_cmd: Option<String>,
    /// Forward the SSH agent to this host (`ssh -A`); off unless set. Absent ⇒ off.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub forward_agent: bool,
}

impl Default for SshHostEntry {
    fn default() -> Self {
        SshHostEntry {
            id: String::new(),
            name: String::new(),
            ssh_host: String::new(),
            remote_port: default_remote_port(),
            enabled: default_enabled(),
            mode: default_mode(),
            direct_url: None,
            remote_cmd: None,
            forward_agent: false,
        }
    }
}

fn default_remote_port() -> u16 {
    7788
}
fn default_enabled() -> bool {
    true
}
fn default_mode() -> String {
    "perch".to_string()
}

// ---------------------------------------------------------------------------
// Shared value types
// ---------------------------------------------------------------------------

/// Running/idle indicator for a session, broadcast to all connected clients
/// whenever a turn starts or completes. Mirrors the TS `SessionStatus` union.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SessionStatus {
    Running,
    Idle,
}

/// Summary of a persisted session, used in `session.list` and
/// `session.updated` broadcasts. Mirrors the TS `SessionSummary` interface.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionSummary {
    pub id: String,
    /// First user-message snippet (up to 40 chars), or empty string if no
    /// messages yet.
    pub title: String,
    pub cwd: String,
    pub created_at: i64,
    pub status: SessionStatus,
    /// Which host this session belongs to.  `"local"` for the local perch
    /// instance; a host `id` for any federated remote.
    #[serde(default = "default_local_host_id")]
    pub host_id: String,
    /// Whether this session finished a turn while no connected client was
    /// actively viewing it (herdr's `done` state = `Idle && !seen`). Cleared
    /// as soon as any client subscribes/switches to the session. Defaults to
    /// `false` when absent (older remote perch instances).
    #[serde(default)]
    pub unseen: bool,
    /// Whether this session has explicitly started a persistent CLI or has
    /// been typed into through the legacy CLI transport (the
    /// `cli_activity` column). The web client uses it to decide whether CLI
    /// mode may respawn the agent PTY unattended: a session with prior CLI
    /// activity is resumed automatically, one without it waits for an
    /// explicit "New chat". Defaulted for backward federation-compat with
    /// older remotes.
    #[serde(default)]
    pub cli_started: bool,
    /// Whether the session's agent is waiting on the human (a permission
    /// prompt or a question), from native CLI events, the OSC title, or as a
    /// last resort an output pattern (see `blocked_patterns` in `server.rs`).
    /// Defaulted for backward federation-compat with older remotes.
    #[serde(default)]
    pub blocked: bool,
    /// Running or blocked, but with no status evidence for 30 minutes: read
    /// it as idle. Display only; the turn is not over, so a later completion
    /// still notifies (see `stale_sessions` in `server/session.rs`).
    /// Defaulted for older remotes.
    #[serde(default)]
    pub stale: bool,
    /// Stable project metadata association, populated after the database
    /// migration. Optional so old remote peers and pre-migration rows remain
    /// readable during rolling upgrades.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub project_id: Option<String>,
    /// Stable workspace metadata association, populated after the database
    /// migration. Optional for federation compatibility with older peers.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub workspace_id: Option<String>,
    /// Last explicitly selected CLI provider, including configured providers.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cli_provider_id: Option<String>,
    /// Observed foreground CLI identity (or "terminal" for a shell/other job).
    /// Display only: never replaces the saved launch/resume provider.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub current_provider_id: Option<String>,
    /// The native-chat agent (claude, codex, pi, omp, opencode) running in this
    /// terminal tab, started through Perch's command shims. Present only while
    /// it runs; the web chat view follows it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub chat_provider_id: Option<String>,
    /// The lead this session is a sub-session of (`sessions.parent_session_id`, local only).
    /// The sidebar nests it under that lead. Older peers omit it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub parent_session_id: Option<String>,
    /// What this session does with messages from other sessions: `hold` (keep each for its person to
    /// deliver or discard) or `refuse`. Absent means it accepts them. Older peers omit it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub inbound_mode: Option<String>,
    /// What is confirmed of a Run terminal's process (`workspace.run.v2`); absent for any other session
    /// and from older peers.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub run_state: Option<RunState>,
    /// The name of the bot this session is the lead of (`bots.lead_session_id`, local only). The
    /// sidebar marks the row. Older peers omit it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub bot_name: Option<String>,
    /// Where a local terminal's shell is now (follows `cd`), and that
    /// directory's git branch (absent outside a repo). the Files/Git
    /// drawer follows these; other peers omit them.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub current_cwd: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub current_branch: Option<String>,
}

/// One task of a suggested-task card (`suggestions.state`, `suggestions.rs`). `state` is `pending`,
/// `starting`, `started` (then `child_session_id` and `dispatch` say where its sub-session is),
/// `handed` or `dismissed`; `reason` is why Start did not start it.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SuggestionItem {
    pub id: String,
    pub task: String,
    pub agent: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub model: Option<String>,
    /// The reasoning effort asked for; absent means the agent's own default.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub effort: Option<String>,
    pub worktree: bool,
    pub state: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub child_session_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub dispatch: Option<String>,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub reason: String,
    /// A bot's job: the Project its Start runs in (resolved when the card was made), and that Project's
    /// name now, with its folder when another Project has the same name; no name when the Project is gone,
    /// and Start then refuses.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub project_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub project_name: Option<String>,
}

/// One browser page a window holds (`browser.pages`, capability `browser.agent.v1`). Only pages with an address
/// are reported; whether one has a live view is the window's to say when a command comes (`page_not_shown`).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct BrowserPageReport {
    /// The window's key for the page: a browser tab's id (`<workspace>\n\0browser\n<url>`) or a drawer page's
    /// `drawer\n<id>`. Agents never see it; the core derives the page id they use from it.
    pub key: String,
    pub workspace_id: String,
    #[serde(default)]
    pub url: String,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub on_screen: bool,
    /// When the page last came on screen in this window, in milliseconds since the epoch.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub focused_at: Option<u64>,
    /// The engine that runs the page script (`webkit`); absent where none can.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub engine: Option<String>,
    /// The page has a live view, on screen or not: it can be read and acted on. An older window never says so.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub live: bool,
    /// The key of the page that opened this one as a popup (`window.open`, `target=_blank`), when it was one. The core
    /// attributes a popup of a page an agent opened to that agent's run.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub opener: Option<String>,
}

/// What an agent's consent card or grant reaches (capability `agent.consent.v1`): `local_pages` (every loopback page of
/// the run's workspace), `origin` (one site's pages of the workspace), `pictures` (pictures and PDFs of `origin`'s pages,
/// which Perch cannot fully check), or `upload` (one file of the workspace into a page of `origin`,
/// asked every time). Computer use adds its own kinds.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ConsentTarget {
    pub kind: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub origin: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub file: Option<String>,
}

/// One live grant of one agent run (`agent.consent.grants`): it ends with the run, or on Stop.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ConsentGrant {
    pub session_id: String,
    pub agent: String,
    pub workspace_id: String,
    pub target: ConsentTarget,
    /// When the person allowed it, in milliseconds since the epoch.
    pub since: u64,
}

/// A Project, as a consent card and Settings name it.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ConsentProject {
    pub id: String,
    pub name: String,
}

/// Who may message a bot on one of its sources: the person's stable id there (a Telegram user id,
/// a Slack member id, GitHub's numeric account id, a Linear user id), never a display name (capability `bots.v1`).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct BotAllowEntry {
    pub source: String,
    pub user_id: String,
    /// The person's name there, only to show: on GitHub the login the account had when it was added
    /// (`user_id` is its numeric id). Older peers send and read none.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
}

/// One source of a bot: `telegram`, `slack`, `schedule`, `github` or `linear`, with its
/// non-secret settings. Its tokens are never here: they go through `bots.secret.set`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct BotSource {
    pub kind: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub config: Option<serde_json::Value>,
}

/// A bot as a person saves it (`bots.save`). Without `id` it is a new bot. `approval` is `ask`
/// (the default: each job is a Pending decisions card) or `start`; `posting` is `now` (the
/// default) or `outbox`. `project_id` is the default Project of a job that names none; empty: none.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct BotDraft {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub id: Option<String>,
    pub name: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub project_id: String,
    pub agent: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub model: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub effort: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub approval: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub posting: Option<String>,
    #[serde(default)]
    pub allowlist: Vec<BotAllowEntry>,
    #[serde(default)]
    pub sources: Vec<BotSource>,
    /// An older client's Instructions file, which this core no longer reads: a draft with one is refused, so the
    /// edit is not dropped unseen (a bot's soul is chosen with Import... instead). Never sent.
    #[serde(default, skip_serializing)]
    pub instructions_file: Option<String>,
}

/// Whether one secret of a bot's source is kept. The value itself never leaves the core.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct BotSecretSlot {
    pub source: String,
    pub slot: String,
    pub set: bool,
}

/// A bot as `bots.state` lists it. `state` is `running`, `stopped` or `unknown` (perchd could not
/// say); Perch never starts a bot on its own, so a stopped or unknown one waits for Start.
/// `subSessions` counts the lead's live sub-sessions, for the question Stop and Delete ask.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct BotInfo {
    pub id: String,
    pub name: String,
    /// The default Project of a job that names none; empty: none. Always sent: a `bots.v1` client requires it.
    #[serde(default)]
    pub project_id: String,
    pub agent: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub model: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub effort: Option<String>,
    /// The bot's home folder, where its lead runs (`SOUL.md`, `MEMORY.md`).
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub home: String,
    /// What `memory.*` takes as `projectId` for the home's files (`bot:<slug>`).
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub memory_id: String,
    pub approval: String,
    pub posting: String,
    pub allowlist: Vec<BotAllowEntry>,
    pub sources: Vec<BotSource>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub lead_session_id: Option<String>,
    pub state: String,
    pub secrets: Vec<BotSecretSlot>,
    #[serde(default)]
    pub sub_sessions: u32,
    /// What a source's last read found wrong (a webhook on the token, a refused token), by kind.
    #[serde(default, skip_serializing_if = "std::collections::BTreeMap::is_empty")]
    pub source_problems: std::collections::BTreeMap<String, String>,
    /// When Perch last handed each schedule's run to the bot (ms since the epoch), by schedule id; none never triggered.
    #[serde(default, skip_serializing_if = "std::collections::BTreeMap::is_empty")]
    pub schedule_runs: std::collections::BTreeMap<String, i64>,
}

/// The tasks one `perch suggest` put in front of the person.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SuggestionCard {
    pub id: String,
    pub items: Vec<SuggestionItem>,
    /// The effort levels each agent takes at launch; an agent not listed has no effort setting.
    #[serde(default, skip_serializing_if = "std::collections::BTreeMap::is_empty")]
    pub efforts: std::collections::BTreeMap<String, Vec<String>>,
}

/// What a `suggestion.act` did to one task.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SuggestionResult {
    pub suggestion_id: String,
    /// `started`, `refused`, `handed` or `dismissed`.
    pub outcome: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub reason: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub child_session_id: Option<String>,
}

/// One post of a bot, for the bot's chat (capability `bots.v1`, in `inbound.state`): a reply, a job's
/// report or the note a stranger was sent, with its receipt. `kind`: `reply`, `report` or `refusal`.
/// `state`: `held` (in the outbox: Post, Edit, Discard), `queued`, `posting`, `posted`, `failed`,
/// `unconfirmed` (may have been posted; Retry), `discarded` or `empty` (the turn left no reply).
/// `kind` `delivery`: a message handed to the bot that Perch cannot show it read, `unresolved` until
/// the person delivers it again (`redelivered`) or dismisses it (`dismissed`). `mailId` is the
/// message it answers, whose banner the transcript shows.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct BotPost {
    pub id: String,
    pub source: String,
    pub thread_id: String,
    pub sender_name: String,
    /// The sender's stable id there, so a refusal row shows whom to add to the bot's list.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub sender_id: String,
    pub kind: String,
    pub text: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub file: Option<String>,
    pub state: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub reason: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub mail_id: Option<String>,
    pub at: i64,
}

/// A message another session sent that this session's person has not answered (`inbound.state`).
/// `text` is the message, cut to a preview when it was long (`truncated`).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct HeldMessage {
    pub id: String,
    pub from_session_id: String,
    pub from_provider: String,
    pub from_label: String,
    pub text: String,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub truncated: bool,
    pub at: i64,
}

/// One member of a session's run for the family strip (`crew.state`, `crew.rs`). The record of
/// what it is doing is split in four, never one status word: `lifecycle` (Perch's runtime),
/// `needs_you` (a pending approval or question), `latest.receipt` (the delivery state of the
/// last message) and `report` (the agent's own claim).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CrewRow {
    pub session_id: String,
    /// `manager`, `worker` or `peer`: how it relates to the session asked about.
    pub role: String,
    pub title: String,
    pub provider: String,
    /// `working`, `idle`, `done`, `blocked`, `exited`, … or `unknown` (not idle).
    pub lifecycle: String,
    /// A child's dispatch record: `running`, `stopped`, `exited`, `start_unknown`, …
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub dispatch: Option<String>,
    /// What a child was asked to do.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub task: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub needs_you: Option<CrewNeedsYou>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub report: Option<CrewReport>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub latest: Option<CrewLatest>,
    /// What a child was asked to start as (harness, model, effort), so a lead can check what began.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub requested: Option<CrewLaunch>,
    /// What the provider reports the child runs as now; a field it does not report is absent.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub effective: Option<CrewLaunch>,
    /// A message to it would be accepted now.
    pub can_message: bool,
    /// A child of an earlier conversation of the lead's tab (still running, still the person's to
    /// open or stop, not the current lead's). Absent for every other row.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub previous_run: Option<bool>,
    /// What a person may do to this child from the strip, each with the reason it is not offered
    /// (capability `crew.actions.v1`). Only a lead's `worker` rows have it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub actions: Option<CrewActions>,
    /// The branch checked out in the member's Workspace, read from the repository (capability
    /// `crew.pr.v1`). Absent for a remote session, outside a repository, or on a detached HEAD.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub branch: Option<String>,
    /// The pull request `gh` reports for that branch. Absent means unknown or none, never "no PR".
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pr: Option<CrewPr>,
}

/// One state-group of a Project's threads (`project.overview.v1`). `key` is `needs_you`, `working`,
/// `ready_for_review`, `landing`, `idle`, `unknown` or `resolved`; `label` is its words.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OverviewGroup {
    pub key: String,
    pub label: String,
    pub threads: Vec<OverviewThread>,
}

/// A sub-session of one of the Project's leads, with the same records the family strip shows.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OverviewThread {
    pub lead_session_id: String,
    pub row: CrewRow,
}

/// A pull request for a member's branch (`crew.pr.v1`).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CrewPr {
    pub number: u64,
    /// `open`, `draft`, `merged` or `closed`.
    pub state: String,
    pub url: String,
}

/// The four family-strip actions on a child and whether each is available now.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CrewActions {
    pub message: CrewActionState,
    pub steer: CrewActionState,
    pub interrupt: CrewActionState,
    pub stop: CrewActionState,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CrewActionState {
    pub ok: bool,
    /// Why it is not available; empty when it is.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub reason: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CrewNeedsYou {
    pub preview: String,
    pub at: i64,
}

/// A sub-session's harness, model and reasoning effort; a field left out is unknown or the agent's
/// own default.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CrewLaunch {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub agent: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub model: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub effort: Option<String>,
}

/// An agent's own claim, never proof. `source` is `report` (its `perch report`) or
/// `last-message` (a fallback: the start of its last message).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CrewReport {
    pub text: String,
    /// `report` (its own), `summary` (a cheap model's, named in `model`) or `last-message`.
    pub source: String,
    pub at: i64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub model: Option<String>,
    /// What `perch report --outcome` said: `succeeded`, `failed` or `blocked`. The agent's claim.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub outcome: Option<String>,
    /// The files `perch report --files` named.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub files: Option<Vec<String>>,
}

/// The newest message between the two, with its receipt (`queued`, `delivering`, `delivered`,
/// `unconfirmed`, `undelivered` and, when it waits or failed, why).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CrewLatest {
    /// `to` when the asked-about session sent it, `from` when it received it.
    pub direction: String,
    pub preview: String,
    pub at: i64,
    pub receipt: String,
    pub reason: String,
    /// How a delivered message reached the agent: `queued_in_agent` (in its CLI's follow-up queue) or
    /// `steered`; absent when it started a turn, and from an older core.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub handoff: String,
    /// `message` or `steer`; absent from an older core, which means `message`.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub kind: String,
}

/// One remembered page of the built-in browser (`server/browser_history.rs`).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BrowserHistoryEntry {
    pub url: String,
    pub title: String,
}

/// A note the person wrote on one element of a browser page in Design mode (capability `browser.notes.v1`,
/// `crate::browser_notes`). `comment`, `intent` and `strokes` are the person's; `url`, `title`, `origin` and
/// `element` came from the page and are untrusted. An agent sees a note only once the person sent or shared it.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct BrowserNote {
    pub id: String,
    pub workspace_id: String,
    /// The page's id, as agents know it (`browser_agent::page_id` of the window's page key).
    pub page_id: String,
    /// The page's address when picked, redacted (no fragment, user info or secret query value).
    pub url: String,
    pub title: String,
    pub origin: String,
    pub element: BrowserNoteElement,
    pub comment: String,
    /// `fix`, `change` or `question`.
    pub intent: String,
    #[serde(default)]
    pub strokes: Vec<BrowserNoteStroke>,
    /// Likely source files, from a workspace search: a guess.
    #[serde(default)]
    pub hints: Vec<BrowserNoteHint>,
    #[serde(default)]
    pub has_picture: bool,
    #[serde(default)]
    pub has_drawing: bool,
    /// Readable by `perch browser notes` in this workspace.
    #[serde(default)]
    pub shared: bool,
    /// Sent to an agent through Context Bridge.
    #[serde(default)]
    pub sent: bool,
    pub created_at: i64,
    pub updated_at: i64,
}

/// The element a note points at, as the core checked it (`browser_notes::check_element`).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub struct BrowserNoteElement {
    pub tag: String,
    #[serde(default)]
    pub role: String,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub selector: String,
    #[serde(default)]
    pub text: String,
    #[serde(default)]
    pub html: String,
    #[serde(default)]
    pub styles: std::collections::BTreeMap<String, String>,
    #[serde(default)]
    pub attributes: std::collections::BTreeMap<String, String>,
    /// `[x, y, width, height]` in the page's CSS pixels, from the viewport's top left.
    #[serde(rename = "box")]
    pub bounds: [f64; 4],
    /// A password, card or one-time-code field: no name, text or HTML is kept.
    #[serde(default)]
    pub secret: bool,
}

/// One stroke the person drew on a note's picture: `pen` (a line through `points`), `arrow` or `box` (from the first
/// point to the second). Points are `[x, y]` between 0 and 1 of the picture's width and height.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct BrowserNoteStroke {
    pub tool: String,
    pub points: Vec<[f64; 2]>,
}

/// A likely source file of a note's element: a workspace-relative path and a line. A guess, never used to edit.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct BrowserNoteHint {
    pub path: String,
    pub line: u32,
}

/// One durable attention event (`server/attention.rs`). `kind`: `question`
/// (Needs You until answered), `failed` (Needs You until the next turn),
/// `finished` / `exited` (Recent updates), `bot` (Needs You while anything waits for the person at a
/// bot; `summary` says what, and it is never stored). `certainty`: `verified` (native
/// bridge or lifecycle evidence), `heuristic` (title/output guess) or
/// `unconfirmed` (evidence predates a restart). Read is not resolved.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AttentionEvent {
    pub id: String,
    pub session_id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub workspace_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub project_id: Option<String>,
    pub agent_id: String,
    pub kind: String,
    pub requires_action: bool,
    pub certainty: String,
    pub summary: String,
    pub occurred_at: i64,
    /// Unread turns folded into this row.
    pub count: u32,
    pub read: bool,
    /// Files the agent's last recorded turn changed (finished events only).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub changed_path_count: Option<usize>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub changed_paths: Vec<String>,
}

/// Durable editor draft returned by the workspace buffer endpoints. Both the
/// draft and its original bounded baseline are server-owned so a reconnect
/// can offer compare/merge after an external change.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileBuffer {
    pub workspace_id: String,
    pub path: String,
    pub content: String,
    pub base_content: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub base_version: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub external_version: Option<String>,
    pub revision: u64,
    pub dirty: bool,
    pub conflict: bool,
    pub updated_at: i64,
}

/// A chat link target that names an existing file in the workspace.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FsLink {
    /// The target exactly as the message wrote it.
    pub href: String,
    /// The file's workspace-relative path.
    pub path: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub line: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub column: Option<u32>,
}

/// Metadata-only listing form for durable editor tabs. Clients fetch the full
/// bounded content through `fs.buffer.get` when they need to render a tab.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileBufferSummary {
    pub workspace_id: String,
    pub path: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub base_version: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub external_version: Option<String>,
    pub revision: u64,
    pub dirty: bool,
    pub conflict: bool,
    pub updated_at: i64,
}

fn default_local_host_id() -> String {
    "local".to_string()
}

/// A single directory entry returned by `fs.browse`. Directories only — the
/// browser is for picking a session's cwd, never individual files.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FsEntry {
    pub name: String,
    pub path: String,
    /// True when `path/.git` exists (one bounded `Path::exists()` check per
    /// visible entry at the current level — never recursive).
    pub is_git_repo: bool,
}

/// Durable project identity. A project is scoped by `host_id` and its
/// canonical `path`; the id is generated once and survives server restarts.
/// `settings` is intentionally opaque in this first slice so later feature
/// work can add project-scoped preferences without another migration.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectSummary {
    pub id: String,
    pub host_id: String,
    pub name: String,
    pub path: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub repo_path: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub default_branch: Option<String>,
    pub favorite: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub settings: Option<Value>,
    pub created_at: i64,
    pub updated_at: i64,
    /// Its core's Quickchat: the project at that computer's home folder, where sessions
    /// started without a project run. Absent from older cores.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub quickchat: bool,
}

/// A Run terminal's process as confirmed by the lifecycle: `running` only while it is Working, Blocked,
/// Done, Idle or Sleeping, `exited` only on a confirmed exit, `unknown` for anything else (reconnecting,
/// error, no snapshot). Unknown is neither alive nor exited.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum RunState {
    Running,
    Exited,
    Unknown,
}

/// Lifecycle state accepted on the wire. Keeping this as an enum prevents a
/// malformed DB value from silently becoming a client-only state.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum WorkspaceState {
    Active,
    Sleeping,
    Archived,
}

/// Durable workspace identity. The initial implementation creates one
/// workspace for each imported project path. Later worktree/editor slices can
/// add more rows without changing the project identity contract.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceSummary {
    pub id: String,
    pub project_id: String,
    pub host_id: String,
    pub path: String,
    pub name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub branch: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub base_branch: Option<String>,
    pub dirty: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub start_snapshot: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub parent_workspace_id: Option<String>,
    pub state: WorkspaceState,
    pub created_at: i64,
    pub updated_at: i64,
    /// Kept at the top of its project (`workspace.pin`).
    #[serde(default)]
    pub pinned: bool,
    /// A worktree perch discovered but did not create, left out of the
    /// sidebar until shown (`workspace.visibility`).
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub hidden: bool,
}

/// One git worktree of a repo, as reported by `worktree.list.result`.
/// Mirrors `worktree::WorktreeInfo` (see that module for the git plumbing).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorktreeEntry {
    pub path: String,
    /// Short branch name; absent for a detached HEAD.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub branch: Option<String>,
    /// Commit sha at the worktree's HEAD.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub head: Option<String>,
    /// The repo's main checkout (never removable — git refuses).
    pub is_primary: bool,
    /// Has uncommitted or untracked files (drives the remove guard).
    pub is_dirty: bool,
}

/// A branch kept by a `worktree.remove { deleteBranch }` because git would
/// not prove it merged. The client reviews `commits` and may force-delete it
/// with `worktree.branch.delete`, which only succeeds while it is at `head`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorktreePreservedBranch {
    pub name: String,
    pub head: String,
    /// Up to 20 `"<short sha> <subject>"` lines on no other branch or remote.
    pub commits: Vec<String>,
    /// Total number of such commits.
    pub unmerged: u32,
}

/// One background worktree create (`worktree.job.start`), as broadcast in
/// `worktree.jobs`. A job leaves the list when it succeeds (its workspace
/// arrives as `workspace.updated`) or once a cancel has cleaned up; a failed
/// job stays, with `error`, until it is retried or dismissed. A job started
/// with `runSetup` (`project.setup.v1`) stays once it succeeded, as `done`
/// with its `setup`, until it is dismissed.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorktreeJob {
    pub job_id: String,
    pub repo_path: String,
    pub branch: String,
    /// Where the checkout is being created.
    pub path: String,
    /// `"running"` | `"cancelling"` | `"failed"` | `"done"`.
    pub status: String,
    /// Human-readable step, e.g. `"Checking out"`.
    pub phase: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
    pub started_at: i64,
    /// Set by a hub on a job relayed from that host (`jobId` is then qualified).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub host_id: Option<String>,
    /// A `done` job's setup command: what came of it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub setup: Option<WorktreeSetupOutcome>,
}

/// What came of a new checkout's setup command (`project.setup.v1`): `started` in a new Run terminal
/// (`sessionId`), `skipped` with nothing run (`reason`), or `unknown`: admitted, and its start not
/// confirmed (`reason`, and the kept `sessionId`). An unknown start is never retried.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorktreeSetupOutcome {
    /// `"started"` | `"skipped"` | `"unknown"`.
    pub state: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub session_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
}

/// One leftover a storage scan found (`storage.state`, capability `storage.v1`). `path` is for
/// showing only: a clean names items by `id`, from the latest scan, never by path. `lock` says
/// why it cannot be cleaned now; such an item is never deleted.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StorageItem {
    pub id: String,
    /// `"build"` | `"apps"` | `"xcode"` | `"caches"` | `"perch"`.
    pub category: String,
    pub label: String,
    pub path: String,
    /// On-disk size, as `du` counts it.
    pub bytes: u64,
    /// The newest change inside it, in ms since the epoch; 0 when unknown.
    pub modified_ms: i64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub lock: Option<String>,
    /// Why deleting it may disturb work (running Perch sessions in its project). It can still be
    /// ticked: the person decides.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub warning: Option<String>,
    /// How many folders or files it is: a group of copies counts each.
    pub parts: u32,
}

/// A place a storage scan did not read, and why (`"Needs Full Disk Access"`).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StorageNote {
    pub path: String,
    pub reason: String,
}

/// Where a running storage scan is: step `done` of `total`, in `root`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StorageProgress {
    pub root: String,
    pub done: u32,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub total: Option<u32>,
}

/// What the latest clean did with one item.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StorageResult {
    pub id: String,
    pub ok: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

/// A request-scoped, persisted approval receipt for a destructive Git action.
/// The opaque id is bound by the server to the workspace, operation, canonical
/// paths, current content fingerprint, and expiry; clients must not synthesize
/// or reinterpret it.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GitPreviewReceipt {
    pub preview_id: String,
    pub operation: String,
    pub workspace_id: String,
    pub paths: Vec<String>,
    pub status: GitStatus,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub message: Option<String>,
    pub expires_at: i64,
}

/// One device that has been paired with this host. The token itself is never
/// on the wire or on disk in the clear — only its hash is stored, so this
/// summary is safe to broadcast to any authorized client.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceSummary {
    pub id: String,
    pub name: String,
    pub created_at: i64,
    pub last_seen_at: i64,
}

/// One URL a phone can open to reach this host. `kind` is `"lan"` (same
/// Wi-Fi) or `"tailscale"` (the tailnet address).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PhoneAddress {
    pub kind: String,
    pub url: String,
}

/// The relay connection: `connecting`, `online` or `error` (with `message`).
/// Absent from the status while no relay address is set.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RelayInfo {
    pub state: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub message: Option<String>,
}

/// How much of a recorded turn is actually reviewable. A turn's boundary is
/// two separate writes, so the newest row is often not a finished comparison.
/// `completed = false` alone cannot say why, so the server resolves this
/// against the live runtime before reporting it.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum AgentTurnState {
    /// Both endpoints recorded: `beforeRef`..`afterRef` is the turn.
    #[default]
    Complete,
    /// The agent is still working. `afterRef` is absent on purpose — compare
    /// `beforeRef` against the working tree to watch the turn as it lands.
    Running,
    /// The after side will never arrive (a failed capture, or a core restart
    /// mid-turn). There is no comparison here; clients must say so rather
    /// than offer an older turn under this turn's name.
    Unavailable,
}

/// The newest recorded agent turn for a workspace — not necessarily a
/// finished one, see `state`. `beforeRef` / `afterRef` are server-recorded
/// content commits (they include uncommitted and untracked work, so they are
/// not necessarily branch HEADs); a client uses them as a `compare` diff
/// target and must not interpret them otherwise. `beforeRef` is empty exactly
/// when `state` is `unavailable` and even the before side was never recorded.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentTurnSummary {
    pub snapshot_id: String,
    pub session_id: String,
    pub agent: String,
    pub before_ref: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub after_ref: Option<String>,
    pub changed_paths: Vec<String>,
    /// Exact total, independent of the bounded path list. Missing for older
    /// capped records: the list length is only a lower bound in that case.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub changed_path_count: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub completed_at: Option<i64>,
    /// Defaulted so a peer predating this field still parses as a finished
    /// turn, which is the only kind it could have sent.
    #[serde(default)]
    pub state: AgentTurnState,
}

/// One invocable command/skill offered by an agent CLI in a given cwd, as
/// scraped by `commands.rs` and served in `commands.list`. `name` is bare (no
/// `/` or `$` sigil) — the client prepends whichever sigil the active agent
/// uses.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CommandEntry {
    pub name: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    /// Provider-authored argument sketch, e.g. `<provider/model>`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub argument_hint: Option<String>,
    /// `builtin`, `skill`, `command` (a user's or plugin's), `extension` or `prompt`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub kind: Option<String>,
}

/// Which backend a `chat.send` should be routed to. Mirrors the TS union
/// `"claude" | "codex"`; defaults to `Claude` when the field is omitted.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum AgentKind {
    #[default]
    Claude,
    Codex,
}

/// Stable identity fields exposed by the lifecycle endpoint.  The runtime
/// keeps the provider continuation opaque; clients only use it to label the
/// same agent and never synthesize one.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentLifecycleKey {
    pub workspace_id: String,
    pub session_id: String,
    pub agent_id: String,
}

/// A bounded provider descriptor and executable availability result.  The
/// `reason` field explains an unavailable executable without exposing a shell
/// command or environment value.
/// One model a harness offers: `id` is what its `--model` takes.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HarnessModel {
    pub id: String,
    pub label: String,
}

/// An installed harness (`claude`, `codex`, `pi`, `omp`) and its models; empty when it could not be listed.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HarnessModels {
    pub id: String,
    pub models: Vec<HarnessModel>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentManifestSummary {
    pub id: String,
    pub display_name: String,
    pub supported_modes: Vec<String>,
    pub resumability: String,
    pub capabilities: Vec<String>,
    pub status_detection: String,
    pub available: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub executable: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub homepage_url: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub launch_command: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub enabled: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub is_default: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub native_ui: Option<bool>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeUiTool {
    pub name: String,
    pub input: String,
    /// The provider's id for this call; its result names it in `NativeUiMessage::tool_call_id`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub id: Option<String>,
    /// What the provider says about the call. Absent when it says nothing: the projection then
    /// reads the paired result and whether the turn still runs.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub state: Option<NativeUiToolState>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum NativeUiToolState {
    Running,
    Completed,
    Failed,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeUiMessage {
    pub id: String,
    pub role: String,
    pub text: String,
    pub thinking: String,
    pub tools: Vec<NativeUiTool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tool_name: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub model: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
    /// On a `toolResult`: the `NativeUiTool::id` it answers.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tool_call_id: Option<String>,
    /// On a `toolResult`: the tool reported failure.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub is_error: bool,
    /// On a `toolResult` of a file edit: the hunks the provider resolved (Claude's
    /// `structuredPatch`), which carry true file line numbers.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub edit_patch: Option<NativeUiEditPatch>,
    /// On a `user` message: the pictures the person sent with it, each the file the core staged for it
    /// (`GET {base}upload?path=` serves it). A picture with no known staged file is not listed.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub attachments: Option<Vec<NativeUiAttachment>>,
}

/// A picture sent with a message: where the core staged it (under `~/.perch/uploads` or
/// `~/.perch/clipboard-images`) and its file name.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeUiAttachment {
    pub path: String,
    pub name: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeUiEditPatch {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub file_path: Option<String>,
    pub hunks: Vec<NativeUiEditHunk>,
}

/// One unified-diff hunk; `lines` keep their leading `+`, `-` or space.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeUiEditHunk {
    pub old_start: u32,
    pub old_lines: u32,
    pub new_start: u32,
    pub new_lines: u32,
    pub lines: Vec<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeUiSnapshot {
    pub version: u32,
    pub revision: u64,
    pub pid: u32,
    /// Empty on OpenCode's home view until the native TUI creates a conversation.
    pub provider_session_id: String,
    pub cwd: String,
    pub model: Option<String>,
    /// The reasoning effort the provider reports for the session, as it writes it (`high`).
    /// Codex only; Claude's hooks and transcript do not carry it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub effort: Option<String>,
    /// The permission mode the provider reports: `ask`, `accept-edits`, `auto`, `full-access` or
    /// `plan` (`native_ui/session_options.rs`). Claude (its last hook event) and Codex.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub permission_mode: Option<String>,
    pub running: bool,
    /// The turn is paused on a human: a permission prompt or a question.
    /// Implies `running`. Absent from older peers and bridges.
    #[serde(default)]
    pub blocked: bool,
    /// The numbered choices the CLI is waiting on, when its screen shows them.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub request: Option<NativeUiRequest>,
    /// How full the model's context is, when the provider reports it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub context: Option<NativeUiContext>,
    pub messages: Vec<NativeUiMessage>,
    pub truncated: bool,
    /// Older messages than `messages` hold can be loaded (`agent.ui.older`): `truncated`, and the
    /// provider's bridge can read further back.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub can_load_older: bool,
    /// What the chat draws, derived from `messages` when the core sends the snapshot to a viewer
    /// (`native_ui::transcript`). Absent from bridges and from older cores.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub transcript: Option<Box<crate::native_ui::transcript::NativeUiTranscript>>,
    /// The model, effort and mode worded for the toolbar, read-only, derived from the fields above
    /// when the core sends the snapshot to a viewer. Absent from bridges and from older cores.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub options: Option<NativeUiOptions>,
    /// The subagents the session started, as the provider's own files report them (Claude:
    /// `<session>/subagents/*.meta.json`). Raw; the transcript groups and words them.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub subagents: Vec<NativeUiSubagent>,
}

/// A picture, SVG or HTML page an agent put into its conversation with `perch show` (`crate::visuals`, capability
/// `chat.visuals.v1`), drawn after the block named in `after`; empty: after the last block. A client fetches the
/// copy the core kept from `GET visual?id=`, draws only the kinds it knows and shows any other as a quiet row.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeUiVisual {
    pub id: String,
    pub after: String,
    /// `picture` (PNG, JPEG, GIF or WebP), `svg`, or `html` (a page, drawn as a card that opens it sandboxed; its
    /// copy is served under `crate::visuals::HTML_CSP`).
    pub kind: String,
    /// Plain text; any control or formatting character is written out.
    pub title: String,
    /// The natural size in pixels, when the bytes say it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub width: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub height: Option<u32>,
    /// The file it was copied from, relative to the session's Workspace; absent for one from the run's notes folder.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub path: Option<String>,
}

/// One subagent a lead session started.
#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeUiSubagent {
    /// The provider's id for the child.
    pub id: String,
    /// What the lead called it: its description, else its type.
    pub label: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub agent_type: Option<String>,
    /// The id of the lead's spawn call, which places the row in the transcript.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tool_use_id: Option<String>,
    /// `working`, `completed` or `unverifiable`; anything else reads as `unverifiable`.
    pub state: String,
    /// Milliseconds since the epoch, from the child's own transcript.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub started_at: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub settled_at: Option<i64>,
}

/// What the toolbar says about a session's options; display text, never an instruction to change
/// anything.
#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeUiOptions {
    /// "Haiku 4.5".
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub model: Option<String>,
    /// "High".
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub effort: Option<String>,
    /// "Accept edits".
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub permission_mode: Option<String>,
    /// The options a person may change from the chat, each with the value last read back from the CLI
    /// (`native_ui/option_pickers.rs`). Absent where no option has a read-back.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub pickers: Vec<NativeUiPicker>,
}

/// One option the chat can change in the running CLI: `model`, `effort` or `mode`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeUiPicker {
    pub id: String,
    pub label: String,
    /// The choice value the CLI was last seen running with. Never what was merely sent.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub current: Option<String>,
    pub choices: Vec<NativeUiPickerChoice>,
    /// False while a turn runs or the CLI is waiting on a person: the core refuses a change then.
    pub settable: bool,
    /// A consequence worth knowing before choosing (Claude saves model and effort as defaults).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub note: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeUiPickerChoice {
    pub value: String,
    pub label: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
}

/// How a change of model, effort or mode ended when the CLI said (`agent.ui.option.result`). A change
/// the CLI never showed is `Unconfirmed`, and the picker keeps the value that was read back before.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum OptionOutcome {
    Applied,
    Unconfirmed,
}

/// What a request for an older page came to (Orca `NativeChatOlderPageResult`, less `superseded`:
/// one core keeps one window per session).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum OlderPageOutcome {
    /// More history is now loaded.
    Applied,
    /// Nothing older exists, or Perch will not load more of it.
    Exhausted,
    /// The read finished with no more messages than before.
    Unchanged,
    /// The read did not finish.
    Failed,
}

/// Context use from the last model response. Never a cost or a quota.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeUiContext {
    pub used_tokens: u64,
    pub window_tokens: u64,
    /// The window size is a guess from the model name (Claude does not report it).
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub estimated: bool,
}

/// A permission prompt or question, answered by `agent.ui.answer` with an option key.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeUiRequest {
    /// Fingerprint of the prompt text; an answer only applies to this exact prompt.
    pub id: String,
    pub title: String,
    pub detail: String,
    pub options: Vec<NativeUiRequestOption>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeUiRequestOption {
    pub key: String,
    pub label: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub detail: Option<String>,
}

/// Connection-authenticated ownership token returned by the control endpoint.
/// The server never accepts a client-supplied identity in its place.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentControlLease {
    pub client_id: String,
    pub device_id: String,
    pub generation: u64,
    pub acquired_at_ms: u64,
    pub last_activity_ms: u64,
}

/// Lifecycle status returned for one workspace/session/provider key.  Owner
/// identities are optional because read-only observers need not hold either
/// control channel.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentLifecycleStatus {
    pub key: AgentLifecycleKey,
    pub provider_id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub provider_session_id: Option<String>,
    pub resumable: bool,
    pub state: crate::agent_fleet::AgentState,
    pub reason: String,
    pub last_transition_ms: u64,
    pub last_activity_ms: u64,
    pub revision: u64,
    pub transition_sequence: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub input_owner: Option<AgentControlLease>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub resize_owner: Option<AgentControlLease>,
    /// perchd's id of the process this agent runs in (capability `runtime.relay.v1`).
    /// A later process under the same key has a different one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub runtime_incarnation: Option<String>,
    /// `"alive"` | `"exited"` | `"unknown"` (perchd did not answer); sent on
    /// `agent.lifecycle` replies, the read a reconnecting view uses.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub runtime_state: Option<String>,
}

/// Requests that `terminal.create` spawn the given session's *interactive*
/// agent CLI (resumed from whatever conversation state that session already
/// has) instead of a plain shell. The client only names the session + agent;
/// the server alone resolves the provider-internal resume id (claude session
/// id / codex thread id) — that state never crosses the wire.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentAttach {
    pub session_id: String,
    pub agent: AgentKind,
}

// ---------------------------------------------------------------------------
// Client -> Server
// ---------------------------------------------------------------------------

/// What an `fs.mutate` does to one workspace entry.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum FsMutateOp {
    CreateFile,
    CreateDir,
    Rename,
    Copy,
    Delete,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(tag = "type")]
pub enum ClientMessage {
    #[serde(rename = "context.preview", rename_all = "camelCase")]
    ContextPreview {
        request_id: String,
        workspace_id: String,
        source: ContextSource,
        instruction: String,
    },
    #[serde(rename = "context.send", rename_all = "camelCase")]
    ContextSend {
        request_id: String,
        workspace_id: String,
        source: ContextSource,
        instruction: String,
        digest: String,
        target_session_id: String,
        operation_id: String,
    },
    #[serde(rename = "session.create", rename_all = "camelCase")]
    SessionCreate {
        cwd: Option<String>,
        /// Optional target host.  `None` / `"local"` = this instance.
        /// A non-local id routes the request through the hub to that remote.
        #[serde(default)]
        host_id: Option<String>,
    },

    #[serde(rename = "session.list", rename_all = "camelCase")]
    SessionList {
        /// Sent by a hub: the reply also names this core's sessions the list leaves out
        /// (`unlistedSessionIds`), so the hub can route them. Older cores ignore it.
        #[serde(default)]
        with_unlisted: bool,
    },

    /// Ask for the current `attention.snapshot` (capability `attention.v1`).
    #[serde(rename = "attention.list")]
    AttentionList {},

    /// Mark attention events read, or (`dismiss`) hide them. A live
    /// question is never dismissed: it clears when the agent is answered.
    #[serde(rename = "attention.update", rename_all = "camelCase")]
    AttentionUpdate {
        ids: Vec<String>,
        #[serde(default)]
        dismiss: bool,
    },

    /// Note a page shown in the built-in browser (capability `browser.history.v1`).
    /// `visit` counts a new visit; otherwise only a non-empty `title` refreshes the entry.
    /// The core keeps plain http(s) addresses only, without fragments.
    #[serde(rename = "browser.history.record", rename_all = "camelCase")]
    BrowserHistoryRecord {
        url: String,
        #[serde(default)]
        title: String,
        #[serde(default)]
        visit: bool,
    },

    /// Address-bar suggestions: pages matching `query` (every word in the address
    /// or title), best first; the most recent pages when `query` is empty.
    /// Answered with `browser.history.result` to this connection only.
    #[serde(rename = "browser.history.search", rename_all = "camelCase")]
    BrowserHistorySearch {
        request_id: String,
        #[serde(default)]
        query: String,
        #[serde(default)]
        limit: Option<u32>,
    },

    /// Address-bar search suggestions from the user's search engine, fetched by the core
    /// (capability `browser.suggest.v1`). Answered with `browser.suggest.result`, empty
    /// unless the `browserSearchSuggestions` setting is on and `query` is not an address.
    #[serde(rename = "browser.suggest", rename_all = "camelCase")]
    BrowserSuggest { request_id: String, query: String },

    /// The notes of a workspace's page (`pageKey`, the window's key for it; none: every page of the workspace)
    /// (capability `browser.notes.v1`). Answered with `browser.notes.result`.
    #[serde(rename = "browser.notes.list", rename_all = "camelCase")]
    BrowserNotesList {
        request_id: String,
        workspace_id: String,
        #[serde(default)]
        page_key: Option<String>,
    },

    /// Save a note. Without `id`, a new one on the element the window's page script described (`element`, checked by
    /// the core) with its picture (`picture`, base64 PNG); with `id`, the person's changes to that note (`comment`,
    /// `intent`, `strokes`). The core draws the strokes on the picture. Answered with `browser.notes.result`.
    #[serde(rename = "browser.notes.save", rename_all = "camelCase")]
    BrowserNotesSave {
        request_id: String,
        workspace_id: String,
        page_key: String,
        #[serde(default)]
        id: Option<String>,
        #[serde(default)]
        url: String,
        #[serde(default)]
        title: String,
        #[serde(default)]
        element: Option<serde_json::Value>,
        #[serde(default)]
        comment: String,
        #[serde(default)]
        intent: String,
        #[serde(default)]
        strokes: Vec<BrowserNoteStroke>,
        #[serde(default)]
        picture: Option<String>,
    },

    /// Delete notes and their pictures. Answered with `browser.notes.result`.
    #[serde(rename = "browser.notes.delete", rename_all = "camelCase")]
    BrowserNotesDelete {
        request_id: String,
        workspace_id: String,
        note_ids: Vec<String>,
    },

    /// Share notes with the agents of their workspace (`perch browser notes`), or stop sharing them. Answered with
    /// `browser.notes.result`.
    #[serde(rename = "browser.notes.share", rename_all = "camelCase")]
    BrowserNotesShare {
        request_id: String,
        workspace_id: String,
        note_ids: Vec<String>,
        shared: bool,
    },

    /// A note's pictures, for the person's tray and editor. Answered with `browser.notes.picture.result`.
    #[serde(rename = "browser.notes.picture", rename_all = "camelCase")]
    BrowserNotesPicture {
        request_id: String,
        workspace_id: String,
        note_id: String,
    },

    /// Read the Instructions of a Project (`scope: "project"`) or Workspace (`"workspace"`) on
    /// this core (capability `instructions.v1`). Answered with `instructions.state`.
    #[serde(rename = "instructions.get", rename_all = "camelCase")]
    InstructionsGet {
        request_id: String,
        scope: String,
        id: String,
    },

    /// The mods on this core (capability `mods.v1`). Answered with `mods.state`. `accepts` names
    /// the mod formats this page loads (`esm`, capability `mods.package.v1`); a page that leaves it
    /// out is never shown a package, in this reply or any later `mods.set` reply.
    #[serde(rename = "mods.list", rename_all = "camelCase")]
    ModsList {
        request_id: String,
        #[serde(default)]
        accepts: Option<Vec<String>>,
    },

    /// A person's change to one mod: `op` is `enable` or `disable`; `layout` chooses the layout named
    /// `id` (an empty `id` goes back to stock Perch); `use` shows `target` in place of the stock
    /// screen `id`; `remove-mod` / `remove-layout` move it to `mods-removed/`. Answered with
    /// `mods.state`.
    #[serde(rename = "mods.set", rename_all = "camelCase")]
    ModsSet {
        request_id: String,
        id: String,
        op: String,
        /// For `clone`: the new id (default `<id>-copy`).
        #[serde(default, rename = "as")]
        as_id: Option<String>,
        /// For `use`: the person's package to show wherever Perch shows the stock screen `id`
        /// (`stock:<name>`); absent or empty shows the stock screen again.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        target: Option<String>,
    },

    /// The page's answer to `mods.snapshot.request`: what is drawn, as HTML and as text, or why not.
    /// `instance` repeats the request's `instance` when it named one (capability `mods.report.v2`);
    /// the core takes an answer only from a connection the request was for.
    #[serde(rename = "mods.snapshot", rename_all = "camelCase")]
    ModsSnapshot {
        request_id: String,
        #[serde(default)]
        html: String,
        #[serde(default)]
        text: String,
        #[serde(default)]
        error: Option<String>,
        #[serde(default)]
        instance: Option<String>,
    },

    /// The person's page says whether it loaded a mod's `revision` (capability `mods.report.v1`);
    /// `error` is why not. No reply: `perch mod check` reads it. With `mods.report.v2` the page adds
    /// which copy (`instance`, its place on screen) and `phase` (`load`, `render`, `callback`,
    /// `disposal` or `swap`); the core files it under the connection it came on, never a viewer the
    /// page names.
    #[serde(rename = "mods.report", rename_all = "camelCase")]
    ModsReport {
        id: String,
        revision: String,
        #[serde(default)]
        error: Option<String>,
        #[serde(default)]
        instance: Option<String>,
        #[serde(default)]
        phase: Option<String>,
    },

    /// The window's browser pages, whole on every change (capability `browser.agent.v1`: a client sends it only
    /// to a core that advertises it). The core files them under this connection and forgets them when it closes;
    /// sending it also subscribes the connection to `browser.activity`.
    #[serde(rename = "browser.pages", rename_all = "camelCase")]
    BrowserPages {
        #[serde(default)]
        pages: Vec<BrowserPageReport>,
        /// What the window does beyond reading: `browser.capture.v1` (it records its pages' console and requests and
        /// makes PDFs) and `browser.act.v1` (it carries out agents' actions with their safeguards). An older window says
        /// none and is sent no `console`, `network`, `pdf` or action. `browser.background.v1`: it keeps the pages
        /// agents open live out of sight, gives a fresh one a store of its own, and is asked before one is closed.
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        capabilities: Vec<String>,
    },

    /// The window's answer to `browser.command`: the page script's answer (`value`), or a refusal code
    /// (`error`: `page_not_shown`, `no_page`, `not_on_screen`, `engine_unavailable`, ...). Taken only from the
    /// connection the command went to.
    #[serde(rename = "browser.result", rename_all = "camelCase")]
    BrowserResult {
        request_id: String,
        #[serde(default)]
        ok: bool,
        #[serde(default)]
        value: Option<serde_json::Value>,
        #[serde(default)]
        error: Option<String>,
    },

    /// This viewer shows agents' consent cards and bars (capability `agent.consent.v1`: a client sends it only to a
    /// core that advertises it). The core answers with every waiting `agent.consent.request` and the
    /// `agent.consent.grants`, and from then on sends this connection the consent family. A phone's is ignored.
    #[serde(rename = "agent.consent.watch")]
    AgentConsentWatch {
        /// `agent.consent.project.v1`: it offers a local page's card's third answer (`allow_project`) and keeps it. A
        /// viewer without it is told of no Project.
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        capabilities: Vec<String>,
    },

    /// The person's answer to a consent card: `allow`, `not_now` or, where the card names a `project`,
    /// `allow_project` (local pages for every run of that Project until this viewer goes, Stop or Settings ends it).
    /// The first answer from a watching viewer wins; a later one, or one for a card that has closed, does nothing.
    #[serde(rename = "agent.consent.answer", rename_all = "camelCase")]
    AgentConsentAnswer { request_id: String, answer: String },

    /// Stop on an agent bar: every grant of `sessionId`'s run ends at once and its waiting cards close (no id: every
    /// run's), and so does its Project's answer. With `projectId` (Settings) only that Project's answer ends, with
    /// what it gave.
    #[serde(rename = "agent.consent.revoke", rename_all = "camelCase")]
    AgentConsentRevoke {
        #[serde(default)]
        session_id: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        project_id: Option<String>,
    },

    /// The index of a Project's memory files on this core (capability `memory.v1`). Answered
    /// with `memory.state`.
    #[serde(rename = "memory.list", rename_all = "camelCase")]
    MemoryList {
        request_id: String,
        project_id: String,
    },

    /// One memory file's text. Answered with `memory.file`.
    #[serde(rename = "memory.get", rename_all = "camelCase")]
    MemoryGet {
        request_id: String,
        project_id: String,
        name: String,
    },

    /// The family of a session: the other members of its run and what each is doing
    /// (capability `crew.v1`). Answered with `crew.state`; a session outside any run gets no rows.
    #[serde(rename = "crew.get", rename_all = "camelCase")]
    CrewGet {
        request_id: String,
        session_id: String,
    },

    /// The threads of a Project grouped by state (capability `project.overview.v1`). Answered with
    /// `project.overview`.
    #[serde(rename = "project.overview.get", rename_all = "camelCase")]
    ProjectOverviewGet {
        request_id: String,
        project_id: String,
    },

    /// Act on one of a lead's sub-sessions from its family strip (capability `crew.actions.v1`):
    /// `message` (handed over at once: an idle agent starts a turn, a busy one's follow-up queue takes
    /// it), `steer` (into its running turn), `interrupt` (stop its
    /// current turn) or `stop` (confirmed). `session_id` is the lead whose chat shows the strip and
    /// `generation` that chat's input lease, as for typing in it. Answered with `crew.act.result`
    /// (a `sent` result may precede the final one). Nothing here is ever retried.
    #[serde(rename = "crew.act", rename_all = "camelCase")]
    CrewAct {
        request_id: String,
        session_id: String,
        child_session_id: String,
        action: String,
        generation: u64,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        text: Option<String>,
    },

    /// The suggested-task cards of a lead's chat (capability `suggestions.v1`). Answered with
    /// `suggestions.state`.
    #[serde(rename = "suggestions.get", rename_all = "camelCase")]
    SuggestionsGet {
        request_id: String,
        session_id: String,
    },

    /// A person's action on a suggested task of a lead's chat (capability `suggestions.v1`): `start`
    /// (one task, with optional `agent`, `model` and `worktree` chosen in Options), `start_all` (every
    /// waiting task of the card), `handed` (the chat sent the task to the lead as the person's own
    /// message; this only records it) or `dismiss` (one task, or the whole card without
    /// `suggestion_id`). `generation` is the chat's input lease, as for typing in it. Answered with
    /// `suggestion.act.result`.
    #[serde(rename = "suggestion.act", rename_all = "camelCase")]
    SuggestionAct {
        request_id: String,
        session_id: String,
        action: String,
        card_id: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        suggestion_id: Option<String>,
        /// None from a view that holds no lease: `dismiss` for a stopped bot's session needs none.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        generation: Option<u64>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        agent: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        model: Option<String>,
        /// The reasoning effort chosen in Options; empty means the agent's own default.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        effort: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        worktree: Option<bool>,
    },

    /// What a session does with messages from other sessions, and the messages it holds for its
    /// person (capability `inbound.v1`). Answered with `inbound.state`.
    #[serde(rename = "inbound.get", rename_all = "camelCase")]
    InboundGet {
        request_id: String,
        session_id: String,
        /// A client that knows bots (capability `bots.v1`) asks for a bot lead's posts with it; a
        /// connection that listed bots gets them too. Anyone else is sent none.
        #[serde(default, skip_serializing_if = "std::ops::Not::not")]
        bots: bool,
    },

    /// A person's action on a session's inbound control (capability `inbound.v1`): `set_mode` (with
    /// `mode`: `accept`, `hold` or `refuse`), `deliver` or `discard` (one held message, `message_id`),
    /// `deliver_all` or `discard_all`. Delivering and discarding need the chat's input lease
    /// (`generation`), as typing in it does; the mode does not. Answered with `inbound.act.result`.
    /// A bot's lead also answers its posts (capability `bots.v1`): `post` (from the outbox, with
    /// `text` when edited), `discard_post` or `retry_post`, each naming `post_id`, under the lease;
    /// for a message Perch cannot show reached the bot (a post of kind `delivery`, state
    /// `unresolved`), `deliver_again` or `dismiss_post`.
    #[serde(rename = "inbound.act", rename_all = "camelCase")]
    InboundAct {
        request_id: String,
        session_id: String,
        action: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        mode: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        message_id: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        generation: Option<u64>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        post_id: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        text: Option<String>,
    },

    /// This core's bots (capability `bots.v1`). Answered with `bots.state`.
    #[serde(rename = "bots.list", rename_all = "camelCase")]
    BotsList { request_id: String },

    /// Create or change a bot (capability `bots.v1`). A running bot keeps what it started with
    /// until its next Start. Answered with `bots.state`, `saved` naming the bot, or `error`.
    #[serde(rename = "bots.save", rename_all = "camelCase")]
    BotsSave { request_id: String, bot: BotDraft },

    /// Keep (`value`) or remove (no `value`) one secret of a bot's source (capability `bots.v1`).
    /// Write-only: answered with `bots.secret.state`, which says only whether one is set.
    #[serde(rename = "bots.secret.set", rename_all = "camelCase")]
    BotsSecretSet {
        request_id: String,
        bot_id: String,
        source: String,
        slot: String,
        #[serde(default)]
        value: Option<String>,
    },

    /// Copy `text`, a file the person chose (read by the client), once into the bot's `SOUL.md`
    /// (`file` "soul", Import...) or `MEMORY.md` ("memory", Browse...) (capability `bots.home.v1`).
    /// Answered with `bots.state`, or its `error`.
    #[serde(rename = "bots.home.import", rename_all = "camelCase")]
    BotsHomeImport {
        request_id: String,
        bot_id: String,
        file: String,
        text: String,
    },

    /// Start a stopped bot's lead session (capability `bots.v1`). Answered with `bots.state`.
    #[serde(rename = "bots.start", rename_all = "camelCase")]
    BotsStart { request_id: String, bot_id: String },

    /// Stop a bot's lead; with `stopSubSessions` its live sub-sessions too, else they stay as
    /// ordinary sessions (capability `bots.v1`). Answered with `bots.state`.
    #[serde(rename = "bots.stop", rename_all = "camelCase")]
    BotsStop {
        request_id: String,
        bot_id: String,
        #[serde(default)]
        stop_sub_sessions: bool,
        /// How many live sub-sessions the person's choice was made against (`subSessions` of the
        /// listing they saw). A different count now refuses the request, so they choose again. Older
        /// clients omit it.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        sub_sessions: Option<u32>,
    },

    /// Stop a bot (as `bots.stop`) and forget it and its secrets. Refused while its stop is not
    /// confirmed (capability `bots.v1`). Answered with `bots.state`.
    #[serde(rename = "bots.delete", rename_all = "camelCase")]
    BotsDelete {
        request_id: String,
        bot_id: String,
        #[serde(default)]
        stop_sub_sessions: bool,
        /// How many live sub-sessions the person's choice was made against (`subSessions` of the
        /// listing they saw). A different count now refuses the request, so they choose again. Older
        /// clients omit it.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        sub_sessions: Option<u32>,
    },

    /// Save a Project's or Workspace's Instructions (text and reference folders). New sessions
    /// there launch with them; running sessions keep what they started with. Answered with
    /// `instructions.state`, which carries `error` and the unchanged content when refused.
    #[serde(rename = "instructions.set", rename_all = "camelCase")]
    InstructionsSet {
        request_id: String,
        scope: String,
        id: String,
        text: String,
        #[serde(default)]
        folders: Vec<String>,
    },

    /// Create or replace one memory file as a person. `base_revision` is the revision that was
    /// read; absent means the file must not exist yet. A stale base is refused with
    /// `conflict`, never overwritten. Answered with `memory.state`.
    #[serde(rename = "memory.set", rename_all = "camelCase")]
    MemorySet {
        request_id: String,
        project_id: String,
        name: String,
        text: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        base_revision: Option<String>,
    },

    /// Delete one memory file as a person, only if it is still at `base_revision`. Answered
    /// with `memory.state`.
    #[serde(rename = "memory.delete", rename_all = "camelCase")]
    MemoryDelete {
        request_id: String,
        project_id: String,
        name: String,
        base_revision: String,
    },

    /// Let a Project's agents use its memory (`enabled`) or not (capability `memory.off.v1`). The
    /// files stay and people keep editing them. Answered with `memory.state`.
    #[serde(rename = "memory.enable", rename_all = "camelCase")]
    MemoryEnable {
        request_id: String,
        project_id: String,
        enabled: bool,
    },

    /// Forget one page.
    #[serde(rename = "browser.history.remove")]
    BrowserHistoryRemove { url: String },

    /// Forget every page.
    #[serde(rename = "browser.history.clear")]
    BrowserHistoryClear {},

    #[serde(rename = "session.subscribe", rename_all = "camelCase")]
    SessionSubscribe { session_id: String },

    #[serde(rename = "session.resume", rename_all = "camelCase")]
    SessionResume { session_id: String },

    /// Ask the server which slash commands / skills the agent CLIs know about
    /// in this session's cwd, for composer autocomplete. The server probes the
    /// CLIs (cached per host+cwd for a few minutes) and answers with
    /// `commands.list`. Both probes are offline and cost zero tokens — see
    /// `commands.rs`.
    #[serde(rename = "commands.list", rename_all = "camelCase")]
    CommandsList { session_id: String },

    /// Ask the local server for Claude/Codex plan usage; answered with
    /// `usage.result` (see `usage.rs`). Not forwarded to remote hosts.
    #[serde(rename = "usage.get", rename_all = "camelCase")]
    UsageGet {
        /// Bypass the short result cache for a user-requested refresh.
        #[serde(default)]
        force: bool,
    },

    /// Spend one banked Codex rate-limit reset on the account named by
    /// `AccountUsage.accountId`; answered with `usage.redeemResult` (see
    /// `usage/redeem.rs`). Refused for paired-device tokens; not forwarded.
    #[serde(rename = "usage.redeemReset", rename_all = "camelCase")]
    UsageRedeemReset { account_id: String },

    /// Persistent shell pane operations. Closing a view only releases its subscription.
    /// With `expected_incarnation` (capability `runtime.relay.v1`) the open only
    /// attaches to that exact process and never starts one. `host_id` names the
    /// owning host of a relayed session; a hub must agree and strips it.
    #[serde(rename = "terminal.open", rename_all = "camelCase")]
    TerminalOpen {
        request_id: String,
        session_id: String,
        pane_id: String,
        view_id: String,
        cols: u16,
        rows: u16,
        #[serde(default)]
        expected_incarnation: Option<String>,
        #[serde(default)]
        host_id: Option<String>,
    },
    #[serde(rename = "terminal.list", rename_all = "camelCase")]
    TerminalList {
        request_id: String,
        session_id: String,
        #[serde(default)]
        host_id: Option<String>,
    },
    #[serde(rename = "terminal.release", rename_all = "camelCase")]
    TerminalRelease {
        terminal_id: String,
        view_id: String,
    },
    /// With `expected_incarnation` a different process now in the pane is never
    /// stopped (`runtime_incarnation_changed`).
    #[serde(rename = "terminal.close", rename_all = "camelCase")]
    TerminalClose {
        request_id: String,
        session_id: String,
        terminal_id: String,
        #[serde(default)]
        expected_incarnation: Option<String>,
        #[serde(default)]
        host_id: Option<String>,
    },

    /// Canonical open resources and per-viewer presentation (capability
    /// `surface.v1`). Opening a file/diff never starts a process and adds a
    /// tab only for `viewer_id`; closing never stops a process or discards a
    /// draft. Terminals exist by being started and are closed with
    /// `terminal.close` / the session's close.
    #[serde(rename = "surface.open", rename_all = "camelCase")]
    SurfaceOpen {
        request_id: String,
        viewer_id: String,
        workspace_id: String,
        kind: crate::surfaces::SurfaceKind,
        #[serde(default)]
        locator: crate::surfaces::SurfaceLocator,
    },
    #[serde(rename = "surface.list", rename_all = "camelCase")]
    SurfaceList {
        request_id: String,
        workspace_id: String,
    },
    #[serde(rename = "surface.close", rename_all = "camelCase")]
    SurfaceClose {
        request_id: String,
        viewer_id: String,
        workspace_id: String,
        resource_id: String,
    },
    #[serde(rename = "viewer.presentation.get", rename_all = "camelCase")]
    ViewerPresentationGet {
        request_id: String,
        viewer_id: String,
        workspace_id: String,
    },
    #[serde(rename = "viewer.presentation.set", rename_all = "camelCase")]
    ViewerPresentationSet {
        request_id: String,
        viewer_id: String,
        workspace_id: String,
        presentation: crate::surfaces::PresentationUpdate,
    },
    /// One-time import of this viewer's legacy file tabs / tab order; the
    /// reply is the viewer's presentation. Repeating it changes nothing.
    #[serde(rename = "surface.import", rename_all = "camelCase")]
    SurfaceImport {
        request_id: String,
        viewer_id: String,
        workspace_id: String,
        #[serde(default)]
        files: Vec<String>,
        #[serde(default)]
        session_order: Vec<String>,
    },

    /// Ask the core to hold one Run for the person to confirm (`workspace.run.v2`): the core
    /// resolves the host, the real folder and the program, keeps them as this connection's approval
    /// for `request_id` and answers `workspace.run.asked` with exactly what it will run, for the
    /// question to show. Nothing runs until `workspace.run` confirms that request id.
    /// `workspace_id`: the workspace to run in; or, before a project is added (`project.new`),
    /// `folder` on `host_id`. Exactly one of `command` (one line of shell source) and `argv`
    /// (a program and its arguments, run as they are by no shell).
    #[serde(rename = "workspace.run.ask", rename_all = "camelCase")]
    WorkspaceRunAsk {
        request_id: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        workspace_id: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        folder: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        host_id: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        command: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        argv: Option<Vec<String>>,
    },

    /// The person confirmed the Run asked as `request_id` (`workspace.run.v2`): the core runs that
    /// approval once, in a NEW local owned terminal, and only when the workspace is still at the
    /// confirmed folder and `command`/`argv` are the ones asked. A request id never asked, or
    /// already answered, runs nothing. A UUID request id is a durable one-shot launch admission,
    /// never a retry.
    #[serde(rename = "workspace.run", rename_all = "camelCase")]
    WorkspaceRun {
        request_id: String,
        workspace_id: String,
        #[serde(default)]
        command: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        argv: Option<Vec<String>>,
    },

    /// The person cancelled the Run asked as `request_id` (`workspace.run.cancel.v2`): the core drops
    /// what it held for it, so nothing can run it. No reply.
    #[serde(rename = "workspace.run.cancel", rename_all = "camelCase")]
    WorkspaceRunCancel { request_id: String },

    /// Observe the host-owned provider process. A view release never stops it.
    #[serde(rename = "agent.terminal.open", rename_all = "camelCase")]
    AgentTerminalOpen {
        request_id: String,
        session_id: String,
        provider_id: String,
        view_id: String,
        cols: u16,
        rows: u16,
        /// Attach-only, as for `terminal.open`.
        #[serde(default)]
        expected_incarnation: Option<String>,
        #[serde(default)]
        host_id: Option<String>,
    },
    #[serde(rename = "agent.terminal.release", rename_all = "camelCase")]
    AgentTerminalRelease {
        session_id: String,
        provider_id: String,
        view_id: String,
        #[serde(default)]
        host_id: Option<String>,
    },

    #[serde(rename = "terminal.create", rename_all = "camelCase")]
    TerminalCreate {
        cols: u16,
        rows: u16,
        cwd: Option<String>,
        #[serde(default)]
        agent_attach: Option<AgentAttach>,
    },

    #[serde(rename = "terminal.input", rename_all = "camelCase")]
    TerminalInput {
        terminal_id: String,
        data: String,
        /// Optional generation-bound lease.  Omitted is retained for legacy
        /// unowned terminals; once a shared agent has an owner, omission is
        /// rejected rather than bypassing the lease.
        #[serde(default)]
        generation: Option<u64>,
        /// With terminal.sharedInput, a currently attached view may type
        /// without taking the resize/stop lease. Never authorizes by id alone.
        #[serde(default)]
        shared: bool,
    },

    #[serde(rename = "terminal.resize", rename_all = "camelCase")]
    TerminalResize {
        terminal_id: String,
        cols: u16,
        rows: u16,
        /// Optional generation-bound resize lease; see `TerminalInput`.
        #[serde(default)]
        generation: Option<u64>,
    },

    /// Return the configured provider manifests and executable availability.
    #[serde(rename = "agent.manifest.list", rename_all = "camelCase")]
    AgentManifestList {
        /// Required for request/reply correlation. `host_id` is omitted for
        /// the local provider registry and selects a configured remote host
        /// when present.
        request_id: String,
        #[serde(default)]
        host_id: Option<String>,
    },

    /// The models each installed harness on this machine offers, for the settings pickers.
    #[serde(rename = "agent.models.list", rename_all = "camelCase")]
    AgentModelsList { request_id: String },

    /// Configure the host's launcher. Existing sessions remain attachable.
    #[serde(rename = "agent.provider.configure", rename_all = "camelCase")]
    AgentProviderConfigure {
        request_id: String,
        #[serde(default)]
        host_id: Option<String>,
        provider_id: String,
        #[serde(default)]
        enabled: Option<bool>,
        #[serde(default)]
        is_default: Option<bool>,
    },

    #[serde(rename = "agent.ui.get", rename_all = "camelCase")]
    AgentUiGet {
        request_id: String,
        session_id: String,
        provider_id: String,
    },
    /// Which transcript blocks contain `query`, case-insensitively, in order.
    #[serde(rename = "agent.ui.find", rename_all = "camelCase")]
    AgentUiFind {
        request_id: String,
        session_id: String,
        provider_id: String,
        query: String,
    },
    /// The text half-typed on the CLI's own input line, if it can be read whole (`agent.ui.drafted`).
    #[serde(rename = "agent.ui.draft", rename_all = "camelCase")]
    AgentUiDraft {
        request_id: String,
        session_id: String,
        provider_id: String,
    },
    /// Read one page further back in the conversation; the longer snapshot follows as usual and
    /// `agent.ui.older.result` says what happened.
    #[serde(rename = "agent.ui.older", rename_all = "camelCase")]
    AgentUiOlder {
        request_id: String,
        session_id: String,
        provider_id: String,
    },
    #[serde(rename = "agent.ui.prompt", rename_all = "camelCase")]
    AgentUiPrompt {
        request_id: String,
        session_id: String,
        provider_id: String,
        operation_id: String,
        generation: u64,
        text: String,
        /// The terminal draft this composer picked up. The core clears the CLI's input line (only if it
        /// still holds exactly this) before sending, so the message replaces it.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        replaces: Option<String>,
        /// How a message sent while a turn runs is delivered: `steer` into the running turn, or `queue`
        /// behind it. Absent (an older client) is `queue`. Ignored when no turn runs.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        delivery: Option<String>,
    },
    #[serde(rename = "agent.ui.answer", rename_all = "camelCase")]
    AgentUiAnswer {
        request_id: String,
        session_id: String,
        provider_id: String,
        generation: u64,
        /// `NativeUiRequest.id` the user was looking at.
        prompt_id: String,
        /// `NativeUiRequestOption.key` they chose.
        key: String,
    },
    /// Change one option of the running CLI (`agent.ui.option.result`). Typed or keyed at an idle,
    /// verified-empty prompt under the input lease; capability `agent.ui.options`.
    #[serde(rename = "agent.ui.option", rename_all = "camelCase")]
    AgentUiOption {
        request_id: String,
        session_id: String,
        provider_id: String,
        generation: u64,
        /// `NativeUiPicker.id`.
        option: String,
        /// A `NativeUiPickerChoice.value`.
        value: String,
    },
    #[serde(rename = "agent.ui.cancel", rename_all = "camelCase")]
    AgentUiCancel {
        request_id: String,
        session_id: String,
        provider_id: String,
        generation: u64,
    },

    /// Read one provider lifecycle snapshot.  When `agent_id` is omitted the
    /// server resolves the session's last provider or returns a typed error.
    #[serde(rename = "agent.lifecycle.get", rename_all = "camelCase")]
    AgentLifecycleGet {
        request_id: String,
        session_id: String,
        #[serde(default)]
        workspace_id: Option<String>,
        #[serde(default)]
        agent_id: Option<String>,
    },

    /// Acquire input or resize authority for a shared local agent terminal.
    /// Client/device identity is derived from the authenticated WS connection.
    #[serde(rename = "agent.control.acquire", rename_all = "camelCase")]
    AgentControlAcquire {
        request_id: String,
        session_id: String,
        #[serde(default)]
        workspace_id: Option<String>,
        agent_id: String,
        channel: crate::agent_fleet::ControlChannel,
        /// With terminal.sharedInput, automatic recovery must not steal a lease.
        #[serde(default)]
        if_unowned: bool,
    },

    /// Release the exact generation returned by `agent.control.acquire`.
    #[serde(rename = "agent.control.release", rename_all = "camelCase")]
    AgentControlRelease {
        request_id: String,
        session_id: String,
        #[serde(default)]
        workspace_id: Option<String>,
        agent_id: String,
        channel: crate::agent_fleet::ControlChannel,
        generation: u64,
    },

    /// Force-terminate a single terminal's backing PTY/process. Used when a
    /// CLI-mode (`agentAttach`) terminal is torn down — e.g. leaving CLI mode
    /// for Hosted, or deleting the session it's attached to — so the spawned
    /// `claude --resume`/`codex resume` process doesn't keep running (and
    /// blocking a fresh attach) after the view that owned it is gone.
    /// A lead's sub-sessions are stopped too only with `stop_sub_sessions`, once the lead's stop
    /// is confirmed; otherwise they keep running as ordinary sessions.
    #[serde(rename = "terminal.kill", rename_all = "camelCase")]
    TerminalKill {
        terminal_id: String,
        #[serde(default, skip_serializing_if = "std::ops::Not::not")]
        stop_sub_sessions: bool,
        /// Correlated stop (capability `runtime.relay.v1`): answered with
        /// `terminal.kill.result` once the stop is confirmed, or an error.
        #[serde(default)]
        request_id: Option<String>,
        /// A different process now behind the terminal is never stopped.
        #[serde(default)]
        expected_incarnation: Option<String>,
    },

    /// Offer a pairing code so another device can claim a token from
    /// `POST {base}pair`. Only an already-authorized client can ask.
    #[serde(rename = "device.pair.start", rename_all = "camelCase")]
    DevicePairStart { request_id: String },

    #[serde(rename = "device.pair.cancel", rename_all = "camelCase")]
    DevicePairCancel { request_id: String },

    #[serde(rename = "device.list", rename_all = "camelCase")]
    DeviceList { request_id: String },

    /// Ask whether phones can reach this host, and at which addresses.
    #[serde(rename = "phone.access.get", rename_all = "camelCase")]
    PhoneAccessGet { request_id: String },

    /// The host names `~/.ssh/config` offers (Add machine's picker).
    #[serde(rename = "machine.hosts", rename_all = "camelCase")]
    MachineHosts { request_id: String },

    /// Look at a computer over ssh: its system, tmux, and whether `perch-core` is there.
    #[serde(rename = "machine.probe", rename_all = "camelCase")]
    MachineProbe {
        request_id: String,
        ssh_host: String,
    },

    /// Put `perch-core` on that computer (replacing a copy that is there), then look again.
    #[serde(rename = "machine.install", rename_all = "camelCase")]
    MachineInstall {
        request_id: String,
        ssh_host: String,
    },

    /// Revoke one paired device. Its token stops working immediately.
    #[serde(rename = "device.revoke", rename_all = "camelCase")]
    DeviceRevoke {
        request_id: String,
        device_id: String,
    },

    #[serde(rename = "settings.get")]
    SettingsGet {},

    #[serde(rename = "settings.update", rename_all = "camelCase")]
    SettingsUpdate { patch: Box<SettingsPatch> },

    #[serde(rename = "hosts.list")]
    HostsList {},

    #[serde(rename = "hosts.upsert", rename_all = "camelCase")]
    HostsUpsert { host: SshHostEntry },

    #[serde(rename = "hosts.delete", rename_all = "camelCase")]
    HostsDelete { id: String },

    /// Permanently delete a session: its messages, its DB row, any in-flight
    /// turn, its agent and its shells. Closing a tab sends this. A lead's live
    /// sub-sessions are stopped too only with `stop_sub_sessions`; otherwise
    /// (and from an older client) they become ordinary sessions in its place.
    #[serde(rename = "session.delete", rename_all = "camelCase")]
    SessionDelete {
        session_id: String,
        #[serde(default, skip_serializing_if = "std::ops::Not::not")]
        stop_sub_sessions: bool,
    },

    /// Request the persisted dockview layout blob for a session (Phase 3:
    /// Workspace → Tab → Pane model). The server never interprets the JSON —
    /// it's an opaque `dockview` `api.toJSON()` snapshot, only persisted and
    /// echoed back.
    #[serde(rename = "session.layout.get", rename_all = "camelCase")]
    SessionLayoutGet { session_id: String },

    /// Persist a session's dockview layout blob. Debounced client-side.
    #[serde(rename = "session.layout.set", rename_all = "camelCase")]
    SessionLayoutSet { session_id: String, layout: Value },

    /// User-set title override for a session (see `db::title_override`).
    /// Persists across the auto-title-from-first-message logic — once set,
    /// the user title always wins.
    #[serde(rename = "session.rename", rename_all = "camelCase")]
    SessionRename { session_id: String, title: String },

    /// List directories at `path` (or the user's home directory when absent)
    /// on the given host (local when absent/`"local"`), for the new-session
    /// cwd picker. `requestId` is echoed back on `fs.browse.result` so the
    /// client can match replies to in-flight requests (also relayed as a
    /// single-shot unicast through the hub for federated hosts).
    #[serde(rename = "fs.browse", rename_all = "camelCase")]
    FsBrowse {
        request_id: String,
        #[serde(default)]
        host_id: Option<String>,
        #[serde(default)]
        path: Option<String>,
    },

    /// List one lazy level of an already-authorized durable workspace. The
    /// path is always workspace-relative; the server resolves the root from
    /// `workspaceId` and never accepts a caller-supplied filesystem root.
    #[serde(rename = "fs.tree", rename_all = "camelCase")]
    FsTree {
        request_id: String,
        workspace_id: String,
        #[serde(default)]
        path: Option<String>,
    },

    #[serde(rename = "fs.search", rename_all = "camelCase")]
    FsSearch {
        request_id: String,
        workspace_id: String,
        query: String,
        /// This viewer's recently opened files, most recent first: they break ranking ties, and an
        /// empty `query` lists them (`fs.search.recent.v1`). Older peers ignore it.
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        recent: Vec<String>,
    },

    #[serde(rename = "fs.extract", rename_all = "camelCase")]
    FsExtract {
        request_id: String,
        workspace_id: String,
        path: String,
    },

    /// Create / rename / delete one entry of a durable workspace. Paths are
    /// workspace-relative; `to` is the new path for `rename`/`copy`. Never overwrites.
    #[serde(rename = "fs.mutate", rename_all = "camelCase")]
    FsMutate {
        request_id: String,
        workspace_id: String,
        op: FsMutateOp,
        path: String,
        #[serde(default)]
        to: Option<String>,
    },

    /// Read one bounded UTF-8 text file from a durable workspace.
    #[serde(rename = "fs.read", rename_all = "camelCase")]
    FsRead {
        request_id: String,
        workspace_id: String,
        path: String,
    },

    /// One bounded chunk (at most 1 MiB) of any regular workspace file, for
    /// media and downloads relayed by a hub (capability `fs.content.v1`).
    /// Answered with `fs.content.chunk` or `fs.error` (`conflict` when the
    /// file's version is no longer `expected_version`).
    #[serde(rename = "fs.content.read", rename_all = "camelCase")]
    FsContentRead {
        request_id: String,
        workspace_id: String,
        path: String,
        offset: u64,
        length: u64,
        #[serde(default)]
        expected_version: Option<String>,
    },

    /// Return a bounded, classified preview. Binary/image results contain
    /// metadata only; HTML results carry an explicit sandbox requirement.
    #[serde(rename = "fs.preview", rename_all = "camelCase")]
    FsPreview {
        request_id: String,
        workspace_id: String,
        path: String,
    },

    /// Which of a chat message's link targets (`hrefs`, as written) name an existing regular
    /// file inside the workspace (capability `fs.links`). Answered with `fs.links.result`.
    #[serde(rename = "fs.links", rename_all = "camelCase")]
    FsLinks {
        request_id: String,
        workspace_id: String,
        hrefs: Vec<String>,
    },

    /// Atomically save bounded text with optimistic version checking. An
    /// omitted version means create-only and never permits clobbering a file.
    #[serde(rename = "fs.write", rename_all = "camelCase")]
    FsWrite {
        request_id: String,
        workspace_id: String,
        path: String,
        content: String,
        #[serde(default)]
        expected_version: Option<String>,
        /// Revision of the durable draft being saved. The server checks this
        /// before writing and reconciles the same revision after publication.
        #[serde(default)]
        expected_buffer_revision: Option<u64>,
    },

    /// List the bounded set of durable editor buffers for a workspace.
    #[serde(rename = "fs.buffer.list", rename_all = "camelCase")]
    FsBufferList {
        request_id: String,
        workspace_id: String,
    },

    /// Fetch one durable editor buffer, creating a clean baseline row when
    /// this is the first open of the path.
    #[serde(rename = "fs.buffer.get", rename_all = "camelCase")]
    FsBufferGet {
        request_id: String,
        workspace_id: String,
        path: String,
    },

    /// Persist a bounded draft with optimistic revision checking. When
    /// supplied, `baseContent` is the original bounded text used for merge
    /// and compare after external changes.
    #[serde(rename = "fs.buffer.set", rename_all = "camelCase")]
    FsBufferSet {
        request_id: String,
        workspace_id: String,
        path: String,
        content: String,
        #[serde(default)]
        base_content: Option<String>,
        #[serde(default)]
        expected_buffer_revision: Option<u64>,
    },

    /// Close a durable editor buffer. Dirty/conflicted drafts require an
    /// explicit discard flag and the current buffer revision.
    #[serde(rename = "fs.buffer.close", rename_all = "camelCase")]
    FsBufferClose {
        request_id: String,
        workspace_id: String,
        path: String,
        #[serde(default)]
        expected_buffer_revision: Option<u64>,
        #[serde(default)]
        discard: bool,
    },

    /// Request the complete Git status for an already-authorized workspace.
    /// `hostId` is present for federated routing; the owning host resolves the
    /// workspace root and never accepts a caller-supplied filesystem path.
    #[serde(rename = "git.status", rename_all = "camelCase")]
    GitStatus {
        request_id: String,
        workspace_id: String,
        /// Restrict lastAgentTurn to this session within the workspace.
        #[serde(default)]
        session_id: Option<String>,
        #[serde(default)]
        host_id: Option<String>,
        #[serde(default)]
        include_ignored: bool,
    },

    /// List local and remote refs that are valid bases for `git.diff` and
    /// review anchoring. Ref names are returned by the owning workspace.
    #[serde(rename = "git.refs", rename_all = "camelCase")]
    GitRefs {
        request_id: String,
        workspace_id: String,
        #[serde(default)]
        host_id: Option<String>,
    },

    /// Compare one workspace against a selected Git base. Compare targets are
    /// tagged objects (`{"kind":"compare","base":"main"}`) so a branch
    /// name can never be confused with a mode keyword.
    #[serde(rename = "git.diff", rename_all = "camelCase")]
    GitDiff {
        request_id: String,
        workspace_id: String,
        #[serde(default)]
        host_id: Option<String>,
        target: DiffTarget,
        #[serde(default = "default_true")]
        include_untracked: bool,
        #[serde(default)]
        ignore_whitespace: bool,
        #[serde(default)]
        context_lines: Option<u32>,
        #[serde(default)]
        path: Option<String>,
        /// With `path`: a renamed file's old path, so it reads as one rename.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        old_path: Option<String>,
    },

    /// Stage exact authorized paths or one validated patch. Exactly one of
    /// `paths` and `patch` must be supplied.
    #[serde(rename = "git.stage", rename_all = "camelCase")]
    GitStage {
        request_id: String,
        workspace_id: String,
        #[serde(default)]
        host_id: Option<String>,
        #[serde(default)]
        paths: Option<Vec<String>>,
        #[serde(default)]
        patch: Option<String>,
    },

    #[serde(rename = "git.unstage", rename_all = "camelCase")]
    GitUnstage {
        request_id: String,
        workspace_id: String,
        #[serde(default)]
        host_id: Option<String>,
        #[serde(default)]
        paths: Option<Vec<String>>,
        #[serde(default)]
        patch: Option<String>,
    },

    /// Capture a durable, path-bound confirmation receipt before discard.
    #[serde(rename = "git.discard.preview", rename_all = "camelCase")]
    GitDiscardPreview {
        request_id: String,
        workspace_id: String,
        #[serde(default)]
        host_id: Option<String>,
        mode: DiscardMode,
        paths: Vec<String>,
    },

    /// Execute a previously previewed discard. The server looks up and
    /// invalidates the receipt atomically after rechecking its fingerprint.
    #[serde(rename = "git.discard", rename_all = "camelCase")]
    GitDiscard {
        request_id: String,
        workspace_id: String,
        #[serde(default)]
        host_id: Option<String>,
        preview_id: String,
    },

    #[serde(rename = "git.commit.preview", rename_all = "camelCase")]
    GitCommitPreview {
        request_id: String,
        workspace_id: String,
        #[serde(default)]
        host_id: Option<String>,
        message: String,
    },

    #[serde(rename = "git.commit", rename_all = "camelCase")]
    GitCommit {
        request_id: String,
        workspace_id: String,
        #[serde(default)]
        host_id: Option<String>,
        preview_id: String,
        message: String,
    },

    /// Durable inline review comment lifecycle. The server reads the
    /// authorized file/diff at `baseRevision` and derives the stored anchor.
    #[serde(rename = "review.list", rename_all = "camelCase")]
    ReviewList {
        request_id: String,
        workspace_id: String,
        #[serde(default)]
        host_id: Option<String>,
    },

    #[serde(rename = "review.create", rename_all = "camelCase")]
    ReviewCreate {
        request_id: String,
        workspace_id: String,
        #[serde(default)]
        host_id: Option<String>,
        id: String,
        #[serde(default)]
        session_id: Option<String>,
        #[serde(default)]
        agent_id: Option<String>,
        path: String,
        /// Diff/file base selector used to derive the anchor source. The
        /// server re-reads this target and rejects a stale `baseRevision`.
        base: DiffTarget,
        base_revision: String,
        side: crate::review::ReviewSide,
        range: crate::review::LineRange,
        body: String,
    },

    #[serde(rename = "review.update", rename_all = "camelCase")]
    ReviewUpdate {
        request_id: String,
        workspace_id: String,
        #[serde(default)]
        host_id: Option<String>,
        comment_id: String,
        body: String,
        expected_version: u64,
    },

    #[serde(rename = "review.resolve", rename_all = "camelCase")]
    ReviewResolve {
        request_id: String,
        workspace_id: String,
        #[serde(default)]
        host_id: Option<String>,
        comment_id: String,
        resolved: bool,
        expected_version: u64,
    },

    #[serde(rename = "review.delete", rename_all = "camelCase")]
    ReviewDelete {
        request_id: String,
        workspace_id: String,
        #[serde(default)]
        host_id: Option<String>,
        comment_id: String,
        expected_version: u64,
    },

    #[serde(rename = "review.batch.preview", rename_all = "camelCase")]
    ReviewBatchPreview {
        request_id: String,
        workspace_id: String,
        #[serde(default)]
        host_id: Option<String>,
        send_operation_id: String,
        #[serde(default)]
        target_session_id: Option<String>,
        #[serde(default)]
        target_agent_id: Option<String>,
        /// Revision of the source snapshot shown to the user. Older clients
        /// may omit it; the server then rejects the preview unless it can
        /// derive an exact revision from the selected comments.
        #[serde(default)]
        current_revision: String,
        #[serde(default)]
        instruction: String,
    },

    #[serde(rename = "review.batch.send", rename_all = "camelCase")]
    ReviewBatchSend {
        request_id: String,
        workspace_id: String,
        #[serde(default)]
        host_id: Option<String>,
        packet_id: String,
        send_operation_id: String,
    },

    /// List every git worktree of the repo containing `repoPath` (Wave 2 —
    /// ported from herdr, see `worktree.rs`). Request-correlated exactly like
    /// `fs.browse`: `requestId` comes back on `worktree.list.result`, and the
    /// hub relays the single reply to the originating connection via
    /// `PendingKey::Worktree`.
    #[serde(rename = "worktree.list", rename_all = "camelCase")]
    WorktreeList {
        request_id: String,
        #[serde(default)]
        host_id: Option<String>,
        repo_path: String,
    },

    /// Create a linked worktree for `branch`. `newBranch` is a hint: when the
    /// branch already exists locally the existing-branch form is used anyway
    /// (herdr's `run_worktree_add_command` behavior). `path` overrides the
    /// default `~/.perch/worktrees/<repo-name>/<branch-slug>` location.
    /// Replies with `worktree.done` or `worktree.error`.
    ///
    /// Capability `worktree.startFrom` adds: an empty `branch` derived from
    /// `name` (the task name, suffixed `-2`… on conflict), and `startFrom`,
    /// the new branch's start point (local branch, `remote/branch` — fetched
    /// first — or commit; absent = the repo's base ref).
    #[serde(rename = "worktree.create", rename_all = "camelCase")]
    WorktreeCreate {
        request_id: String,
        #[serde(default)]
        host_id: Option<String>,
        repo_path: String,
        #[serde(default)]
        branch: String,
        #[serde(default)]
        new_branch: bool,
        #[serde(default)]
        path: Option<String>,
        #[serde(default)]
        name: Option<String>,
        #[serde(default)]
        start_from: Option<String>,
        /// Nest the new workspace under this one (capability `workspace.nest`).
        #[serde(default)]
        parent_workspace_id: Option<String>,
        /// Run the project's setup command in the new checkout (`project.setup.v1`): the command
        /// exactly as the form showed it. A saved command that differs runs nothing.
        #[serde(default)]
        run_setup: Option<String>,
        /// With `runSetup`: the folder the form showed it running in. A checkout made anywhere else runs
        /// nothing.
        #[serde(default)]
        setup_folder: Option<String>,
    },

    /// Remove the worktree checked out at `path`. Refused with
    /// `worktree.error { dirty: true }` when the checkout has uncommitted or
    /// untracked files and `force` is false (herdr's dirty guard). `repoPath`
    /// identifies the owning repo (`git -C <repoPath> worktree remove …`).
    #[serde(rename = "worktree.remove", rename_all = "camelCase")]
    WorktreeRemove {
        request_id: String,
        #[serde(default)]
        host_id: Option<String>,
        repo_path: String,
        path: String,
        #[serde(default)]
        force: bool,
        /// Also delete the checkout's branch (capability `worktree.delete`).
        /// Unmerged work is kept and reported as `preservedBranch`.
        #[serde(default)]
        delete_branch: bool,
    },

    /// Force-delete a branch a delete preserved, after review. Refused when
    /// the branch no longer points at `expectedHead` or is checked out.
    /// Replies `worktree.done { action: "branchDelete", path: branch }`.
    #[serde(rename = "worktree.branch.delete", rename_all = "camelCase")]
    WorktreeBranchDelete {
        request_id: String,
        #[serde(default)]
        host_id: Option<String>,
        repo_path: String,
        branch: String,
        expected_head: String,
    },

    /// Start a background create (capability `worktree.job`; a hub relays it
    /// to `hostId`). Same inputs as `worktree.create`; replies at once with
    /// `worktree.job.started` or `worktree.error`, then progress arrives as
    /// `worktree.jobs` broadcasts.
    #[serde(rename = "worktree.job.start", rename_all = "camelCase")]
    WorktreeJobStart {
        request_id: String,
        repo_path: String,
        #[serde(default)]
        branch: String,
        #[serde(default)]
        new_branch: bool,
        #[serde(default)]
        path: Option<String>,
        #[serde(default)]
        name: Option<String>,
        #[serde(default)]
        start_from: Option<String>,
        #[serde(default)]
        parent_workspace_id: Option<String>,
        /// A remote host's job: routed there by the hub, never run here.
        #[serde(default)]
        host_id: Option<String>,
        /// As `worktree.create`'s: the setup command the form showed (`project.setup.v1`).
        #[serde(default)]
        run_setup: Option<String>,
        /// As `worktree.create`'s: the folder the form showed setup running in.
        #[serde(default)]
        setup_folder: Option<String>,
    },

    /// Cancel a running job: git is killed and anything the job created (the
    /// checkout, its admin entry, a new branch) is removed.
    #[serde(rename = "worktree.job.cancel", rename_all = "camelCase")]
    WorktreeJobCancel { job_id: String },

    /// Re-run a failed job with the same inputs.
    #[serde(rename = "worktree.job.retry", rename_all = "camelCase")]
    WorktreeJobRetry { job_id: String },

    /// Drop a failed job from the list.
    #[serde(rename = "worktree.job.dismiss", rename_all = "camelCase")]
    WorktreeJobDismiss { job_id: String },

    /// Scan this computer for leftovers (capability `storage.v1`, a person's own computer only).
    /// Starts a scan, or a new one after one finished; ignored while one runs. Progress and the
    /// result arrive as `storage.state`.
    #[serde(rename = "storage.scan")]
    StorageScan {},

    /// Stop a running scan. The last finished scan stays.
    #[serde(rename = "storage.cancel")]
    StorageCancel {},

    /// Delete these items of the latest scan, each checked again just before. Ids only, never
    /// paths; an id the latest scan does not have is refused.
    #[serde(rename = "storage.clean", rename_all = "camelCase")]
    StorageClean { ids: Vec<String> },

    /// List durable projects on one host.  The request id is echoed by the
    /// response so concurrent sidebar refreshes cannot race each other.
    #[serde(rename = "project.list", rename_all = "camelCase")]
    ProjectList {
        request_id: String,
        #[serde(default)]
        host_id: Option<String>,
    },

    /// Create (or idempotently look up) a project for a canonical local path.
    #[serde(rename = "project.create", rename_all = "camelCase")]
    ProjectCreate {
        request_id: String,
        #[serde(default)]
        host_id: Option<String>,
        path: String,
        #[serde(default)]
        name: Option<String>,
    },

    /// Replace the project's saved Run commands (`project.commands.v1`), kept in its settings
    /// as `commands`. Saving runs nothing: Run still asks first.
    #[serde(rename = "project.commands", rename_all = "camelCase")]
    ProjectCommands {
        request_id: String,
        project_id: String,
        commands: Vec<String>,
    },

    /// Set the project's worktree setup command (`project.setup.v1`), kept in its settings as
    /// `worktreeSetup` (`{command, forAgents}`); no `command` clears it. Saving runs nothing. A new
    /// checkout runs it when its create form showed it, and, with `forAgents`, for `perch spawn
    /// --worktree`. Replies with `project.updated`.
    #[serde(rename = "project.setup", rename_all = "camelCase")]
    ProjectSetup {
        request_id: String,
        project_id: String,
        #[serde(default)]
        command: Option<String>,
        #[serde(default)]
        for_agents: bool,
    },

    #[serde(rename = "project.rename", rename_all = "camelCase")]
    ProjectRename {
        request_id: String,
        project_id: String,
        name: String,
    },

    /// Delete a project and its sessions; the folder stays on disk.
    #[serde(rename = "project.remove", rename_all = "camelCase")]
    ProjectRemove {
        request_id: String,
        project_id: String,
    },

    #[serde(rename = "project.focus", rename_all = "camelCase")]
    ProjectFocus {
        request_id: String,
        project_id: String,
    },

    /// Return a coherent projects/workspaces/active selection snapshot.  A
    /// boot epoch plus revision lets a reconnecting client discard stale
    /// frames from a previous process lifetime.
    #[serde(rename = "workspace.snapshot", rename_all = "camelCase")]
    WorkspaceSnapshot {
        request_id: String,
        #[serde(default)]
        host_id: Option<String>,
        #[serde(default)]
        project_id: Option<String>,
    },

    #[serde(rename = "workspace.focus", rename_all = "camelCase")]
    WorkspaceFocus {
        request_id: String,
        workspace_id: String,
    },

    #[serde(rename = "workspace.rename", rename_all = "camelCase")]
    WorkspaceRename {
        request_id: String,
        workspace_id: String,
        name: String,
    },

    /// Pin a workspace to the top of its project, or unpin it.
    #[serde(rename = "workspace.pin", rename_all = "camelCase")]
    WorkspacePin {
        request_id: String,
        workspace_id: String,
        pinned: bool,
    },

    /// Show or hide a linked worktree's workspace in the sidebar.
    #[serde(rename = "workspace.visibility", rename_all = "camelCase")]
    WorkspaceVisibility {
        request_id: String,
        workspace_id: String,
        hidden: bool,
    },

    /// Nest a linked worktree's workspace under another of the same project
    /// (sidebar grouping only); absent `parentWorkspaceId` = top level.
    #[serde(rename = "workspace.nest", rename_all = "camelCase")]
    WorkspaceNest {
        request_id: String,
        workspace_id: String,
        #[serde(default)]
        parent_workspace_id: Option<String>,
    },

    /// Replace a local workspace's shared tabs (capability `workspace.tabs.v1`,
    /// `shared_tabs.rs`): its strip of tab ids and its split sets. With
    /// `baseRevision` not current nothing is stored and only the sender gets the
    /// current row (`conflict`); else a `workspace.tabs` broadcast answers it.
    #[serde(rename = "workspace.tabs.set", rename_all = "camelCase")]
    WorkspaceTabsSet {
        request_id: String,
        workspace_id: String,
        #[serde(default)]
        base_revision: Option<u64>,
        #[serde(default)]
        strip: Vec<String>,
        #[serde(default)]
        sets: Vec<serde_json::Value>,
    },

    /// Replace the core's sidebar order (capability `workspace.order.v1`).
    /// Each list that is present replaces the stored one (last write wins);
    /// absent lists are untouched. Answered by a `workspace.order` broadcast.
    #[serde(rename = "workspace.order.set", rename_all = "camelCase")]
    WorkspaceOrderSet {
        request_id: String,
        #[serde(default)]
        host_id: Option<String>,
        #[serde(default)]
        projects: Option<Vec<String>>,
        #[serde(default)]
        sessions: Option<Vec<String>>,
    },

    /// Restore a sleeping workspace's metadata state. This first slice does
    /// not advertise sleep itself and never starts an agent as a side effect.
    #[serde(rename = "workspace.restore", rename_all = "camelCase")]
    WorkspaceRestore {
        request_id: String,
        workspace_id: String,
    },
}

// ---------------------------------------------------------------------------
// Server -> Client
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type")]
pub enum ServerMessage {
    #[serde(rename = "context.preview.result", rename_all = "camelCase")]
    ContextPreviewResult {
        request_id: String,
        packet: ContextPacket,
        agents: Vec<ContextAgent>,
    },
    #[serde(rename = "session.created", rename_all = "camelCase")]
    SessionCreated { session_id: String },

    #[serde(rename = "session.list", rename_all = "camelCase")]
    SessionList {
        sessions: Vec<SessionSummary>,
        /// Only for a hub that asked (`withUnlisted`): ids of sessions not listed because nothing
        /// has run in them yet. The hub routes their panes and shows them to no one.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        unlisted_session_ids: Option<Vec<String>>,
        /// Only on a hub's broadcast: the host whose own fresh list it carries. Other hosts' rows
        /// in it may be from before a disconnect, so only this host's are current.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        refreshed_host_id: Option<String>,
    },

    #[serde(rename = "session.updated", rename_all = "camelCase")]
    SessionUpdated { session: SessionSummary },

    /// Every unresolved, undismissed attention event of the last week, newest
    /// first (at most 100). Broadcast whenever one changes, and in reply to
    /// `attention.list`. Local host only.
    #[serde(rename = "attention.snapshot", rename_all = "camelCase")]
    AttentionSnapshot { events: Vec<AttentionEvent> },

    /// Reply to `browser.suggest`: the engine's completions, best first.
    #[serde(rename = "browser.suggest.result", rename_all = "camelCase")]
    BrowserSuggestResult {
        request_id: String,
        suggestions: Vec<String>,
    },

    /// Reply to `browser.notes.list`, `.save`, `.delete` and `.share` (capability `browser.notes.v1`): the notes of
    /// the page asked about (`pageId`), or of the whole workspace, oldest first. `saved` names the note a save made
    /// or changed.
    #[serde(rename = "browser.notes.result", rename_all = "camelCase")]
    BrowserNotesResult {
        request_id: String,
        workspace_id: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        page_id: Option<String>,
        notes: Vec<BrowserNote>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        saved: Option<String>,
    },

    /// Reply to `browser.notes.picture`: the note's picture and drawing as base64 PNG, when it has them.
    #[serde(rename = "browser.notes.picture.result", rename_all = "camelCase")]
    BrowserNotesPictureResult {
        request_id: String,
        note_id: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        picture: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        drawing: Option<String>,
    },

    /// Reply to `instructions.get` and `instructions.set`: what is stored for the scope.
    /// `revision` is 0 until something was saved; `error` explains a refused request.
    #[serde(rename = "instructions.state", rename_all = "camelCase")]
    InstructionsState {
        request_id: String,
        scope: String,
        id: String,
        text: String,
        folders: Vec<String>,
        revision: u64,
        max_chars: u32,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        error: Option<String>,
    },

    /// Reply to `mods.list` and `mods.set`: every mod, the setting, whether mods are off, and the mods
    /// folder. `error` explains a refusal.
    #[serde(rename = "mods.state", rename_all = "camelCase")]
    ModsState {
        request_id: String,
        mods: Vec<crate::mods::ModInfo>,
        /// The window layouts in `layouts/`, and the one chosen (absent: stock Perch).
        #[serde(default)]
        layouts: Vec<crate::layouts::LayoutInfo>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        layout: Option<String>,
        /// Stock screens the person replaced with one of their packages: `stock:<name>` → mod id
        /// (`layouts::uses`). Empty while mods are off.
        #[serde(default, skip_serializing_if = "std::collections::BTreeMap::is_empty")]
        uses: std::collections::BTreeMap<String, String>,
        /// The theme files in `themes/`, offered to layouts and Settings by file name.
        #[serde(default)]
        themes: Vec<crate::layouts::ThemeInfo>,
        policy: crate::mods::Policy,
        safe_mode: bool,
        folder: String,
        /// The core computer's home folder (`home()` for a mod); empty when unknown.
        #[serde(default)]
        home: String,
        /// `keys.json` and `programs.json` beside `mods/` (checked), and why one was refused.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        keys: Option<serde_json::Value>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        keys_error: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        programs: Option<serde_json::Value>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        programs_error: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        error: Option<String>,
    },

    /// Broadcast when the mods folder or a mod's state changed (written, edited, turned off).
    /// Clients ask again with `mods.list`.
    #[serde(rename = "mods.changed")]
    ModsChanged {},

    /// Broadcast when an agent's `perch open` asks the person's window to show a file of its
    /// Workspace (`path`, at `line` when given) or, with `diff`, its changes (narrowed to `path`).
    /// Capability `open.v1`. The window shows it without taking focus; a client that does not know
    /// the message ignores it.
    #[serde(rename = "open.request", rename_all = "camelCase")]
    OpenRequest {
        workspace_id: String,
        session_id: String,
        /// Relative to the Workspace's folder.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        path: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        line: Option<u32>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        diff: Option<bool>,
    },

    /// Broadcast when `perch mod open` asks the person's screen to show a mod.
    #[serde(rename = "mods.open", rename_all = "camelCase")]
    ModsOpen { mod_id: String },

    /// Broadcast when `perch mod dom` wants to see what a mod (or `app`, the whole page) drew; the
    /// person's page answers with `mods.snapshot` (capability `mods.snapshot.v1`). With `command`
    /// (`perch mod do`) the page runs that app command with `args` instead (`list` answers with the
    /// commands, as JSON in `text`).
    /// `viewer` (capability `mods.report.v2`) is the one connection the request is for: the core
    /// sends it only there. `instance` names one copy of the mod; a page without it stays silent.
    #[serde(rename = "mods.snapshot.request", rename_all = "camelCase")]
    ModsSnapshotRequest {
        request_id: String,
        mod_id: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        command: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        args: Option<serde_json::Value>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        viewer: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        instance: Option<String>,
    },

    /// Reply to `memory.list`, `memory.set` and `memory.delete`: the Project's memory index,
    /// by name, after the request. `name` repeats the file a set or delete was about;
    /// `conflict` is true when it was refused because the file is not at the base revision
    /// (read it again); `error` explains any refusal.
    #[serde(rename = "memory.state", rename_all = "camelCase")]
    MemoryState {
        request_id: String,
        project_id: String,
        files: Vec<MemoryEntry>,
        max_files: u32,
        max_chars: u32,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        name: Option<String>,
        #[serde(default, skip_serializing_if = "std::ops::Not::not")]
        conflict: bool,
        /// True when the Project's agents are not to use its memory (`memory.enable`). Absent
        /// from an older core, which means on.
        #[serde(default, skip_serializing_if = "std::ops::Not::not")]
        off: bool,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        error: Option<String>,
    },

    /// Reply to `memory.get`: the file, or `error` (no such file, or the Project is not here).
    #[serde(rename = "memory.file", rename_all = "camelCase")]
    MemoryFileState {
        request_id: String,
        project_id: String,
        name: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        file: Option<MemoryFile>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        error: Option<String>,
    },

    /// Reply to `project.overview.get`: the non-empty groups in display order. `error` explains a
    /// refusal (the Project is not on this core); groups are then empty.
    #[serde(rename = "project.overview", rename_all = "camelCase")]
    ProjectOverview {
        request_id: String,
        project_id: String,
        groups: Vec<OverviewGroup>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        error: Option<String>,
    },

    /// Reply to `crew.get`: the session's family, newest traffic first.
    #[serde(rename = "crew.state", rename_all = "camelCase")]
    CrewState {
        request_id: String,
        session_id: String,
        rows: Vec<CrewRow>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        error: Option<String>,
    },

    /// Reply to `crew.act`. `outcome`: `queued`, `sent` (handed to the provider, its answer awaited,
    /// not final), `confirmed`, `not_confirmed` (it may have taken effect; never retried) or
    /// `refused` (nothing was done; `reason` says why). `done` is false only for `sent`.
    #[serde(rename = "crew.act.result", rename_all = "camelCase")]
    CrewActResult {
        request_id: String,
        session_id: String,
        child_session_id: String,
        action: String,
        outcome: String,
        #[serde(default, skip_serializing_if = "String::is_empty")]
        reason: String,
        done: bool,
    },

    /// Reply to `suggestions.get`: the cards still worth showing, oldest first.
    #[serde(rename = "suggestions.state", rename_all = "camelCase")]
    SuggestionsState {
        request_id: String,
        session_id: String,
        cards: Vec<SuggestionCard>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        error: Option<String>,
    },

    /// Reply to `suggestion.act`. `outcome`: `started` (every task asked for was started), `partial`
    /// (some were, `results` says which and why not), `refused` (nothing was done; `reason` says
    /// why), `handed` or `dismissed`.
    #[serde(rename = "suggestion.act.result", rename_all = "camelCase")]
    SuggestionActResult {
        request_id: String,
        session_id: String,
        action: String,
        outcome: String,
        #[serde(default, skip_serializing_if = "String::is_empty")]
        reason: String,
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        results: Vec<SuggestionResult>,
    },

    /// Broadcast when a lead's suggested-task cards changed (one was added, answered or its sub-session
    /// settled). Clients showing that chat ask again with `suggestions.get`.
    #[serde(rename = "suggestions.changed", rename_all = "camelCase")]
    SuggestionsChanged { session_id: String },

    /// Reply to `inbound.get`: the session's mode and what it holds for its person, oldest first.
    #[serde(rename = "inbound.state", rename_all = "camelCase")]
    InboundState {
        request_id: String,
        session_id: String,
        mode: String,
        held: Vec<HeldMessage>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        error: Option<String>,
        /// For a bot's lead (capability `bots.v1`), when the request or its connection opted in: the
        /// bot's latest posts and every one still waiting for the person, oldest first.
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        posts: Vec<BotPost>,
        /// The session leads a bot that is stopped: its posts are answered and its suggested tasks
        /// dismissed without the input lease, which no view can hold then.
        #[serde(default, skip_serializing_if = "std::ops::Not::not")]
        stopped: bool,
    },

    /// Reply to `inbound.act`. `outcome`: `done` or `refused` (nothing changed; `reason` says why).
    /// `count` is how many messages the action moved.
    #[serde(rename = "inbound.act.result", rename_all = "camelCase")]
    InboundActResult {
        request_id: String,
        session_id: String,
        action: String,
        outcome: String,
        #[serde(default, skip_serializing_if = "String::is_empty")]
        reason: String,
        #[serde(default)]
        count: u32,
    },

    /// Broadcast when a session's inbound mode or its held messages changed. Clients showing it ask
    /// again with `inbound.get`.
    #[serde(rename = "inbound.changed", rename_all = "camelCase")]
    InboundChanged { session_id: String },

    /// Reply to every `bots.*` request but `bots.secret.set`: all of this core's bots. `saved` is
    /// the id of the bot a `bots.save` kept; `error` says why a request changed nothing.
    #[serde(rename = "bots.state", rename_all = "camelCase")]
    BotsState {
        request_id: String,
        bots: Vec<BotInfo>,
        /// The effort levels each agent takes; an agent not listed has no effort setting.
        #[serde(default, skip_serializing_if = "std::collections::BTreeMap::is_empty")]
        efforts: std::collections::BTreeMap<String, Vec<String>>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        saved: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        error: Option<String>,
        /// The Projects a bot's job can run in (each a Git repository on this computer), by id; the form lists
        /// only these. Absent from an older core.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        job_projects: Option<Vec<String>>,
    },

    /// Reply to `bots.secret.set`: whether the slot now holds a secret, never the secret.
    #[serde(rename = "bots.secret.state", rename_all = "camelCase")]
    BotsSecretState {
        request_id: String,
        bot_id: String,
        source: String,
        slot: String,
        set: bool,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        error: Option<String>,
    },

    /// Sent when a bot was saved, started, stopped or deleted, only to a connection that sent
    /// `bots.list` (an older client is sent nothing new); it asks again.
    #[serde(rename = "bots.changed")]
    BotsChanged {},

    /// One agent command for one page, sent only to the connection that reported it (capability
    /// `browser.agent.v1`). The window runs `script` in the page's isolated content world `perch-agent` (for
    /// `shot`, to find the element's box, then takes WebKit's picture of the page alone) and answers
    /// `browser.result`. It never makes a view for it: a page without one answers `page_not_shown`.
    #[serde(rename = "browser.command", rename_all = "camelCase")]
    BrowserCommand {
        request_id: String,
        page_id: String,
        /// The window's own key for the page, as its `browser.pages` named it.
        key: String,
        verb: String,
        /// The verb's arguments; for a window that runs only the page script it ships (`browser.own-scripts.v1`),
        /// the script's JSON call too (`call`).
        #[serde(default)]
        args: serde_json::Value,
        /// The page script, for a window that does not build its own; absent for one that does.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        script: Option<String>,
        /// The agent's session it is for: a window that saw that session stopped runs nothing of it (`stopped`).
        #[serde(default, skip_serializing_if = "Option::is_none")]
        session_id: Option<String>,
    },

    /// The core took a Stop of `session_id`'s runs (every run's, without one), told to each window that acts behind
    /// every `browser.command` it sent that window before: a window that holds the session's commands since its own Stop
    /// lets later ones run, which the core sent only once the person allowed the run again.
    #[serde(rename = "browser.stopped", rename_all = "camelCase")]
    BrowserStopped {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        session_id: Option<String>,
    },

    /// What an agent did in a page, for the person's windows: only connections that sent `browser.pages` get it.
    #[serde(rename = "browser.activity", rename_all = "camelCase")]
    BrowserActivity {
        page_id: String,
        session_id: String,
        agent: String,
        verb: String,
        summary: String,
        at: u64,
    },

    /// An agent's `perch browser open` made browser tab `key` in its workspace (capability `browser.agent.v1`, only to
    /// connections that sent `browser.pages` with capability `browser.act.v1`, before the tab reaches the shared tabs, and again to one
    /// that first sends it later): the window starts it at `url`, in the agents' WebKit data store (a fresh page: one of its own that keeps
    /// nothing), which shares nothing with the person's logins.
    #[serde(rename = "browser.agent.open", rename_all = "camelCase")]
    BrowserAgentOpen {
        key: String,
        workspace_id: String,
        session_id: String,
        url: String,
        /// The window answers `browser.result` under it: ok when it makes the page, else why not
        /// (`no_window_grant`: the person allowed the run that site nowhere in this window). Absent when a window that
        /// reports later is told.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        request_id: Option<String>,
    },

    /// A card asking the person to let an agent go on (capability `agent.consent.v1`, only to viewers that sent
    /// `agent.consent.watch`). The core wrote its words; a viewer draws them as they are, with `allowLabel` and Not now,
    /// and answers `agent.consent.answer` once. It closes by `agent.consent.closed`, at `expiresAt` at the latest.
    #[serde(rename = "agent.consent.request", rename_all = "camelCase")]
    AgentConsentRequest {
        request_id: String,
        session_id: String,
        agent: String,
        workspace_id: String,
        target: ConsentTarget,
        /// `observe`, `act`, `upload` or `pictures`.
        class: String,
        title: String,
        detail: String,
        allow_label: String,
        expires_at: u64,
        /// The card may be answered `allow_project`, for this Project: a local page's card, told only to a viewer with
        /// `agent.consent.project.v1`.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        project: Option<ConsentProject>,
    },

    /// A card closed everywhere: `allowed`, `not_now`, `not_answered` or `stopped`.
    #[serde(rename = "agent.consent.closed", rename_all = "camelCase")]
    AgentConsentClosed { request_id: String, outcome: String },

    /// Every live grant, whole on every change: what the agent bars show (with Stop).
    #[serde(rename = "agent.consent.grants", rename_all = "camelCase")]
    AgentConsentGrants {
        #[serde(default)]
        grants: Vec<ConsentGrant>,
        /// The Projects whose runs may use local pages without a card, for a viewer with
        /// `agent.consent.project.v1`.
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        projects: Vec<ConsentProject>,
    },

    /// Reply to `browser.history.search`, best match first.
    #[serde(rename = "browser.history.result", rename_all = "camelCase")]
    BrowserHistoryResult {
        request_id: String,
        entries: Vec<BrowserHistoryEntry>,
    },

    /// Broadcast to every connection (mirrors `hosts.updated`'s fan-out via
    /// `hub_events_tx`) when a session is permanently deleted, since the row
    /// backing a normal `session.updated` no longer exists to look up. Client
    /// state removes the session from its local list on receipt regardless
    /// of which tab/connection issued the `session.delete`.
    #[serde(rename = "session.deleted", rename_all = "camelCase")]
    SessionDeleted { session_id: String },

    #[serde(rename = "server.info", rename_all = "camelCase")]
    ServerInfo {
        hostname: String,
        is_ssh: bool,
        platform: String,
        /// The user's real terminal appearance — their iTerm2 default
        /// profile's font and full ANSI palette — so CLI-mode panes look like
        /// their terminal instead of like perch's UI theme. Absent when it
        /// couldn't be read; the client then uses xterm's stock defaults,
        /// never perch's palette. See `iterm_profile.rs`.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        terminal_profile: Option<TerminalProfile>,
        /// Additive protocol version and capability discovery. New clients
        /// must gate project/workspace calls on these fields.
        #[serde(default)]
        protocol_version: u32,
        #[serde(default)]
        capabilities: Vec<String>,
        #[serde(default)]
        snapshot_epoch: String,
        #[serde(default)]
        snapshot_revision: u64,
    },

    /// Reply to `commands.list` — the slash commands / skills each CLI knows
    /// about in this session's cwd. Either list may be empty (probe failed,
    /// CLI not installed, …); the client just shows fewer suggestions.
    #[serde(rename = "commands.list", rename_all = "camelCase")]
    CommandsList {
        session_id: String,
        claude: Vec<CommandEntry>,
        codex: Vec<CommandEntry>,
        /// Read from the running CLI's own session, so empty until it is up.
        #[serde(default)]
        pi: Vec<CommandEntry>,
        #[serde(default)]
        omp: Vec<CommandEntry>,
    },

    /// Reply to `usage.get`; an account that couldn't be read is absent.
    #[serde(rename = "usage.result")]
    UsageResult {
        accounts: Vec<crate::usage::AccountUsage>,
        /// API-equivalent spend from local agent logs; absent from older peers.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        spend: Option<crate::usage::spend::SpendSummary>,
    },

    /// The terminal host (perchd) stopped answering, or reports locks held
    /// too long; then again once it recovers. Sent to a client that connects
    /// while it lasts. The core never restarts the host over it: terminals
    /// keep running. Capability `daemon.health.v1`.
    #[serde(rename = "daemon.health", rename_all = "camelCase")]
    DaemonHealth {
        healthy: bool,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        problem: Option<String>,
    },

    /// A usage threshold event (`usage/alerts.rs`), broadcast once to every
    /// client. `kind` is `limit`, `reset` or `budget`. Capability `usage.alert.v1`.
    #[serde(rename = "usage.alert", rename_all = "camelCase")]
    UsageAlert {
        kind: String,
        title: String,
        body: String,
    },

    /// Reply to `usage.redeemReset`: `reset | nothingToReset | noCredit |
    /// alreadyRedeemed`, else `error` with an optional explanation.
    #[serde(rename = "usage.redeemResult", rename_all = "camelCase")]
    UsageRedeemResult {
        account_id: String,
        outcome: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        message: Option<String>,
    },

    /// Provider manifests plus best-effort executable availability.  The
    /// response is additive and safe for older federation peers to ignore.
    #[serde(rename = "agent.manifest.list", rename_all = "camelCase")]
    AgentManifestList {
        request_id: String,
        /// The authenticated origin host. Hub responses always stamp this
        /// field; local responses use `"local"`.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        host_id: Option<String>,
        manifests: Vec<AgentManifestSummary>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        revision: Option<u64>,
    },

    /// Reply to `agent.models.list`: only harnesses whose CLI is installed. Older cores never send it.
    #[serde(rename = "agent.models.list", rename_all = "camelCase")]
    AgentModelsList {
        request_id: String,
        harnesses: Vec<HarnessModels>,
    },

    #[serde(rename = "agent.ui.snapshot", rename_all = "camelCase")]
    AgentUiSnapshot {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        request_id: Option<String>,
        session_id: String,
        provider_id: String,
        snapshot: NativeUiSnapshot,
    },
    #[serde(rename = "agent.ui.found", rename_all = "camelCase")]
    AgentUiFound {
        request_id: String,
        session_id: String,
        /// Ids of the blocks that match, in transcript order.
        blocks: Vec<String>,
    },
    #[serde(rename = "agent.ui.drafted", rename_all = "camelCase")]
    AgentUiDrafted {
        request_id: String,
        session_id: String,
        /// Absent when the input line is empty or cannot be read whole.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        text: Option<String>,
    },
    #[serde(rename = "agent.ui.older.result", rename_all = "camelCase")]
    AgentUiOlderResult {
        request_id: String,
        session_id: String,
        outcome: OlderPageOutcome,
    },
    #[serde(rename = "agent.ui.option.result", rename_all = "camelCase")]
    AgentUiOptionResult {
        request_id: String,
        session_id: String,
        option: String,
        outcome: OptionOutcome,
        /// The value read back from the CLI; absent when `outcome` is `unconfirmed`.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        value: Option<String>,
    },
    #[serde(rename = "agent.ui.result", rename_all = "camelCase")]
    AgentUiResult {
        request_id: String,
        session_id: String,
        accepted: bool,
        /// The text was a built-in slash command, run in the CLI's terminal instead of sent as a
        /// message. Its effect shows there, not in the transcript.
        #[serde(default, skip_serializing_if = "std::ops::Not::not")]
        command: bool,
    },

    #[serde(rename = "agent.lifecycle", rename_all = "camelCase")]
    AgentLifecycle {
        request_id: String,
        status: AgentLifecycleStatus,
    },

    #[serde(rename = "agent.lifecycle.changed", rename_all = "camelCase")]
    AgentLifecycleChanged {
        host_id: String,
        status: AgentLifecycleStatus,
    },

    #[serde(rename = "agent.control", rename_all = "camelCase")]
    AgentControl {
        request_id: String,
        session_id: String,
        agent_id: String,
        channel: crate::agent_fleet::ControlChannel,
        #[serde(skip_serializing_if = "Option::is_none")]
        lease: Option<AgentControlLease>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        status: Option<AgentLifecycleStatus>,
    },

    #[serde(rename = "agent.terminal.opened", rename_all = "camelCase")]
    AgentTerminalOpened {
        request_id: String,
        terminal_id: String,
        status: AgentLifecycleStatus,
        replay: String,
    },

    #[serde(rename = "terminal.opened", rename_all = "camelCase")]
    TerminalOpened {
        request_id: String,
        terminal: crate::workspace_terminals::WorkspaceTerminal,
        replay: String,
    },
    #[serde(rename = "terminal.list.result", rename_all = "camelCase")]
    TerminalListResult {
        request_id: String,
        session_id: String,
        terminals: Vec<crate::workspace_terminals::WorkspaceTerminal>,
    },
    #[serde(rename = "terminal.closed", rename_all = "camelCase")]
    TerminalClosed {
        request_id: String,
        session_id: String,
        terminal_id: String,
    },

    #[serde(rename = "surface.opened", rename_all = "camelCase")]
    SurfaceOpened {
        request_id: String,
        surface: crate::surfaces::SurfaceDescriptor,
    },
    #[serde(rename = "surface.list.result", rename_all = "camelCase")]
    SurfaceListResult {
        request_id: String,
        workspace_id: String,
        surfaces: Vec<crate::surfaces::SurfaceDescriptor>,
    },
    #[serde(rename = "surface.closed", rename_all = "camelCase")]
    SurfaceClosed {
        request_id: String,
        workspace_id: String,
        resource_id: String,
    },
    /// Reply to `viewer.presentation.get|set` and `surface.import`.
    #[serde(rename = "viewer.presentation", rename_all = "camelCase")]
    ViewerPresentation {
        request_id: String,
        presentation: crate::surfaces::ViewerPresentation,
    },

    #[serde(rename = "terminal.created", rename_all = "camelCase")]
    TerminalCreated { terminal_id: String },

    /// `view_id` names the one persistent shell view a frame is for, so a hub
    /// relaying several views of one terminal over a single connection can
    /// deliver each frame once. Frames shared by all of a connection's views
    /// (agent terminals, legacy terminals) carry none.
    #[serde(rename = "terminal.data", rename_all = "camelCase")]
    TerminalData {
        terminal_id: String,
        data: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        view_id: Option<String>,
    },

    #[serde(rename = "terminal.exit", rename_all = "camelCase")]
    TerminalExit {
        terminal_id: String,
        code: i32,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        view_id: Option<String>,
    },

    /// Reply to a `terminal.kill` with a `request_id`: the stop is confirmed.
    /// `outcome` is `"stopped"` or `"alreadyExited"`.
    #[serde(rename = "terminal.kill.result", rename_all = "camelCase")]
    TerminalKillResult {
        request_id: String,
        terminal_id: String,
        outcome: String,
    },

    #[serde(rename = "status.update", rename_all = "camelCase")]
    StatusUpdate {
        cwd: String,
        branch: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        context_tokens: Option<u64>,
        #[serde(skip_serializing_if = "Option::is_none")]
        cost_usd: Option<f64>,
    },

    #[serde(rename = "error", rename_all = "camelCase")]
    Error {
        message: String,
        #[serde(default, skip_serializing_if = "Option::is_none", alias = "request_id")]
        request_id: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        code: Option<String>,
        #[serde(default, skip_serializing_if = "std::ops::Not::not")]
        retryable: bool,
    },

    #[serde(rename = "settings.current", rename_all = "camelCase")]
    SettingsCurrent { settings: SettingsData },

    #[serde(rename = "hosts.list", rename_all = "camelCase")]
    HostsList { hosts: Vec<SshHostEntry> },

    #[serde(rename = "hosts.updated", rename_all = "camelCase")]
    HostsUpdated { hosts: Vec<SshHostEntry> },

    /// Pushed to all connections when a hub-managed remote host changes state
    /// (connecting → connected → error → disabled).  Connected-only fields
    /// (`hostname`, `platform`, `isSsh`) are
    /// omitted when the host is not connected.
    #[serde(rename = "host.info", rename_all = "camelCase")]
    HostInfo {
        host_id: String,
        name: String,
        /// `"connecting"` | `"connected"` | `"error"` | `"disabled"`
        state: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        error: Option<String>,
        // Connected-only fields:
        #[serde(skip_serializing_if = "Option::is_none")]
        hostname: Option<String>,
        #[serde(skip_serializing_if = "Option::is_none")]
        platform: Option<String>,
        #[serde(skip_serializing_if = "Option::is_none")]
        is_ssh: Option<bool>,
        /// The remote's `server.info` capabilities that the hub relays
        /// (`hub::RELAYED_CAPABILITIES`). Absent from older hubs.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        capabilities: Option<Vec<String>>,
    },

    /// Reply to `session.layout.get` (and echoed to the requester when
    /// forwarded through the hub for a remote session). `layout` is `None`
    /// when the session has never had a layout saved — the client falls back
    /// to its default single-Chat-panel layout in that case.
    #[serde(rename = "session.layout", rename_all = "camelCase")]
    SessionLayout {
        session_id: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        layout: Option<Value>,
    },

    /// Git branch + ahead/behind status for a project (host, cwd) pair.
    /// Pushed by the background poll task in `server.rs` whenever the
    /// computed value changes for a local session's cwd, and once to every
    /// newly-connected client per known cwd (cached snapshot). For federated
    /// hosts, the remote perch instance emits this with `hostId: "local"`
    /// from its own point of view; the hub rewrites `hostId` to the
    /// federated host's id before fanning it out (see `hub.rs`).
    #[serde(rename = "workspace.git", rename_all = "camelCase")]
    WorkspaceGit {
        host_id: String,
        cwd: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        branch: Option<String>,
        ahead: u32,
        behind: u32,
    },

    /// A live pairing code and how long it has left. Shown to the user, typed
    /// into the device being paired; never persisted.
    #[serde(rename = "device.pair.code", rename_all = "camelCase")]
    DevicePairCode {
        request_id: String,
        code: String,
        expires_in_ms: i64,
    },

    /// What a `workspace.run.ask` will run once confirmed, as the core resolved it: the host, the
    /// real folder (links resolved) and the command or argv. The question shows exactly this.
    #[serde(rename = "workspace.run.asked", rename_all = "camelCase")]
    WorkspaceRunAsked {
        request_id: String,
        host_id: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        workspace_id: Option<String>,
        folder: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        command: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        argv: Option<Vec<String>>,
    },

    #[serde(rename = "workspace.run.started", rename_all = "camelCase")]
    WorkspaceRunStarted {
        request_id: String,
        session_id: String,
    },

    /// The answer to `machine.hosts`.
    #[serde(rename = "machine.hosts", rename_all = "camelCase")]
    MachineHosts {
        request_id: String,
        hosts: Vec<String>,
    },

    /// The answer to `machine.probe` and `machine.install`: what was found (`probe`), where the
    /// core was put (`installed_path`, for an install), or what went wrong (`error`, with the
    /// command to run in a terminal when ssh needs a person: `login_argv`).
    #[serde(rename = "machine.result", rename_all = "camelCase")]
    MachineResult {
        request_id: String,
        ssh_host: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        probe: Option<crate::machine::Probe>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        installed_path: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        error: Option<crate::machine::MachineError>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        login_argv: Option<Vec<String>>,
    },

    /// Whether phones can reach this host and where. `always_on` = the main
    /// listener already serves the LAN (headless `perch-core`), so there is
    /// nothing to switch. `addresses` is empty while access is off. An empty
    /// `request_id` marks an unsolicited push after the setting changed.
    #[serde(rename = "phone.access.status", rename_all = "camelCase")]
    PhoneAccessStatus {
        request_id: String,
        enabled: bool,
        always_on: bool,
        addresses: Vec<PhoneAddress>,
        /// This machine's Tailscale: `missing`, `needsLogin`, `stopped` or
        /// `running`. Absent while access is off (and from older cores).
        #[serde(default, skip_serializing_if = "Option::is_none")]
        tailscale: Option<String>,
        /// The relay, when an address is set. Its link is also in `addresses`
        /// (kind `relay`) so it is picked and paired like any other.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        relay: Option<RelayInfo>,
        /// The relay this build offers behind one switch, when it has one.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        default_relay: Option<String>,
        #[serde(skip_serializing_if = "Option::is_none")]
        error: Option<String>,
    },

    #[serde(rename = "device.list.result", rename_all = "camelCase")]
    DeviceListResult {
        request_id: String,
        devices: Vec<DeviceSummary>,
    },

    /// Request-correlated Git status for a durable workspace. The workspace
    /// root is server-owned and is included only inside the status snapshot
    /// for display/debugging; clients never supply it.
    #[serde(rename = "git.status.result", rename_all = "camelCase")]
    GitStatusResult {
        request_id: String,
        workspace_id: String,
        status: GitStatus,
        /// The newest recorded agent turn in this workspace (restricted to
        /// the requested session when supplied), so the review
        /// surface can offer its boundary as a diff base without a second
        /// request family. **Always serialized**, including as `null`: a
        /// client caches this between statuses, and only an explicit `null`
        /// can tell it the server no longer has a turn to offer.
        last_agent_turn: Option<AgentTurnSummary>,
    },

    /// Branch refs available for selecting a diff/review base.
    #[serde(rename = "git.refs.result", rename_all = "camelCase")]
    GitRefsResult {
        request_id: String,
        workspace_id: String,
        refs: Vec<BranchRef>,
    },

    /// Request-correlated bounded diff. Every path and line number comes from
    /// the server-owned Git target selected by the request.
    #[serde(rename = "git.diff.result", rename_all = "camelCase")]
    GitDiffResult {
        request_id: String,
        workspace_id: String,
        target: DiffTarget,
        files: Vec<DiffFile>,
        hunk_count: usize,
        truncated: bool,
        /// Content revisions for the exact path/side sources represented by
        /// this diff. Keys are `<path>:old` / `<path>:new`; the scalar is an
        /// aggregate snapshot revision for batch review operations.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        source_revision: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        source_revisions: Option<BTreeMap<String, String>>,
    },

    /// Result of a non-destructive stage/unstage action or a confirmed
    /// destructive action.
    #[serde(rename = "git.action.result", rename_all = "camelCase")]
    GitActionResult {
        request_id: String,
        workspace_id: String,
        receipt: GitActionReceipt,
    },

    /// Durable preview receipt. The opaque `previewId` is persisted and is
    /// the only valid authorization for the corresponding destructive call.
    #[serde(rename = "git.preview.result", rename_all = "camelCase")]
    GitPreviewResult {
        request_id: String,
        preview: GitPreviewReceipt,
    },

    #[serde(rename = "review.list.result", rename_all = "camelCase")]
    ReviewListResult {
        request_id: String,
        workspace_id: String,
        comments: Vec<ReviewComment>,
    },

    #[serde(rename = "review.comment.result", rename_all = "camelCase")]
    ReviewCommentResult {
        request_id: String,
        workspace_id: String,
        comment: ReviewComment,
    },

    #[serde(rename = "review.delete.result", rename_all = "camelCase")]
    ReviewDeleteResult {
        request_id: String,
        workspace_id: String,
        comment_id: String,
        deleted: bool,
    },

    #[serde(rename = "review.batch.preview.result", rename_all = "camelCase")]
    ReviewBatchPreviewResult {
        request_id: String,
        packet: ReviewPacket,
    },

    /// Delivery is explicit: `queued`, `claimed`, `delivered`, or
    /// `unconfirmed`. An unconfirmed operation retains its packet and must
    /// never be silently retried because the provider may already have it.
    #[serde(rename = "review.batch.send.result", rename_all = "camelCase")]
    ReviewBatchSendResult {
        request_id: String,
        workspace_id: String,
        packet_id: String,
        send_operation_id: String,
        delivery: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        target_session_id: Option<String>,
        #[serde(skip_serializing_if = "Option::is_none")]
        target_agent_id: Option<String>,
    },

    /// Provider acceptance updates the visible outbox without another send.
    #[serde(rename = "review.batch.delivery", rename_all = "camelCase")]
    ReviewBatchDelivery {
        workspace_id: String,
        packet_id: String,
        send_operation_id: String,
        delivery: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        host_id: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        target_session_id: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        target_agent_id: Option<String>,
    },

    /// Reply to `fs.browse`. `parent` is absent when `path` is already the
    /// filesystem root. `home` is always the resolved home directory for the
    /// target host, so the client can offer a "home" shortcut regardless of
    /// where the current listing is.
    #[serde(rename = "fs.browse.result", rename_all = "camelCase")]
    FsBrowseResult {
        request_id: String,
        host_id: String,
        path: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        parent: Option<String>,
        home: String,
        entries: Vec<FsEntry>,
    },

    /// Reply to `fs.tree` with one bounded directory level.
    #[serde(rename = "fs.tree.result", rename_all = "camelCase")]
    FsTreeResult {
        request_id: String,
        workspace_id: String,
        path: String,
        entries: Vec<DirectoryEntry>,
        truncated: bool,
    },

    #[serde(rename = "fs.search.result", rename_all = "camelCase")]
    FsSearchResult {
        request_id: String,
        workspace_id: String,
        query: String,
        entries: Vec<DirectoryEntry>,
        truncated: bool,
    },

    #[serde(rename = "fs.extract.result", rename_all = "camelCase")]
    FsExtractResult {
        request_id: String,
        workspace_id: String,
        path: String,
        destination: String,
    },

    /// Reply to `fs.read` with bounded text and its exact content version.
    #[serde(rename = "fs.read.result", rename_all = "camelCase")]
    FsReadResult {
        request_id: String,
        workspace_id: String,
        metadata: FileMetadata,
        content: String,
        version: String,
    },

    /// Reply to `fs.content.read`: `size` is the whole file's, `data` is
    /// base64 of the bytes from `offset`; `eof` when they reach the end.
    #[serde(rename = "fs.content.chunk", rename_all = "camelCase")]
    FsContentChunk {
        request_id: String,
        workspace_id: String,
        path: String,
        offset: u64,
        size: u64,
        version: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        media_type: Option<String>,
        data: String,
        eof: bool,
    },

    /// Reply to `fs.preview` with bounded safe-format content or metadata-only
    /// information for binary/unsupported content.
    #[serde(rename = "fs.preview.result", rename_all = "camelCase")]
    FsPreviewResult {
        request_id: String,
        workspace_id: String,
        metadata: FileMetadata,
        #[serde(skip_serializing_if = "Option::is_none")]
        version: Option<String>,
        kind: PreviewKind,
        #[serde(skip_serializing_if = "Option::is_none")]
        content: Option<String>,
        #[serde(skip_serializing_if = "Option::is_none")]
        media_type: Option<String>,
        requires_sandbox: bool,
        truncated: bool,
        #[serde(skip_serializing_if = "Option::is_none")]
        message: Option<String>,
    },

    /// Reply to `fs.links`: only the targets that resolved to an existing file in the workspace.
    #[serde(rename = "fs.links.result", rename_all = "camelCase")]
    FsLinksResult {
        request_id: String,
        workspace_id: String,
        links: Vec<FsLink>,
    },

    /// Reply to a successful `fs.mutate`.
    #[serde(rename = "fs.mutate.result", rename_all = "camelCase")]
    FsMutateResult {
        request_id: String,
        workspace_id: String,
        op: FsMutateOp,
        path: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        to: Option<String>,
    },

    /// Reply to `fs.write` after the durable atomic publication.
    #[serde(rename = "fs.write.result", rename_all = "camelCase")]
    FsWriteResult {
        request_id: String,
        workspace_id: String,
        metadata: FileMetadata,
        bytes_written: usize,
        version: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        buffer_revision: Option<u64>,
    },

    /// Bounded durable-buffer listing. The content itself is fetched only by
    /// `fs.buffer.get` so reconnects do not eagerly load every open tab.
    #[serde(rename = "fs.buffer.list.result", rename_all = "camelCase")]
    FsBufferListResult {
        request_id: String,
        workspace_id: String,
        buffers: Vec<FileBufferSummary>,
        truncated: bool,
    },

    /// Full bounded durable draft returned by `fs.buffer.get` or `.set`.
    #[serde(rename = "fs.buffer.result", rename_all = "camelCase")]
    FsBufferResult {
        request_id: String,
        workspace_id: String,
        buffer: FileBuffer,
    },

    /// A durable buffer row was removed after an explicit close/discard.
    #[serde(rename = "fs.buffer.close.result", rename_all = "camelCase")]
    FsBufferCloseResult {
        request_id: String,
        workspace_id: String,
        path: String,
        removed: bool,
    },

    /// Invalidation emitted after an external or server-owned filesystem
    /// change. Dirty buffers remain durable and are fetched through
    /// `fs.buffer.get` to expose their conflict/base content.
    #[serde(rename = "fs.changed", rename_all = "camelCase")]
    FsChanged {
        workspace_id: String,
        path: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        version: Option<String>,
        kind: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        metadata: Option<FileMetadata>,
        #[serde(skip_serializing_if = "Option::is_none")]
        buffer_revision: Option<u64>,
        #[serde(default, skip_serializing_if = "std::ops::Not::not")]
        conflict: bool,
    },

    /// Structured filesystem failure. Conflicts include both versions and
    /// current metadata so the client can offer reload/compare/explicit
    /// overwrite without opening an unbounded file.
    #[serde(rename = "fs.error", rename_all = "camelCase")]
    FsError {
        request_id: String,
        workspace_id: String,
        code: String,
        message: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        path: Option<String>,
        #[serde(skip_serializing_if = "Option::is_none")]
        metadata: Option<FileMetadata>,
        #[serde(skip_serializing_if = "Option::is_none")]
        expected_version: Option<String>,
        #[serde(skip_serializing_if = "Option::is_none")]
        actual_version: Option<String>,
        #[serde(skip_serializing_if = "Option::is_none")]
        current: Option<FileMetadata>,
        #[serde(skip_serializing_if = "Option::is_none")]
        expected_buffer_revision: Option<u64>,
        #[serde(skip_serializing_if = "Option::is_none")]
        actual_buffer_revision: Option<u64>,
        #[serde(skip_serializing_if = "Option::is_none")]
        current_buffer: Option<Box<FileBuffer>>,
    },

    /// Reply to `worktree.list`. `repoPath` echoes the request so the client
    /// can key its cache by `${hostId}:${repoPath}`. `defaultRoot` is
    /// `~/.perch/worktrees/<repo-name>` on the *target* host, letting the
    /// create form prefill a sensible custom-path default.
    #[serde(rename = "worktree.list.result", rename_all = "camelCase")]
    WorktreeListResult {
        request_id: String,
        host_id: String,
        repo_path: String,
        default_root: String,
        worktrees: Vec<WorktreeEntry>,
        /// The repo's base ref (`origin/main`), when `origin/HEAD` is set —
        /// the start-from picker's default.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        base_ref: Option<String>,
        /// Local and remote branch names (`main`, `origin/feature`) for the
        /// start-from picker.
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        refs: Vec<String>,
    },

    /// Success reply to `worktree.create` / `worktree.remove`. `path` is the
    /// created checkout (create) or the removed checkout (remove).
    #[serde(rename = "worktree.done", rename_all = "camelCase")]
    WorktreeDone {
        request_id: String,
        host_id: String,
        /// `"create"` | `"remove"`.
        action: String,
        path: String,
        /// Durable workspace created for a linked checkout. Older peers may
        /// omit this field; remove operations can still use the path-only
        /// form.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        workspace: Option<WorkspaceSummary>,
        /// Remove with `deleteBranch`: the branch git would not delete.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        preserved_branch: Option<WorktreePreservedBranch>,
        /// A create sent with `runSetup`: what came of the setup command.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        setup: Option<WorktreeSetupOutcome>,
    },

    /// Failure reply to any `worktree.*` request. `dirty` is true only when
    /// the operation was refused by the dirty-checkout guard — the client
    /// escalates that into a "force remove?" confirmation rather than showing
    /// it as a hard error (herdr's `force_confirmation` two-step).
    #[serde(rename = "worktree.error", rename_all = "camelCase")]
    WorktreeError {
        request_id: String,
        host_id: String,
        message: String,
        #[serde(default)]
        dirty: bool,
    },

    /// Reply to `worktree.job.start`: the job was accepted.
    #[serde(rename = "worktree.job.started", rename_all = "camelCase")]
    WorktreeJobStarted {
        request_id: String,
        job: WorktreeJob,
    },

    /// Every background worktree job on this host. Sent on connect and after
    /// every change; the list replaces the previous one.
    #[serde(rename = "worktree.jobs", rename_all = "camelCase")]
    WorktreeJobs {
        jobs: Vec<WorktreeJob>,
        /// Set by a hub on a list relayed from that host; one list per host.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        host_id: Option<String>,
    },

    /// This computer's storage scan, whole: sent on connect once there is one, and after every
    /// change (at most every 250 ms while scanning). `results` and `freedBytes` are the latest
    /// clean's. Never relayed to another computer's hub.
    #[serde(rename = "storage.state", rename_all = "camelCase")]
    StorageState {
        #[serde(default)]
        scanning: bool,
        #[serde(default)]
        cleaning: bool,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        progress: Option<StorageProgress>,
        #[serde(default)]
        items: Vec<StorageItem>,
        #[serde(default)]
        not_scanned: Vec<StorageNote>,
        #[serde(default)]
        freed_bytes: u64,
        #[serde(default)]
        results: Vec<StorageResult>,
        /// When the items were found, ms since the epoch.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        scanned_at: Option<i64>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        error: Option<String>,
    },

    /// A local workspace's shared tabs: sent on connect for each workspace that
    /// has them, broadcast after each change (the writer's copy echoes
    /// `requestId`), and sent to a stale writer alone with `conflict`.
    #[serde(rename = "workspace.tabs", rename_all = "camelCase")]
    WorkspaceTabs {
        #[serde(skip_serializing_if = "Option::is_none", default)]
        request_id: Option<String>,
        workspace_id: String,
        revision: u64,
        strip: Vec<String>,
        sets: Vec<serde_json::Value>,
        #[serde(skip_serializing_if = "std::ops::Not::not", default)]
        conflict: bool,
    },

    /// The core's sidebar order: project ids and session ids, first to last.
    /// Sent on connect and broadcast to every viewer after each change (the
    /// requester's copy echoes `requestId`). Ids may be stale or unknown.
    /// Through a hub, `hostId` names the owning remote and project ids are
    /// host-qualified.
    #[serde(rename = "workspace.order", rename_all = "camelCase")]
    WorkspaceOrder {
        #[serde(skip_serializing_if = "Option::is_none", default)]
        request_id: Option<String>,
        host_id: String,
        projects: Vec<String>,
        sessions: Vec<String>,
    },

    #[serde(rename = "project.list", rename_all = "camelCase")]
    ProjectList {
        request_id: String,
        host_id: String,
        snapshot_epoch: String,
        snapshot_revision: u64,
        projects: Vec<ProjectSummary>,
    },

    #[serde(rename = "project.updated", rename_all = "camelCase")]
    ProjectUpdated {
        #[serde(skip_serializing_if = "Option::is_none")]
        request_id: Option<String>,
        project: ProjectSummary,
        snapshot_epoch: String,
        snapshot_revision: u64,
    },

    #[serde(rename = "project.deleted", rename_all = "camelCase")]
    ProjectDeleted {
        #[serde(skip_serializing_if = "Option::is_none")]
        request_id: Option<String>,
        project_id: String,
        host_id: String,
        snapshot_epoch: String,
        snapshot_revision: u64,
    },

    #[serde(rename = "workspace.snapshot", rename_all = "camelCase")]
    WorkspaceSnapshot {
        request_id: String,
        host_id: String,
        snapshot_epoch: String,
        snapshot_revision: u64,
        projects: Vec<ProjectSummary>,
        workspaces: Vec<WorkspaceSummary>,
        #[serde(skip_serializing_if = "Option::is_none")]
        active_project_id: Option<String>,
        #[serde(skip_serializing_if = "Option::is_none")]
        active_workspace_id: Option<String>,
        /// The answer to `project.create`: the project it made (or kept) and its default
        /// workspace, so the request completes from this one reply, whatever order the row
        /// broadcasts arrive in. Absent for any other snapshot and from older cores.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        created_project_id: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        created_workspace_id: Option<String>,
    },

    #[serde(rename = "workspace.updated", rename_all = "camelCase")]
    WorkspaceUpdated {
        #[serde(skip_serializing_if = "Option::is_none")]
        request_id: Option<String>,
        workspace: WorkspaceSummary,
        snapshot_epoch: String,
        snapshot_revision: u64,
    },

    #[serde(rename = "workspace.focus", rename_all = "camelCase")]
    WorkspaceFocus {
        request_id: String,
        host_id: String,
        snapshot_epoch: String,
        snapshot_revision: u64,
        #[serde(skip_serializing_if = "Option::is_none")]
        active_project_id: Option<String>,
        #[serde(skip_serializing_if = "Option::is_none")]
        active_workspace_id: Option<String>,
    },
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn usage_get_force_is_optional_and_camel_case() {
        let legacy: ClientMessage =
            serde_json::from_value(serde_json::json!({ "type": "usage.get" }))
                .expect("legacy request defaults to cached usage");
        assert!(matches!(legacy, ClientMessage::UsageGet { force: false }));

        let forced: ClientMessage = serde_json::from_value(serde_json::json!({
            "type": "usage.get",
            "force": true
        }))
        .expect("forced request deserializes");
        assert!(matches!(forced, ClientMessage::UsageGet { force: true }));
    }

    #[test]
    fn error_request_id_uses_wire_camel_case() {
        let value = serde_json::to_value(ServerMessage::Error {
            message: "conflict".to_string(),
            request_id: Some("req-1".to_string()),
            code: Some("conflict".to_string()),
            retryable: false,
        })
        .expect("error serializes");
        assert_eq!(value.get("type").and_then(Value::as_str), Some("error"));
        assert_eq!(
            value.get("requestId").and_then(Value::as_str),
            Some("req-1")
        );
        assert!(value.get("request_id").is_none());

        let legacy: ServerMessage = serde_json::from_value(serde_json::json!({
            "type": "error",
            "message": "legacy",
            "request_id": "old-req"
        }))
        .expect("legacy snake_case error still deserializes");
        match legacy {
            ServerMessage::Error { request_id, .. } => {
                assert_eq!(request_id.as_deref(), Some("old-req"));
            }
            other => panic!("expected error, got {other:?}"),
        }
    }

    #[test]
    fn filesystem_wire_variants_use_camel_case_request_fields() {
        let value = serde_json::to_value(ServerMessage::FsError {
            request_id: "req-2".to_string(),
            workspace_id: "ws-1".to_string(),
            code: "conflict".to_string(),
            message: "changed".to_string(),
            path: Some("src/main.rs".to_string()),
            metadata: None,
            expected_version: Some("old".to_string()),
            actual_version: Some("new".to_string()),
            current: None,
            expected_buffer_revision: None,
            actual_buffer_revision: None,
            current_buffer: None,
        })
        .expect("filesystem error serializes");
        assert_eq!(value.get("type").and_then(Value::as_str), Some("fs.error"));
        assert_eq!(
            value.get("requestId").and_then(Value::as_str),
            Some("req-2")
        );
        assert_eq!(
            value.get("workspaceId").and_then(Value::as_str),
            Some("ws-1")
        );
        assert_eq!(
            value.get("expectedVersion").and_then(Value::as_str),
            Some("old")
        );
        assert!(value.get("request_id").is_none());
        assert!(value.get("workspace_id").is_none());
    }

    #[test]
    fn durable_buffer_wire_uses_camel_case_and_preserves_base_content() {
        let request: ClientMessage = serde_json::from_value(serde_json::json!({
            "type": "fs.buffer.set",
            "requestId": "req-buffer",
            "workspaceId": "ws-1",
            "path": "src/main.rs",
            "content": "draft",
            "baseContent": "base",
            "expectedBufferRevision": 7
        }))
        .expect("buffer request deserializes");
        match request {
            ClientMessage::FsBufferSet {
                request_id,
                workspace_id,
                base_content,
                expected_buffer_revision,
                ..
            } => {
                assert_eq!(request_id, "req-buffer");
                assert_eq!(workspace_id, "ws-1");
                assert_eq!(base_content.as_deref(), Some("base"));
                assert_eq!(expected_buffer_revision, Some(7));
            }
            other => panic!("expected fs.buffer.set, got {other:?}"),
        }

        let response = serde_json::to_value(ServerMessage::FsBufferResult {
            request_id: "req-buffer".to_string(),
            workspace_id: "ws-1".to_string(),
            buffer: FileBuffer {
                workspace_id: "ws-1".to_string(),
                path: "src/main.rs".to_string(),
                content: "draft".to_string(),
                base_content: "base".to_string(),
                base_version: Some("base-hash".to_string()),
                external_version: Some("disk-hash".to_string()),
                revision: 7,
                dirty: true,
                conflict: true,
                updated_at: 123,
            },
        })
        .expect("buffer response serializes");
        assert_eq!(response["type"], "fs.buffer.result");
        assert_eq!(response["buffer"]["baseContent"], "base");
        assert_eq!(response["buffer"]["revision"], 7);
        assert!(response["buffer"].get("base_content").is_none());
    }
}
