//! perch's built-in browser: one native child webview per browser tab, laid over the
//! main window at the rectangle the UI reports for its tab body.
//!
//! A native webview is a real browser (no `X-Frame-Options` / `frame-ancestors` refusals,
//! real history, cookies), unlike an iframe. The UI owns the toolbar and the rectangle;
//! these commands only create, move, hide, navigate and close. Commands are `async` on
//! purpose: a sync command runs on the main thread, and `add_child` waits on it.
//!
//! Isolation: the capability grants IPC to the `main` webview only (`capabilities/main.json`
//! `webviews`), so a page here has no app commands even if it is served from loopback.

/// Main-document compiled command id, physical code, layout letter, modifier bits.
pub type NativeBinding = (String, String, Option<String>, u8);
pub type NativeMode = (String, Option<String>, Option<String>, bool);

use tauri::webview::{NewWindowResponse, WebviewBuilder};
use tauri::{AppHandle, LogicalPosition, LogicalSize, Manager, WebviewUrl};

/// `id` comes from the UI: letters, digits and `-` only, so it cannot name another webview.
pub(crate) fn label(id: &str) -> Result<String, String> {
    if id.is_empty() || !id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') {
        return Err("invalid browser id".into());
    }
    Ok(format!("browser-{id}"))
}

fn web_url(url: &str) -> Result<tauri::Url, String> {
    let url: tauri::Url = url.parse().map_err(|e| format!("{e}"))?;
    match url.scheme() {
        "http" | "https" => Ok(url),
        // A file an agent printed (an HTML page, an image, a PDF) shown in place; macOS only.
        "file" if cfg!(target_os = "macos") && is_local_file(&url) => Ok(url),
        _ => Err("only http(s) pages and local files can be shown".into()),
    }
}

/// Where a page already in the tab may go itself (a link, a redirect, a frame, a popup kept in the tab): the
/// web, and `about:` documents (`about:blank`, `about:srcdoc` frames). Never a `file:` (a page reading this
/// computer's files), `javascript:`, `data:`, `blob:` or a custom scheme that hands off to another app.
/// A local file opens only when the UI asks for it (`web_url`, then `load_file`): `may_navigate`.
pub(crate) fn page_may_open(url: &tauri::Url) -> bool {
    matches!(url.scheme(), "http" | "https" | "about")
}

/// The local file the UI last asked each tab (by webview label) to show: the one `file:` it may load.
static ASKED_FILE: std::sync::Mutex<Option<std::collections::HashMap<String, tauri::Url>>> =
    std::sync::Mutex::new(None);

fn ask_file(label: &str, url: &tauri::Url) {
    let mut asked = ASKED_FILE.lock().unwrap_or_else(|e| e.into_inner());
    asked
        .get_or_insert_default()
        .insert(label.to_owned(), url.clone());
}

/// Any navigation of tab `label`, the page's own or a frame's: `page_may_open`, or the file the UI asked for.
fn may_navigate(label: &str, url: &tauri::Url) -> bool {
    if page_may_open(url) {
        return true;
    }
    let without_fragment = |u: &tauri::Url| {
        let mut u = u.clone();
        u.set_fragment(None);
        u
    };
    let asked = ASKED_FILE.lock().unwrap_or_else(|e| e.into_inner());
    url.scheme() == "file"
        && asked
            .as_ref()
            .and_then(|map| map.get(label))
            .is_some_and(|file| without_fragment(file) == without_fragment(url))
}

fn is_local_file(url: &tauri::Url) -> bool {
    url.scheme() == "file"
        && matches!(url.host_str(), None | Some("" | "localhost"))
        && url.to_file_path().is_ok_and(|path| path.is_file())
}

/// WKWebView refuses a `file:` URL given to `loadRequest` (what wry navigates with); it needs
/// `loadFileURL` plus a read root. The root is the file's folder, so a page's relative
/// styles and images load. The child has no app IPC, as for any page here.
#[cfg(target_os = "macos")]
fn load_file(view: &tauri::Webview, url: &tauri::Url) -> Result<(), String> {
    ask_file(view.label(), url);
    let path = url.to_file_path().map_err(|_| "not a local file")?;
    let dir = path.parent().unwrap_or(&path).to_path_buf();
    view.with_webview(move |platform| {
        use objc2::{msg_send, runtime::AnyObject};
        use objc2_foundation::{NSString, NSURL};
        // SAFETY: with_webview runs on the main thread with a live WKWebView.
        unsafe {
            let file = NSURL::fileURLWithPath_isDirectory(
                &NSString::from_str(&path.to_string_lossy()),
                false,
            );
            let root = NSURL::fileURLWithPath_isDirectory(
                &NSString::from_str(&dir.to_string_lossy()),
                true,
            );
            let web = platform.inner().cast::<AnyObject>();
            let _: *mut AnyObject =
                msg_send![web, loadFileURL: &*file, allowingReadAccessToURL: &*root];
        }
    })
    .map_err(|e| e.to_string())
}

/// Menu id of File > Close Tab.
#[cfg(target_os = "macos")]
const CLOSE_TAB_ID: &str = "close-tab";

#[cfg(target_os = "macos")]
struct CloseTabMenu {
    file: tauri::menu::Submenu<tauri::Wry>,
    binding: std::sync::Mutex<(String, u64, bool)>,
}

/// One native owner for Close Tab, including main-view and blank-browser focus. The UI installs
/// the effective Settings > Keyboard binding; until then no accelerator steals keys from the DOM.
#[cfg(target_os = "macos")]
pub fn file_menu(app: &AppHandle) -> tauri::Result<tauri::menu::Submenu<tauri::Wry>> {
    use tauri::menu::{MenuItem, Submenu};
    let close = MenuItem::with_id(app, CLOSE_TAB_ID, "Close Tab", false, None::<&str>)?;
    let file = Submenu::with_items(app, "File", true, &[&close])?;
    app.manage(CloseTabMenu {
        file: file.clone(),
        binding: std::sync::Mutex::new((String::new(), 0, false)),
    });
    Ok(file)
}

#[cfg(target_os = "macos")]
pub fn on_menu_event(app: &AppHandle, event: tauri::menu::MenuEvent) {
    if event.id().as_ref() == CLOSE_TAB_ID {
        // Match the DOM shortcut's !e.repeat guard: holding the key must not close many tabs.
        // SAFETY: menu callbacks run on the main thread; currentEvent is nil-checked.
        unsafe {
            use objc2::{
                class, msg_send,
                runtime::{AnyObject, Bool},
            };
            let application: *mut AnyObject = msg_send![class!(NSApplication), sharedApplication];
            let event: *mut AnyObject = msg_send![application, currentEvent];
            if !event.is_null() {
                let kind: usize = msg_send![event, type];
                if kind == 10 {
                    let repeated: Bool = msg_send![event, isARepeat];
                    if repeated.as_bool() {
                        return;
                    }
                }
            }
        }
        let Some(menu) = app.try_state::<CloseTabMenu>() else {
            return;
        };
        let binding = menu.binding.lock().unwrap();
        if !binding.2 {
            return;
        }
        let epoch = binding.0.clone();
        let generation = binding.1;
        let app = app.clone();
        tauri::async_runtime::spawn(close_tab(app, epoch, generation));
    }
}

/// Apply synchronously in the native IPC callback: no old-document Tokio task can apply a
/// binding after a reload. The per-document epoch lets the UI restart its counter safely.
/// This command remains main-view-only; browser pages gain no IPC.
#[tauri::command]
pub fn browser_shortcuts(
    app: AppHandle,
    accelerator: Option<String>,
    generation: u64,
    epoch: String,
    bindings: Option<Vec<NativeBinding>>,
    modes: Option<Vec<NativeMode>>,
    chord_timeout_ms: Option<u64>,
) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        let bindings = bindings.unwrap_or_default();
        crate::shortcuts::validate(&bindings)?;
        let modes = modes.unwrap_or_default();
        let timeout_ms = chord_timeout_ms.unwrap_or(0);
        crate::shortcuts::validate_modes(&bindings, &modes, timeout_ms)?;
        let _main =
            objc2::MainThreadMarker::new().ok_or("Close Tab config must run on the main thread")?;
        let menu = app.try_state::<CloseTabMenu>().ok_or("no Close Tab menu")?;
        let mut binding = menu.binding.lock().unwrap();
        if !accepts_close_binding(&binding.0, binding.1, &epoch, generation) {
            return Err("invalid or stale Close Tab binding".into());
        }
        if let Some(spec) = &accelerator {
            spec.parse::<muda::accelerator::Accelerator>()
                .map_err(|e| e.to_string())?;
        }
        crate::shortcuts::watch_window(&app)?;
        // Muda 0.19.3's set_key_accelerator(None) leaves the native key equivalent
        // installed, even on disabled items. Replace it until upstream clears it.
        let item = tauri::menu::MenuItem::with_id(
            &app,
            CLOSE_TAB_ID,
            "Close Tab",
            accelerator.is_some(),
            accelerator.as_deref(),
        )
        .map_err(|e| e.to_string())?;
        let index = menu
            .file
            .items()
            .map_err(|e| e.to_string())?
            .iter()
            .position(|item| item.id().as_ref() == CLOSE_TAB_ID)
            .ok_or("missing Close Tab item")?;
        let old = menu
            .file
            .remove_at(index)
            .map_err(|e| e.to_string())?
            .ok_or("missing Close Tab item")?;
        if let Err(error) = menu.file.insert(&item, index) {
            menu.file
                .insert(&old, index)
                .map_err(|e| format!("{error}; restoring Close Tab: {e}"))?;
            return Err(error.to_string());
        }
        crate::shortcuts::configure(&app, &epoch, generation, bindings, modes, timeout_ms);
        *binding = (epoch, generation, accelerator.is_some());
        Ok(())
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (
            app,
            accelerator,
            generation,
            epoch,
            bindings,
            modes,
            chord_timeout_ms,
        );
        Ok(())
    }
}

#[cfg(any(target_os = "macos", test))]
fn valid_close_epoch(epoch: &str) -> bool {
    epoch.len() == 36 && epoch.bytes().all(|c| c.is_ascii_hexdigit() || c == b'-')
}

#[cfg(any(target_os = "macos", test))]
fn accepts_close_binding(current_epoch: &str, current: u64, epoch: &str, next: u64) -> bool {
    valid_close_epoch(epoch) && next > 0 && (epoch != current_epoch || next > current)
}

/// Main maps to the normal close path; only a known native browser label maps to a page.
#[cfg(any(target_os = "macos", test))]
fn close_target(name: &str) -> Option<&str> {
    if name == "main" {
        return Some("");
    }
    let id = name.strip_prefix("browser-")?;
    label(id).ok()?;
    Some(id)
}

/// Only checked identifiers and a numeric counter may be carried into the main DOM.
#[cfg(any(target_os = "macos", test))]
fn close_tab_script(id: &str, epoch: &str, generation: u64) -> Option<String> {
    if !valid_close_epoch(epoch) {
        return None;
    }
    id.chars()
        .all(|c| c.is_ascii_alphanumeric() || c == '-')
        .then(|| {
            format!(
                "window.dispatchEvent(new CustomEvent('perch:close-tab', {{ detail: {{ id: '{id}', generation: {generation}, epoch: '{epoch}' }} }}))"
            )
        })
}

/// Whether the window's first responder is `view` (a WKWebView) or inside it.
#[cfg(target_os = "macos")]
pub(crate) unsafe fn responder_in(view: *mut objc2::runtime::AnyObject) -> bool {
    use objc2::{
        class, msg_send,
        runtime::{AnyObject, Bool},
    };
    if view.is_null() {
        return false;
    }
    // SAFETY: `view` is a live NSView and this runs on the main thread; every result is nil-checked.
    unsafe {
        let window: *mut AnyObject = msg_send![view, window];
        if window.is_null() {
            return false;
        }
        let responder: *mut AnyObject = msg_send![window, firstResponder];
        if responder.is_null() {
            return false;
        }
        let is_view: Bool = msg_send![responder, isKindOfClass: class!(NSView)];
        is_view.as_bool() && {
            let inside: Bool = msg_send![responder, isDescendantOf: view];
            inside.as_bool()
        }
    }
}

/// Resolve actual focus, including the main view. Unknown focus never guesses at a session.
#[cfg(target_os = "macos")]
async fn close_tab(app: AppHandle, epoch: String, generation: u64) {
    // A popup window in front: Close Tab closes it, never a tab or session in the main window behind it.
    let popup = app.webview_windows().into_iter().find(|(label, window)| {
        label.starts_with("popup-") && window.is_focused().unwrap_or(false)
    });
    if let Some((_, popup)) = popup {
        let _ = popup.close();
        return;
    }
    let mut target = None;
    for (name, view) in app.webviews() {
        let Some(id) = close_target(&name) else {
            continue;
        };
        let (send, receive) = tokio::sync::oneshot::channel();
        let asked = view.with_webview(move |platform| {
            // SAFETY: with_webview runs on the main thread with a live WKWebView.
            let _ = send.send(unsafe { responder_in(platform.inner().cast()) });
        });
        let focused = match asked {
            Ok(()) => tokio::time::timeout(std::time::Duration::from_millis(300), receive).await,
            Err(_) => continue,
        };
        if matches!(focused, Ok(Ok(true))) {
            target = Some(id.to_string());
            break;
        }
    }
    let Some(target) = target else {
        return;
    };
    if let (Some(main), Some(script)) = (
        app.get_webview("main"),
        close_tab_script(&target, &epoch, generation),
    ) {
        let _ = main.eval(script);
    }
}

/// Show the tab's page at this rectangle (window-relative CSS px), creating it on first use.
#[tauri::command]
pub async fn browser_show(
    app: AppHandle,
    id: String,
    url: String,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
    // The UI's zoom factor (Cmd/Ctrl +/-); None leaves the page's own zoom alone.
    zoom: Option<f64>,
    // The workspace whose downloads shelf the page's downloads go on, known before its first load.
    workspace: Option<String>,
    // The page's profile (`everyday.rs`): a made one's own data store; another profile than its view's makes it again.
    profile: Option<String>,
) -> Result<(), String> {
    let label = label(&id)?;
    let store = crate::everyday::store(profile.as_deref());
    // One store change at a time (a profile's removal closes its pages too), held while the view is made; the new
    // store is noted once the old view has gone, and the old one again when it did not go.
    let _changing = crate::everyday::STORE_CHANGES.lock().await;
    if let Some(was) = crate::everyday::store_of(&label).filter(|was| *was != store) {
        if let Err(error) = crate::everyday::close_and_wait(&app, &label).await {
            crate::everyday::note_store(&label, was);
            return Err(error);
        }
    }
    crate::everyday::note_store(&label, store);
    // After the close, which forgets what was heard of the old view.
    crate::everyday::note_workspace(&label, workspace);
    let (position, size) = (LogicalPosition::new(x, y), LogicalSize::new(width, height));
    if let Some(view) = app.get_webview(&label) {
        view.set_position(position).map_err(|e| e.to_string())?;
        view.set_size(size).map_err(|e| e.to_string())?;
        if let Some(zoom) = zoom {
            view.set_zoom(zoom).map_err(|e| e.to_string())?;
        }
        return view.show().map_err(|e| e.to_string());
    }
    let window = app.get_window("main").ok_or("no main window")?;
    let (handle, own_label, nav_label) = (app.clone(), label.clone(), label.clone());
    let target = web_url(&url)?;
    // Made at about:blank, which Tauri does not load: the first load starts below, once the page's watch is in (popups
    // only from a click, downloads on the shelf), and leaves nothing behind it in Back.
    let blank = "about:blank".parse().map_err(|e| format!("{e}"))?;
    let mut builder = WebviewBuilder::new(&label, WebviewUrl::External(blank));
    if let Some(store) = store {
        builder = builder.data_store_identifier(store);
    }
    let builder = builder
        .initialization_script_for_all_frames(crate::everyday::BLANK_POPUP)
        // target=_blank / window.open open a bounded popup window (`everyday.rs`); one that cannot be made stays in
        // this tab instead of vanishing, if the tab may go there.
        .on_new_window(move |url, features| {
            if !crate::everyday::popup_allowed() {
                return NewWindowResponse::Deny;
            }
            if let Some(window) =
                crate::everyday::popup(&handle, &own_label, url.clone(), features, 1)
            {
                return NewWindowResponse::Create { window };
            }
            if page_may_open(&url) {
                if let Some(view) = handle.get_webview(&own_label) {
                    let _ = view.navigate(url);
                }
            }
            NewWindowResponse::Deny
        })
        .on_navigation(move |url| may_navigate(&nav_label, url));
    // The shelf is macOS's; elsewhere the engine keeps its own downloads.
    #[cfg(target_os = "macos")]
    let builder = builder.on_download(crate::everyday::on_download);
    let view = window
        .add_child(builder, position, size)
        .map_err(|e| e.to_string())?;
    // The page is an 8px-rounded card like the panes beside it (CSS cannot clip a child web view).
    #[cfg(target_os = "macos")]
    {
        crate::glass::round_webview(&view);
        crate::shortcuts::tag_browser(&view, &id).map_err(|e| e.to_string())?;
        crate::everyday::watch(&view, None);
    }
    if let Some(zoom) = zoom {
        view.set_zoom(zoom).map_err(|e| e.to_string())?;
    }
    // In order after the watch: both wait their turn on the main thread.
    #[cfg(target_os = "macos")]
    if target.scheme() == "file" {
        load_file(&view, &target)?;
    }
    if target.scheme() != "file" {
        view.navigate(target).map_err(|e| e.to_string())?;
    }
    Ok(())
}

// Only live DOM references stay in the page, never text or app authority. WebKit retains
// input/textarea carets itself, but collapses contenteditable ranges on native focus loss.
#[cfg(target_os = "macos")]
const SAVE_SELECTION: &str = r#"(() => {
    let d = document;
    try { while (d.activeElement?.contentDocument) d = d.activeElement.contentDocument; } catch {}
    const e = d.activeElement, s = d.getSelection();
    if (e?.isContentEditable && s?.rangeCount)
        window[Symbol.for('perch.liveSelection')] = { e, r: s.getRangeAt(0).cloneRange() };
})()"#;
#[cfg(target_os = "macos")]
const RESTORE_SELECTION: &str = r#"(() => {
    const k = Symbol.for('perch.liveSelection'), saved = window[k];
    delete window[k];
    if (!saved) return;
    const { e, r } = saved, d = e.ownerDocument;
    if (e.isConnected && e === d.activeElement && r.startContainer.isConnected && r.endContainer.isConnected) {
        const s = d.getSelection(); s.removeAllRanges(); s.addRange(r);
    }
})()"#;

/// Release a child responder before hiding/destroying it. DOM focus alone does not switch
/// AppKit's responder between WKWebViews; leaving it behind loses the next app shortcut.
#[cfg(target_os = "macos")]
async fn release_focus(app: &AppHandle, view: &tauri::Webview) -> Result<(), String> {
    let main = app.get_webview("main").ok_or("no main webview")?;
    let (send, receive) = tokio::sync::oneshot::channel();
    view.with_webview(move |platform| {
        // SAFETY: main-thread live WKWebView.
        let _ = send.send(unsafe { responder_in(platform.inner().cast()) });
    })
    .map_err(|e| e.to_string())?;
    if !receive.await.map_err(|e| e.to_string())? {
        return Ok(());
    }
    let (send, mut receive) = tokio::sync::mpsc::unbounded_channel();
    if view
        .eval_with_callback(SAVE_SELECTION, move |_| {
            let _ = send.send(());
        })
        .is_ok()
    {
        // ponytail: cap tab-switch capture at 300ms, then hand off even if the page stays busy.
        // A late snapshot may miss selection; guaranteed busy-page retention would need a
        // page-side selection observer. Failed/crashed pages must not block native focus.
        let _ = tokio::time::timeout(std::time::Duration::from_millis(300), receive.recv()).await;
    }
    let (send, receive) = tokio::sync::oneshot::channel();
    view.with_webview(move |platform| {
        // SAFETY: with_webview runs on the main thread with a live child.
        // Recheck after JS: input may have moved to another view while the page replied.
        let result = if unsafe { responder_in(platform.inner().cast()) } {
            main.set_focus()
        } else {
            Ok(())
        };
        let _ = send.send(result.map_err(|e| e.to_string()));
    })
    .map_err(|e| e.to_string())?;
    receive.await.map_err(|e| e.to_string())?
}

/// Intent-driven focus, separate from geometry/show so a resize cannot steal input.
/// Only the main document has IPC. The source is revalidated against the actual responder.
#[tauri::command]
pub async fn browser_focus(
    app: AppHandle,
    id: Option<String>,
    from: Option<String>,
) -> Result<(), String> {
    let target = id
        .as_deref()
        .map(label)
        .transpose()?
        .unwrap_or_else(|| "main".into());
    if from != id {
        if let Some(from) = from {
            if let Some(view) = app.get_webview(&label(&from)?) {
                #[cfg(target_os = "macos")]
                release_focus(&app, &view).await?;
                #[cfg(not(target_os = "macos"))]
                let _ = view;
            }
        }
    }
    let Some(view) = app.get_webview(&target) else {
        return Ok(());
    };
    #[cfg(target_os = "macos")]
    {
        let restore = view.clone();
        view.with_webview(move |platform| unsafe {
            use objc2::{
                msg_send,
                runtime::{AnyObject, Bool},
            };
            let view = platform.inner().cast::<AnyObject>();
            if responder_in(view) {
                return;
            }
            let hidden: Bool = msg_send![view, isHiddenOrHasHiddenAncestor];
            let window: *mut AnyObject = msg_send![view, window];
            if !hidden.as_bool() && !window.is_null() {
                let focused: Bool = msg_send![window, makeFirstResponder: view];
                if focused.as_bool() {
                    let _ = restore.eval(RESTORE_SELECTION);
                }
            }
        })
        .map_err(|e| e.to_string())
    }
    #[cfg(not(target_os = "macos"))]
    view.set_focus().map_err(|e| e.to_string())
}

/// Hide the page (its tab is not on screen, or something is drawn over it); it keeps its state.
#[tauri::command]
pub async fn browser_hide(app: AppHandle, id: String) -> Result<(), String> {
    let _changing = crate::everyday::STORE_CHANGES.lock().await;
    match app.get_webview(&label(&id)?) {
        Some(view) => {
            #[cfg(target_os = "macos")]
            release_focus(&app, &view).await?;
            view.hide().map_err(|e| e.to_string())
        }
        None => Ok(()),
    }
}

/// Destroy the page (its tab was closed).
#[tauri::command]
pub async fn browser_close(app: AppHandle, id: String) -> Result<(), String> {
    // After a show waiting for a store change, never before it.
    let _changing = crate::everyday::STORE_CHANGES.lock().await;
    match app.get_webview(&label(&id)?) {
        Some(view) => close_view(&app, &view).await,
        None => Ok(()),
    }
}

/// Close tab page `view`: the keyboard back to Perch, its asked file, its popups and what was heard of it, then it.
pub async fn close_view(app: &AppHandle, view: &tauri::Webview) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    release_focus(app, view).await?;
    if let Some(asked) = ASKED_FILE
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .as_mut()
    {
        asked.remove(view.label());
    }
    crate::everyday::forget(app, view.label());
    view.close().map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn browser_go(app: AppHandle, id: String, url: String) -> Result<(), String> {
    let url = web_url(&url)?;
    match app.get_webview(&label(&id)?) {
        #[cfg(target_os = "macos")]
        Some(view) if url.scheme() == "file" => load_file(&view, &url),
        Some(view) => view.navigate(url).map_err(|e| e.to_string()),
        None => Ok(()),
    }
}

/// `back`, `forward`, `reload` or `retry` (a failed load's address again, as a plain request: a form is never sent
/// again; a page with none reloads).
#[tauri::command]
pub async fn browser_action(app: AppHandle, id: String, action: String) -> Result<(), String> {
    let Some(view) = app.get_webview(&label(&id)?) else {
        return Ok(());
    };
    match action.as_str() {
        "back" => view.eval("history.back()"),
        "forward" => view.eval("history.forward()"),
        "reload" => view.reload(),
        "retry" => {
            match crate::everyday::take_failure(view.label()).and_then(|url| url.parse().ok()) {
                Some(url) if page_may_open(&url) => view.navigate(url),
                _ => view.reload(),
            }
        }
        _ => return Err("unknown browser action".into()),
    }
    .map_err(|e| e.to_string())
}

/// Copy an NSString's bytes; None for nil. Callers keep the autoreleased object alive.
#[cfg(target_os = "macos")]
unsafe fn nsstring_lossy(text: *mut objc2::runtime::AnyObject) -> Option<String> {
    use objc2::msg_send;
    if text.is_null() {
        return None;
    }
    // SAFETY: the caller supplies a live NSString on its owning thread.
    unsafe {
        let bytes: *const std::ffi::c_char = msg_send![text, UTF8String];
        if bytes.is_null() {
            return None;
        }
        Some(
            std::ffi::CStr::from_ptr(bytes)
                .to_string_lossy()
                .into_owned(),
        )
    }
}

/// WKWebView.URL is nil until a navigation commits (and can stay nil after a failed first
/// load). Wry 0.55's url() unwraps it, aborting the app instead of returning an error.
#[cfg(target_os = "macos")]
unsafe fn nsurl_string(url: *mut objc2::runtime::AnyObject) -> Option<String> {
    use objc2::{msg_send, runtime::AnyObject};
    if url.is_null() {
        return None;
    }
    // SAFETY: the caller supplies a live NSURL on its owning thread; copy the NSString
    // bytes before the autoreleased objects can be released, checking every nullable result.
    unsafe {
        let text: *mut AnyObject = msg_send![url, absoluteString];
        nsstring_lossy(text)
    }
}

/// The page's current address, for the toolbar; None before it exists or commits.
#[tauri::command]
pub async fn browser_url(app: AppHandle, id: String) -> Result<Option<String>, String> {
    let Some(view) = app.get_webview(&label(&id)?) else {
        return Ok(None);
    };
    #[cfg(target_os = "macos")]
    {
        let (send, receive) = tokio::sync::oneshot::channel();
        view.with_webview(move |platform| {
            use objc2::{msg_send, runtime::AnyObject};
            // SAFETY: with_webview runs on the main thread with a live WKWebView.
            let url = unsafe {
                let view = platform.inner().cast::<AnyObject>();
                let url: *mut AnyObject = msg_send![view, URL];
                nsurl_string(url)
            };
            let _ = send.send(url);
        })
        .map_err(|e| e.to_string())?;
        // A closing window must not leave the shared UI command queue waiting forever.
        tokio::time::timeout(std::time::Duration::from_secs(5), receive)
            .await
            .map_err(|e| e.to_string())?
            .map_err(|e| e.to_string())
    }
    #[cfg(not(target_os = "macos"))]
    view.url()
        .map(|u| Some(u.to_string()))
        .map_err(|e| e.to_string())
}

/// The page's declared icon, else the site's /favicon.ico. The UI loads it itself, so no third
/// party is asked about the user's sites. "" for a page with no origin (about:blank).
#[cfg(target_os = "macos")]
const ICON_SCRIPT: &std::ffi::CStr = c"(() => { if (!location.origin.startsWith('http')) return ''; const link = document.querySelector('link[rel~=\"icon\"]') || document.querySelector('link[rel=\"apple-touch-icon\"]'); return link && link.href ? link.href : location.origin + '/favicon.ico'; })()";

/// The page's `[title, favicon address]`, for the tab strip; None before the page exists.
#[tauri::command]
pub async fn browser_info(app: AppHandle, id: String) -> Result<Option<(String, String)>, String> {
    let Some(view) = app.get_webview(&label(&id)?) else {
        return Ok(None);
    };
    #[cfg(target_os = "macos")]
    {
        let (send, receive) = tokio::sync::oneshot::channel();
        view.with_webview(move |platform| {
            use objc2::{class, msg_send, runtime::AnyObject};
            // SAFETY: with_webview runs on the main thread with a live WKWebView. WebKit copies
            // the completion block and runs it once on the main thread; it retains the script.
            unsafe {
                let view = platform.inner().cast::<AnyObject>();
                let title: *mut AnyObject = msg_send![view, title];
                let title = nsstring_lossy(title).unwrap_or_default();
                let send = std::sync::Mutex::new(Some(send));
                let block =
                    block2::RcBlock::new(move |result: *mut AnyObject, _error: *mut AnyObject| {
                        let icon = nsstring_lossy(result).unwrap_or_default();
                        if let Some(send) = send.lock().unwrap().take() {
                            let _ = send.send((title.clone(), icon));
                        }
                    });
                let script: *mut AnyObject =
                    msg_send![class!(NSString), stringWithUTF8String: ICON_SCRIPT.as_ptr()];
                let _: () = msg_send![view, evaluateJavaScript: script, completionHandler: &*block];
            }
        })
        .map_err(|e| e.to_string())?;
        // A page that never answers (closing, crashed content process) must not stall the queue.
        tokio::time::timeout(std::time::Duration::from_secs(5), receive)
            .await
            .map_err(|e| e.to_string())?
            .map(Some)
            .map_err(|e| e.to_string())
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = view;
        Ok(None)
    }
}

#[cfg(test)]
mod script_tests {
    #[test]
    fn a_page_opens_only_the_web_by_itself() {
        let opens = |url: &str| super::page_may_open(&url.parse().unwrap());
        for url in [
            "https://example.com/",
            "http://localhost:3000/x",
            "about:blank",
            "about:srcdoc",
        ] {
            assert!(opens(url), "{url}");
        }
        for url in [
            "file:///etc/passwd",
            "javascript:alert(1)",
            "data:text/html,<script>1</script>",
            "blob:https://example.com/1",
            "vscode://file/x",
            "x-apple.systempreferences:",
            "ssh://host",
        ] {
            assert!(!opens(url), "{url}");
        }
        // A tab's page may load only the local file the UI asked that tab for, never another one.
        let file: tauri::Url = "file:///tmp/page.html".parse().unwrap();
        super::ask_file("browser-a", &file);
        let may = |label: &str, url: &str| super::may_navigate(label, &url.parse().unwrap());
        assert!(may("browser-a", "file:///tmp/page.html#part"));
        assert!(may("browser-a", "https://example.com/"));
        assert!(!may("browser-a", "file:///etc/passwd"));
        assert!(!may("browser-b", "file:///tmp/page.html"));
    }

    const EPOCH: &str = "00000000-0000-4000-8000-000000000000";
    #[test]
    fn close_binding_counter_is_document_scoped_and_identifiers_are_checked() {
        let next_epoch = "00000000-0000-4000-8000-000000000001";
        assert!(super::accepts_close_binding(EPOCH, 50, next_epoch, 1));
        assert!(super::accepts_close_binding(EPOCH, 50, EPOCH, 51));
        for counter in [0, 1, 49, 50] {
            assert!(!super::accepts_close_binding(EPOCH, 50, EPOCH, counter));
        }
        for epoch in [
            "",
            "bad",
            "00000000-0000-4000-8000-00000000000'",
            "zzzzzzzz-zzzz-zzzz-zzzz-zzzzzzzzzzzz",
        ] {
            assert!(!super::accepts_close_binding(EPOCH, 50, epoch, 51));
            assert!(super::close_tab_script("", epoch, 51).is_none());
        }
    }
    #[test]
    fn close_script_only_carries_plain_webview_ids() {
        assert_eq!(super::close_target("main"), Some(""));
        assert_eq!(super::close_target("browser-6a-0F"), Some("6a-0F"));
        for name in ["other", "browser-", "browser-a'b"] {
            assert_eq!(super::close_target(name), None);
        }
        assert!(super::close_tab_script("", EPOCH, 9)
            .unwrap()
            .contains("id: '', generation: 9"));
        assert!(super::close_tab_script("6a-0F", EPOCH, 7)
            .unwrap()
            .contains("id: '6a-0F', generation: 7"));
        for bad in ["'", "a'b", "a b", "a);alert(1", "a\n"] {
            assert!(super::close_tab_script(bad, EPOCH, 7).is_none(), "{bad:?}");
        }
    }
}

#[cfg(all(test, target_os = "macos"))]
mod tests {
    #[test]
    fn missing_native_url_is_not_a_crash_and_committed_urls_are_copied() {
        use objc2::{class, msg_send, runtime::AnyObject};
        objc2::rc::autoreleasepool(|_| unsafe {
            assert_eq!(super::nsurl_string(std::ptr::null_mut()), None);
            let text: *mut AnyObject = msg_send![class!(NSString), stringWithUTF8String: c"https://example.com/path?q=1".as_ptr()];
            let url: *mut AnyObject = msg_send![class!(NSURL), URLWithString: text];
            assert!(!url.is_null());
            assert_eq!(
                super::nsurl_string(url).as_deref(),
                Some("https://example.com/path?q=1")
            );
        });
    }
}
