//! perch-desktop — Tauri v2 desktop shell for perch.
//!
//! Boots the `perch-core` axum server in-process on a free localhost port,
//! waits for it to be ready, then opens a native Tauri window pointed at
//! `http://127.0.0.1:<port>/`.  All logic lives in perch-core; Tauri only
//! supplies the native window chrome.

mod browser;
mod everyday;
#[cfg(target_os = "macos")]
mod glass;
#[cfg(target_os = "macos")]
mod menu;
mod notify;
mod open_url;
mod permissions;
#[cfg(target_os = "macos")]
mod shortcuts;

use perch_core::boot::{
    adopt_login_shell_path, augment_path_with_local_bin, boot, resolve_web_dist_dir,
    scrub_nested_agent_env,
};
use perch_core::server::CliArgs;

/// Opens a terminal link in the OS default browser. The UI passes whatever the terminal
/// printed, so only http(s) goes through (and `open` never sees a leading `-`).
#[tauri::command]
fn open_external(url: String) -> Result<(), String> {
    if !(url.starts_with("http://") || url.starts_with("https://")) {
        return Err("only http(s) links can be opened".into());
    }
    let opener = if cfg!(target_os = "macos") {
        "open"
    } else {
        "xdg-open"
    };
    std::process::Command::new(opener)
        .arg(&url)
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

/// A layout's `trafficLights: [x, y]`: where macOS draws the window buttons (none puts them back).
#[tauri::command]
fn set_traffic_lights(window: tauri::WebviewWindow, at: Option<(f64, f64)>) {
    #[cfg(target_os = "macos")]
    glass::set_lights_at(
        at.filter(|(x, y)| (0.0..=400.0).contains(x) && (0.0..=200.0).contains(y)),
        &window,
    );
    #[cfg(not(target_os = "macos"))]
    let _ = (window, at);
}

/// The window's web view as the OS renders it (WKWebView's own snapshot: terminal canvases, web
/// fonts and native vibrancy-free pixels as shown), a PNG data URL for `api.screenshot()`.
#[tauri::command]
async fn capture_window(window: tauri::WebviewWindow) -> Result<String, String> {
    #[cfg(target_os = "macos")]
    {
        use base64::Engine;
        let png = glass::snapshot_png(&window).await?;
        Ok(format!(
            "data:image/png;base64,{}",
            base64::engine::general_purpose::STANDARD.encode(png)
        ))
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = window;
        Err("only the macOS app captures the window".into())
    }
}

/// Explicit explorer action, with Finder semantics: the OS association decides what
/// opens (including launching executable documents or application bundles).
/// Only the trusted main webview has this IPC; never accept URLs or relative paths. A link a
/// program printed (terminal, agent chat) never comes here: it opens inside Perch or is shown in
/// Finder (`reveal_in_finder`).
#[tauri::command]
async fn open_in_default_app(path: String) -> Result<(), String> {
    let path = std::path::PathBuf::from(path);
    if !path.is_absolute() || !path.exists() {
        return Err("not an existing absolute path".into());
    }
    let opener = if cfg!(target_os = "macos") {
        "open"
    } else if cfg!(target_os = "linux") {
        "xdg-open"
    } else {
        return Err("opening files is not supported on this platform".into());
    };
    // Some Linux handlers keep xdg-open alive until the app closes. Stop waiting
    // after five seconds, but keep the task alive to drain output and reap it.
    let launch = tokio::spawn(async move {
        let output = tokio::process::Command::new(opener)
            .arg(path)
            .output()
            .await
            .map_err(|e| e.to_string())?;
        if output.status.success() {
            Ok(())
        } else {
            let detail = String::from_utf8_lossy(&output.stderr);
            Err(format!(
                "Could not open in the default app ({}). {}",
                output.status,
                detail.trim()
            ))
        }
    });
    match tokio::time::timeout(std::time::Duration::from_secs(5), launch).await {
        Ok(result) => result.map_err(|e| e.to_string())?,
        Err(_) => Ok(()),
    }
}

/// The file a local file link names, as the core's resolver decodes it for `fs.links`: a
/// terminal's `file:` URL or absolute path, or a document's or chat's link as written, relative to
/// `base` (the document's folder, the chat's workspace) and `~/` to the home folder. The web picks
/// the workspace, the tab's file and Finder's by this, so a click and a reveal name the same file.
/// `None` for a link that names no file of this computer.
#[tauri::command]
fn file_link_path(href: String, base: Option<String>) -> Option<String> {
    let home = std::env::var("HOME").ok();
    let base = base.unwrap_or_else(|| "/".into());
    perch_core::native_ui::file_links::resolve_link(&href, &base, home.as_deref()).map(|r| r.path)
}

/// Shows a file in Finder (macOS) or its folder in the file manager. The UI sends the
/// absolute path of an explorer entry; anything else is refused (and `open` never sees a
/// leading `-`).
#[tauri::command]
fn reveal_in_finder(path: String) -> Result<(), String> {
    let path = std::path::PathBuf::from(path);
    if !path.is_absolute() || std::fs::symlink_metadata(&path).is_err() {
        return Err("not an existing absolute path".into());
    }
    let mut command;
    if cfg!(target_os = "macos") {
        command = std::process::Command::new("open");
        command.arg("-R").arg(&path);
    } else {
        command = std::process::Command::new("xdg-open");
        command.arg(path.parent().unwrap_or(&path));
    }
    command.spawn().map(|_| ()).map_err(|e| e.to_string())
}

/// The loopback port the app serves its UI on (see `main`).
const DESKTOP_PORT: u16 = 47788;

fn main() {
    // `<exe> __perchd …` is the terminal daemon, not the app (see daemon.rs).
    perch_core::daemon::run_if_requested();
    // Initialise tracing before anything else so early errors are visible.
    perch_core::boot::init_logging();

    // PATH/env fixups first — a Dock/Finder launch gives us a bare PATH and
    // nothing may spawn a subprocess before these run.
    // Scrub Claude Code nesting markers so spawned agents/terminals don't
    // inherit them and print transcript-saving warnings.
    scrub_nested_agent_env();
    // Adopt the user's real login-shell PATH (brew tools, auth helpers).
    adopt_login_shell_path();
    // Prepend ~/.local/bin so claude/codex are found in minimal-PATH launches.
    augment_path_with_local_bin();

    // Build CliArgs from env vars only (no CLI argv in a GUI app).
    // CliArgs::parse reads PERCH_PORT / PERCH_DB / PERCH_HOSTS etc. from env;
    // passing an empty slice means no argv overrides, which is correct here.
    let empty: Vec<String> = vec![];
    let mut args = CliArgs::parse(&empty);
    // The web view's saved state (tab order, splits, open files, which window it
    // is) is keyed by its origin, port included, so the port must survive a
    // restart: ask for the same loopback port every launch, and take any free one
    // only when it is busy (a second app, or a test: it then starts clean).
    // Test mode always takes a free port, so it never shares the real app's state.
    args.port = if std::env::var("PERCH_DESKTOP_TEST").as_deref() == Ok("1") {
        0
    } else {
        let wanted = std::env::var("PERCH_DESKTOP_PORT")
            .ok()
            .and_then(|p| p.parse().ok())
            .unwrap_or(DESKTOP_PORT);
        // ponytail: probe-then-bind can race another process taking the port in between; boot then fails and the app exits.
        match std::net::TcpListener::bind(("127.0.0.1", wanted)) {
            Ok(_) => wanted,
            Err(_) => 0,
        }
    };

    let web_dist_dir = resolve_web_dist_dir();

    // Create a dedicated tokio runtime for the core server (Tauri owns the
    // main thread's event loop, so we can't use #[tokio::main] here).
    let runtime = tokio::runtime::Builder::new_multi_thread()
        .enable_all()
        .build()
        .expect("failed to build tokio runtime");

    // Channel: core fires ready_tx with the bound SocketAddr right after bind.
    let (ready_tx, ready_rx) = tokio::sync::oneshot::channel::<std::net::SocketAddr>();

    // This app's webview is the core's only local client, so its credential stays in memory:
    // never a file, never an environment variable (`LocalUi::in_process`). Opt-in for trying the
    // native client beside this app: `PERCH_SHARE_CORE=1` makes the core publish its token in the
    // 0600 `core.json`, as a headless core does, so perch-native attaches to this same core.
    // ponytail: a launch variable, not a setting; it goes away with the Tauri app.
    let local_ui = if std::env::var_os("PERCH_SHARE_CORE").is_some_and(|v| v == "1") {
        perch_core::local_ui::LocalUi::standalone()
    } else {
        perch_core::local_ui::LocalUi::in_process()
    };

    // Spawn the core server on the background runtime.
    let web_dist_dir_clone = web_dist_dir.clone();
    let boot_local_ui = local_ui.clone();
    runtime.spawn(async move {
        if let Err(e) = boot(args, web_dist_dir_clone, Some(ready_tx), boot_local_ui).await {
            tracing::error!("[perch-desktop] core exited with error: {e:#}");
        }
    });

    // Block (on the tokio runtime) until the core signals it is ready, with a
    // 10-second timeout.  If the core fails to start we exit non-zero.
    let bound_addr = match runtime.block_on(async {
        tokio::time::timeout(std::time::Duration::from_secs(10), ready_rx).await
    }) {
        Ok(Ok(addr)) => addr,
        Ok(Err(_)) => {
            eprintln!("[perch-desktop] core channel closed before ready signal");
            std::process::exit(1);
        }
        Err(_) => {
            eprintln!("[perch-desktop] core did not become ready within 10 seconds");
            std::process::exit(1);
        }
    };

    let url_str = format!("http://127.0.0.1:{}/", bound_addr.port());
    // Verification grep target — printed before Tauri::run so it's always visible.
    println!("perch-desktop: core ready at {url_str}");

    // Test mode: PERCH_DESKTOP_TEST=1 → create a hidden, unfocused window so
    // automated verification never steals user focus or flashes a window.
    let test_mode = std::env::var("PERCH_DESKTOP_TEST").as_deref() == Ok("1");

    // The webview signs in with a single-use code, which the core exchanges for an HttpOnly
    // cookie before redirecting to the app; the code is never printed.
    let sign_in_url = format!("{url_str}local-login?code={}", local_ui.issue_login_code());
    let url: tauri::WebviewUrl =
        tauri::WebviewUrl::External(sign_in_url.parse().expect("invalid server URL"));

    let builder = tauri::Builder::default()
        .manage(open_url::Handoff::default())
        // A page that is loading is not listening for `perch://` links yet (`open_url.rs`).
        .on_page_load(|webview, payload| {
            use tauri::Manager;
            if webview.label() == "main"
                && payload.event() == tauri::webview::PageLoadEvent::Started
            {
                webview.state::<open_url::Handoff>().reset();
            }
        });
    // macOS uses real UserNotifications permission/delivery IPC instead of the
    // plugin’s unconditional desktop grant and legacy notification shim.
    #[cfg(not(target_os = "macos"))]
    let builder = builder.plugin(tauri_plugin_notification::init());
    builder
        // Native folder picker for "Add project" on the local host.
        .plugin(tauri_plugin_dialog::init())
        // Close Tab uses the effective Settings > Keyboard binding in every webview.
        .on_menu_event(|app, event| {
            #[cfg(target_os = "macos")]
            menu::on_menu_event(app, &event);
            #[cfg(target_os = "macos")]
            browser::on_menu_event(app, event);
            #[cfg(not(target_os = "macos"))]
            let _ = (app, event);
        })
        .invoke_handler(tauri::generate_handler![
            open_external,
            open_url::open_ready,
            set_traffic_lights,
            capture_window,
            open_in_default_app,
            reveal_in_finder,
            file_link_path,
            notify::notify_session,
            notify::notification_status,
            notify::notification_request_permission,
            notify::notification_open_settings,
            permissions::permissions_status,
            permissions::permissions_allow,
            permissions::permissions_verify,
            permissions::permissions_restart_host,
            browser::browser_show,
            browser::browser_hide,
            browser::browser_focus,
            browser::browser_close,
            browser::browser_go,
            browser::browser_action,
            browser::browser_url,
            browser::browser_info,
            browser::browser_shortcuts,
            everyday::browser_status,
            everyday::browser_find,
            everyday::browser_download,
            everyday::browser_appearance,
            everyday::browser_clear_data,
            everyday::browser_remove_profile
        ])
        .setup(move |app| {
            #[cfg(target_os = "macos")]
            {
                app.set_menu(menu::app_menu(app.handle())?)?;
                if let Err(error) = notify::init(app.handle()) {
                    tracing::warn!("Native notifications unavailable: {error}");
                }
            }

            let mut builder = tauri::WebviewWindowBuilder::new(app, "main", url)
                .title("perch")
                .inner_size(1280.0, 800.0)
                .min_inner_size(800.0, 600.0)
                // Tauri's native file-drop handler swallows every drag over the
                // web view on macOS, so in-page HTML5 drags (tab reorder) never
                // drop. perch doesn't use Tauri's drag-drop events.
                .disable_drag_drop_handler();

            // Orca-style: no separate title bar. The web view's top row (tabs
            // + ›_) runs under the traffic lights; it pads 78px for them and
            // is a drag region. Tao's `traffic_light_position` did not hold here (the lights
            // stayed ~6pt above the row's centre once vibrancy replaced the content view), so
            // `glass::position_traffic_lights` centres them on that 44px row (`App.tsx`) itself.
            // The window is transparent with vibrancy behind a translucent page (glass.rs).
            #[cfg(target_os = "macos")]
            {
                builder = builder
                    .title_bar_style(tauri::TitleBarStyle::Overlay)
                    .hidden_title(true)
                    .transparent(true)
                    .initialization_script(glass::INIT_SCRIPT);
            }

            if test_mode {
                builder = builder.visible(false).focused(false);
            }

            let _window = builder.build()?;
            #[cfg(target_os = "macos")]
            {
                glass::apply(&_window);
                glass::position_traffic_lights(&_window);
                // macOS re-lays the title bar on resize, focus and theme changes.
                let relayout = _window.clone();
                _window.on_window_event(move |event| {
                    use tauri::WindowEvent::{Focused, Resized, ScaleFactorChanged, ThemeChanged};
                    if matches!(
                        event,
                        Resized(_) | Focused(_) | ScaleFactorChanged { .. } | ThemeChanged(_)
                    ) {
                        glass::position_traffic_lights(&relayout);
                    }
                });
            }
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building perch-desktop")
        .run(|_app, _event| {
            // `perch://` links (the native client's "Open in Perch") arrive as Opened events.
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Opened { urls } = _event {
                open_url::open(_app, &urls);
            }
        });

    // Keep the runtime alive until Tauri exits (runtime drop joins all tasks).
    drop(runtime);
}

#[cfg(test)]
mod tests {
    /// The workspace choice and Finder get the file the core's `fs.links` names: one decode.
    #[test]
    fn a_file_link_names_its_file_decoded_once() {
        for (href, path) in [
            ("file:///p/notes%2520v2.md", Some("/p/notes%20v2.md")),
            ("file:///p/a%23b.md#L5", Some("/p/a#b.md")),
            ("file:///p/caf%C3%A9.md", Some("/p/café.md")),
            ("file:///p/x.md:12", Some("/p/x.md")),
            ("file://localhost/p/a%20b", Some("/p/a b")),
            ("file://evil.example/x", None),
            ("file:///p/bad%zz", None),
        ] {
            assert_eq!(
                super::file_link_path(href.into(), None).as_deref(),
                path,
                "{href}"
            );
        }
    }

    /// A document's or chat's link is resolved as written against its folder: the workspace root
    /// and a folder beside it too, `~/` against the home folder and never a folder named `~`.
    #[test]
    fn a_relative_link_resolves_against_its_folder_and_home() {
        let home = std::env::var("HOME").unwrap();
        let home = home.trim_end_matches('/');
        for (href, base, path) in [
            ("../", "/tmp/sample/docs", "/tmp/sample".to_string()),
            (
                "../../handbook/",
                "/tmp/sample/docs",
                "/tmp/handbook".into(),
            ),
            ("a%20b.md#L3", "/tmp/my docs", "/tmp/my docs/a b.md".into()),
            ("notes%3A12", "/tmp/sample", "/tmp/sample/notes:12".into()),
            (
                "~/Documents/notes.md",
                "/tmp/sample",
                format!("{home}/Documents/notes.md"),
            ),
            (
                "./~/Documents/notes.md",
                "/tmp/sample",
                "/tmp/sample/~/Documents/notes.md".into(),
            ),
        ] {
            assert_eq!(
                super::file_link_path(href.into(), Some(base.into())).as_deref(),
                Some(path.as_str()),
                "{href} in {base}"
            );
        }
    }

    #[tokio::test]
    async fn default_app_refuses_relative_paths_urls_and_missing_files_without_launching() {
        for path in [
            "",
            "relative/file.txt",
            "-a",
            "https://example.com/file.pdf",
            "file:///tmp/file.pdf",
            "/dev/null/perch-missing-file",
        ] {
            assert_eq!(
                super::open_in_default_app(path.into()).await,
                Err("not an existing absolute path".into()),
                "{path}"
            );
        }
    }
}
