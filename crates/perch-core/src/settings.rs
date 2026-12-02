//! Formal settings store for perch.
//!
//! Reads/writes `~/.perch/settings.json` atomically (write to temp → rename).
//! Replaces the ad-hoc custom-model reader in `models.rs` (which still exists
//! for the `server.info` catalogue path; Stage D's model catalogue now picks
//! up custom models via this module when the settings store is wired into
//! `AppState`).
//!
//! JSON shape on disk (camelCase to match the TypeScript client):
//! ```json
//! {
//!   "customModels": {
//!     "claude": [{"id": "my-model", "label": "My Model"}],
//!     "codex":  []
//!   },
//!   "defaultCwd": "/home/user/projects",
//!   "theme": "perch"
//! }
//! ```

use std::path::{Path, PathBuf};
use std::sync::Mutex;

use serde::{Deserialize, Serialize};

// ---------------------------------------------------------------------------
// Value types (all serde(default) so missing fields fall back gracefully)
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Settings {
    pub default_cwd: Option<String>,
    /// Selected theme name (key into the web client's `THEMES` table).
    /// Defaults to `"perch"`, perch's monotone look.
    #[serde(default = "default_theme")]
    pub theme: String,
    /// Play a short WebAudio-generated tone on session done/blocked
    /// transitions. Defaults to `false` (opt-in).
    #[serde(default)]
    pub sound_enabled: bool,
    /// Toast delivery mode: `"off"` | `"app"` | `"system"`. Defaults to `"app"`.
    #[serde(default = "default_toast_delivery")]
    pub toast_delivery: String,
    /// The one global view for every agent session: `"cli"` (terminal, the
    /// default) or `"ui"` (native chat over the same agent process). Files
    /// written before 2026-11-05 may hold `"hosted"`, which now means `"ui"`
    /// (see [`normalize_chat_mode`]).
    #[serde(default = "default_chat_mode")]
    pub chat_mode: String,
    /// Lines of scrollback each terminal pane retains. Defaults to the 10000
    /// that used to be hardcoded client-side, so existing files are unchanged.
    #[serde(default = "default_terminal_scrollback")]
    pub terminal_scrollback: u32,
    /// Spawn plain terminal panes as a login shell. Defaults to `false`.
    #[serde(default)]
    pub terminal_login_shell: bool,
    /// Use shell-escaped double quotes for dropped paths; false keeps single quotes.
    #[serde(default)]
    pub dropped_path_double_quotes: bool,
    /// Provider id a click on a workspace with no sessions starts
    /// (e.g. `"terminal"`). Empty (the default) shows the start picker.
    #[serde(default)]
    pub empty_workspace_agent: String,
    /// Shortcut overrides: action id → key combo (`"cmd+shift+t"`), `""` =
    /// no shortcut. An absent id keeps the client's default.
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
    /// Option acts as Alt in terminals (`"auto"` and `"on"` for both keys, `"left"` or `"right"` for
    /// that key only; `"off"` keeps the keyboard layout's characters). Defaults to `"auto"`.
    #[serde(default = "default_option_as_alt")]
    pub option_as_alt: String,
    /// Notification sounds: a file under the folder that holds `mods/` (mp3, wav, ogg, m4a, flac;
    /// up to 2 MiB) in place of the built-in tone. Empty keeps the tone.
    #[serde(default)]
    pub sound_done: String,
    #[serde(default)]
    pub sound_blocked: String,
    /// The desktop app also listens on the LAN so a paired phone can reach it
    /// (`server/phone_access.rs`). Off by default: nothing but loopback listens
    /// until the user turns it on.
    #[serde(default)]
    pub phone_access: bool,
    /// Address of the relay phones can use from any network (`relay/`); empty = off.
    #[serde(default)]
    pub relay_url: String,
    /// The user completed or skipped macOS permission setup; never a grant.
    #[serde(default)]
    pub permissions_setup_dismissed: bool,
    /// Default address-bar search engine. Older settings keep Google.
    #[serde(default = "default_browser_search_engine")]
    pub browser_search_engine: String,
    /// Ask the search engine for suggestions as the user types in the address bar. Off by
    /// default: what is typed leaves the machine (Vivaldi and Brave also default off).
    #[serde(default)]
    pub browser_search_suggestions: bool,
    /// Lets Safari's Web Inspector attach to browser pages (macOS 13.3 and later). Off by default; only a person turns
    /// it on, no agent verb does.
    #[serde(default)]
    pub browser_web_inspector: bool,
    /// Where web links from terminals, chat and Markdown open: `perch` (a browser tab of the workspace, the default) or
    /// `system` (the system's browser). Cmd or Ctrl held with the link's click opens the system's browser, Shift the other place.
    #[serde(default = "default_browser_links")]
    pub browser_links: String,
    /// The browser profiles the person made, each with its own cookies, logins and site data (a named WebKit store,
    /// macOS 14 and later; [`browser_store`]). Default (the person's) and Agent (agents' pages) are not listed.
    #[serde(default, deserialize_with = "deserialize_profiles")]
    pub browser_profiles: Vec<BrowserProfile>,
    /// Notify when a plan usage window reaches this percent (`usage/alerts.rs`);
    /// 0 = off.
    #[serde(default = "default_usage_limit_alert")]
    pub usage_limit_alert: u8,
    /// Notify once a day when API-equivalent spend passes this many dollars; 0 = off.
    #[serde(default)]
    pub usage_daily_budget_usd: f64,
    /// A cheap model writes a short summary when a sub-session finishes a turn without having
    /// reported (`reporter.rs`). Defaults to on; off keeps the last-message fallback.
    #[serde(default = "default_reporter_enabled")]
    pub reporter_enabled: bool,
    /// The model the reporter asks of the Claude CLI.
    #[serde(default = "default_reporter_claude_model")]
    pub reporter_claude_model: String,
    /// The model the reporter asks of the Codex CLI.
    #[serde(default = "default_reporter_codex_model")]
    pub reporter_codex_model: String,
    /// Lets a lead start sub-sessions with `perch spawn` without a person's click (the
    /// default, in any turn). Off: `perch spawn` puts a suggested-task card in the lead's chat
    /// instead (`suggestions.rs`).
    #[serde(default = "default_true")]
    pub leads_start_without_asking: bool,
    /// How a new or changed mod is approved (`mods.rs`). Its own policy: separate from Project and
    /// sub-session permissions, and set only by a person (agent tokens cannot reach this route).
    pub mods: crate::mods::Policy,
    /// The per-run limits on sub-sessions, messages, interrupts and waiting suggested tasks
    /// (Settings > Sub-sessions; `RunLimits`). Validated on every change.
    pub run_limits: crate::sub_sessions::RunLimits,
    /// The model the reporter asks of Pi (`provider/id`); empty means Pi has no reporter.
    #[serde(default)]
    pub reporter_pi_model: String,
    /// The model the reporter asks of OMP (`provider/id`); empty means OMP has no reporter.
    #[serde(default)]
    pub reporter_omp_model: String,
}

impl Default for Settings {
    fn default() -> Self {
        Settings {
            default_cwd: None,
            theme: default_theme(),
            sound_enabled: false,
            toast_delivery: default_toast_delivery(),
            chat_mode: default_chat_mode(),
            terminal_scrollback: default_terminal_scrollback(),
            terminal_login_shell: false,
            dropped_path_double_quotes: false,
            empty_workspace_agent: String::new(),
            keybindings: Default::default(),
            warn_close_agent: true,
            preview_tabs: true,
            tab_shape: default_tab_shape(),
            minimum_contrast: default_minimum_contrast(),
            clipboard_write: true,
            copy_on_select: true,
            pane_scrollbars: true,
            terminal_padding: [0.0, 0.0],
            terminal_opacity: default_terminal_opacity(),
            option_as_alt: default_option_as_alt(),
            sound_done: String::new(),
            sound_blocked: String::new(),
            phone_access: false,
            relay_url: String::new(),
            permissions_setup_dismissed: false,
            browser_search_engine: default_browser_search_engine(),
            browser_search_suggestions: false,
            browser_web_inspector: false,
            browser_links: default_browser_links(),
            browser_profiles: Vec::new(),
            usage_limit_alert: default_usage_limit_alert(),
            usage_daily_budget_usd: 0.0,
            reporter_enabled: true,
            reporter_claude_model: default_reporter_claude_model(),
            reporter_codex_model: default_reporter_codex_model(),
            reporter_pi_model: String::new(),
            reporter_omp_model: String::new(),
            leads_start_without_asking: true,
            mods: Default::default(),
            run_limits: Default::default(),
        }
    }
}

pub(crate) fn default_reporter_enabled() -> bool {
    true
}

pub(crate) fn default_reporter_claude_model() -> String {
    "haiku".to_string()
}

pub(crate) fn default_reporter_codex_model() -> String {
    "gpt-6-luna".to_string()
}

pub(crate) fn default_usage_limit_alert() -> u8 {
    80
}

pub(crate) fn default_browser_search_engine() -> String {
    "google".to_string()
}

pub(crate) fn default_browser_links() -> String {
    "perch".to_string()
}

fn default_true() -> bool {
    true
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

/// Accept the legacy `"hosted"` spelling; anything unknown is the terminal.
fn normalize_chat_mode(mode: &str) -> String {
    match mode {
        "ui" | "hosted" => "ui".to_string(),
        _ => default_chat_mode(),
    }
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

// ---------------------------------------------------------------------------
// Patch type — outer Option = field present/absent; inner Option = value or null
// ---------------------------------------------------------------------------

/// Patch applied by `settings.update`.
///
/// Each field follows the "absent = unchanged" convention:
/// - `default_cwd: None` → leave current default_cwd alone
/// - `default_cwd: Some(None)` → clear (set to null)
/// - `default_cwd: Some(Some("..."))` → set to that path
/// - `theme: None` → leave current theme alone
/// - `theme: Some("...")` → set to that theme (no "clear" case — a theme
///   name is never nullable, unlike `default_cwd`)
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SettingsPatch {
    /// Outer None = no change; Some(None) = clear; Some(Some(_)) = set.
    /// Deserialized with a custom helper because serde's double-Option
    /// needs special treatment: by default `"defaultCwd": null` and the
    /// field being absent both deserialize as `None`.
    #[serde(default, deserialize_with = "deserialize_option_option_string")]
    pub default_cwd: Option<Option<String>>,
    pub theme: Option<String>,
    pub sound_enabled: Option<bool>,
    pub toast_delivery: Option<String>,
    pub chat_mode: Option<String>,
    pub terminal_scrollback: Option<u32>,
    pub terminal_login_shell: Option<bool>,
    pub dropped_path_double_quotes: Option<bool>,
    pub empty_workspace_agent: Option<String>,
    pub keybindings: Option<std::collections::BTreeMap<String, String>>,
    pub warn_close_agent: Option<bool>,
    pub preview_tabs: Option<bool>,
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
    pub phone_access: Option<bool>,
    pub relay_url: Option<String>,
    pub permissions_setup_dismissed: Option<bool>,
    pub browser_search_engine: Option<String>,
    pub browser_search_suggestions: Option<bool>,
    pub browser_web_inspector: Option<bool>,
    pub browser_links: Option<String>,
    /// The whole list; one with no id is new and gets one.
    pub browser_profiles: Option<Vec<BrowserProfile>>,
    pub usage_limit_alert: Option<u8>,
    pub usage_daily_budget_usd: Option<f64>,
    pub reporter_enabled: Option<bool>,
    pub reporter_claude_model: Option<String>,
    pub reporter_codex_model: Option<String>,
    pub reporter_pi_model: Option<String>,
    pub reporter_omp_model: Option<String>,
    pub leads_start_without_asking: Option<bool>,
    pub mods: Option<crate::mods::Policy>,
    // The per-run limits (`RunLimits`), each validated to its range.
    pub max_live_sub_sessions: Option<u32>,
    pub max_messages_per_run: Option<u32>,
    /// Legacy field retained for compatibility; no longer restricts delivery.
    pub max_lead_wakes_per_run: Option<u32>,
    pub max_interrupts_per_sub_session: Option<u32>,
    pub max_waiting_suggestions: Option<u32>,
}

/// Deserialize a field where `absent`, `null`, and `"value"` are distinct:
/// - field absent   → `None`
/// - field = null   → `Some(None)`
/// - field = "str"  → `Some(Some("str"))`
fn deserialize_option_option_string<'de, D>(
    deserializer: D,
) -> Result<Option<Option<String>>, D::Error>
where
    D: serde::Deserializer<'de>,
{
    // serde_json will call the deserializer; if the field is absent the default
    // kicks in (`None`) before this function is even called (because of
    // `#[serde(default)]`). When the field IS present, we get `Some(inner)`.
    let inner: Option<String> = Option::deserialize(deserializer)?;
    Ok(Some(inner))
}

// ---------------------------------------------------------------------------
// SettingsStore
// ---------------------------------------------------------------------------

pub struct SettingsStore {
    pub(crate) path: PathBuf,
    inner: Mutex<Settings>,
}

impl SettingsStore {
    /// Open (or create) the settings file at `path`.
    /// A missing or invalid file silently yields `Settings::default()`.
    pub fn load(path: impl Into<PathBuf>) -> Self {
        let path = path.into();
        let inner = Self::read_from_disk(&path).unwrap_or_default();
        SettingsStore {
            path,
            inner: Mutex::new(inner),
        }
    }

    /// Open `$PERCH_SETTINGS` (tests isolate with it), else the canonical
    /// `~/.perch/settings.json`.
    pub fn load_default() -> Self {
        let path = std::env::var_os("PERCH_SETTINGS")
            .map(PathBuf::from)
            .or_else(default_settings_path)
            .unwrap_or_else(|| PathBuf::from(".perch/settings.json"));
        Self::load(path)
    }

    fn read_from_disk(path: &Path) -> Option<Settings> {
        let text = std::fs::read_to_string(path).ok()?;
        match serde_json::from_str::<Settings>(&text) {
            Ok(mut s) => {
                if !valid_browser_search_engine(&s.browser_search_engine) {
                    s.browser_search_engine = default_browser_search_engine();
                }
                if !valid_browser_links(&s.browser_links) {
                    s.browser_links = default_browser_links();
                }
                // A hand-edited list keeps its good profiles, as checked (their stores hold the person's data), and
                // drops the rest.
                let mut kept: Vec<BrowserProfile> = Vec::new();
                for profile in std::mem::take(&mut s.browser_profiles) {
                    if profile.id.is_empty() {
                        continue;
                    }
                    let mut with = kept.clone();
                    with.push(profile);
                    if let Ok(checked) = check_profiles(with) {
                        kept = checked;
                    }
                }
                s.browser_profiles = kept;
                s.chat_mode = normalize_chat_mode(&s.chat_mode);
                // A hand-edited file never leaves a run with a limit outside its range.
                if s.run_limits.validate().is_err() {
                    s.run_limits = Default::default();
                }
                Some(s)
            }
            Err(e) => {
                tracing::warn!("~/.perch/settings.json parse error (using defaults): {e}");
                None
            }
        }
    }

    /// Return a clone of the current settings.
    pub fn get(&self) -> Settings {
        self.inner.lock().unwrap().clone()
    }

    /// Apply `patch` to the in-memory settings and persist atomically.
    pub fn update(&self, patch: SettingsPatch) -> anyhow::Result<Settings> {
        if let Some(engine) = &patch.browser_search_engine {
            anyhow::ensure!(
                valid_browser_search_engine(engine),
                "unknown browser search engine"
            );
        }
        if let Some(links) = &patch.browser_links {
            anyhow::ensure!(
                valid_browser_links(links),
                "web links open in system or perch"
            );
        }
        let profiles = patch
            .browser_profiles
            .clone()
            .map(check_profiles)
            .transpose()
            .map_err(anyhow::Error::msg)?;
        if let Some(mode) = &patch.option_as_alt {
            anyhow::ensure!(
                matches!(mode.as_str(), "auto" | "on" | "off" | "left" | "right"),
                "option as alt is auto, on, off, left or right"
            );
        }
        for file in [&patch.sound_done, &patch.sound_blocked]
            .into_iter()
            .flatten()
        {
            anyhow::ensure!(
                file.len() <= 256
                    && std::path::Path::new(file)
                        .components()
                        .all(|c| matches!(c, std::path::Component::Normal(_))),
                "a sound is a relative path inside the folder (or empty)"
            );
        }
        if let Some(ratio) = patch.minimum_contrast {
            anyhow::ensure!(
                ratio.is_finite() && (1.0..=21.0).contains(&ratio),
                "minimum contrast must be 1-21"
            );
        }
        if let Some(padding) = patch.terminal_padding {
            anyhow::ensure!(
                padding
                    .iter()
                    .all(|px| px.is_finite() && (0.0..=64.0).contains(px)),
                "terminal padding is [x, y], each 0-64 px"
            );
        }
        if let Some(opacity) = patch.terminal_opacity {
            anyhow::ensure!(
                opacity.is_finite() && (0.1..=1.0).contains(&opacity),
                "terminal opacity must be 0.1-1"
            );
        }
        if let Some(percent) = patch.usage_limit_alert {
            anyhow::ensure!(percent <= 100, "usage limit alert must be 0-100");
        }
        if let Some(budget) = patch.usage_daily_budget_usd {
            anyhow::ensure!(
                budget.is_finite() && (0.0..=100_000.0).contains(&budget),
                "usage daily budget must be 0-100000"
            );
        }
        for model in [&patch.reporter_claude_model, &patch.reporter_codex_model]
            .into_iter()
            .flatten()
        {
            crate::sub_sessions::check_model(model).map_err(|message| anyhow::anyhow!(message))?;
        }
        // Pi and OMP have no default: empty clears the model, so that harness has no reporter.
        for model in [&patch.reporter_pi_model, &patch.reporter_omp_model]
            .into_iter()
            .flatten()
            .filter(|model| !model.is_empty())
        {
            crate::sub_sessions::check_model(model).map_err(|message| anyhow::anyhow!(message))?;
        }
        let mut guard = self.inner.lock().unwrap();
        // The limits are checked together, with the stored ones for what the patch leaves out, before
        // anything is applied: a refusal changes nothing.
        let old = guard.run_limits;
        let limits = crate::sub_sessions::RunLimits {
            live: patch.max_live_sub_sessions.unwrap_or(old.live),
            messages: patch.max_messages_per_run.unwrap_or(old.messages),
            wakes: patch.max_lead_wakes_per_run.unwrap_or(old.wakes),
            interrupts: patch
                .max_interrupts_per_sub_session
                .unwrap_or(old.interrupts),
            waiting_cards: patch.max_waiting_suggestions.unwrap_or(old.waiting_cards),
        };
        limits
            .validate()
            .map_err(|message| anyhow::anyhow!(message))?;
        guard.run_limits = limits;
        match patch.default_cwd {
            None => {}                              // absent → unchanged
            Some(None) => guard.default_cwd = None, // null → clear
            Some(Some(v)) => guard.default_cwd = Some(v),
        }
        if let Some(theme) = patch.theme {
            guard.theme = theme;
        }
        if let Some(sound_enabled) = patch.sound_enabled {
            guard.sound_enabled = sound_enabled;
        }
        if let Some(toast_delivery) = patch.toast_delivery {
            guard.toast_delivery = toast_delivery;
        }
        if let Some(chat_mode) = patch.chat_mode {
            guard.chat_mode = normalize_chat_mode(&chat_mode);
        }
        if let Some(scrollback) = patch.terminal_scrollback {
            guard.terminal_scrollback = scrollback;
        }
        if let Some(login_shell) = patch.terminal_login_shell {
            guard.terminal_login_shell = login_shell;
        }
        if let Some(double_quotes) = patch.dropped_path_double_quotes {
            guard.dropped_path_double_quotes = double_quotes;
        }
        if let Some(agent) = patch.empty_workspace_agent {
            guard.empty_workspace_agent = agent;
        }
        if let Some(keybindings) = patch.keybindings {
            guard.keybindings = keybindings;
        }
        if let Some(warn) = patch.warn_close_agent {
            guard.warn_close_agent = warn;
        }
        if let Some(preview) = patch.preview_tabs {
            guard.preview_tabs = preview;
        }
        if let Some(tab_shape) = patch.tab_shape {
            guard.tab_shape = tab_shape;
        }
        if let Some(ratio) = patch.minimum_contrast {
            guard.minimum_contrast = ratio;
        }
        if let Some(padding) = patch.terminal_padding {
            guard.terminal_padding = padding;
        }
        if let Some(opacity) = patch.terminal_opacity {
            guard.terminal_opacity = opacity;
        }
        if let Some(allowed) = patch.clipboard_write {
            guard.clipboard_write = allowed;
        }
        if let Some(copy) = patch.copy_on_select {
            guard.copy_on_select = copy;
        }
        if let Some(shown) = patch.pane_scrollbars {
            guard.pane_scrollbars = shown;
        }
        if let Some(mode) = patch.option_as_alt {
            guard.option_as_alt = mode;
        }
        if let Some(file) = patch.sound_done {
            guard.sound_done = file;
        }
        if let Some(file) = patch.sound_blocked {
            guard.sound_blocked = file;
        }
        if let Some(phone_access) = patch.phone_access {
            guard.phone_access = phone_access;
        }
        if let Some(relay_url) = patch.relay_url {
            guard.relay_url = relay_url.trim().to_string();
        }
        if let Some(dismissed) = patch.permissions_setup_dismissed {
            guard.permissions_setup_dismissed = dismissed;
        }
        if let Some(engine) = patch.browser_search_engine {
            guard.browser_search_engine = engine;
        }
        if let Some(suggestions) = patch.browser_search_suggestions {
            guard.browser_search_suggestions = suggestions;
        }
        if let Some(inspector) = patch.browser_web_inspector {
            guard.browser_web_inspector = inspector;
        }
        if let Some(links) = patch.browser_links {
            guard.browser_links = links;
        }
        // ponytail: the whole list, as the client last saw it; two apps editing profiles within one settings push of
        // each other can drop a profile the other just made (and every app then removes its store). Patching by
        // operation (add, rename, remove an id) would close that.
        if let Some(profiles) = profiles {
            guard.browser_profiles = profiles;
        }
        if let Some(percent) = patch.usage_limit_alert {
            guard.usage_limit_alert = percent;
        }
        if let Some(budget) = patch.usage_daily_budget_usd {
            guard.usage_daily_budget_usd = budget;
        }
        if let Some(enabled) = patch.reporter_enabled {
            guard.reporter_enabled = enabled;
        }
        if let Some(model) = patch.reporter_claude_model {
            guard.reporter_claude_model = model;
        }
        if let Some(model) = patch.reporter_codex_model {
            guard.reporter_codex_model = model;
        }
        if let Some(allowed) = patch.leads_start_without_asking {
            guard.leads_start_without_asking = allowed;
        }
        if let Some(policy) = patch.mods {
            guard.mods = policy;
        }
        if let Some(model) = patch.reporter_pi_model {
            guard.reporter_pi_model = model;
        }
        if let Some(model) = patch.reporter_omp_model {
            guard.reporter_omp_model = model;
        }
        let snapshot = guard.clone();
        drop(guard);
        self.write_to_disk(&snapshot)?;
        Ok(snapshot)
    }

    fn write_to_disk(&self, settings: &Settings) -> anyhow::Result<()> {
        // Ensure the parent directory exists.
        if let Some(parent) = self.path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        // Write to a temp file, then rename (atomic on POSIX).
        let tmp_path = self.path.with_extension("json.tmp");
        let json = serde_json::to_string_pretty(settings)?;
        std::fs::write(&tmp_path, json)?;
        std::fs::rename(&tmp_path, &self.path)?;
        Ok(())
    }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

fn valid_browser_search_engine(engine: &str) -> bool {
    matches!(engine, "google" | "duckduckgo" | "bing" | "brave")
}

fn valid_browser_links(links: &str) -> bool {
    matches!(links, "system" | "perch")
}

/// Clients offer browser profiles only when the core says it keeps them.
pub const BROWSER_PROFILES_CAPABILITY: &str = "browser.profiles.v1";
/// The profile of agents' pages, which a person may put a page of their own on too; "" is Default, the person's.
pub const AGENT_PROFILE: &str = "agent";
/// The Agent profile's store in every client.
const AGENT_STORE: [u8; 16] = *b"perch-agent-site";
const BROWSER_PROFILES_MAX: usize = 16;
const BROWSER_PROFILE_NAME_MAX: usize = 40;

/// A browser profile the person made. `id` (32 lowercase hex digits, given by the core) names its store in every
/// client; `name` is what the person sees.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct BrowserProfile {
    #[serde(default)]
    pub id: String,
    pub name: String,
}

/// The WebKit data store a page on `profile` uses: None for Default (the person's store), a fixed one for Agent, a
/// made profile's own for its id. None for anything else, which no client offers.
pub fn browser_store(profile: &str) -> Option<[u8; 16]> {
    if profile == AGENT_PROFILE {
        return Some(AGENT_STORE);
    }
    let hex = profile.len() == 32
        && profile
            .bytes()
            .all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'));
    hex.then(|| uuid::Uuid::parse_str(profile).ok())
        .flatten()
        .map(|id| *id.as_bytes())
}

/// `browserProfiles` as a file has it: an entry that is not a profile goes alone, never the whole file's settings.
fn deserialize_profiles<'de, D: serde::Deserializer<'de>>(
    deserializer: D,
) -> Result<Vec<BrowserProfile>, D::Error> {
    let listed = <serde_json::Value as serde::Deserialize>::deserialize(deserializer)?;
    Ok((listed.as_array().into_iter().flatten())
        .filter_map(|entry| serde_json::from_value(entry.clone()).ok())
        .collect())
}

/// `profiles` as kept: names trimmed, 1 to 40 characters, each once and neither Default nor Agent; ids valid, each once
/// and not Agent's store; at most 16. One with no id is new and gets one. Err says the first problem.
fn check_profiles(profiles: Vec<BrowserProfile>) -> Result<Vec<BrowserProfile>, String> {
    if profiles.len() > BROWSER_PROFILES_MAX {
        return Err(format!("at most {BROWSER_PROFILES_MAX} browser profiles"));
    }
    let (mut names, mut ids) = (
        std::collections::HashSet::new(),
        std::collections::HashSet::new(),
    );
    profiles
        .into_iter()
        .map(|profile| {
            let name = profile.name.trim().to_string();
            let length = name.chars().count();
            if length == 0
                || length > BROWSER_PROFILE_NAME_MAX
                || name.chars().any(char::is_control)
            {
                return Err(format!(
                    "a browser profile's name is 1 to {BROWSER_PROFILE_NAME_MAX} characters"
                ));
            }
            let folded = name.to_lowercase();
            if folded == "default" || folded == AGENT_PROFILE || !names.insert(folded) {
                return Err(format!("a browser profile is already called {name}"));
            }
            let id = match profile.id {
                id if id.is_empty() => uuid::Uuid::new_v4().simple().to_string(),
                id => id,
            };
            let store = browser_store(&id);
            if store.is_none() || store == Some(AGENT_STORE) || !ids.insert(id.clone()) {
                return Err("a browser profile's id is 32 hex digits, each once".into());
            }
            Ok(BrowserProfile { id, name })
        })
        .collect()
}

/// Resolve `~/.perch/settings.json` without pulling in the `dirs` crate.
pub fn default_settings_path() -> Option<PathBuf> {
    let home = std::env::var("HOME").ok()?;
    Some(PathBuf::from(home).join(".perch").join("settings.json"))
}

#[cfg(test)]
mod keybinding_tests {
    use super::*;

    #[test]
    fn browser_search_engine_defaults_round_trips_and_rejects_invalid_patches() {
        let dir =
            std::env::temp_dir().join(format!("perch-search-settings-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("settings.json");
        std::fs::write(&path, r#"{"theme":"light"}"#).unwrap();
        let store = SettingsStore::load(&path);
        assert_eq!(store.get().browser_search_engine, "google");
        for engine in ["google", "duckduckgo", "bing", "brave"] {
            let patch: SettingsPatch =
                serde_json::from_value(serde_json::json!({"browserSearchEngine": engine})).unwrap();
            store.update(patch).unwrap();
            assert_eq!(
                SettingsStore::load(&path).get().browser_search_engine,
                engine
            );
        }
        let patch: SettingsPatch = serde_json::from_value(
            serde_json::json!({"browserSearchEngine": "unknown", "theme": "perch"}),
        )
        .unwrap();
        assert!(store.update(patch).is_err());
        assert_eq!(store.get().browser_search_engine, "brave");
        assert_eq!(store.get().theme, "light");
        assert_eq!(
            SettingsStore::load(&path).get().browser_search_engine,
            "brave"
        );

        // A future/hand-edited value must not discard the rest of the settings file.
        std::fs::write(
            &path,
            r#"{"browserSearchEngine":"unknown","theme":"light"}"#,
        )
        .unwrap();
        let loaded = SettingsStore::load(&path).get();
        assert_eq!(loaded.browser_search_engine, "google");
        assert_eq!(loaded.theme, "light");
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn browser_profiles_get_ids_keep_their_stores_and_refuse_clashing_names() {
        let dir =
            std::env::temp_dir().join(format!("perch-profile-settings-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("settings.json");
        let store = SettingsStore::load(&path);
        assert!(store.get().browser_profiles.is_empty());
        let patch = |list: serde_json::Value| -> SettingsPatch {
            serde_json::from_value(serde_json::json!({ "browserProfiles": list })).unwrap()
        };
        let made = store
            .update(patch(
                serde_json::json!([{ "name": " Work " }, { "name": "Personal" }]),
            ))
            .unwrap()
            .browser_profiles;
        assert_eq!(
            made.iter().map(|p| p.name.as_str()).collect::<Vec<_>>(),
            ["Work", "Personal"]
        );
        let work = made[0].id.clone();
        let store_of = browser_store(&work).expect("a made profile has a store");
        assert_ne!(Some(store_of), browser_store(&made[1].id));
        assert_eq!(uuid::Uuid::from_bytes(store_of).simple().to_string(), work);
        assert_eq!(
            SettingsStore::load(&path).get().browser_profiles,
            made,
            "kept"
        );
        // Renamed, it keeps its id and so its store.
        let renamed = store
            .update(patch(serde_json::json!([{ "id": work, "name": "Job" }])))
            .unwrap()
            .browser_profiles;
        assert_eq!(
            (renamed[0].id.as_str(), renamed[0].name.as_str()),
            (work.as_str(), "Job")
        );
        for bad in [
            serde_json::json!([{ "name": "agent" }]),
            serde_json::json!([{ "name": "Default" }]),
            serde_json::json!([{ "name": "A" }, { "name": "a" }]),
            serde_json::json!([{ "name": "  " }]),
            serde_json::json!([{ "name": "x".repeat(41) }]),
            serde_json::json!([{ "id": "../../etc", "name": "B" }]),
            serde_json::json!([{ "id": work, "name": "B" }, { "id": work, "name": "C" }]),
            serde_json::json!([{ "id": uuid::Uuid::from_bytes(AGENT_STORE).simple().to_string(), "name": "B" }]),
            serde_json::Value::Array(
                (0..17)
                    .map(|i| serde_json::json!({ "name": format!("p{i}") }))
                    .collect(),
            ),
        ] {
            assert!(store.update(patch(bad.clone())).is_err(), "{bad}");
        }
        assert_eq!(
            store.get().browser_profiles,
            renamed,
            "a refused list changes nothing"
        );
        // A hand-edited file keeps its good profiles, as checked, and drops the rest; its other settings stay.
        let other = "fedcba9876543210fedcba9876543210";
        std::fs::write(
            &path,
            serde_json::json!({ "theme": "light", "browserProfiles": [
                { "id": work, "name": "  Job " }, { "id": "nothex", "name": "Odd" }, { "id": work, "name": "Again" },
                { "name": "No id" }, { "id": other }, { "id": other, "name": 7 },
            ] })
            .to_string(),
        )
        .unwrap();
        let loaded = SettingsStore::load(&path).get();
        assert_eq!(loaded.browser_profiles, renamed);
        assert_eq!(
            loaded.theme, "light",
            "one bad profile never costs the file"
        );
        assert_eq!(browser_store(""), None, "Default is the person's own store");
        assert_eq!(browser_store(AGENT_PROFILE), Some(AGENT_STORE));
        assert_eq!(browser_store("nothex"), None);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn web_links_open_in_perch_until_the_person_picks_the_system_browser() {
        let dir =
            std::env::temp_dir().join(format!("perch-link-settings-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("settings.json");
        std::fs::write(&path, r#"{"theme":"light"}"#).unwrap();
        let store = SettingsStore::load(&path);
        assert_eq!(store.get().browser_links, "perch");
        let patch = |links: &str| -> SettingsPatch {
            serde_json::from_value(serde_json::json!({ "browserLinks": links })).unwrap()
        };
        store.update(patch("system")).unwrap();
        assert_eq!(SettingsStore::load(&path).get().browser_links, "system");
        assert!(store.update(patch("finder")).is_err());
        assert_eq!(store.get().browser_links, "system");
        // A hand-edited value falls back to the default without losing the rest.
        std::fs::write(&path, r#"{"browserLinks":"elsewhere","theme":"light"}"#).unwrap();
        let loaded = SettingsStore::load(&path).get();
        assert_eq!(
            (loaded.browser_links.as_str(), loaded.theme.as_str()),
            ("perch", "light")
        );
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn reporter_models_default_per_harness_and_pi_and_omp_can_be_cleared() {
        let dir =
            std::env::temp_dir().join(format!("perch-reporter-settings-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("settings.json");
        std::fs::write(&path, r#"{"theme":"light"}"#).unwrap();
        let store = SettingsStore::load(&path);
        let now = store.get();
        assert_eq!(
            (
                now.reporter_claude_model.as_str(),
                now.reporter_codex_model.as_str(),
                now.reporter_pi_model.as_str(),
                now.reporter_omp_model.as_str(),
            ),
            ("haiku", "gpt-6-luna", "", "")
        );
        let patch =
            |value: serde_json::Value| -> SettingsPatch { serde_json::from_value(value).unwrap() };
        store
            .update(patch(serde_json::json!({
                "reporterPiModel": "anthropic/claude-haiku-4-5",
                "reporterOmpModel": "openai-codex/gpt-5.6-luna",
            })))
            .unwrap();
        let loaded = SettingsStore::load(&path).get();
        assert_eq!(loaded.reporter_pi_model, "anthropic/claude-haiku-4-5");
        assert_eq!(loaded.reporter_omp_model, "openai-codex/gpt-5.6-luna");
        // Pi and OMP may be cleared; Claude and Codex always keep a model; none takes a flag.
        store
            .update(patch(serde_json::json!({"reporterPiModel": ""})))
            .unwrap();
        assert_eq!(store.get().reporter_pi_model, "");
        assert!(store
            .update(patch(serde_json::json!({"reporterClaudeModel": ""})))
            .is_err());
        assert!(store
            .update(patch(serde_json::json!({"reporterOmpModel": "--no-tools"})))
            .is_err());
        assert_eq!(store.get().reporter_omp_model, "openai-codex/gpt-5.6-luna");
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn search_suggestions_are_off_until_the_user_turns_them_on() {
        let dir =
            std::env::temp_dir().join(format!("perch-suggest-settings-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("settings.json");
        std::fs::write(&path, r#"{"theme":"light"}"#).unwrap();
        let store = SettingsStore::load(&path);
        assert!(!store.get().browser_search_suggestions);
        let on: SettingsPatch =
            serde_json::from_value(serde_json::json!({"browserSearchSuggestions": true})).unwrap();
        store.update(on).unwrap();
        assert!(SettingsStore::load(&path).get().browser_search_suggestions);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn the_web_inspector_is_off_until_the_person_turns_it_on() {
        let dir =
            std::env::temp_dir().join(format!("perch-inspector-settings-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("settings.json");
        std::fs::write(&path, r#"{"theme":"light"}"#).unwrap();
        let store = SettingsStore::load(&path);
        assert!(!store.get().browser_web_inspector);
        let on: SettingsPatch =
            serde_json::from_value(serde_json::json!({"browserWebInspector": true})).unwrap();
        store.update(on).unwrap();
        assert!(SettingsStore::load(&path).get().browser_web_inspector);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    // Owner decision 2026-11-08: the per-run limits are settings with today's defaults, validated.
    #[test]
    fn run_limits_default_round_trip_and_reject_out_of_range_changing_nothing() {
        let dir =
            std::env::temp_dir().join(format!("perch-limits-settings-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("settings.json");
        std::fs::write(&path, r#"{"theme":"light"}"#).unwrap();
        let store = SettingsStore::load(&path);
        assert_eq!(
            store.get().run_limits,
            crate::sub_sessions::RunLimits::default()
        );
        assert_eq!(
            (
                store.get().run_limits.live,
                store.get().run_limits.messages,
                store.get().run_limits.wakes,
                store.get().run_limits.interrupts,
                store.get().run_limits.waiting_cards,
            ),
            (4, 50, 10, 3, 10)
        );
        let patch =
            |value: serde_json::Value| -> SettingsPatch { serde_json::from_value(value).unwrap() };
        store
            .update(patch(serde_json::json!({"maxLiveSubSessions": 6})))
            .unwrap();
        let loaded = SettingsStore::load(&path).get();
        assert_eq!(loaded.run_limits.live, 6);
        // Out of range: refused with the reason, nothing changes.
        let error = store
            .update(patch(
                serde_json::json!({"theme": "dark", "maxMessagesPerRun": 5000}),
            ))
            .unwrap_err()
            .to_string();
        assert!(
            error.contains("messages per run must be 1 to 1000"),
            "{error}"
        );
        // The removed per-run total is ignored, in a patch and in an old settings file.
        store
            .update(patch(serde_json::json!({"maxSubSessions": 5})))
            .unwrap();
        assert_eq!(store.get().run_limits, loaded.run_limits);
        std::fs::write(
            &path,
            r#"{"runLimits":{"live":6,"total":12,"messages":40}}"#,
        )
        .unwrap();
        let old_file = SettingsStore::load(&path).get().run_limits;
        assert_eq!((old_file.live, old_file.messages), (6, 40));
        std::fs::write(&path, serde_json::to_string(&loaded).unwrap()).unwrap();
        assert_eq!(store.get().run_limits, loaded.run_limits);
        assert_ne!(store.get().theme, "dark");
        // Legacy wake limits remain readable but do not validate or restrict delivery.
        store
            .update(patch(serde_json::json!({"maxLeadWakesPerRun": 0})))
            .unwrap();
        assert_eq!(SettingsStore::load(&path).get().run_limits.live, 6);
        assert_eq!(SettingsStore::load(&path).get().run_limits.wakes, 0);
        // A hand-edited file with a bad active limit loads as the defaults.
        std::fs::write(&path, r#"{"runLimits":{"live":0}}"#).unwrap();
        assert_eq!(
            SettingsStore::load(&path).get().run_limits,
            crate::sub_sessions::RunLimits::default()
        );
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn copy_on_select_is_on_unless_changed_and_the_change_is_kept() {
        let dir =
            std::env::temp_dir().join(format!("perch-copy-on-select-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("settings.json");
        // A file written before the setting existed, and a missing file, both read as on.
        std::fs::write(&path, r#"{"theme":"light"}"#).unwrap();
        let store = SettingsStore::load(&path);
        assert!(store.get().copy_on_select);
        assert!(
            SettingsStore::load(dir.join("absent.json"))
                .get()
                .copy_on_select
        );
        let patch: SettingsPatch =
            serde_json::from_value(serde_json::json!({"copyOnSelect": false})).unwrap();
        store.update(patch).unwrap();
        assert!(!SettingsStore::load(&path).get().copy_on_select);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn terminal_look_settings_default_round_trip_and_reject_out_of_range() {
        let dir =
            std::env::temp_dir().join(format!("perch-terminal-settings-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("settings.json");
        std::fs::write(&path, r#"{"theme":"light"}"#).unwrap();
        let store = SettingsStore::load(&path);
        let (settings, patch) = (store.get(), |value: serde_json::Value| -> SettingsPatch {
            serde_json::from_value(value).unwrap()
        });
        assert_eq!(
            (
                settings.minimum_contrast,
                settings.clipboard_write,
                settings.pane_scrollbars
            ),
            (1.0, true, true)
        );
        assert!(store
            .update(patch(serde_json::json!({"minimumContrast": 0.5})))
            .is_err());
        assert!(store
            .update(patch(serde_json::json!({"minimumContrast": 22})))
            .is_err());
        store
            .update(patch(serde_json::json!({"minimumContrast": 4.5, "clipboardWrite": false, "paneScrollbars": false})))
            .unwrap();
        let reloaded = SettingsStore::load(&path).get();
        assert_eq!(
            (
                reloaded.minimum_contrast,
                reloaded.clipboard_write,
                reloaded.pane_scrollbars
            ),
            (4.5, false, false)
        );
        assert_eq!(reloaded.option_as_alt, "auto");
        assert_eq!(
            (reloaded.terminal_padding, reloaded.terminal_opacity),
            ([0.0, 0.0], 1.0)
        );
        for bad in [
            serde_json::json!({"terminalPadding": [-1, 0]}),
            serde_json::json!({"terminalPadding": [0, 65]}),
            serde_json::json!({"terminalOpacity": 0.05}),
            serde_json::json!({"terminalOpacity": 1.5}),
        ] {
            assert!(store.update(patch(bad)).is_err());
        }
        store
            .update(patch(
                serde_json::json!({"terminalPadding": [8, 4.5], "terminalOpacity": 0.9}),
            ))
            .unwrap();
        let reloaded = SettingsStore::load(&path).get();
        assert_eq!(
            (reloaded.terminal_padding, reloaded.terminal_opacity),
            ([8.0, 4.5], 0.9)
        );
        assert!(store
            .update(patch(serde_json::json!({"optionAsAlt": "middle"})))
            .is_err());
        assert!(store
            .update(patch(serde_json::json!({"optionAsAlt": "left"})))
            .is_ok());
        assert_eq!(store.get().option_as_alt, "left");
        assert!(store
            .update(patch(serde_json::json!({"soundDone": "../x.mp3"})))
            .is_err());
        assert!(store
            .update(patch(serde_json::json!({"soundBlocked": "/etc/x.mp3"})))
            .is_err());
        store
            .update(patch(serde_json::json!({"optionAsAlt": "off", "soundDone": "sounds/ding.mp3", "soundBlocked": ""})))
            .unwrap();
        let reloaded = SettingsStore::load(&path).get();
        assert_eq!(
            (
                reloaded.option_as_alt.as_str(),
                reloaded.sound_done.as_str(),
                reloaded.sound_blocked.as_str()
            ),
            ("off", "sounds/ding.mp3", "")
        );
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn usage_alert_settings_default_round_trip_and_reject_out_of_range() {
        let dir =
            std::env::temp_dir().join(format!("perch-usage-settings-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("settings.json");
        std::fs::write(&path, r#"{"theme":"light"}"#).unwrap();
        let store = SettingsStore::load(&path);
        assert_eq!(store.get().usage_limit_alert, 80);
        assert_eq!(store.get().usage_daily_budget_usd, 0.0);
        let patch =
            |value: serde_json::Value| -> SettingsPatch { serde_json::from_value(value).unwrap() };
        store
            .update(patch(
                serde_json::json!({"usageLimitAlert": 0, "usageDailyBudgetUsd": 25.5}),
            ))
            .unwrap();
        let loaded = SettingsStore::load(&path).get();
        assert_eq!(loaded.usage_limit_alert, 0);
        assert_eq!(loaded.usage_daily_budget_usd, 25.5);
        for bad in [
            serde_json::json!({"usageLimitAlert": 101}),
            serde_json::json!({"usageDailyBudgetUsd": -1}),
            serde_json::json!({"usageDailyBudgetUsd": 100001}),
        ] {
            assert!(store.update(patch(bad)).is_err());
        }
        assert_eq!(store.get().usage_limit_alert, 0);
        assert_eq!(store.get().usage_daily_budget_usd, 25.5);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn chat_mode_defaults_to_cli_and_maps_legacy_hosted_to_ui() {
        let dir = std::env::temp_dir().join(format!("perch-settings-mode-{}", std::process::id()));
        let path = dir.join("settings.json");
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(&path, r#"{"theme":"perch"}"#).unwrap();
        assert_eq!(SettingsStore::load(&path).get().chat_mode, "cli");
        std::fs::write(&path, r#"{"chatMode":"hosted"}"#).unwrap();
        let store = SettingsStore::load(&path);
        assert_eq!(store.get().chat_mode, "ui");
        store
            .update(serde_json::from_str(r#"{"chatMode":"bogus"}"#).unwrap())
            .unwrap();
        assert_eq!(store.get().chat_mode, "cli");
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn keybindings_and_close_warning_round_trip_and_default() {
        let dir = std::env::temp_dir().join(format!("perch-settings-kb-{}", std::process::id()));
        let path = dir.join("settings.json");
        // An old file without the new fields still loads, with the defaults.
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(&path, r#"{"theme":"perch"}"#).unwrap();
        let store = SettingsStore::load(&path);
        assert!(store.get().keybindings.is_empty());
        assert!(!store.get().dropped_path_double_quotes);
        assert!(!store.get().permissions_setup_dismissed);
        assert!(store.get().warn_close_agent);
        assert_eq!(store.get().tab_shape, "square");

        let patch: SettingsPatch = serde_json::from_str(
            r#"{"keybindings":{"tabs.new":"cmd+t","panes.splitRight":""},"warnCloseAgent":false,"tabShape":"round","permissionsSetupDismissed":true,"droppedPathDoubleQuotes":true}"#,
        )
        .unwrap();
        store.update(patch).unwrap();
        let reloaded = SettingsStore::load(&path).get();
        assert_eq!(
            reloaded.keybindings.get("tabs.new").map(String::as_str),
            Some("cmd+t")
        );
        assert_eq!(
            reloaded
                .keybindings
                .get("panes.splitRight")
                .map(String::as_str),
            Some("")
        );
        assert!(!reloaded.warn_close_agent);
        assert_eq!(reloaded.tab_shape, "round");
        assert!(reloaded.permissions_setup_dismissed);
        assert!(reloaded.dropped_path_double_quotes);
        store
            .update(serde_json::from_str(r#"{"droppedPathDoubleQuotes":false}"#).unwrap())
            .unwrap();
        assert!(!SettingsStore::load(&path).get().dropped_path_double_quotes);
        std::fs::remove_dir_all(&dir).ok();
    }
}
