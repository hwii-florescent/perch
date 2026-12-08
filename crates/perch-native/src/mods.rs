//! Native mods: folders of JavaScript that draw parts of this window, as herdr-app's do.
//!
//! A mod is a folder `<id>/` with a `main.js` that default-exports a class extending `View` from
//! `gpui-kit`; its `render()` returns a description of elements (`div()`, `h_flex()`, `.child()`,
//! `.on_click()`, ...) and the vendored gpui-shell turns it into GPUI elements. There is no DOM.
//! `mod.json` beside it is optional and read as given ([`ModInfo::manifest`]).
//!
//! Where mods come from ([`ModHost::new`]):
//! - stock mods ship inside the binary, from `crates/perch-native/mods/<id>/` ([`STOCK`]), and are
//!   written out to `<user dir>/.stock/` on every start, so an edit there does not stick;
//! - user mods are folders in [`user_dir`]: `native-mods/` beside the core's web `mods/` folder
//!   (both in the folder that holds the core's database). The web UI and the core's web mod loader
//!   read only `mods/`, so neither ever sees these. A user folder with a stock mod's id replaces it.
//!
//! A [`ModView`] is one mod as a GPUI view the workspace can place anywhere. It looks at the mod's
//! files when the file system says something under the mods folder changed (one watcher per
//! [`ModHost::watched`] host, [`SETTLE`] after the event; a test's host looks every [`POLL`]),
//! and reloads it in place when they did; when the user adds or removes an override folder it
//! switches source. Nothing runs while no file changes. A new
//! version that throws while loading never replaces the one on screen ([`ModView::load_error`]);
//! one that throws in `render()` leaves the last good render drawn under the shell's error banner
//! ([`ModView::render_error`]). A mod gets no more
//! than a web mod ([`ModHost::policy_for`]): it reads its own folder, writes and keeps
//! `localStorage` only in `<user dir>/.data/<id>/`, may write the clipboard but not read it, and
//! runs nothing and reaches no network. A folder with a `gpui-shell.json` is refused, as the
//! engine would clone its git dependencies while loading.
//!
//! The data a mod can import comes from host modules: [`ModHost::register_module`] takes a
//! factory that builds one [`HostModule`] (for example `perch`: data, commands, theme tokens) for
//! each mod as it loads. Theme tokens a mod reads through `gpui-base` live in the
//! `gpui_base::Theme` global, which the host may set at any time. [`perch::Perch`] is that
//! module; [`ModHost::refresh`] re-renders the mods whose data changed.

pub mod chat_feed;
pub mod chat_files;
pub mod chat_visuals;
pub mod engines;
pub mod perch;
pub mod react_host;
pub mod screens;
pub mod theme;

use anyhow::{anyhow, Context as _, Result};
use futures::channel::mpsc::{UnboundedReceiver, UnboundedSender};
use futures::StreamExt as _;
use gpui::{div, prelude::*, AnyView, App, Context, Entity, Task, WeakEntity, Window};
use gpui_shell::policy::Policy;
use gpui_shell::{Capabilities, HostModule, ScriptView, ShellRoot, ShellRuntime};
use serde_json::Value;
use std::cell::RefCell;
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::rc::Rc;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, PoisonError};
use std::time::{Duration, Instant, SystemTime};

/// How often a test's mod host ([`ModHost::new`]) looks at a shown mod's files.
pub const POLL: Duration = Duration::from_millis(250);

/// How long after a file event a watched host's mod looks at its files: a save is often several
/// events, taken together.
const SETTLE: Duration = Duration::from_millis(50);

/// The stock mods: path under `crates/perch-native/mods/`, and the file. Every file in that folder
/// must be listed here (a unit test checks).
pub const STOCK: &[(&str, &str)] = &[
    (
        "confirm/close-guard/main.js",
        include_str!("../mods/confirm/close-guard/main.js"),
    ),
    (
        "confirm/confirm/main.js",
        include_str!("../mods/confirm/confirm/main.js"),
    ),
    ("confirm/main.js", include_str!("../mods/confirm/main.js")),
    ("confirm/mod.json", include_str!("../mods/confirm/mod.json")),
    (
        "dialog/dialog/main.js",
        include_str!("../mods/dialog/dialog/main.js"),
    ),
    (
        "dialog/file-menu/main.js",
        include_str!("../mods/dialog/file-menu/main.js"),
    ),
    ("dialog/main.js", include_str!("../mods/dialog/main.js")),
    ("dialog/mod.json", include_str!("../mods/dialog/mod.json")),
    (
        "new-session/main.js",
        include_str!("../mods/new-session/main.js"),
    ),
    (
        "new-session/mod.json",
        include_str!("../mods/new-session/mod.json"),
    ),
    (
        "new-session/new-session/agent-picker.js",
        include_str!("../mods/new-session/new-session/agent-picker.js"),
    ),
    (
        "new-session/new-session/main.js",
        include_str!("../mods/new-session/new-session/main.js"),
    ),
    (
        "new-session/tabs/icons.js",
        include_str!("../mods/new-session/tabs/icons.js"),
    ),
    (
        "new-session/tabs/main.js",
        include_str!("../mods/new-session/tabs/main.js"),
    ),
    ("start/main.js", include_str!("../mods/start/main.js")),
    (
        "start/start/card.js",
        include_str!("../mods/start/start/card.js"),
    ),
    (
        "start/start/main.js",
        include_str!("../mods/start/start/main.js"),
    ),
    ("start/mod.json", include_str!("../mods/start/mod.json")),
    (
        "folder-browser/main.js",
        include_str!("../mods/folder-browser/main.js"),
    ),
    (
        "folder-browser/mod.json",
        include_str!("../mods/folder-browser/mod.json"),
    ),
    (
        "folder-browser/folder-browser/main.js",
        include_str!("../mods/folder-browser/folder-browser/main.js"),
    ),
    (
        "sidebar/folder-browser/main.js",
        include_str!("../mods/sidebar/folder-browser/main.js"),
    ),
    (
        "context-bridge/main.js",
        include_str!("../mods/context-bridge/main.js"),
    ),
    (
        "context-bridge/mod.json",
        include_str!("../mods/context-bridge/mod.json"),
    ),
    (
        "context-bridge/context-bridge/main.js",
        include_str!("../mods/context-bridge/context-bridge/main.js"),
    ),
    (
        "instructions/main.js",
        include_str!("../mods/instructions/main.js"),
    ),
    (
        "instructions/mod.json",
        include_str!("../mods/instructions/mod.json"),
    ),
    (
        "instructions/instructions/main.js",
        include_str!("../mods/instructions/instructions/main.js"),
    ),
    ("chat/main.js", include_str!("../mods/chat/main.js")),
    ("chat/mod.json", include_str!("../mods/chat/mod.json")),
    (
        "chat/chat/AddMenu.js",
        include_str!("../mods/chat/chat/AddMenu.js"),
    ),
    (
        "chat/chat/Attachments.js",
        include_str!("../mods/chat/chat/Attachments.js"),
    ),
    (
        "chat/chat/BotPosts.js",
        include_str!("../mods/chat/chat/BotPosts.js"),
    ),
    (
        "chat/chat/ChangedFiles.js",
        include_str!("../mods/chat/chat/ChangedFiles.js"),
    ),
    (
        "chat/chat/chat.js",
        include_str!("../mods/chat/chat/chat.js"),
    ),
    (
        "chat/chat/ChipRow.js",
        include_str!("../mods/chat/chat/ChipRow.js"),
    ),
    (
        "chat/chat/ContextRing.js",
        include_str!("../mods/chat/chat/ContextRing.js"),
    ),
    (
        "chat/chat/DiffCard.js",
        include_str!("../mods/chat/chat/DiffCard.js"),
    ),
    (
        "chat/chat/editRows.js",
        include_str!("../mods/chat/chat/editRows.js"),
    ),
    (
        "chat/chat/FindBar.js",
        include_str!("../mods/chat/chat/FindBar.js"),
    ),
    (
        "chat/chat/icons.js",
        include_str!("../mods/chat/chat/icons.js"),
    ),
    (
        "chat/chat/look.js",
        include_str!("../mods/chat/chat/look.js"),
    ),
    (
        "chat/chat/main.js",
        include_str!("../mods/chat/chat/main.js"),
    ),
    (
        "chat/chat/nowLine.js",
        include_str!("../mods/chat/chat/nowLine.js"),
    ),
    (
        "chat/chat/OlderHistoryRow.js",
        include_str!("../mods/chat/chat/OlderHistoryRow.js"),
    ),
    (
        "chat/chat/OptionLabels.js",
        include_str!("../mods/chat/chat/OptionLabels.js"),
    ),
    (
        "chat/chat/recall.js",
        include_str!("../mods/chat/chat/recall.js"),
    ),
    (
        "chat/chat/RequestCard.js",
        include_str!("../mods/chat/chat/RequestCard.js"),
    ),
    (
        "chat/chat/RunRow.js",
        include_str!("../mods/chat/chat/RunRow.js"),
    ),
    (
        "chat/chat/SenderCard.js",
        include_str!("../mods/chat/chat/SenderCard.js"),
    ),
    (
        "chat/chat/sendState.js",
        include_str!("../mods/chat/chat/sendState.js"),
    ),
    (
        "chat/chat/SubagentRoster.js",
        include_str!("../mods/chat/chat/SubagentRoster.js"),
    ),
    (
        "chat/chat/transcript.js",
        include_str!("../mods/chat/chat/transcript.js"),
    ),
    (
        "chat/chat/TurnDiffRollup.js",
        include_str!("../mods/chat/chat/TurnDiffRollup.js"),
    ),
    (
        "project-home/main.js",
        include_str!("../mods/project-home/main.js"),
    ),
    (
        "project-home/mod.json",
        include_str!("../mods/project-home/mod.json"),
    ),
    (
        "project-home/project-home/main.js",
        include_str!("../mods/project-home/project-home/main.js"),
    ),
    ("review/main.js", include_str!("../mods/review/main.js")),
    ("review/mod.json", include_str!("../mods/review/mod.json")),
    (
        "review/review/main.js",
        include_str!("../mods/review/review/main.js"),
    ),
    (
        "review/review/review.js",
        include_str!("../mods/review/review/review.js"),
    ),
    ("memory/main.js", include_str!("../mods/memory/main.js")),
    ("memory/mod.json", include_str!("../mods/memory/mod.json")),
    (
        "memory/memory/main.js",
        include_str!("../mods/memory/memory/main.js"),
    ),
    (
        "memory/confirm/main.js",
        include_str!("../mods/memory/confirm/main.js"),
    ),
    ("storage/main.js", include_str!("../mods/storage/main.js")),
    ("storage/mod.json", include_str!("../mods/storage/mod.json")),
    (
        "storage/storage/main.js",
        include_str!("../mods/storage/storage/main.js"),
    ),
    (
        "storage/confirm/main.js",
        include_str!("../mods/storage/confirm/main.js"),
    ),
    ("worktree/main.js", include_str!("../mods/worktree/main.js")),
    (
        "worktree/mod.json",
        include_str!("../mods/worktree/mod.json"),
    ),
    (
        "worktree/worktree/main.js",
        include_str!("../mods/worktree/worktree/main.js"),
    ),
    (
        "worktree/confirm/main.js",
        include_str!("../mods/worktree/confirm/main.js"),
    ),
    (
        "sidebar/worktree/main.js",
        include_str!("../mods/sidebar/worktree/main.js"),
    ),
    (
        "terminal-search/main.js",
        include_str!("../mods/terminal-search/main.js"),
    ),
    (
        "terminal-search/mod.json",
        include_str!("../mods/terminal-search/mod.json"),
    ),
    (
        "terminal-search/terminal-search/main.js",
        include_str!("../mods/terminal-search/terminal-search/main.js"),
    ),
    (
        "phone-size/main.js",
        include_str!("../mods/phone-size/main.js"),
    ),
    (
        "phone-size/mod.json",
        include_str!("../mods/phone-size/mod.json"),
    ),
    (
        "phone-size/phone-size/main.js",
        include_str!("../mods/phone-size/phone-size/main.js"),
    ),
    ("browser/main.js", include_str!("../mods/browser/main.js")),
    ("browser/mod.json", include_str!("../mods/browser/mod.json")),
    (
        "browser/browser/main.js",
        include_str!("../mods/browser/browser/main.js"),
    ),
    (
        "browser-toolbar/main.js",
        include_str!("../mods/browser-toolbar/main.js"),
    ),
    (
        "browser-toolbar/mod.json",
        include_str!("../mods/browser-toolbar/mod.json"),
    ),
    (
        "browser-toolbar/browser-toolbar/main.js",
        include_str!("../mods/browser-toolbar/browser-toolbar/main.js"),
    ),
    (
        "browser-notes/main.js",
        include_str!("../mods/browser-notes/main.js"),
    ),
    (
        "browser-notes/mod.json",
        include_str!("../mods/browser-notes/mod.json"),
    ),
    (
        "browser-notes/browser-notes/main.js",
        include_str!("../mods/browser-notes/browser-notes/main.js"),
    ),
    (
        "terminal-suggestions/main.js",
        include_str!("../mods/terminal-suggestions/main.js"),
    ),
    (
        "terminal-suggestions/mod.json",
        include_str!("../mods/terminal-suggestions/mod.json"),
    ),
    (
        "terminal-suggestions/terminal-suggestions/main.js",
        include_str!("../mods/terminal-suggestions/terminal-suggestions/main.js"),
    ),
    (
        "terminal-decisions/main.js",
        include_str!("../mods/terminal-decisions/main.js"),
    ),
    (
        "terminal-decisions/mod.json",
        include_str!("../mods/terminal-decisions/mod.json"),
    ),
    (
        "terminal-decisions/terminal-decisions/main.js",
        include_str!("../mods/terminal-decisions/terminal-decisions/main.js"),
    ),
    (
        "agent-control/main.js",
        include_str!("../mods/agent-control/main.js"),
    ),
    (
        "agent-control/mod.json",
        include_str!("../mods/agent-control/mod.json"),
    ),
    (
        "agent-control/agent-control/main.js",
        include_str!("../mods/agent-control/agent-control/main.js"),
    ),
    (
        "launcher/launcher/main.js",
        include_str!("../mods/launcher/launcher/main.js"),
    ),
    ("launcher/main.js", include_str!("../mods/launcher/main.js")),
    (
        "launcher/mod.json",
        include_str!("../mods/launcher/mod.json"),
    ),
    (
        "keybind-help/keybind-help/main.js",
        include_str!("../mods/keybind-help/keybind-help/main.js"),
    ),
    (
        "keybind-help/main.js",
        include_str!("../mods/keybind-help/main.js"),
    ),
    (
        "keybind-help/mod.json",
        include_str!("../mods/keybind-help/mod.json"),
    ),
    ("example/main.js", include_str!("../mods/example/main.js")),
    ("example/mod.json", include_str!("../mods/example/mod.json")),
    (
        "navigator/main.js",
        include_str!("../mods/navigator/main.js"),
    ),
    (
        "navigator/mod.json",
        include_str!("../mods/navigator/mod.json"),
    ),
    (
        "navigator/navigator/main.js",
        include_str!("../mods/navigator/navigator/main.js"),
    ),
    (
        "pane-menu/main.js",
        include_str!("../mods/pane-menu/main.js"),
    ),
    (
        "pane-menu/mod.json",
        include_str!("../mods/pane-menu/mod.json"),
    ),
    (
        "pane-menu/pane-menu/main.js",
        include_str!("../mods/pane-menu/pane-menu/main.js"),
    ),
    (
        "session-split/main.js",
        include_str!("../mods/session-split/main.js"),
    ),
    (
        "session-split/mod.json",
        include_str!("../mods/session-split/mod.json"),
    ),
    (
        "session-split/session-split/main.js",
        include_str!("../mods/session-split/session-split/main.js"),
    ),
    (
        "parity-probe/main.js",
        include_str!("../mods/parity-probe/main.js"),
    ),
    ("perch.d.ts", perch::DECLARATIONS),
    ("perch-editor.d.ts", crate::editor::host::DECLARATIONS),
    (
        "react-runtime/@perch/sdk.js",
        include_str!("../mods/react-runtime/@perch/sdk.js"),
    ),
    (
        "react-runtime/agent-icons.js",
        include_str!("../mods/react-runtime/agent-icons.js"),
    ),
    (
        "react-runtime/host.js",
        include_str!("../mods/react-runtime/host.js"),
    ),
    (
        "react-runtime/react-dom.js",
        include_str!("../mods/react-runtime/react-dom.js"),
    ),
    (
        "react-runtime/react.js",
        include_str!("../mods/react-runtime/react.js"),
    ),
    (
        "react-runtime/react/jsx-runtime.js",
        include_str!("../mods/react-runtime/react/jsx-runtime.js"),
    ),
    (
        "react-runtime/runtime.mjs",
        include_str!("../mods/react-runtime/runtime.mjs"),
    ),
    (
        "react-runtime/screen.js",
        include_str!("../mods/react-runtime/screen.js"),
    ),
    ("settings/main.js", include_str!("../mods/settings/main.js")),
    (
        "settings/mod.json",
        include_str!("../mods/settings/mod.json"),
    ),
    (
        "settings/settings-agents/main.js",
        include_str!("../mods/settings/settings-agents/main.js"),
    ),
    (
        "settings/settings-bots/main.js",
        include_str!("../mods/settings/settings-bots/main.js"),
    ),
    (
        "settings/settings-bots/sources/github.js",
        include_str!("../mods/settings/settings-bots/sources/github.js"),
    ),
    (
        "settings/settings-bots/sources/linear.js",
        include_str!("../mods/settings/settings-bots/sources/linear.js"),
    ),
    (
        "settings/settings-bots/sources/schedules.js",
        include_str!("../mods/settings/settings-bots/sources/schedules.js"),
    ),
    (
        "settings/settings-bots/sources/slack.js",
        include_str!("../mods/settings/settings-bots/sources/slack.js"),
    ),
    (
        "settings/settings-bots/sources/telegram.js",
        include_str!("../mods/settings/settings-bots/sources/telegram.js"),
    ),
    (
        "settings/settings-appearance/main.js",
        include_str!("../mods/settings/settings-appearance/main.js"),
    ),
    (
        "settings/settings-devices/draft.js",
        include_str!("../mods/settings/settings-devices/draft.js"),
    ),
    (
        "settings/settings-devices/main.js",
        include_str!("../mods/settings/settings-devices/main.js"),
    ),
    (
        "settings/settings-devices/phone-access.js",
        include_str!("../mods/settings/settings-devices/phone-access.js"),
    ),
    (
        "settings/settings-general/draft.js",
        include_str!("../mods/settings/settings-general/draft.js"),
    ),
    (
        "settings/settings-general/main.js",
        include_str!("../mods/settings/settings-general/main.js"),
    ),
    (
        "settings/settings-hosts/host-fields.js",
        include_str!("../mods/settings/settings-hosts/host-fields.js"),
    ),
    (
        "settings/settings-hosts/machine-check.js",
        include_str!("../mods/settings/settings-hosts/machine-check.js"),
    ),
    (
        "settings/settings-hosts/main.js",
        include_str!("../mods/settings/settings-hosts/main.js"),
    ),
    (
        "settings/settings-keyboard/main.js",
        include_str!("../mods/settings/settings-keyboard/main.js"),
    ),
    (
        "settings/settings-notifications/main.js",
        include_str!("../mods/settings/settings-notifications/main.js"),
    ),
    (
        "settings/settings-sub-sessions/draft.js",
        include_str!("../mods/settings/settings-sub-sessions/draft.js"),
    ),
    (
        "settings/settings-sub-sessions/main.js",
        include_str!("../mods/settings/settings-sub-sessions/main.js"),
    ),
    (
        "settings/settings-terminal/draft.js",
        include_str!("../mods/settings/settings-terminal/draft.js"),
    ),
    (
        "settings/settings-terminal/main.js",
        include_str!("../mods/settings/settings-terminal/main.js"),
    ),
    (
        "react-runtime/settings-props.js",
        include_str!("../mods/react-runtime/settings-props.js"),
    ),
    ("sidebar/main.js", include_str!("../mods/sidebar/main.js")),
    ("sidebar/mod.json", include_str!("../mods/sidebar/mod.json")),
    (
        "sidebar/sidebar/content.js",
        include_str!("../mods/sidebar/sidebar/content.js"),
    ),
    (
        "sidebar/sidebar/folders.js",
        include_str!("../mods/sidebar/sidebar/folders.js"),
    ),
    (
        "sidebar/sidebar/hosts.js",
        include_str!("../mods/sidebar/sidebar/hosts.js"),
    ),
    (
        "sidebar/sidebar/icons.js",
        include_str!("../mods/sidebar/sidebar/icons.js"),
    ),
    (
        "sidebar/sidebar/main.js",
        include_str!("../mods/sidebar/sidebar/main.js"),
    ),
    (
        "sidebar/sidebar/overview.js",
        include_str!("../mods/sidebar/sidebar/overview.js"),
    ),
    (
        "sidebar/sidebar/parts.js",
        include_str!("../mods/sidebar/sidebar/parts.js"),
    ),
    (
        "pane-header/main.js",
        include_str!("../mods/pane-header/main.js"),
    ),
    (
        "pane-header/mod.json",
        include_str!("../mods/pane-header/mod.json"),
    ),
    (
        "pane-header/pane-header/main.js",
        include_str!("../mods/pane-header/pane-header/main.js"),
    ),
    ("status/main.js", include_str!("../mods/status/main.js")),
    ("status/mod.json", include_str!("../mods/status/mod.json")),
    (
        "status/status/main.js",
        include_str!("../mods/status/status/main.js"),
    ),
    (
        "status/status/usage.js",
        include_str!("../mods/status/status/usage.js"),
    ),
    ("files/main.js", include_str!("../mods/files/main.js")),
    ("files/mod.json", include_str!("../mods/files/mod.json")),
    (
        "files/files/explorerNav.js",
        include_str!("../mods/files/files/explorerNav.js"),
    ),
    (
        "files/files/files.js",
        include_str!("../mods/files/files/files.js"),
    ),
    (
        "files/files/main.js",
        include_str!("../mods/files/files/main.js"),
    ),
    ("tabs/main.js", include_str!("../mods/tabs/main.js")),
    ("tabs/mod.json", include_str!("../mods/tabs/mod.json")),
    (
        "tabs/tabs/icons.js",
        include_str!("../mods/tabs/tabs/icons.js"),
    ),
    (
        "tabs/tabs/main.js",
        include_str!("../mods/tabs/tabs/main.js"),
    ),
    ("tab-drag/main.js", include_str!("../mods/tab-drag/main.js")),
    (
        "tab-drag/mod.json",
        include_str!("../mods/tab-drag/mod.json"),
    ),
    (
        "tab-drag/tab-drag/main.js",
        include_str!("../mods/tab-drag/tab-drag/main.js"),
    ),
    ("tab-menu/main.js", include_str!("../mods/tab-menu/main.js")),
    (
        "tab-menu/mod.json",
        include_str!("../mods/tab-menu/mod.json"),
    ),
    (
        "tab-menu/tab-menu/main.js",
        include_str!("../mods/tab-menu/tab-menu/main.js"),
    ),
    ("toast/main.js", include_str!("../mods/toast/main.js")),
    ("toast/mod.json", include_str!("../mods/toast/mod.json")),
    (
        "toast/toast/main.js",
        include_str!("../mods/toast/toast/main.js"),
    ),
];

/// Stock files that are not text, written out beside a stock mod's scripts as [`STOCK`]'s are: the
/// start page's logo is the app's own (`packages/web/src/assets/perch-logo-texture-medium.webp`)
/// made 320 pixels square: it is drawn 80 points wide, and the 1600-pixel original held 10 MB of
/// decoded pixels for that.
pub const STOCK_BYTES: &[(&str, &[u8])] = &[(
    "start/perch-logo.webp",
    include_bytes!("../assets/perch-logo-320.webp"),
)];

/// Where user mods live: `native-mods/` in the folder that holds the core's database
/// (`PERCH_DB`'s folder, else `~/.perch`), the folder whose `mods/` the core serves to the web.
pub fn user_dir() -> PathBuf {
    let env = |key: &str| std::env::var_os(key).filter(|v| !v.is_empty());
    let root = match env("PERCH_DB").map(PathBuf::from) {
        Some(db) => db.parent().map(Path::to_path_buf).unwrap_or_default(),
        None => env("HOME")
            .map(PathBuf::from)
            .unwrap_or_default()
            .join(".perch"),
    };
    root.join("native-mods")
}

/// Starts the engine. Call once per app, before any [`ModHost`].
pub fn init(cx: &mut App) {
    gpui_shell::init(cx);
    react_host::init(cx);
}

/// Tab and Shift-Tab belong to the screen that has the keyboard. The shell root binds them to GPUI's own focus
/// cycling, which runs before a screen's key handler and would take them; a stock screen moves its own focus
/// (`renderer.mjs`, `handle.key`), as the page does. The shell installs its bindings when its first root is made,
/// so this is bound after one exists, once (the later binding wins).
fn tabs_are_the_screens(cx: &mut App) {
    struct Unbound;
    impl gpui::Global for Unbound {}
    if cx.has_global::<Unbound>() {
        return;
    }
    cx.set_global(Unbound);
    cx.bind_keys([
        gpui::KeyBinding::new("tab", gpui::NoAction, Some("ShellRoot")),
        gpui::KeyBinding::new("shift-tab", gpui::NoAction, Some("ShellRoot")),
    ]);
}

/// The window's mods and the `perch` module they import, kept for whoever places a mod view
/// (`cx.global::<WindowMods>().host.view(id, window, cx)`).
pub struct WindowMods {
    pub host: ModHost,
    pub perch: perch::Perch,
    /// The editors mods place (`perch-editor`), by document key.
    pub editors: crate::editor::Editors,
    /// The engine kinds screens place by key (`perch-engine`), `editor` among them.
    pub engines: engines::Engines,
    /// The review diffs screens place (`perch-diff`), by key.
    pub diffs: crate::diff::host::Diffs,
}

impl gpui::Global for WindowMods {}

/// Starts the engine for the app's one window: its mods follow `workspace` and run commands in
/// `window`. A mod host that cannot start leaves the window as it is, said on stderr.
pub fn start(
    workspace: &Entity<crate::workspace::Workspace>,
    window: gpui::AnyWindowHandle,
    cx: &mut App,
) {
    start_host(ModHost::watched(user_dir()), workspace, window, cx);
}

/// [`start`] with the mods of `dir` (a test's scratch folder), looked at every [`POLL`]: a test's
/// executor takes no wakes from the file system's thread.
pub fn start_in(
    dir: PathBuf,
    workspace: &Entity<crate::workspace::Workspace>,
    window: gpui::AnyWindowHandle,
    cx: &mut App,
) {
    start_host(ModHost::new(dir), workspace, window, cx);
}

/// [`start`] with the mods of `dir`, watched as the app's are: a mod looks at its files only when the file system
/// says they changed, which a test's executor never hears, so nothing it does depends on a poll.
pub fn start_watched_in(
    dir: PathBuf,
    workspace: &Entity<crate::workspace::Workspace>,
    window: gpui::AnyWindowHandle,
    cx: &mut App,
) {
    start_host(ModHost::watched(dir), workspace, window, cx);
}

fn start_host(
    host: Result<ModHost>,
    workspace: &Entity<crate::workspace::Workspace>,
    window: gpui::AnyWindowHandle,
    cx: &mut App,
) {
    init(cx);
    let host = match host {
        Ok(host) => host,
        Err(error) => {
            eprintln!("perch-native: mods are off: {error:#}");
            return;
        }
    };
    let perch = perch::Perch::new();
    perch.keep_sidebar_in(host.user_dir().join(".sidebar.json"));
    perch.register(&host);
    perch.attach(workspace, window, cx);
    crate::git::install(workspace, cx);
    let editors = crate::editor::Editors::default();
    editors.register(&host);
    let engines = host.engines().clone();
    engines.register("editor", editors.clone());
    let diffs = crate::diff::host::Diffs::default();
    diffs.set_fetch(perch.fetch_source());
    diffs.register(&host);
    engines.register("diff", diffs.clone());
    engines.register("browser", crate::browser::slot::Engine);
    cx.set_global(WindowMods {
        host,
        perch,
        editors,
        engines,
        diffs,
    });
    // The script heap is collected here, between frames, before QuickJS would mid-render: a moment
    // after script has run (the start-up script's first), at most every POLL. While no script runs
    // this sleeps: measuring the heap walks all of it (8 ms on a 50 MB heap), which every 250 ms was
    // an idle window's whole CPU. The watch is armed in the update that collects, so no script runs
    // between the two unseen.
    cx.spawn(async move |cx| loop {
        cx.background_executor().timer(POLL).await;
        let ran = cx.update(|cx| {
            cx.try_global::<WindowMods>().map(|mods| {
                mods.host.collect_between_frames();
                mods.host.next_script_call()
            })
        });
        let Some(ran) = ran else { break };
        if !ran.await {
            break;
        }
    })
    .detach();
    // `PERCH_JS_HEAP_LOG=<seconds>`: the mods' script heap on stderr that often, as it stands (no
    // collection forced), so a growing app tells its QuickJS heap from the rest of its memory.
    let every = std::env::var("PERCH_JS_HEAP_LOG")
        .ok()
        .and_then(|s| s.parse::<u64>().ok());
    if let Some(every) = every.filter(|s| *s > 0) {
        cx.spawn(async move |cx| loop {
            cx.background_executor()
                .timer(Duration::from_secs(every))
                .await;
            let heap = cx.update(|cx| cx.try_global::<WindowMods>().map(|m| m.host.js_heap(false)));
            let Some((bytes, objects)) = heap else {
                break;
            };
            eprintln!(
                "perch-native: js heap {:.2} MB, {objects} objects",
                bytes as f64 / 1048576.
            );
        })
        .detach();
    }
}

/// A mod found on disk.
#[derive(Clone, Debug, PartialEq)]
pub struct ModInfo {
    pub id: String,
    pub dir: PathBuf,
    /// A user folder, not a stock mod.
    pub user: bool,
    /// `mod.json`, or `Null` when there is none or it is not JSON.
    pub manifest: Value,
}

type ModuleFactory = Rc<dyn Fn(&str) -> HostModule>;

struct Inner {
    user_dir: PathBuf,
    changes: Arc<Changes>,
    /// `None` for a test's host, or when the system would not watch the folder (said on
    /// stderr): views then look every [`POLL`].
    watcher: RefCell<Option<notify::RecommendedWatcher>>,
    /// Folders outside `user_dir` watched for a linked mod folder (the watcher does not follow links).
    watched: RefCell<HashSet<PathBuf>>,
    runtime: Rc<ShellRuntime>,
    modules: RefCell<Vec<ModuleFactory>>,
    views: RefCell<Vec<WeakEntity<ModView>>>,
    engines: engines::Engines,
}

/// The mods of one window: where they are, the JavaScript runtime they share and the host
/// modules they may import. Cheap to clone.
#[derive(Clone)]
pub struct ModHost(Rc<Inner>);

impl ModHost {
    /// Writes the stock mods out under `user_dir/.stock/` and starts a runtime for them.
    /// Its views look at their files every [`POLL`]; the app's host is [`Self::watched`].
    pub fn new(user_dir: PathBuf) -> Result<Self> {
        Self::with_watcher(user_dir, false)
    }

    /// A host whose views look at their files only when the file system says they changed. The
    /// file system's thread wakes them, so this is the app's host, not a test executor's.
    pub fn watched(user_dir: PathBuf) -> Result<Self> {
        Self::with_watcher(user_dir, true)
    }

    fn with_watcher(user_dir: PathBuf, watched: bool) -> Result<Self> {
        write_stock(&user_dir.join(".stock"), STOCK)?;
        let runtime = ShellRuntime::new_isolated().context("could not start the mod runtime")?;
        let changes = Arc::new(Changes::default());
        let watcher = watched
            .then(|| watch(&user_dir, &changes))
            .and_then(|watcher| {
                watcher
                    .map_err(|error| {
                        eprintln!("perch-native: mod files are not watched: {error:#}")
                    })
                    .ok()
            });
        let host = Self(Rc::new(Inner {
            user_dir,
            changes,
            watcher: RefCell::new(watcher),
            watched: RefCell::default(),
            runtime,
            modules: RefCell::default(),
            views: RefCell::default(),
            engines: engines::Engines::default(),
        }));
        react_host::register(&host);
        host.0.engines.lend(&host);
        Ok(host)
    }

    /// The engine kinds this host's screens place by key (`perch-engine`).
    pub fn engines(&self) -> &engines::Engines {
        &self.0.engines
    }

    pub fn user_dir(&self) -> &Path {
        &self.0.user_dir
    }

    /// How many times the mods' files changed (as the watcher saw it), to compare with an earlier
    /// count.
    pub fn files_generation(&self) -> u64 {
        self.0.changes.generation.load(Ordering::SeqCst)
    }

    /// Whether the file system tells this host's views about changes ([`Self::watched`]).
    pub fn is_watched(&self) -> bool {
        self.0.watcher.borrow().is_some()
    }

    /// How many times this host's views looked at their mods' files, for tests that bound it.
    pub fn file_checks(&self) -> u64 {
        self.0.changes.checks.load(Ordering::SeqCst)
    }

    /// Watches a mod folder found through a link out of the mods folder, which the folder's
    /// watcher does not follow.
    fn watch_linked(&self, dir: &Path) {
        let Ok(real) = dir.canonicalize() else { return };
        let root = self
            .0
            .user_dir
            .canonicalize()
            .unwrap_or_else(|_| self.0.user_dir.clone());
        if real.starts_with(&root) || !self.0.watched.borrow_mut().insert(real.clone()) {
            return;
        }
        if let Some(watcher) = self.0.watcher.borrow_mut().as_mut() {
            if let Err(error) =
                notify::Watcher::watch(watcher, &real, notify::RecursiveMode::Recursive)
            {
                eprintln!("perch-native: {} is not watched: {error}", real.display());
            }
        }
    }

    /// What the mods' runtime has spent so far (script renders, materializations), for tests
    /// that bound what an interaction costs.
    pub fn metrics(&self) -> gpui_shell::metrics::RuntimeMetrics {
        self.0.runtime.read_metrics()
    }

    /// The mods' script heap: bytes in use and objects, after a full collection with `collect` (from
    /// which the collection between frames then measures its trigger).
    pub fn js_heap(&self, collect: bool) -> (i64, i64) {
        self.0.runtime.js_heap(collect)
    }

    /// Runs `source` as one entry into the mods' script from outside (`ShellRuntime::eval`), for tests.
    pub fn eval(&self, source: &str) -> anyhow::Result<()> {
        self.0.runtime.eval(source)
    }

    /// Resolves `true` once script has run, `false` if the runtime went first or a later call took
    /// over the wait (`next_script_call`): private, as the collection between frames is its one waiter.
    fn next_script_call(&self) -> impl std::future::Future<Output = bool> + use<> {
        self.0.runtime.next_script_call()
    }

    /// Collects the script heap if it has grown, when no script runs (`collect_between_frames`).
    pub fn collect_between_frames(&self) {
        self.0.runtime.collect_between_frames()
    }

    /// The script heap's bytes by the allocator's count and by QuickJS's walk, which agree.
    pub fn js_heap_counters(&self) -> (usize, usize) {
        self.0.runtime.js_heap_counters()
    }

    /// How many times the collection between frames ran, how many of those collected, and the wall time
    /// of the runs that did not (the check), for tests that bound what it costs a press.
    pub fn collect_cost(&self) -> (u64, u64, std::time::Duration) {
        self.0.runtime.collect_cost()
    }

    /// Adds a host module mods may import, built for each mod (by id) as it loads. Modules
    /// registered later reach mods loaded later; a reload keeps the modules it was loaded with.
    pub fn register_module(&self, factory: impl Fn(&str) -> HostModule + 'static) {
        self.0.modules.borrow_mut().push(Rc::new(factory));
    }

    /// Every mod there is, by id: a user folder over a stock one.
    pub fn list(&self) -> Vec<ModInfo> {
        let mut ids: Vec<String> = [self.stock_dir(), self.0.user_dir.clone()]
            .iter()
            .filter_map(|dir| std::fs::read_dir(dir).ok())
            .flatten()
            .flatten()
            .filter_map(|entry| entry.file_name().into_string().ok())
            .filter(|id| valid_id(id))
            .collect();
        ids.sort();
        ids.dedup();
        ids.iter().filter_map(|id| self.find(id)).collect()
    }

    /// The mod `id`: the user's folder when it has a `main.js`, else the stock one.
    pub fn find(&self, id: &str) -> Option<ModInfo> {
        find_mod(&self.0.user_dir, id)
    }

    /// The file `name` of mod `id` ([`STOCK_BYTES`]): the user's copy of the mod's when it has one,
    /// else the stock one, so a folder copied before the file shipped still finds it.
    pub fn file(&self, id: &str, name: &str) -> Option<PathBuf> {
        let own = self
            .find(id)
            .map(|m| m.dir.join(name))
            .filter(|p| p.is_file());
        own.or_else(|| {
            Some(self.0.user_dir.join(".stock").join(id).join(name)).filter(|p| p.is_file())
        })
    }

    /// The mod `id` as a view, loaded now and watched from then on. A mod that is missing or
    /// fails to load still gives a view, which shows nothing until a working version appears.
    pub fn view(&self, id: &str, window: &mut Window, cx: &mut App) -> Entity<ModView> {
        self.view_keyed(id, id, window, cx)
    }

    /// The mod `id` as one of several copies, told apart by `key` (`pane-header#s-1`): host modules
    /// are built for `key`, and [`Self::refresh`] names the copy by it.
    pub fn view_keyed(
        &self,
        id: &str,
        key: &str,
        window: &mut Window,
        cx: &mut App,
    ) -> Entity<ModView> {
        let host = self.clone();
        let mut changes = self.is_watched().then(|| self.0.changes.subscribe());
        let key = key.to_string();
        let id = id.to_string();
        let entity = cx.new(|cx| {
            let mut view = ModView {
                host,
                id,
                key,
                shown: None,
                tried: None,
                load_error: None,
                restarted: None,
                stopped: None,
                watching: None,
                _retry: Task::ready(()),
                _poll: Task::ready(()),
            };
            view.check(window, cx);
            view._poll = cx.spawn_in(window, async move |this, cx| loop {
                match changes.as_mut() {
                    Some(changes) => {
                        if changes.next().await.is_none() {
                            break;
                        }
                        cx.background_executor().timer(SETTLE).await;
                        while changes.try_recv().is_ok() {}
                    }
                    None => cx.background_executor().timer(POLL).await,
                }
                if this
                    .update_in(cx, |view, window, cx| view.check(window, cx))
                    .is_err()
                {
                    break;
                }
            });
            view
        });
        tabs_are_the_screens(cx);
        self.0.views.borrow_mut().push(entity.downgrade());
        entity
    }

    /// Re-renders the shown mods whose id is in `ids` (every one for `None`), from the host data
    /// as it is now.
    pub fn refresh(&self, ids: Option<&HashSet<String>>, cx: &mut App) {
        let views: Vec<Entity<ModView>> = {
            let mut views = self.0.views.borrow_mut();
            views.retain(|view| view.upgrade().is_some());
            views.iter().filter_map(WeakEntity::upgrade).collect()
        };
        for view in views {
            let view = view.read(cx);
            if ids.is_some_and(|ids| !ids.contains(&view.key)) {
                continue;
            }
            let Some(root) = view.shown.as_ref().map(|shown| shown.root.clone()) else {
                continue;
            };
            let id = view.id.clone();
            if let Err(error) = self.0.runtime.refresh(&root, cx) {
                eprintln!("perch-native: mod {id} could not refresh: {error:#}");
            }
        }
    }

    fn stock_dir(&self) -> PathBuf {
        self.0.user_dir.join(".stock")
    }

    /// The policy the next load of mod `id` from `dir` runs under: what it may touch and the
    /// modules it imports. No more than a web mod gets: it reads its own folder, writes only its
    /// data folder, and may put text on the clipboard but not read it. No process, no network.
    fn policy_for(&self, id: &str, key: &str, dir: &Path) -> Result<Policy> {
        let data = self.0.user_dir.join(".data").join(id);
        // Its own folder, the stock copy of it (a picture a person's copy did not bring along)
        // and its data: what it reads by path, `fs` and an `<img>` alike.
        let stock = self.0.user_dir.join(".stock").join(id);
        let capabilities = Capabilities::new()
            .read_roots([dir.to_path_buf(), stock, data.clone()])
            .write_roots([data.clone()])
            .storage(true)
            .clipboard_read(false)
            .clipboard_write(true);
        let mut policy = Policy::new()
            .with_application(id)
            .with_capabilities(capabilities)
            .with_storage_path(data.join("store.json"));
        for factory in self.0.modules.borrow().iter() {
            policy = policy
                .with_host_module(factory(key))
                .map_err(|error| anyhow!("host module for {id}: {error}"))?;
        }
        Ok(policy)
    }
}

/// What a [`ModView`] has on screen.
struct Shown {
    dir: PathBuf,
    root: Entity<ShellRoot>,
}

/// One mod, drawn where the workspace places it, reloaded when its files change.
pub struct ModView {
    host: ModHost,
    id: String,
    /// The copy: the id, or `id#instance`.
    key: String,
    shown: Option<Shown>,
    /// The source and file stamp last acted on, so a broken version is tried once per change.
    tried: Option<(PathBuf, Stamp)>,
    load_error: Option<String>,
    /// When the copy last started afresh after a call into it was stopped half-way.
    restarted: Option<Instant>,
    /// Why that call was stopped: still reported (`error`) by the fresh copy, until the mod's files change.
    stopped: Option<String>,
    /// The script view whose stops this copy follows ([`Self::watch_stops`]), and the subscription doing it.
    watching: Option<(gpui::EntityId, gpui::Subscription)>,
    /// A look again once a copy stopped too soon after its last fresh start may start afresh.
    _retry: Task<()>,
    _poll: Task<()>,
}

/// How often a copy stopped half-way may start afresh.
const RESTART_EVERY: Duration = Duration::from_secs(5);

impl ModView {
    pub fn id(&self) -> &str {
        &self.id
    }

    /// Which copy of the mod this is: its id, or `id#instance`.
    pub fn key(&self) -> &str {
        &self.key
    }

    /// The folder the version on screen came from.
    pub fn source(&self) -> Option<&Path> {
        self.shown.as_ref().map(|shown| shown.dir.as_path())
    }

    /// Why the newest version could not be loaded, while an older one (or nothing) is shown.
    pub fn load_error(&self) -> Option<&str> {
        self.load_error.as_deref()
    }

    /// Why the shown version's last `render()` threw, while its last good render is drawn.
    pub fn render_error(&self, cx: &App) -> Option<String> {
        let view = self.script_view(cx)?;
        let error = view.read(cx).build_error().map(str::to_string);
        error
    }

    /// The load error, else the render error, else why a call was stopped before the copy started afresh.
    pub fn error(&self, cx: &App) -> Option<String> {
        self.load_error
            .clone()
            .or_else(|| self.render_error(cx))
            .or_else(|| self.stopped.clone())
    }

    /// The shell's view of the mod, for tests and tools that read its description.
    pub fn script_view(&self, cx: &App) -> Option<Entity<ScriptView>> {
        let root = &self.shown.as_ref()?.root;
        let content: AnyView = root.read(cx).content().clone();
        content.downcast::<ScriptView>().ok()
    }

    /// Whether a call into the copy (an event, a timer, a task) was stopped past its time budget, so it is to start
    /// afresh. What the call was doing is half done: a React commit cut short leaves the screen's tree stuck (the
    /// Files drawer stayed blank), and a cut cannot be caught in the script. A copy starts afresh at most once per
    /// [`RESTART_EVERY`]; one stopped again sooner keeps its notice until then.
    fn stopped_half_way(&mut self, cx: &App) -> bool {
        let stopped = self
            .script_view(cx)
            .is_some_and(|view| view.read(cx).was_stopped());
        if !stopped
            || self
                .restarted
                .is_some_and(|at| cx.background_executor().now() < at + RESTART_EVERY)
        {
            return false;
        }
        eprintln!(
            "perch-native: mod {} was stopped half-way and starts afresh",
            self.key
        );
        self.stopped = self.render_error(cx);
        // The executor's clock, which the retry's timer runs on (a test's clock is not the wall's).
        self.restarted = Some(cx.background_executor().now());
        true
    }

    /// Follows the shown script view: a call into it stopped past its time budget makes the copy look again at once
    /// ([`Self::check`] starts it afresh), not at the next change of its files, which in the app (a watched host)
    /// may never come. One stopped again within [`RESTART_EVERY`] looks again when that has passed.
    fn watch_stops(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let Some(view) = self.script_view(cx) else {
            self.watching = None;
            return;
        };
        if self
            .watching
            .as_ref()
            .is_some_and(|(id, _)| *id == view.entity_id())
        {
            return;
        }
        let subscription = cx.observe_in(&view, window, |this, view, window, cx| {
            if !view.read(cx).was_stopped() {
                return;
            }
            let now = cx.background_executor().now();
            let wait = this
                .restarted
                .map(|at| (at + RESTART_EVERY).saturating_duration_since(now))
                .unwrap_or_default();
            if wait.is_zero() {
                this.check(window, cx);
                return;
            }
            this._retry = cx.spawn_in(window, async move |this, cx| {
                cx.background_executor().timer(wait).await;
                let _ = this.update_in(cx, |this, window, cx| this.check(window, cx));
            });
        });
        self.watching = Some((view.entity_id(), subscription));
    }

    /// Looks at the mod's files and loads, reloads or switches source when they changed.
    fn check(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let Some(info) = self.host.find(&self.id) else {
            if self.shown.is_none() {
                self.load_error = Some(format!("no mod named {}", self.id));
            }
            return;
        };
        self.host.0.changes.checks.fetch_add(1, Ordering::SeqCst);
        self.host.watch_linked(&info.dir);
        let stamp = stamp(&info.dir);
        let current = Some((info.dir.clone(), stamp));
        let restart = self.stopped_half_way(cx);
        if self.tried == current && !restart {
            self.watch_stops(window, cx);
            return;
        }
        if self.tried != current {
            self.stopped = None;
        }
        self.tried = current;
        let outcome = match &self.shown {
            // The engine would clone the manifest's git dependencies while loading, outside any
            // grant Perch gives: a Perch mod is its own files.
            _ if info.dir.join(gpui_shell::plugin::MANIFEST_FILE).is_file() => Err(anyhow!(
                "{} in a mod folder is not allowed: a Perch mod imports only its own files",
                gpui_shell::plugin::MANIFEST_FILE
            )),
            Some(shown) if shown.dir == info.dir && !restart => {
                let root = shown.root.clone();
                self.host.0.runtime.reload_now(&root, window, cx)
            }
            _ => self.load(&info, window, cx),
        };
        self.load_error = outcome.err().map(|error| format!("{error:#}"));
        self.watch_stops(window, cx);
        if let Some(error) = &self.load_error {
            let kept = if self.shown.is_some() {
                "kept its last version"
            } else {
                "did not load"
            };
            eprintln!("perch-native: mod {} {kept}: {error}", self.id);
        }
        cx.notify();
    }

    fn load(&mut self, info: &ModInfo, window: &mut Window, cx: &mut App) -> Result<()> {
        gpui_shell::policy::set_default(self.host.policy_for(&info.id, &self.key, &info.dir)?);
        let root = self.host.0.runtime.try_load(&info.dir, window, cx);
        gpui_shell::policy::set_default(Policy::new());
        let root = root?;
        let replaced = self.shown.replace(Shown {
            dir: info.dir.clone(),
            root,
        });
        // The copy it replaced (a person's folder taking over from the stock one, or giving it
        // back) gets its final call, as one that leaves the window does (`screens::close_copy`).
        if let Some(old) = replaced {
            self.host
                .0
                .runtime
                .close(
                    &old.root,
                    Instant::now() + screens::CLOSE_DEADLINE,
                    window,
                    cx,
                )
                .detach();
        }
        Ok(())
    }
}

impl Render for ModView {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        let view = div().size_full().overflow_hidden();
        match (&self.shown, &self.load_error) {
            (Some(shown), _) => view.child(shown.root.clone()),
            // Never loaded: its place says why, so a broken screen is not an empty gap.
            (None, Some(error)) => view
                .p_3()
                .text_sm()
                .text_color(gpui::rgb(0xe5484d))
                .child(format!("The {} mod did not load: {error}", self.id)),
            (None, None) => view,
        }
    }
}

/// File changes under a host's mods folder: counted, and passed to every view's task.
#[derive(Default)]
struct Changes {
    generation: AtomicU64,
    checks: AtomicU64,
    wakers: Mutex<Vec<UnboundedSender<()>>>,
}

impl Changes {
    fn changed(&self) {
        self.generation.fetch_add(1, Ordering::SeqCst);
        let mut wakers = self.wakers.lock().unwrap_or_else(PoisonError::into_inner);
        wakers.retain(|waker| waker.unbounded_send(()).is_ok());
    }

    fn subscribe(&self) -> UnboundedReceiver<()> {
        let (waker, changes) = futures::channel::mpsc::unbounded();
        self.wakers
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .push(waker);
        changes
    }
}

/// Watches `dir` (the system's file events, off the window's thread). What mods keep in
/// `.data/` (their `localStorage`) is not a change to a mod.
fn watch(dir: &Path, changes: &Arc<Changes>) -> Result<notify::RecommendedWatcher> {
    use notify::Watcher as _;
    let data = [dir.join(".data"), dir.canonicalize()?.join(".data")];
    let changes = changes.clone();
    let mut watcher = notify::recommended_watcher(move |event: notify::Result<notify::Event>| {
        if let Ok(event) = &event {
            let ours = |path: &PathBuf| data.iter().any(|data| path.starts_with(data));
            if event.kind.is_access() || (!event.paths.is_empty() && event.paths.iter().all(ours)) {
                return;
            }
        }
        changes.changed();
    })?;
    watcher.watch(dir, notify::RecursiveMode::Recursive)?;
    Ok(watcher)
}

/// What a folder's files looked like: each counted file's path, size and modified time.
type Stamp = Vec<(PathBuf, u64, Option<SystemTime>)>;

/// The files of a mod folder that matter to it (not hidden ones or the type files the shell
/// writes), up to a bounded depth and count.
fn stamp(dir: &Path) -> Stamp {
    fn walk(root: &Path, dir: &Path, depth: usize, out: &mut Stamp) {
        let Ok(entries) = std::fs::read_dir(dir) else {
            return;
        };
        for entry in entries.flatten() {
            if out.len() >= 1024 {
                return;
            }
            let path = entry.path();
            let Ok(relative) = path.strip_prefix(root) else {
                continue;
            };
            if !gpui_shell::application_file_counts(relative) {
                continue;
            }
            let Ok(meta) = entry.metadata() else { continue };
            if meta.is_dir() {
                if depth < 8 {
                    walk(root, &path, depth + 1, out);
                }
            } else {
                out.push((relative.to_path_buf(), meta.len(), meta.modified().ok()));
            }
        }
    }
    let mut out = Stamp::new();
    walk(dir, dir, 0, &mut out);
    out.sort();
    out
}

/// The mod `id` under `user_dir`: its own folder when that has a `main.js`, else the stock one.
fn find_mod(user_dir: &Path, id: &str) -> Option<ModInfo> {
    if !valid_id(id) {
        return None;
    }
    [
        (user_dir.join(id), true),
        (user_dir.join(".stock").join(id), false),
    ]
    .into_iter()
    .find(|(dir, _)| dir.join("main.js").is_file())
    .map(|(dir, user)| ModInfo {
        id: id.to_string(),
        manifest: std::fs::read_to_string(dir.join("mod.json"))
            .ok()
            .and_then(|text| serde_json::from_str(&text).ok())
            .unwrap_or(Value::Null),
        dir,
        user,
    })
}

/// A folder name a mod may have: letters, digits, `-` and `_`, not hidden.
fn valid_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 64
        && id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

/// Replaces `dir` with the shipped files, so the stock mods on disk are exactly this build's.
/// The folder of shared files a React screen gets ([`REACT_RUNTIME`]).
pub const REACT_RUNTIME: &str = "react-runtime";

/// Every file to write out: `files`, and for each stock mod whose `mod.json` says `"runtime": "react"`, the files of
/// [`REACT_RUNTIME`] again inside that mod's folder. The binary holds the runtime once; each React screen's folder on
/// disk is complete, so a copy of it is a working override of that screen.
fn with_runtimes<'a>(files: &[(&'a str, &'a str)]) -> Vec<(String, &'a str)> {
    let runtime: Vec<(&str, &str)> = files
        .iter()
        .filter_map(|(path, text)| {
            let rest = path.strip_prefix(REACT_RUNTIME)?.strip_prefix('/')?;
            Some((rest, *text))
        })
        .collect();
    let mut out: Vec<(String, &str)> = files.iter().map(|(p, t)| (p.to_string(), *t)).collect();
    for (path, text) in files {
        let Some(id) = path.strip_suffix("/mod.json") else {
            continue;
        };
        let react = serde_json::from_str::<Value>(text)
            .ok()
            .is_some_and(|m| m["runtime"] == "react");
        if react {
            out.extend(runtime.iter().map(|(rest, t)| (format!("{id}/{rest}"), *t)));
        }
    }
    out
}

fn write_stock(dir: &Path, files: &[(&str, &str)]) -> Result<()> {
    match std::fs::remove_dir_all(dir) {
        Ok(()) => {}
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
        Err(error) => return Err(error).context(format!("clearing {}", dir.display())),
    }
    for (path, text) in with_runtimes(files) {
        let (path, text) = (path.as_str(), text);
        let file = dir.join(path);
        if let Some(parent) = file.parent() {
            std::fs::create_dir_all(parent)
                .with_context(|| format!("creating {}", parent.display()))?;
        }
        std::fs::write(&file, text).with_context(|| format!("writing {}", file.display()))?;
    }
    for (path, bytes) in STOCK_BYTES {
        let file = dir.join(path);
        if let Some(parent) = file.parent() {
            std::fs::create_dir_all(parent)
                .with_context(|| format!("creating {}", parent.display()))?;
        }
        std::fs::write(&file, bytes).with_context(|| format!("writing {}", file.display()))?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scratch(name: &str) -> PathBuf {
        let dir =
            std::env::temp_dir().join(format!("perch-native-mods-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn every_stock_file_is_shipped() {
        let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("mods");
        let mut on_disk: Vec<String> = stamp(&root)
            .into_iter()
            .map(|(path, _, _)| path.to_string_lossy().replace('\\', "/"))
            .collect();
        on_disk.sort();
        let mut listed: Vec<String> = STOCK.iter().map(|(path, _)| path.to_string()).collect();
        listed.sort();
        assert_eq!(on_disk, listed, "list each file under mods/ in STOCK");
    }

    #[test]
    fn a_stock_picture_is_written_out_as_its_bytes() {
        let dir = scratch("bytes");
        write_stock(&dir.join(".stock"), STOCK).unwrap();
        for (path, bytes) in STOCK_BYTES {
            assert_eq!(
                std::fs::read(dir.join(".stock").join(path)).unwrap(),
                *bytes
            );
        }
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_user_folder_overrides_a_stock_mod_and_stock_is_rewritten() {
        let dir = scratch("override");
        write_stock(&dir.join(".stock"), STOCK).unwrap();
        // A stale stock file from an older build goes.
        std::fs::write(dir.join(".stock/example/old.js"), "").unwrap();
        write_stock(&dir.join(".stock"), STOCK).unwrap();
        assert!(!dir.join(".stock/example/old.js").exists());

        let stock = find_mod(&dir, "example").unwrap();
        assert!(!stock.user);
        assert_eq!(stock.dir, dir.join(".stock/example"));
        assert!(stock.manifest.is_object(), "mod.json is read");
        std::fs::create_dir_all(dir.join("example")).unwrap();
        std::fs::write(dir.join("example/main.js"), "").unwrap();
        let mine = find_mod(&dir, "example").unwrap();
        assert!(mine.user);
        assert_eq!(
            (mine.dir, mine.manifest),
            (dir.join("example"), Value::Null)
        );
        assert!(find_mod(&dir, "missing").is_none());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_react_screen_is_written_out_with_the_shared_runtime() {
        let dir = scratch("react");
        write_stock(&dir.join(".stock"), STOCK).unwrap();
        let sidebar = find_mod(&dir, "sidebar").unwrap();
        for file in [
            "main.js",
            "screen.js",
            "host.js",
            "runtime.mjs",
            "react.js",
            "@perch/sdk.js",
        ] {
            assert!(sidebar.dir.join(file).is_file(), "{file}");
        }
        assert!(
            !dir.join(".stock/example/runtime.mjs").exists(),
            "only React screens"
        );
        assert!(
            find_mod(&dir, REACT_RUNTIME).is_none(),
            "the runtime is not a mod"
        );
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn ids_are_plain_folder_names() {
        assert!(valid_id("sidebar-2_b"));
        for bad in ["", ".stock", "a/b", "..", "a b"] {
            assert!(!valid_id(bad), "{bad}");
        }
    }

    #[test]
    fn the_stamp_moves_on_an_edit_and_ignores_shell_files() {
        let dir = scratch("stamp");
        std::fs::write(dir.join("main.js"), "a").unwrap();
        let before = stamp(&dir);
        std::fs::write(dir.join("jsconfig.json"), "{}").unwrap();
        std::fs::write(dir.join("gpui-kit.d.ts"), "").unwrap();
        std::fs::write(dir.join(".hidden"), "").unwrap();
        assert_eq!(stamp(&dir), before);
        std::fs::write(dir.join("main.js"), "ab").unwrap();
        assert_ne!(stamp(&dir), before);
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// The notices name every vendored file Perch changed (marked `PERCH:`) and the React
    /// packages the runtime bundles.
    #[test]
    fn notices_name_every_perch_change_and_the_bundled_react() {
        let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
        let notices = std::fs::read_to_string(root.join("THIRD_PARTY_NOTICES.md")).unwrap();
        let mut dirs = vec![root.join("vendor")];
        let mut changed = Vec::new();
        while let Some(dir) = dirs.pop() {
            for entry in std::fs::read_dir(&dir).unwrap() {
                let path = entry.unwrap().path();
                if path.is_dir() {
                    dirs.push(path);
                } else if std::fs::read(&path)
                    .is_ok_and(|bytes| bytes.windows(6).any(|w| w == b"PERCH:"))
                {
                    let relative = path.strip_prefix(&root).unwrap().to_string_lossy();
                    changed.push(relative.replace('\\', "/"));
                }
            }
        }
        assert!(changed.len() >= 10, "found {changed:?}");
        let missing: Vec<&String> = changed
            .iter()
            .filter(|p| !notices.contains(&format!("`{p}`")))
            .collect();
        assert!(
            missing.is_empty(),
            "not in THIRD_PARTY_NOTICES.md: {missing:?}"
        );
        let runtime = include_str!("../mods/react-runtime/runtime.mjs");
        for (package, file) in [
            ("React", "react.production.js"),
            ("`react/jsx-runtime`", "react-jsx-runtime.production.js"),
            ("`react-reconciler`", "react-reconciler.production.js"),
            ("`scheduler`", "scheduler.production.js"),
        ] {
            assert!(runtime.contains(file), "the runtime bundles {file}");
            assert!(notices.contains(package), "the notices name {package}");
        }
    }
}
