//! Everyday browsing for the tab pages: a failed load and its Retry, Find in page, popups and the downloads shelf, with
//! the native client's WebKit glue and shelf (`perch-native/src/browser/webkit.rs` and `shelf.rs`, included by path,
//! macOS only). The page's own zoom is the UI's (`WorkspaceBrowser`), on top of the app's.
//!
//! A popup (`window.open`, `target=_blank`) is a bounded window of its own, made with the configuration WebKit gives (so
//! it keeps `window.opener`), with no IPC (`capabilities/main.json` grants the main webview only), and may open one
//! more, no deeper. Tauri gives a popup a window, not a webview in this one, so it is not a tab as in the native client.
//! Downloads go to Downloads under a name new there, keep or get the quarantine attribute and are never opened.

#[cfg(target_os = "macos")]
use tauri::webview::DownloadEvent;
use tauri::webview::{NewWindowFeatures, NewWindowResponse};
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

/// Where a page and its popups may download (macOS: elsewhere the engine keeps its own downloads, with no shelf).
#[cfg(target_os = "macos")]
pub fn on_download<R: tauri::Runtime>(_: tauri::Webview<R>, event: DownloadEvent<'_>) -> bool {
    if let DownloadEvent::Finished {
        url,
        path: Some(path),
        success: true,
    } = &event
    {
        // The page's watch quarantines it too; this covers one it did not see (a tab's first load can start before its
        // watch is in). SAFETY: wry calls this on the main thread.
        unsafe { webkit::quarantine(path, url.as_str()) };
    }
    download_allowed(event)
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
    // Made blank: WebKit loads the popup's own request (a form's POST, a one-time link) into it, once.
    let blank = WebviewUrl::External("about:blank".parse().ok()?);
    let builder = tauri::WebviewWindowBuilder::new(app, &label, blank)
        .window_features(features)
        .title(url.host_str().unwrap_or("Popup"))
        .on_navigation(crate::browser::page_may_open)
        .on_new_window(move |url, features| {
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
                webkit::Heard::Closed => {}
                webkit::Heard::Download(news) => {
                    // ponytail: a tab's workspace is known from its first `browser_status` poll (within a second of
                    // showing); a download it starts before then shows on every shelf. Passing the workspace to
                    // `browser_show` would lift it.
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
        Ok(receive.await.unwrap_or(false))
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
}
