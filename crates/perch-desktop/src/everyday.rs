//! Everyday browsing for the tab pages: a failed load and its Retry, Find in page, popups and the downloads shelf, with
//! the native client's WebKit glue and shelf (`perch-native/src/browser/webkit.rs` and `shelf.rs`, included by path,
//! macOS only). The page's own zoom is the UI's (`WorkspaceBrowser`), on top of the app's, as is its viewport's size
//! (laid out and scaled there); its viewport's appearance is [`browser_appearance`].
//!
//! A popup (`window.open`, `target=_blank`) is a bounded window of its own, made with the configuration WebKit gives (so
//! it keeps `window.opener`), with no IPC (`capabilities/main.json` grants the main webview only), and may open one
//! more, no deeper. Tauri gives a popup a window, not a webview in this one, so it is not a tab as in the native client.
//! Downloads go to Downloads under a name new there, keep or get the quarantine attribute and are never opened.

#[cfg(target_os = "macos")]
use tauri::webview::DownloadEvent;
use tauri::webview::{NewWindowFeatures, NewWindowResponse, PageLoadEvent};
use tauri::{AppHandle, Manager, Url, WebviewUrl};

#[cfg(target_os = "macos")]
#[allow(dead_code)] // the native client's; this app uses part of it
#[path = "../../perch-native/src/browser/shelf.rs"]
mod shelf;
#[cfg(target_os = "macos")]
#[allow(dead_code)]
#[path = "../../perch-native/src/browser/webkit.rs"]
mod webkit;

/// How deep popups nest: a page's popup may open one more (the native client's `everyday::POPUP_DEPTH`).
const POPUP_DEPTH: u8 = 2;

/// Whether a download may be written to `event`'s destination: directly in Downloads, under a plain name (WebKit has
/// already made it new there).
#[cfg(target_os = "macos")]
fn download_allowed(event: DownloadEvent<'_>) -> bool {
    match event {
        DownloadEvent::Requested { destination, .. } => {
            shelf::downloads().is_some_and(|folder| shelf::download_allowed(destination, &folder))
        }
        _ => true,
    }
}

/// Where a page and its popups may download (macOS: elsewhere the engine keeps its own downloads, with no shelf). Each
/// page's watch, in before its first load (`browser::browser_show`, [`popup`]), shelves and quarantines them.
#[cfg(target_os = "macos")]
pub fn on_download<R: tauri::Runtime>(_: tauri::Webview<R>, event: DownloadEvent<'_>) -> bool {
    download_allowed(event)
}

/// Whether a page may get a popup window now (`webkit::may_make_popup`: making a window brings the app forward).
pub fn popup_allowed() -> bool {
    #[cfg(target_os = "macos")]
    return webkit::may_make_popup();
    #[cfg(not(target_os = "macos"))]
    true
}

/// Each tab page's data store, by label, as last made (`browser_show`).
static STORES: std::sync::Mutex<Option<std::collections::HashMap<String, Option<[u8; 16]>>>> =
    std::sync::Mutex::new(None);

/// The data store of a page on `profile`: a made profile's own where WebKit keeps named stores (macOS 14 and later),
/// else the default one. The desktop has no agents' pages, so no Agent profile.
pub fn store(profile: Option<&str>) -> Option<[u8; 16]> {
    let store = profile
        .filter(|p| *p != perch_core::settings::AGENT_PROFILE)
        .and_then(perch_core::settings::browser_store);
    #[cfg(target_os = "macos")]
    return store.filter(|_| webkit::named_stores());
    #[cfg(not(target_os = "macos"))]
    store.and(None)
}

/// Changes of a page's store and a profile's removal, one at a time, so a page is never made again under its label
/// while a removal waits for that label's old view to go.
pub static STORE_CHANGES: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

/// Whether page `label`'s view is in another store than `store` (it must be made again).
pub fn store_moved(label: &str, store: Option<[u8; 16]>) -> bool {
    let stores = STORES.lock().unwrap_or_else(|e| e.into_inner());
    (stores.as_ref().and_then(|s| s.get(label))).is_some_and(|was| *was != store)
}

/// Page `label` is in `store` from now on.
pub fn note_store(label: &str, store: Option<[u8; 16]>) {
    let mut stores = STORES.lock().unwrap_or_else(|e| e.into_inner());
    stores
        .get_or_insert_default()
        .insert(label.to_string(), store);
}

/// Close page `label` as its tab's close does (its popups too) and wait (up to 2 s) until Tauri no longer knows it or
/// them, so a view of the same label can be made and their store let go.
pub async fn close_and_wait(app: &AppHandle, label: &str) -> Result<(), String> {
    let Some(view) = app.get_webview(label) else {
        return Ok(());
    };
    let popups: Vec<String> = openers(|openers| {
        (openers.iter())
            .filter(|(_, opener)| opener.as_str() == label)
            .map(|(popup, _)| popup.clone())
            .collect()
    });
    crate::browser::close_view(app, &view).await?;
    for _ in 0..40 {
        let gone = |popup: &String| app.get_webview_window(popup).is_none();
        if app.get_webview(label).is_none() && popups.iter().all(gone) {
            return Ok(());
        }
        tokio::time::sleep(std::time::Duration::from_millis(50)).await;
    }
    Err("the page's old profile did not close in time".into())
}

/// Clear every cookie and all site data of tab page `id`'s profile, then load its pages again. Only a made profile's:
/// the default store also holds Perch's own window's data.
#[tauri::command]
pub async fn browser_clear_data(app: AppHandle, id: String) -> Result<(), String> {
    let label = crate::browser::label(&id)?;
    let stores = STORES
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .clone()
        .unwrap_or_default();
    let Some(store) = stores.get(&label).copied().flatten() else {
        return Err("only a profile you made can be cleared here".into());
    };
    let labels: Vec<String> = (stores.into_iter())
        .filter(|(_, s)| *s == Some(store))
        .map(|(label, _)| label)
        .collect();
    #[cfg(target_os = "macos")]
    app.clone()
        .run_on_main_thread(move || {
            // SAFETY: on the main thread.
            unsafe {
                webkit::clear_store(Some(store), move || {
                    for view in labels.iter().filter_map(|label| app.get_webview(label)) {
                        let _ = view.reload();
                    }
                })
            }
        })
        .map_err(|e| e.to_string())?;
    #[cfg(not(target_os = "macos"))]
    let _ = (app, labels);
    Ok(())
}

/// A profile the person removed (`profile`, its id): its pages close (the UI shows them again in Default) and then
/// its store and data go.
#[tauri::command]
pub async fn browser_remove_profile(app: AppHandle, profile: String) -> Result<(), String> {
    let changing = STORE_CHANGES.lock().await;
    let Some(store) = perch_core::settings::browser_store(&profile)
        .filter(|_| profile != perch_core::settings::AGENT_PROFILE)
    else {
        return Err("not a profile".into());
    };
    let labels: Vec<String> = (STORES
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .get_or_insert_default()
        .iter())
    .filter(|(_, s)| **s == Some(store))
    .map(|(label, _)| label.clone())
    .collect();
    for label in labels {
        close_and_wait(&app, &label).await?;
        STORES
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .get_or_insert_default()
            .remove(&label);
    }
    drop(changing);
    // WebKit refuses while a closed view still has the store open, and lets it go a moment later.
    // ponytail: 30 tries a second apart; a store still open after that keeps its data, and the UI drops the error.
    #[cfg(target_os = "macos")]
    for tries in 0.. {
        match app.remove_data_store(store).await {
            Err(_) if tries < 30 => tokio::time::sleep(std::time::Duration::from_secs(1)).await,
            done => return done.map_err(|e| e.to_string()),
        }
    }
    Ok(())
}

/// The workspace whose shelf page `label`'s downloads go on, as the UI says when it shows or polls the page.
pub fn note_workspace(label: &str, workspace: Option<String>) {
    #[cfg(target_os = "macos")]
    if let Some(workspace) = workspace {
        heard::heard()
            .get_or_insert_default()
            .workspaces
            .insert(label.to_string(), workspace);
    }
    #[cfg(not(target_os = "macos"))]
    let _ = (label, workspace);
}

/// Run in every frame of a tab's page (and so of its popups, which share its configuration): Tauri refuses a window
/// for an empty address, so `window.open()` or `window.open('')` (a popup its opener fills or sends somewhere later,
/// as sign-in flows do) asks for about:blank instead.
pub const BLANK_POPUP: &str = "(() => { const open = window.open; window.open = function (url, ...rest) { return open.call(this, url == null || url === '' ? 'about:blank' : url, ...rest); }; })();";

/// The smallest popup window, and its size when the page asks for none, in points.
const POPUP_MIN: (f64, f64) = (320.0, 240.0);
const POPUP_SIZE: (f64, f64) = (800.0, 600.0);

/// A popup window's size and position on `screen` (its work area: x, y, width, height, in points): the size the page
/// asked for within the screen and no smaller than [`POPUP_MIN`], and the position it asked for, moved so all of the
/// window is on the screen. With the screen unknown the system places it, no larger than [`POPUP_SIZE`].
fn popup_frame(
    size: Option<(f64, f64)>,
    position: Option<(f64, f64)>,
    screen: Option<(f64, f64, f64, f64)>,
) -> ((f64, f64), Option<(f64, f64)>) {
    // NaN comes out low, infinity high.
    let fit = |v: f64, low: f64, high: f64| v.max(low.min(high)).min(high);
    let (width, height) = size.unwrap_or(POPUP_SIZE);
    let Some((x, y, screen_width, screen_height)) = screen else {
        let size = (
            fit(width, POPUP_MIN.0, POPUP_SIZE.0),
            fit(height, POPUP_MIN.1, POPUP_SIZE.1),
        );
        return (size, None);
    };
    let (width, height) = (
        fit(width, POPUP_MIN.0, screen_width),
        fit(height, POPUP_MIN.1, screen_height),
    );
    let position = position.map(|(px, py)| {
        (
            fit(px, x, x + screen_width - width),
            fit(py, y, y + screen_height - height),
        )
    });
    ((width, height), position)
}

/// A popup window's title: the host it shows (a page's own title could name any site), else its address, cut.
fn popup_title(url: &Url) -> String {
    url.host_str()
        .map(str::to_string)
        .unwrap_or_else(|| url.as_str().chars().take(60).collect())
}

/// The work area of the screen `opener` is on (x, y, width, height, in points), else the main screen's.
fn screen_of(app: &AppHandle, opener: &str) -> Option<(f64, f64, f64, f64)> {
    let monitor = app
        .get_webview(opener)
        .and_then(|view| view.window().current_monitor().ok().flatten())
        .or_else(|| app.primary_monitor().ok().flatten())?;
    let (area, scale) = (monitor.work_area(), monitor.scale_factor());
    Some((
        f64::from(area.position.x) / scale,
        f64::from(area.position.y) / scale,
        f64::from(area.size.width) / scale,
        f64::from(area.size.height) / scale,
    ))
}

/// Whether the page that asked for a popup has the keyboard, in the app in front: only then does the popup come forward
/// with it (an agent's script in a tab, say, opens one that waits behind).
fn opener_has_keyboard(app: &AppHandle, opener: &str, features: &NewWindowFeatures) -> bool {
    #[cfg(target_os = "macos")]
    {
        let _ = (app, opener);
        let view = objc2::rc::Retained::as_ptr(&features.opener().webview)
            .cast::<objc2::runtime::AnyObject>()
            .cast_mut();
        // SAFETY: WebKit asks for a new window on the main thread, with its live opener.
        unsafe { has_keyboard(view) }
    }
    #[cfg(not(target_os = "macos"))]
    {
        // Whether the opener's own view, not just its window, has the keyboard is not asked here: never forward.
        let _ = (app, opener, features);
        false
    }
}

/// Whether `view` (a WKWebView) has the keyboard: the app is active, its window is key and holds the view's responder.
#[cfg(target_os = "macos")]
unsafe fn has_keyboard(view: *mut objc2::runtime::AnyObject) -> bool {
    use objc2::{
        class, msg_send,
        runtime::{AnyObject, Bool},
    };
    if view.is_null() {
        return false;
    }
    // SAFETY: main thread; `view` is a live NSView and every result is nil-checked.
    unsafe {
        let app: *mut AnyObject = msg_send![class!(NSApplication), sharedApplication];
        let window: *mut AnyObject = msg_send![view, window];
        if app.is_null() || window.is_null() {
            return false;
        }
        let active: Bool = msg_send![app, isActive];
        let key: Bool = msg_send![window, isKeyWindow];
        active.as_bool() && key.as_bool() && crate::browser::responder_in(view)
    }
}

/// The window for a popup page `opener` (a webview's label) opened at `url`, `depth` popups down from a tab's page;
/// its downloads are kept with the opener's workspace. None past [`POPUP_DEPTH`] or when it could not be made (the
/// opener then goes there itself, if it may).
pub fn popup(
    app: &AppHandle,
    opener: &str,
    url: Url,
    features: NewWindowFeatures,
    depth: u8,
) -> Option<tauri::WebviewWindow> {
    use std::sync::atomic::{AtomicU64, Ordering};
    static MADE: AtomicU64 = AtomicU64::new(0);
    if depth > POPUP_DEPTH || !crate::browser::page_may_open(&url) {
        return None;
    }
    let label = format!("popup-{}", MADE.fetch_add(1, Ordering::Relaxed) + 1);
    let (handle, own) = (app.clone(), label.clone());
    let forward = opener_has_keyboard(app, opener, &features);
    // A popup shows only over an opener on screen (popups come only while Perch is in front, so it always is, but for
    // the headless probe, whose windows stay hidden).
    let shown = app
        .get_webview(opener)
        .and_then(|view| view.window().is_visible().ok())
        .unwrap_or(false);
    let asked = (
        features.size().map(|size| (size.width, size.height)),
        features.position().map(|at| (at.x, at.y)),
    );
    let ((width, height), position) = popup_frame(asked.0, asked.1, screen_of(app, opener));
    // Made blank: WebKit loads the popup's own request (a form's POST, a one-time link) into it, once.
    let blank = WebviewUrl::External("about:blank".parse().ok()?);
    let builder = tauri::WebviewWindowBuilder::new(app, &label, blank)
        .window_features(features)
        .inner_size(width, height)
        .visible(shown)
        .focused(forward && shown)
        // The document on screen: none of its own yet (never the address asked for, which may not be what it shows).
        .title("about:blank")
        .initialization_script_for_all_frames(BLANK_POPUP)
        // It has no address bar: the title follows each document it shows, by host.
        .on_page_load(|window, payload| {
            if matches!(payload.event(), PageLoadEvent::Started) {
                let _ = window.set_title(&popup_title(payload.url()));
            }
        })
        .on_navigation(crate::browser::page_may_open)
        .on_new_window(move |url, features| {
            if !popup_allowed() {
                return NewWindowResponse::Deny;
            }
            if let Some(window) = popup(&handle, &own, url.clone(), features, depth + 1) {
                return NewWindowResponse::Create { window };
            }
            // One too deep: this popup goes there itself, as a tab's page does.
            if crate::browser::page_may_open(&url) {
                if let Some(view) = handle.get_webview(&own) {
                    let _ = view.navigate(url);
                }
            }
            NewWindowResponse::Deny
        });
    let builder = match position {
        Some((x, y)) => builder.position(x, y),
        None => builder,
    };
    #[cfg(target_os = "macos")]
    let builder = builder.on_download(on_download);
    let window = builder.build().ok()?;
    if APP.set(app.clone()).is_ok() {
        // Popups go with the main window: none is left running the app on its own.
        if let Some(main) = app.get_webview_window("main") {
            let app = app.clone();
            main.on_window_event(move |event| {
                if let tauri::WindowEvent::Destroyed = event {
                    for (label, popup) in app.webview_windows() {
                        if label.starts_with("popup-") {
                            let _ = popup.close();
                        }
                    }
                }
            });
        }
    }
    openers(|openers| openers.insert(label.clone(), opener.to_string()));
    #[cfg(target_os = "macos")]
    {
        if let Some(heard) = heard::heard().as_mut() {
            if let Some(workspace) = heard.workspaces.get(opener).cloned() {
                heard.workspaces.insert(label.clone(), workspace);
            }
        }
        if let Some(view) = window.get_webview(&label) {
            watch(&view, Some(url.as_str()));
        }
    }
    let app = app.clone();
    window.on_window_event(move |event| {
        if let tauri::WindowEvent::Destroyed = event {
            forget(&app, &label);
        }
    });
    Some(window)
}

/// A failed load of a page: its address and the engine's reason.
#[derive(Clone, Debug, serde::Serialize)]
pub struct Failure {
    url: String,
    reason: String,
}

/// What the UI's poll shows over a tab's page: its failed load and the downloads of its workspace, newest first.
#[derive(Default, serde::Serialize)]
pub struct Status {
    failure: Option<Failure>,
    /// WebKit keeps named data stores here (macOS 14 and later), which profiles need.
    named: bool,
    #[cfg(target_os = "macos")]
    downloads: Vec<shelf::Download>,
    #[cfg(not(target_os = "macos"))]
    downloads: Vec<()>,
}

/// The app, for a popup that closes itself (`window.close()`) and the popups' going with the main window.
static APP: std::sync::OnceLock<AppHandle> = std::sync::OnceLock::new();

/// Each popup window's opener (a tab's webview label, or another popup's), by its label.
fn openers<T>(f: impl FnOnce(&mut std::collections::HashMap<String, String>) -> T) -> T {
    static OPENERS: std::sync::Mutex<Option<std::collections::HashMap<String, String>>> =
        std::sync::Mutex::new(None);
    f(OPENERS
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .get_or_insert_default())
}

#[cfg(target_os = "macos")]
mod heard {
    use super::{shelf, webkit};
    use std::cell::RefCell;
    use std::collections::HashMap;
    use std::rc::Rc;
    use std::sync::{Mutex, MutexGuard};

    /// What the pages' watches heard, by webview label: each page's failed load, and the downloads with the workspace
    /// of the page that started each (as the UI's poll names it).
    #[derive(Default)]
    pub struct Heard {
        pub failures: HashMap<String, (String, String)>,
        pub workspaces: HashMap<String, String>,
        pub shelf: shelf::Shelf,
    }

    static HEARD: Mutex<Option<Heard>> = Mutex::new(None);

    pub fn heard() -> MutexGuard<'static, Option<Heard>> {
        HEARD.lock().unwrap_or_else(|e| e.into_inner())
    }

    thread_local! {
        /// Each page's watches while it lives, and the downloads in flight (main thread).
        pub static WATCHES: RefCell<HashMap<String, webkit::Watch>> = RefCell::default();
        pub static FLIGHTS: Rc<webkit::Downloads> = webkit::Downloads::new(sink());
    }

    pub fn sink() -> webkit::Sink {
        Rc::new(|label: &str, news| {
            if let webkit::Heard::Closed = news {
                // Only a popup is watched for it; its window goes (and, destroyed, is forgotten).
                if let Some(window) = super::APP
                    .get()
                    .and_then(|app| tauri::Manager::get_webview_window(app, label))
                {
                    let _ = window.close();
                }
                return;
            }
            let mut heard = heard();
            let heard = heard.get_or_insert_default();
            match news {
                webkit::Heard::Load(Some(failure)) => {
                    heard.failures.insert(label.to_string(), failure);
                }
                webkit::Heard::Load(None) => {
                    heard.failures.remove(label);
                }
                webkit::Heard::Closed | webkit::Heard::Shown => {}
                webkit::Heard::Download(news) => {
                    // A tab's workspace is known from `browser_show`, before its first load; a popup's is its opener's.
                    let workspace = heard.workspaces.get(label).cloned();
                    heard.shelf.news(workspace, news);
                }
            }
        })
    }
}

/// Watch `view` (a tab's page, or a `popup`, by the address it was opened at, which may close itself) for failed
/// loads and downloads, until [`forget`].
#[cfg(target_os = "macos")]
pub fn watch<R: tauri::Runtime>(view: &tauri::Webview<R>, popup: Option<&str>) {
    let label = view.label().to_string();
    let popup = popup.map(str::to_string);
    let _ = view.with_webview(move |platform| {
        let web = platform.inner().cast::<objc2::runtime::AnyObject>();
        let name = std::rc::Rc::new(std::cell::RefCell::new(label.clone()));
        let sink = heard::sink();
        // SAFETY: with_webview runs on the main thread with a live WKWebView whose delegates wry set.
        let watch = heard::FLIGHTS.with(|flights| unsafe {
            if popup.is_some() {
                // Made with its opener's configuration, whose scripts Tauri then added again.
                webkit::one_of_each_script(web);
            }
            webkit::watch(web, name, &sink, flights, popup.as_deref())
        });
        if let Some(watch) = watch {
            heard::WATCHES.with(|watches| watches.borrow_mut().insert(label, watch));
        }
    });
}

/// A tab's page or a popup closed: its watches and failure go, and so do the popups it opened.
pub fn forget(app: &AppHandle, label: &str) {
    if let Some(stores) = STORES.lock().unwrap_or_else(|e| e.into_inner()).as_mut() {
        stores.remove(label);
    }
    let opened: Vec<String> = openers(|openers| {
        openers.remove(label);
        openers
            .iter()
            .filter(|(_, opener)| opener.as_str() == label)
            .map(|(popup, _)| popup.clone())
            .collect()
    });
    // Each one's own forget, when it is destroyed, closes the ones it opened.
    for popup in opened {
        if let Some(window) = app.get_webview_window(&popup) {
            let _ = window.close();
        }
    }
    #[cfg(target_os = "macos")]
    {
        if let Some(heard) = heard::heard().as_mut() {
            heard.failures.remove(label);
            heard.workspaces.remove(label);
        }
        let label = label.to_string();
        let _ = app.run_on_main_thread(move || {
            heard::WATCHES.with(|watches| watches.borrow_mut().remove(&label));
        });
    }
}

/// The failed load of page `label`, taken for a Retry.
pub fn take_failure(label: &str) -> Option<String> {
    #[cfg(target_os = "macos")]
    return heard::heard()
        .as_mut()
        .and_then(|heard| heard.failures.remove(label))
        .map(|(url, _)| url);
    #[cfg(not(target_os = "macos"))]
    {
        let _ = label;
        None
    }
}

/// Tab page `id`'s failed load and its workspace's downloads; `workspace` names the page's workspace, which the
/// downloads it starts are kept with.
#[tauri::command]
pub async fn browser_status(
    app: AppHandle,
    id: String,
    workspace: Option<String>,
) -> Result<Status, String> {
    let label = crate::browser::label(&id)?;
    #[cfg(target_os = "macos")]
    {
        let mut heard = heard::heard();
        let heard = heard.get_or_insert_default();
        if let Some(workspace) = &workspace {
            heard.workspaces.insert(label.clone(), workspace.clone());
        }
        if heard.shelf.active() {
            let _ = app.run_on_main_thread(|| heard::FLIGHTS.with(|flights| flights.poll()));
        }
        Ok(Status {
            named: webkit::named_stores(),
            failure: heard.failures.get(&label).map(|(url, reason)| Failure {
                url: url.clone(),
                reason: reason.clone(),
            }),
            downloads: heard
                .shelf
                .shown(workspace.as_deref())
                .into_iter()
                .cloned()
                .collect(),
        })
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (app, label, workspace);
        Ok(Status::default())
    }
}

/// Find `query` in tab page `id` (the next match, or the one before with `backwards`), selected and scrolled to;
/// whether there was one.
#[tauri::command]
pub async fn browser_find(
    app: AppHandle,
    id: String,
    query: String,
    backwards: bool,
) -> Result<bool, String> {
    let Some(view) = app.get_webview(&crate::browser::label(&id)?) else {
        return Ok(false);
    };
    if query.is_empty() {
        return Ok(false);
    }
    #[cfg(target_os = "macos")]
    {
        let (send, receive) = tokio::sync::oneshot::channel();
        view.with_webview(move |platform| {
            let web = platform.inner().cast::<objc2::runtime::AnyObject>();
            let done = Box::new(move |found| {
                let _ = send.send(found);
            });
            // SAFETY: with_webview runs on the main thread with a live WKWebView.
            unsafe { webkit::find(web, &query, backwards, done) }
        })
        .map_err(|e| e.to_string())?;
        // Every browser call waits its turn behind this one (`browserNative.ts`): a page that never answers (its
        // content process hung) must not hold them, so no answer in time is no answer.
        match tokio::time::timeout(std::time::Duration::from_secs(2), receive).await {
            Ok(found) => Ok(found.unwrap_or(false)),
            Err(_) => Err("the page did not answer Find".into()),
        }
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (view, backwards);
        Ok(false)
    }
}

/// `cancel` download `download`, `reveal` its file in Finder (never open it), or `clear` the ended downloads of
/// `workspace`'s shelf.
#[tauri::command]
pub async fn browser_download(
    app: AppHandle,
    download: u64,
    action: String,
    workspace: Option<String>,
) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        let mut heard = heard::heard();
        let heard = heard.get_or_insert_default();
        match action.as_str() {
            "cancel" => {
                if heard.shelf.cancel(download) {
                    let _ = app.run_on_main_thread(move || {
                        heard::FLIGHTS.with(|flights| flights.cancel(download))
                    });
                }
            }
            "reveal" => {
                if let Some(path) = heard.shelf.finished(download).map(|p| p.to_path_buf()) {
                    // SAFETY: on the main thread.
                    let _ = app.run_on_main_thread(move || unsafe { webkit::reveal(&path) });
                }
            }
            "clear" => heard.shelf.clear(workspace.as_deref()),
            _ => return Err("unknown download action".into()),
        }
        Ok(())
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (app, download, action, workspace);
        Ok(())
    }
}

/// Tab page `id`'s appearance (`prefers-color-scheme`): `light`, `dark`, or `system` (the window's).
#[tauri::command]
pub async fn browser_appearance(
    app: AppHandle,
    id: String,
    appearance: String,
) -> Result<(), String> {
    let dark = match appearance.as_str() {
        "system" => None,
        "light" => Some(false),
        "dark" => Some(true),
        _ => return Err("the appearance is light, dark or system".into()),
    };
    let Some(view) = app.get_webview(&crate::browser::label(&id)?) else {
        return Ok(());
    };
    #[cfg(target_os = "macos")]
    view.with_webview(move |platform| {
        use objc2::runtime::AnyObject;
        let web = platform.inner().cast::<AnyObject>();
        // SAFETY: with_webview runs on the main thread with a live WKWebView, an NSView; a nil appearance follows the
        // window's.
        unsafe {
            let look: *mut AnyObject = match dark {
                None => std::ptr::null_mut(),
                Some(dark) => {
                    let name = if dark {
                        "NSAppearanceNameDarkAqua"
                    } else {
                        "NSAppearanceNameAqua"
                    };
                    let name = objc2_foundation::NSString::from_str(name);
                    objc2::msg_send![objc2::class!(NSAppearance), appearanceNamed: &*name]
                }
            };
            let _: () = objc2::msg_send![web, setAppearance: look];
        }
    })
    .map_err(|e| e.to_string())?;
    #[cfg(not(target_os = "macos"))]
    let _ = (view, dark);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[cfg(target_os = "macos")]
    #[test]
    fn a_download_goes_only_directly_into_downloads_and_a_popup_only_to_the_web() {
        let url: Url = "https://files.test/a.zip".parse().unwrap();
        let folder = shelf::downloads().unwrap();
        for (mut dest, ok) in [
            (folder.join("a.zip"), true),
            (folder.join("../a.zip"), false),
            (folder.join(".hidden"), false),
            (std::path::PathBuf::from("/tmp/a.zip"), false),
        ] {
            let event = DownloadEvent::Requested {
                url: url.clone(),
                destination: &mut dest,
            };
            assert_eq!(download_allowed(event), ok, "{dest:?}");
        }
        assert!(crate::browser::page_may_open(&url));
        assert!(!crate::browser::page_may_open(
            &"file:///etc/hosts".parse().unwrap()
        ));
    }

    #[test]
    fn a_popup_window_stays_on_its_screen_and_its_title_names_its_host() {
        let screen = Some((100.0, 25.0, 1440.0, 875.0));
        assert_eq!(popup_frame(None, None, screen), ((800.0, 600.0), None));
        assert_eq!(
            popup_frame(Some((5.0, 5.0)), None, screen).0,
            (320.0, 240.0)
        );
        assert_eq!(
            popup_frame(Some((f64::NAN, f64::INFINITY)), None, screen).0,
            (320.0, 875.0)
        );
        assert_eq!(
            popup_frame(Some((1e9, 1e9)), Some((-5000.0, 1e9)), screen),
            ((1440.0, 875.0), Some((100.0, 25.0)))
        );
        assert_eq!(
            popup_frame(Some((400.0, 300.0)), Some((1300.0, 850.0)), screen),
            ((400.0, 300.0), Some((1140.0, 600.0)))
        );
        assert_eq!(
            popup_frame(Some((2000.0, 2000.0)), Some((10.0, 10.0)), None),
            ((800.0, 600.0), None),
            "no screen: the system places it"
        );
        let title = |url: &str| popup_title(&url.parse().unwrap());
        assert_eq!(title("https://evil.test/fake-login"), "evil.test");
        assert_eq!(title("https://аpple.test/"), "xn--pple-43d.test");
        assert_eq!(title("about:blank"), "about:blank");
        assert_eq!(
            title(&format!("data:text/html,{}", "x".repeat(200)))
                .chars()
                .count(),
            60
        );
    }
}
