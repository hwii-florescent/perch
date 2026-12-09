//! A browser page as a real WebKit view (wry 0.55's `WKWebView`) laid over the window's GPUI view, macOS only.
//!
//! Ported from the Tauri app's `perch-desktop/src/browser.rs` and `glass.rs` (focus hand-off, the nil-URL guard,
//! the title and icon script, the snapshot, local files), without Tauri. What the window needs from AppKit that
//! wry does not offer is here, and nowhere else: first responder, `_close`, the snapshot, the rounded layer.
//!
//! A page gets no IPC handler, no script message handler and no custom protocol: it is any site on the web and
//! must reach nothing of Perch's. The exceptions (DECISIONS 2026-11-30) are the core's scripts for agents
//! (`perch_core::browser_agent`): the page script, which runs only when an agent's command asks, in the isolated
//! content world `perch-agent` that the page can neither see nor call, and the console and request recorder with its
//! page-world console hook (`capture.rs`), which run from document start and only keep text in the page. Every call
//! runs on the main thread (GPUI's), where wry and AppKit require it.

use super::everyday::POPUP_DEPTH;
use super::shelf::{download_allowed, downloads};
use super::{navigable, Action, Frame, PageEvent, PageFactory, PageView};
use futures::channel::mpsc::UnboundedSender;
use objc2::rc::Retained;
use objc2::runtime::{AnyClass, AnyObject, Bool};
use objc2::{class, msg_send, sel, Encode, Encoding, RefEncode};
use perch_core::settings::{browser_store, AGENT_PROFILE};
use raw_window_handle::{
    AppKitWindowHandle, HandleError, HasWindowHandle, RawWindowHandle, WindowHandle,
};
use serde_json::{json, Value};
use std::cell::{Cell, RefCell};
use std::collections::HashMap;
use std::ffi::c_void;
use std::path::Path;
use std::ptr::NonNull;
use std::rc::{Rc, Weak};
use std::sync::{Arc, Mutex};
use wry::dpi::{LogicalPosition, LogicalSize};
use wry::{
    NewWindowResponse, WebViewBuilder, WebViewBuilderExtDarwin, WebViewBuilderExtMacos,
    WebViewExtDarwin, WebViewExtMacOS,
};

/// Each page's later answers, tagged with its key.
pub type Events = UnboundedSender<(String, PageEvent)>;

/// The window's GPUI `NSView`, which pages are children of and which takes the keyboard back.
#[derive(Clone, Copy)]
struct Parent(NonNull<c_void>);

impl HasWindowHandle for Parent {
    fn window_handle(&self) -> Result<WindowHandle<'_>, HandleError> {
        let raw = RawWindowHandle::AppKit(AppKitWindowHandle::new(self.0));
        // SAFETY: the view outlives every page: the window closes its pages before it goes.
        Ok(unsafe { WindowHandle::borrow_raw(raw) })
    }
}

/// Makes [`WryPage`]s over one window.
pub struct WryFactory {
    window: Rc<Window>,
    /// Stores WebKit has cleared, for [`PageFactory::take_cleared`].
    cleared: Rc<RefCell<Vec<Option<[u8; 16]>>>>,
    /// Removed profiles' stores WebKit still had open, and how often each was tried ([`PageFactory::retry_removals`]).
    unremoved: Unremoved,
}

/// What a window's pages share.
struct Window {
    parent: Parent,
    events: Events,
    /// Popups WebKit made, by the key they wait under until the window adopts them ([`PageFactory::adopt`]).
    popups: RefCell<HashMap<String, WryPage>>,
    made: Cell<u64>,
    /// What the pages' WebKit watches hear, to the window as [`PageEvent`]s.
    sink: super::webkit::Sink,
    downloads: Rc<super::webkit::Downloads>,
}

/// What a page's WebKit watches heard (`webkit.rs`), as the window's event.
fn heard(heard: super::webkit::Heard) -> PageEvent {
    use super::webkit::Heard;
    match heard {
        Heard::Load(failure) => {
            PageEvent::Load(failure.map(|(url, reason)| super::everyday::Failure { url, reason }))
        }
        Heard::Closed => PageEvent::Closed,
        Heard::Download(news) => PageEvent::Download(news),
        Heard::Shown => PageEvent::Shown,
    }
}

impl WryFactory {
    /// `window`: the GPUI window pages go over. `None` where it has no AppKit view.
    pub fn new(window: &impl HasWindowHandle, events: Events) -> Option<Self> {
        let RawWindowHandle::AppKit(handle) = window.window_handle().ok()?.as_raw() else {
            return None;
        };
        let to = events.clone();
        let sink: super::webkit::Sink = Rc::new(move |key: &str, news| {
            let _ = to.unbounded_send((key.to_string(), heard(news)));
        });
        Some(WryFactory {
            window: Rc::new(Window {
                parent: Parent(handle.ns_view),
                downloads: super::webkit::Downloads::new(sink.clone()),
                sink,
                events,
                popups: RefCell::default(),
                made: Cell::new(0),
            }),
            cleared: Rc::default(),
            unremoved: Arc::default(),
        })
    }
}

fn rect(frame: Frame) -> wry::Rect {
    wry::Rect {
        position: LogicalPosition::new(frame.x as f64, frame.y as f64).into(),
        size: LogicalSize::new(frame.width as f64, frame.height as f64).into(),
    }
}

/// Which navigations a page (or a frame in it) may make: the web and a blank or inline frame. A local file
/// (no page may open one, [`navigable`]) and other schemes (custom app links, `perch:`) are refused.
pub(super) fn frame_navigation_allowed(url: &str) -> bool {
    let scheme = url.split(':').next().unwrap_or("").to_ascii_lowercase();
    matches!(
        scheme.as_str(),
        "http" | "https" | "about" | "data" | "blob"
    )
}

/// Where a popup (`target=_blank`, `window.open`) takes this page instead of a new window: only where the page
/// itself may go ([`navigable`]). The page loads it as the app's own request, which WebKit's refusal of a page's
/// own top-level `data:` navigation does not cover, so a frame's inline content never becomes the whole page.
pub(super) fn popup_opens(url: &str) -> bool {
    navigable(url)
}

impl PageFactory for WryFactory {
    fn create(
        &mut self,
        key: &str,
        url: &str,
        frame: Frame,
        zoom: f64,
        profile: &str,
    ) -> Box<dyn PageView> {
        let Some(page) = build(&self.window, key, frame, 0, None, profile) else {
            return Box::new(Gone {
                key: key.into(),
                events: self.window.events.clone(),
            });
        };
        let _ = page.view.zoom(zoom);
        let _ = page.view.load_url(url);
        Box::new(page)
    }

    fn adopt(&mut self, key: &str) -> Option<Box<dyn PageView>> {
        let page = self.window.popups.borrow_mut().remove(key)?;
        Some(Box::new(page))
    }

    fn poll_downloads(&mut self) {
        self.window.downloads.poll();
    }

    fn cancel_download(&mut self, id: u64) {
        self.window.downloads.cancel(id);
    }

    fn reveal(&mut self, path: &Path) {
        // SAFETY: main thread.
        unsafe { super::webkit::reveal(path) }
    }

    fn named_stores(&self) -> bool {
        super::webkit::named_stores()
    }

    fn clear_store(&mut self, store: Option<[u8; 16]>) {
        let cleared = Rc::downgrade(&self.cleared);
        // SAFETY: main thread.
        unsafe {
            super::webkit::clear_store(store, move || {
                if let Some(cleared) = cleared.upgrade() {
                    cleared.borrow_mut().push(store);
                }
            })
        }
    }

    fn take_cleared(&mut self) -> Vec<Option<[u8; 16]>> {
        std::mem::take(&mut self.cleared.borrow_mut())
    }

    fn remove_store(&mut self, store: [u8; 16]) {
        remove_store(store, 0, &self.unremoved);
    }

    fn retry_removals(&mut self) {
        let due = std::mem::take(&mut *self.unremoved.lock().unwrap_or_else(|e| e.into_inner()));
        for (store, tries) in due {
            remove_store(store, tries, &self.unremoved);
        }
    }
}

/// Removed profiles' stores to try again, with their tries so far.
type Unremoved = Arc<Mutex<Vec<([u8; 16], u32)>>>;

/// Remove named `store` and its data. WebKit refuses while a view still has it open (a page just closed lets go a
/// moment later), so a refused one is tried again each second.
/// ponytail: 30 tries; a store still open after that (an unadopted popup's) keeps its data, said only on stderr.
fn remove_store(store: [u8; 16], tries: u32, unremoved: &Unremoved) {
    let unremoved = Arc::clone(unremoved);
    wry::WebView::remove_data_store(&store, move |done| match done {
        Err(_) if tries < 30 => {
            (unremoved.lock().unwrap_or_else(|e| e.into_inner())).push((store, tries + 1))
        }
        Err(error) => eprintln!("perch-native: a removed profile's store could not go: {error}"),
        Ok(()) => {}
    });
}

/// A page over `window`, called `key`, not loading anything yet; a popup (`popup`: what WebKit gave for it) `depth`
/// popups down from a page the person opened. None when WebKit could not make it.
fn build(
    window: &Rc<Window>,
    key: &str,
    frame: Frame,
    depth: u8,
    popup: Option<(wry::NewWindowFeatures, &str)>,
    profile: &str,
) -> Option<WryPage> {
    let name: super::webkit::Name = Rc::new(RefCell::new(key.into()));
    // A page an agent opened keeps nothing of the person's: it is on Agent, the agents' own store (macOS 14 and later:
    // one named store that every agent's page shares and keeps between launches; before: a non-persistent one each).
    let agent_page = key.contains(&format!(
        "\n\0browser\n{}",
        perch_core::browser_agent::AGENT_TAB
    ));
    let started = Rc::new(std::cell::Cell::new(0u64));
    let counted = started.clone();
    let download_names: Rc<RefCell<Vec<String>>> = Default::default();
    let named = download_names.clone();
    // A popup the page may open is a new tab (`everyday.rs`); one deeper than that, one WebKit could not make, or an
    // agent's page's (a tab of the person's would be kept, and restored with their logins), takes this page instead of
    // vanishing.
    let navigate_to: Rc<RefCell<Weak<wry::WebView>>> = Default::default();
    let opener = navigate_to.clone();
    let (popups, opener_name) = (Rc::downgrade(window), name.clone());
    // No URL yet: the recorder goes in before the first load (`capture.rs`).
    // Its profile's data store (`everyday.rs`; a popup gets its opener's, which WebKit gives). An agent's page is always
    // on Agent, whose store before macOS 14 is the page's own non-persistent one: it keeps nothing of the person's.
    let profile = if agent_page { AGENT_PROFILE } else { profile };
    let store = browser_store(profile).filter(|_| super::webkit::named_stores());
    // One opened with `--fresh` has a non-persistent store of its own everywhere: no other page has its cookies.
    let store = store.filter(|_| !perch_core::browser_agent::is_fresh_key(key));
    let mut builder = WebViewBuilder::new()
        .with_incognito(profile == AGENT_PROFILE && store.is_none())
        .with_bounds(rect(frame))
        .with_focused(false)
        .with_visible(popup.is_none())
        .with_navigation_handler(|url| frame_navigation_allowed(&url))
        .with_new_window_req_handler(move |url, features| {
            if !super::webkit::may_make_popup() {
                return NewWindowResponse::Deny;
            }
            let made = (depth < POPUP_DEPTH && (url.is_empty() || popup_opens(&url)))
                .then(|| popups.upgrade())
                .flatten()
                .and_then(|window| {
                    let opener = opener_name.borrow().clone();
                    open_popup(&window, &opener, &url, depth + 1, features, agent_page)
                });
            if let Some(made) = made {
                return made;
            }
            if popup_opens(&url) {
                if let Some(view) = opener.borrow().upgrade() {
                    let _ = view.load_url(&url);
                }
            }
            NewWindowResponse::Deny
        })
        .with_download_started_handler(move |_, dest| {
            let allowed = downloads().is_some_and(|folder| download_allowed(dest, &folder));
            if allowed {
                counted.set(counted.get() + 1);
                // ponytail: the first 50 names of a page's life; a later one is counted, not named.
                let mut names = named.borrow_mut();
                if names.len() < 50 {
                    names.push(
                        dest.file_name()
                            .map(|n| n.to_string_lossy().into_owned())
                            .unwrap_or_default(),
                    );
                }
            }
            allowed
        });
    let opened = match popup {
        Some((features, url)) => {
            builder = builder.with_webview_configuration(features.opener.target_configuration);
            Some(url.to_string())
        }
        None => {
            if let Some(store) = store {
                builder = builder.with_data_store_identifier(store);
            }
            None
        }
    };
    let make = || builder.build_as_child(&window.parent);
    let made = if agent_page {
        super::unseen::quietly(make)
    } else {
        make()
    };
    let view = match made {
        Ok(view) => Rc::new(view),
        Err(error) => {
            eprintln!("perch-native: a browser page could not be made: {error}");
            return None;
        }
    };
    *navigate_to.borrow_mut() = Rc::downgrade(&view);
    let web = view.webview();
    let page_web = Retained::as_ptr(&web) as *mut AnyObject;
    if agent_page {
        // SAFETY: main thread, the live WKWebView.
        unsafe { super::unseen::keep_running(page_web) };
    }
    // SAFETY: main thread; the class is looked up, not assumed.
    let world = unsafe { content_world() };
    // SAFETY: main thread, the live WKWebView, before its first load.
    let capture = unsafe { super::capture::Capture::install(page_web, world.as_deref()) };
    // SAFETY: as above; a popup shares its opener's scripts, which were just added again.
    let watch = unsafe {
        if opened.is_some() {
            super::webkit::one_of_each_script(page_web);
        }
        super::webkit::watch(
            page_web,
            name.clone(),
            &window.sink,
            &window.downloads,
            opened.as_deref(),
        )
    };
    let mut page = WryPage {
        key: key.into(),
        name,
        view,
        web,
        parent: window.parent,
        events: window.events.clone(),
        world,
        capture,
        _watch: watch,
        // SAFETY: main thread, the live WKWebView with wry's delegates.
        _unasked: unsafe { super::unseen::Unasked::watch(page_web, agent_page) },
        downloads: started,
        download_names,
        zoom: 1.,
        suppressed_at: None,
        highlight: None,
    };
    // wry gives a new page the keyboard even when told not to: the window keeps it until asked.
    page.release_focus();
    page.round_bottom();
    Some(page)
}

/// The view for a popup page `opener` opened at `url`, made with the configuration WebKit gave (its data store, and
/// `window.opener`), waiting hidden in `window` for the window to adopt it as a tab ([`PageEvent::Popup`]).
fn open_popup(
    window: &Rc<Window>,
    opener: &str,
    url: &str,
    depth: u8,
    features: wry::NewWindowFeatures,
    agent: bool,
) -> Option<NewWindowResponse> {
    window.made.set(window.made.get() + 1);
    // An agent's page's popup is built as an agent's page too (no keyboard taken, nothing shown); the window renames it
    // into the workspace's tabs when it adopts it.
    let key = if agent {
        format!(
            "popup\n\0browser\n{}{}",
            perch_core::browser_agent::AGENT_TAB,
            window.made.get()
        )
    } else {
        format!("popup\n{}", window.made.get())
    };
    let frame = Frame {
        x: 0.,
        y: 0.,
        width: 1.,
        height: 1.,
    };
    let page = build(window, &key, frame, depth, Some((features, url)), "")?;
    let web = page.web.clone();
    window.popups.borrow_mut().insert(key.clone(), page);
    let url = url.to_string();
    let _ = window
        .events
        .unbounded_send((opener.to_string(), PageEvent::Popup { key, url }));
    Some(NewWindowResponse::Create {
        webview: Retained::into_super(web),
    })
}

/// A view that could not be made: every call is nothing, and an agent's command is told so.
struct Gone {
    key: String,
    events: Events,
}

impl Gone {
    fn refuse(&self, request: &str) {
        let answer = PageEvent::Answer {
            request: request.into(),
            result: Err("engine_unavailable".into()),
        };
        let _ = self.events.unbounded_send((self.key.clone(), answer));
    }
}

impl PageView for Gone {
    fn made(&self) -> bool {
        false
    }
    fn evaluate(&mut self, request: &str, _: &str) {
        self.refuse(request);
    }
    fn picture(&mut self, request: &str, _: &str, _: f64) {
        self.refuse(request);
    }
    fn set_frame(&mut self, _: Frame) {}
    fn highlight(&mut self, _: Option<Frame>) {}
    fn set_visible(&mut self, _: bool) {}
    fn set_zoom(&mut self, _: f64) {}
    fn navigate(&mut self, _: &str) {}
    fn act(&mut self, _: Action) {}
    fn focus(&mut self) {}
    fn has_focus(&self) -> bool {
        false
    }
    fn release_focus(&mut self) -> bool {
        false
    }
    fn snapshot(&mut self) {}
    fn poll_location(&mut self) {}
    fn close(self: Box<Self>) {}
}

/// The addresses Back and Forward would go to in `web`'s history, when there is one.
///
/// # Safety
/// Main thread; `web` is a live `WKWebView`.
unsafe fn history(web: &wry::WryWebView) -> (Option<String>, Option<String>) {
    let url_of = |item: *mut AnyObject| -> Option<String> {
        if item.is_null() {
            return None;
        }
        // SAFETY: a live WKBackForwardListItem; its URL and string are nil-checked.
        unsafe {
            let url: *mut AnyObject = msg_send![item, URL];
            if url.is_null() {
                return None;
            }
            let text: *mut AnyObject = msg_send![url, absoluteString];
            if text.is_null() {
                return None;
            }
            let bytes: *const std::ffi::c_char = msg_send![text, UTF8String];
            (!bytes.is_null()).then(|| {
                std::ffi::CStr::from_ptr(bytes)
                    .to_string_lossy()
                    .into_owned()
            })
        }
    };
    // SAFETY: as the caller promised.
    unsafe {
        let list: *mut AnyObject = msg_send![web, backForwardList];
        if list.is_null() {
            return (None, None);
        }
        let back: *mut AnyObject = msg_send![list, backItem];
        let forward: *mut AnyObject = msg_send![list, forwardItem];
        (url_of(back), url_of(forward))
    }
}

pub struct WryPage {
    key: String,
    /// The key as the page's WebKit watches name it (`webkit.rs`): the same, also after [`PageView::rename`].
    name: super::webkit::Name,
    view: Rc<wry::WebView>,
    /// The `WKWebView`, for the AppKit calls wry does not make.
    web: Retained<wry::WryWebView>,
    parent: Parent,
    events: Events,
    /// The page's `perch-agent` content world, made with the page and held while it lives: WebKit forgets a world's
    /// script state (the page script's refs, the recorder's rings) once nothing holds it.
    world: Option<Retained<AnyObject>>,
    /// Design mode's highlight, a plain view over the page's (`PageView::highlight`).
    highlight: Option<Retained<AnyObject>>,
    /// The console and request recorder; `None` before macOS 11.
    capture: Option<super::capture::Capture>,
    /// Its loads, downloads and (a popup's) close, for everyday browsing.
    _watch: Option<super::webkit::Watch>,
    /// An agent's page opens no panel by itself, and a dialog its action raises gets the agent's answer.
    _unasked: Option<Retained<super::unseen::Unasked>>,
    /// The page's zoom: a point in CSS pixels is that many points in the view.
    zoom: f64,
    /// When WebKit was told, for an agent's action on this page, not to give the page the window's keyboard.
    suppressed_at: Option<std::time::Instant>,
    /// Downloads the page started; every agent answer says how many (an action's effects).
    downloads: Rc<std::cell::Cell<u64>>,
    /// The file names of those downloads, in the order they started (what an action's effects name).
    download_names: Rc<RefCell<Vec<String>>>,
}

/// A `CGColorRef`'s target, for its encoding.
#[repr(C)]
struct CgColor {
    _opaque: [u8; 0],
}

// SAFETY: `CGColorRef` is a pointer to the opaque `struct CGColor`.
unsafe impl RefEncode for CgColor {
    const ENCODING_REF: Encoding = Encoding::Pointer(&Encoding::Struct("CGColor", &[]));
}

/// Whether the window's first responder is `view` or inside it.
///
/// # Safety
/// `view` is a live `NSView`; main thread.
pub(super) unsafe fn responder_in(view: *mut AnyObject) -> bool {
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

/// Copy an NSString's bytes; `None` for nil.
///
/// # Safety
/// `text` is nil or a live NSString; main thread.
pub(super) unsafe fn nsstring(text: *mut AnyObject) -> Option<String> {
    if text.is_null() {
        return None;
    }
    unsafe {
        let bytes: *const std::ffi::c_char = msg_send![text, UTF8String];
        (!bytes.is_null()).then(|| {
            std::ffi::CStr::from_ptr(bytes)
                .to_string_lossy()
                .into_owned()
        })
    }
}

/// `image`'s bytes as PNG; `None` for nil or what does not convert.
///
/// # Safety
/// `image` is nil or a live NSImage; main thread.
unsafe fn png_of(image: *mut AnyObject) -> Option<Vec<u8>> {
    if image.is_null() {
        return None;
    }
    unsafe {
        let tiff: *mut AnyObject = msg_send![image, TIFFRepresentation];
        let rep: *mut AnyObject = msg_send![class!(NSBitmapImageRep), imageRepWithData: tiff];
        if rep.is_null() {
            return None;
        }
        let empty: *mut AnyObject = msg_send![class!(NSDictionary), dictionary];
        // NSBitmapImageFileTypePNG = 4
        let data: *mut AnyObject =
            msg_send![rep, representationUsingType: 4usize, properties: empty];
        if data.is_null() {
            return None;
        }
        let length: usize = msg_send![data, length];
        let bytes: *const u8 = msg_send![data, bytes];
        Some(std::slice::from_raw_parts(bytes, length).to_vec())
    }
}

/// An `NSString` of `text`; `None` when it holds a NUL.
///
/// # Safety
/// Main thread.
unsafe fn ns(text: &str) -> Option<*mut AnyObject> {
    let text = std::ffi::CString::new(text).ok()?;
    let made: *mut AnyObject =
        unsafe { msg_send![class!(NSString), stringWithUTF8String: text.as_ptr()] };
    (!made.is_null()).then_some(made)
}

/// What an agent's command answers with: the page script's JSON, a picture, or a refusal code.
pub(super) type Done = Box<dyn FnOnce(Result<Value, String>)>;

/// The content world [`perch_core::browser_agent::WORLD`]; `None` before macOS 11, which has none.
///
/// # Safety
/// Main thread.
unsafe fn content_world() -> Option<Retained<AnyObject>> {
    let worlds = AnyClass::get(c"WKContentWorld")?;
    unsafe {
        let name = ns(perch_core::browser_agent::WORLD)?;
        msg_send![worlds, worldWithName: name]
    }
}

/// Runs `script` in `world` (an isolated content world) and hands `done` the JSON its string result holds.
/// WebKit's own error, or a result that is not a string, is `engine_error`; an older WebKit without content worlds
/// is `engine_unavailable`.
///
/// # Safety
/// `web` is a live WKWebView; main thread.
unsafe fn evaluate_in_world(
    web: *mut AnyObject,
    world: Option<Retained<AnyObject>>,
    script: &str,
    done: Done,
    asynchronous: bool,
) {
    unsafe {
        // `asynchronous`: the script may answer with a promise (a list the page draws later), which WebKit waits for.
        let awaits: Bool = msg_send![web, respondsToSelector: sel!(callAsyncJavaScript:arguments:inFrame:inContentWorld:completionHandler:)];
        let asynchronous = asynchronous && awaits.as_bool();
        let responds: Bool = msg_send![web, respondsToSelector: sel!(evaluateJavaScript:inFrame:inContentWorld:completionHandler:)];
        let (Some(world), true) = (world, responds.as_bool()) else {
            return done(Err("engine_unavailable".into()));
        };
        let Some(script) = ns(script) else {
            return done(Err("engine_error".into()));
        };
        let done = std::cell::Cell::new(Some(done));
        let block = block2::RcBlock::new(move |result: *mut AnyObject, error: *mut AnyObject| {
            let Some(done) = done.take() else { return };
            // SAFETY: WebKit calls this once on the main thread; the result is nil-checked and its class checked
            // before it is read as a string.
            let text = (error.is_null() && !result.is_null())
                .then(|| {
                    let string: Bool = msg_send![result, isKindOfClass: class!(NSString)];
                    if string.as_bool() {
                        nsstring(result)
                    } else {
                        None
                    }
                })
                .flatten();
            done(
                text.and_then(|text| serde_json::from_str(&text).ok())
                    .ok_or_else(|| "engine_error".to_string()),
            );
        });
        let main_frame: *mut AnyObject = std::ptr::null_mut();
        if asynchronous {
            let body = ns(&format!(
                "return (\n{}\n);",
                nsstring(script).unwrap_or_default()
            ));
            let arguments: *mut AnyObject = msg_send![class!(NSDictionary), dictionary];
            if let Some(body) = body {
                let _: () = msg_send![web, callAsyncJavaScript: body, arguments: arguments, inFrame: main_frame, inContentWorld: &*world, completionHandler: &*block];
                return;
            }
        }
        let _: () = msg_send![web, evaluateJavaScript: script, inFrame: main_frame, inContentWorld: &*world, completionHandler: &*block];
    }
}

#[repr(C)]
#[derive(Clone, Copy, Debug, PartialEq)]
pub(super) struct CgPoint {
    pub(super) x: f64,
    pub(super) y: f64,
}

#[repr(C)]
#[derive(Clone, Copy, Debug, PartialEq)]
struct CgSize {
    width: f64,
    height: f64,
}

/// A `CGRect` in the view's points.
#[repr(C)]
#[derive(Clone, Copy, Debug, PartialEq)]
struct CgRect {
    origin: CgPoint,
    size: CgSize,
}

// SAFETY: the layouts match CoreGraphics' structs field for field.
unsafe impl Encode for CgPoint {
    const ENCODING: Encoding = Encoding::Struct("CGPoint", &[Encoding::Double, Encoding::Double]);
}
unsafe impl Encode for CgSize {
    const ENCODING: Encoding = Encoding::Struct("CGSize", &[Encoding::Double, Encoding::Double]);
}
unsafe impl Encode for CgRect {
    const ENCODING: Encoding = Encoding::Struct("CGRect", &[CgPoint::ENCODING, CgSize::ENCODING]);
}

/// The view's rectangle for the element box the page script answered (CSS pixels of the viewport), clipped to the
/// viewport and scaled by the page's `zoom`; the script's refusal code, or `not_in_view`, otherwise.
fn element_rect(answer: &Value, zoom: f64) -> Result<CgRect, String> {
    if answer["ok"] != json!(true) {
        return Err(answer["error"]
            .as_str()
            .unwrap_or("engine_error")
            .to_string());
    }
    let number = |value: &Value, at: usize| value[at].as_f64().unwrap_or(0.);
    let (bounds, viewport) = (&answer["box"], &answer["viewport"]);
    let left = number(bounds, 0).max(0.);
    let top = number(bounds, 1).max(0.);
    let right = (number(bounds, 0) + number(bounds, 2)).min(number(viewport, 0));
    let bottom = (number(bounds, 1) + number(bounds, 3)).min(number(viewport, 1));
    if right - left < 1. || bottom - top < 1. {
        return Err("not_in_view".into());
    }
    Ok(CgRect {
        origin: CgPoint {
            x: left * zoom,
            y: top * zoom,
        },
        size: CgSize {
            width: (right - left) * zoom,
            height: (bottom - top) * zoom,
        },
    })
}

/// Whether WebKit is still told not to give the window's keyboard to a page: since an agent's action (`since`), and until
/// the person's own mouse or key input goes to the page, so a field the page focuses later never takes it from them.
fn suppressing(web: *mut AnyObject, since: Option<std::time::Instant>) -> bool {
    since.is_some_and(|at| super::keys::input_at(web).is_none_or(|input| input <= at))
}

/// The page script that counts again what `made` shows: over a picture's own box (its element may have moved or grown
/// since), else `script` as it was (a PDF's whole page).
fn recount_script(script: &str, made: &Value) -> String {
    if made["box"].is_array() {
        let call = json!({ "verb": "box", "area": made["box"] });
        format!("{}({call})", perch_core::browser_agent::PAGE_SCRIPT)
    } else {
        script.to_string()
    }
}

/// Whether an agent's picture or PDF, counted by the page script as `answer`, shows no frame of another site
/// (`needs_consent`) and no secret field (`secret_field`), on a local page too: the window refuses one that would
/// before it is taken, as the core does whatever the window says.
fn nothing_withheld(answer: &Value) -> Result<(), String> {
    if answer["foreign"].as_u64() != Some(0) {
        return Err("needs_consent".into());
    }
    if answer["secrets"].as_u64() != Some(0) {
        return Err("secret_field".into());
    }
    Ok(())
}

/// The picture or PDF `made` when the page script's count `again`, taken once it was made, found the frames and
/// secret fields it was made with, in the same document; `page_changed` otherwise.
fn counted_alike(made: Value, again: Result<Value, String>) -> Result<Value, String> {
    match again {
        Ok(again)
            if again["ok"] == json!(true)
                && again["foreign"] == made["foreign"]
                && again["secrets"] == made["secrets"]
                && again["doc"] == made["doc"] =>
        {
            Ok(made)
        }
        Ok(_) => Err("page_changed".into()),
        Err(code) => Err(code),
    }
}

/// WebKit's picture of `rect` of `web` as `{png, url, foreign, secrets, box}`: the URL read when the picture is
/// taken, and the page script's `counts` of other sites' frames and of typed secret fields inside `rect` (null when
/// it did not say, which the core refuses) with the element box they were counted over.
///
/// # Safety
/// Main thread.
unsafe fn take_picture(web: Retained<wry::WryWebView>, rect: CgRect, counts: Value, done: Done) {
    use base64::Engine as _;
    unsafe {
        let config: Option<Retained<AnyObject>> = msg_send![class!(WKSnapshotConfiguration), new];
        if let Some(config) = &config {
            let _: () = msg_send![&**config, setRect: rect];
        }
        let config_ptr: *mut AnyObject = config.as_deref().map_or(std::ptr::null_mut(), |c| {
            c as *const AnyObject as *mut AnyObject
        });
        let page = web.clone();
        let done = std::cell::Cell::new(Some(done));
        let block = block2::RcBlock::new(move |image: *mut AnyObject, _error: *mut AnyObject| {
            let Some(done) = done.take() else { return };
            // SAFETY: WebKit calls this once on the main thread with an NSImage or nil; the view is retained.
            let (png, url) = {
                let web = Retained::as_ptr(&page) as *mut AnyObject;
                let url: *mut AnyObject = msg_send![web, URL];
                let url = if url.is_null() {
                    None
                } else {
                    nsstring(msg_send![url, absoluteString])
                };
                (png_of(image), url)
            };
            done(match png {
                // In base64 a bigger one would not fit in one frame to the core.
                Some(png) if png.len() > perch_core::browser_agent::PICTURE_MAX => {
                    Err("picture_too_large".into())
                }
                Some(png) => Ok(json!({
                    "png": base64::engine::general_purpose::STANDARD.encode(png),
                    "url": url.unwrap_or_default(),
                    "foreign": counts["foreign"],
                    "secrets": counts["secrets"],
                    "box": counts["box"],
                    "doc": counts["doc"],
                })),
                None => Err("no_picture".into()),
            });
        });
        let target = Retained::as_ptr(&web) as *mut AnyObject;
        let _: () = msg_send![target, takeSnapshotWithConfiguration: config_ptr, completionHandler: &*block];
    }
}

/// The page's declared icon, else the site's /favicon.ico; "" for a page with no origin (the desktop's).
const ICON_SCRIPT: &std::ffi::CStr = c"(() => { if (!location.origin.startsWith('http')) return ''; const link = document.querySelector('link[rel~=\"icon\"]') || document.querySelector('link[rel=\"apple-touch-icon\"]'); return link && link.href ? link.href : location.origin + '/favicon.ico'; })()";

/// A pane's corner radius (DECISIONS: `--radius-pane`).
const PANE_RADIUS: f64 = 8.;

impl WryPage {
    fn web(&self) -> *mut AnyObject {
        Retained::as_ptr(&self.web) as *mut AnyObject
    }

    fn send(&self, event: PageEvent) {
        let _ = self.events.unbounded_send((self.key.clone(), event));
    }

    /// The page's agent world, made on first use (`world`).
    fn world(&mut self) -> Option<Retained<AnyObject>> {
        if self.world.is_none() {
            // SAFETY: main thread; the class is looked up, not assumed.
            self.world = unsafe { content_world() };
        }
        self.world.clone()
    }

    /// What hands an agent command's outcome back to the window, tagged with this page and the request.
    fn answer(&self, request: &str) -> Done {
        let (events, key, request) = (self.events.clone(), self.key.clone(), request.to_string());
        let downloads = self.downloads.clone();
        let download_names = self.download_names.clone();
        let web = self.web() as usize;
        Box::new(move |mut result| {
            if let Ok(Value::Object(answer)) = &mut result {
                answer.insert("downloads".into(), json!(downloads.get()));
                answer.insert(
                    "downloadNames".into(),
                    json!(download_names.borrow().clone()),
                );
                // Dialogs answered for agents on this page so far (an action's effects are the new ones).
                let (count, latest) = super::unseen::notes(web as *mut AnyObject);
                answer.insert("dialogs".into(), json!(count));
                answer.insert("dialogNotes".into(), json!(latest));
            }
            let _ = events.unbounded_send((key, PageEvent::Answer { request, result }));
        })
    }

    /// `done` for a picture or PDF, once the page script (`script`, which counted before WebKit made it) has counted
    /// again: the answer as made when it finds the same other sites' frames and typed secret fields, else
    /// `page_changed`, as one that came or went meanwhile may be in it.
    /// ponytail: one shown and hidden again between the two counts is not seen; only WebKit's own trees could tell.
    fn recounted(&mut self, script: &str, done: Done) -> Done {
        let (web, world, script) = (self.web.clone(), self.world(), script.to_string());
        Box::new(move |made| match made {
            Ok(made) => {
                let script = recount_script(&script, &made);
                let again: Done = Box::new(move |again| done(counted_alike(made, again)));
                // SAFETY: WebKit answers on the main thread; the view is retained.
                unsafe {
                    evaluate_in_world(
                        Retained::as_ptr(&web) as *mut AnyObject,
                        world,
                        &script,
                        again,
                        false,
                    )
                }
            }
            Err(code) => done(Err(code)),
        })
    }

    /// The page sits under its toolbar: square at the top, rounded at the bottom like the panes beside it.
    fn round_bottom(&self) {
        // SAFETY: `web` is the live WKWebView; main thread; the layer is nil-checked.
        unsafe {
            let _: () = msg_send![self.web(), setWantsLayer: true];
            let layer: *mut AnyObject = msg_send![self.web(), layer];
            if layer.is_null() {
                return;
            }
            let flipped: Bool = msg_send![self.web(), isFlipped];
            // kCALayerMinXMinYCorner 1, MaxXMinY 2, MinXMaxY 4, MaxXMaxY 8; a flipped view's bottom is MaxY.
            let bottom: usize = if flipped.as_bool() { 4 | 8 } else { 1 | 2 };
            let _: () = msg_send![layer, setCornerRadius: PANE_RADIUS];
            let _: () = msg_send![layer, setMaskedCorners: bottom];
            let _: () = msg_send![layer, setMasksToBounds: true];
        }
    }
}

impl PageView for WryPage {
    fn set_frame(&mut self, frame: Frame) {
        let _ = self.view.set_bounds(rect(frame));
        // A parked page is no part of the window to VoiceOver either.
        let parked = frame.x >= super::PARKED;
        // SAFETY: main thread, live WKWebView (an NSView).
        unsafe {
            let _: () = msg_send![self.web(), setAccessibilityHidden: Bool::new(parked)];
            // A shown page keeps WebKit's switch on after an agent's action until the person uses the page.
            super::unseen::keep_keyboard(
                self.web(),
                parked || suppressing(self.web(), self.suppressed_at),
            );
        }
    }

    fn set_visible(&mut self, visible: bool) {
        let _ = self.view.set_visible(visible);
    }

    fn set_zoom(&mut self, zoom: f64) {
        self.zoom = zoom;
        let _ = self.view.zoom(zoom);
    }

    fn navigate(&mut self, url: &str) {
        if !navigable(url) {
            return;
        }
        let _ = self.view.load_url(url);
    }

    fn act(&mut self, action: Action) {
        let _ = match action {
            Action::Back => self.view.evaluate_script("history.back()"),
            Action::Forward => self.view.evaluate_script("history.forward()"),
            Action::Reload => self.view.reload(),
        };
    }

    fn focus(&mut self) {
        // SAFETY: main thread, live WKWebView; the window is nil-checked; a hidden page is never given keys.
        unsafe {
            if responder_in(self.web()) {
                return;
            }
            let hidden: Bool = msg_send![self.web(), isHiddenOrHasHiddenAncestor];
            let window: *mut AnyObject = msg_send![self.web(), window];
            if !hidden.as_bool() && !window.is_null() {
                let _: Bool = msg_send![window, makeFirstResponder: self.web()];
                // Only the person gives a page the keyboard (picking it, Enter in its bar).
                super::keys::give(self.web());
            }
        }
    }

    fn person_input_at(&self) -> Option<std::time::Instant> {
        super::keys::input_at(self.web())
    }

    fn agent_acted(&mut self) {
        super::keys::agent_acted(self.web());
        // A click that focuses a field, or a key, would otherwise make WebKit take the window's keyboard for the page.
        // SAFETY: main thread, live WKWebView.
        unsafe { super::unseen::keep_keyboard(self.web(), true) };
        self.suppressed_at = Some(std::time::Instant::now());
    }

    fn relax_keyboard(&mut self, parked: bool) {
        if !parked && self.suppressed_at.is_some() && !suppressing(self.web(), self.suppressed_at) {
            self.suppressed_at = None;
            // SAFETY: main thread, live WKWebView.
            unsafe { super::unseen::keep_keyboard(self.web(), false) };
        }
    }

    fn native_input(&self) -> bool {
        true
    }

    fn agent_dialogs(&mut self, answer: &str, origin: &str) {
        super::unseen::arm(self.web(), answer, origin);
    }

    fn history(&self) -> (Option<String>, Option<String>) {
        // SAFETY: the window calls this on the main thread; the WKWebView is alive (held).
        unsafe { history(&self.web) }
    }

    fn may_hold_keyboard(&self) -> bool {
        super::keys::may_hold(self.web())
    }

    fn lost_keyboard(&mut self) {
        super::keys::taken(self.web());
    }

    fn locate(&mut self, request: &str, script: &str) {
        let (done, world) = (self.answer(request), self.world());
        let web = self.web.clone();
        // Where Back and Forward would go, from WebKit's own history of the page, for the core to ask about.
        let with_history: Done = Box::new(move |answer| {
            done(answer.map(|mut answer| {
                if let Value::Object(fields) = &mut answer {
                    // SAFETY: WebKit answers the script on the main thread; the WKWebView is alive (held).
                    let (back, forward) = unsafe { history(&web) };
                    fields.insert("back".into(), json!(back));
                    fields.insert("forward".into(), json!(forward));
                    // Dialogs dismissed after their action settled: told with the next read of where the page is.
                    fields.insert(
                        "lateDialogs".into(),
                        json!(super::unseen::take_late(
                            Retained::as_ptr(&web) as *mut AnyObject
                        )),
                    );
                }
                answer
            }))
        });
        // SAFETY: main thread, live WKWebView.
        unsafe { evaluate_in_world(self.web(), world, script, with_history, false) }
    }

    fn has_focus(&self) -> bool {
        // SAFETY: main thread, live WKWebView.
        unsafe { responder_in(self.web()) }
    }

    fn release_focus(&mut self) -> bool {
        // SAFETY: main thread; both views are live (the parent outlives its pages).
        unsafe {
            if !responder_in(self.web()) {
                return false;
            }
            let window: *mut AnyObject = msg_send![self.web(), window];
            let _: Bool =
                msg_send![window, makeFirstResponder: self.parent.0.as_ptr() as *mut AnyObject];
            super::keys::taken(self.web());
            true
        }
    }

    fn snapshot(&mut self) {
        let (events, key) = (self.events.clone(), self.key.clone());
        let done = block2::RcBlock::new(move |image: *mut AnyObject, _error: *mut AnyObject| {
            // SAFETY: WebKit calls this once on the main thread with an NSImage or nil; every result is nil-checked.
            let Some(png) = (unsafe { png_of(image) }) else {
                return;
            };
            let _ = events.unbounded_send((key.clone(), PageEvent::Snapshot(Arc::new(png))));
        });
        // SAFETY: main thread, live WKWebView; WebKit copies the block.
        unsafe {
            let _: () = msg_send![self.web(), takeSnapshotWithConfiguration: std::ptr::null_mut::<AnyObject>(), completionHandler: &*done];
        }
    }

    fn poll_location(&mut self) {
        // WKWebView.URL is nil until a navigation commits; wry 0.55's `url()` unwraps it and aborts, so read it here.
        // SAFETY: main thread, live WKWebView; each result is nil-checked and copied at once.
        let (url, title) = unsafe {
            let url: *mut AnyObject = msg_send![self.web(), URL];
            let url = if url.is_null() {
                None
            } else {
                nsstring(msg_send![url, absoluteString])
            };
            (
                url,
                nsstring(msg_send![self.web(), title]).unwrap_or_default(),
            )
        };
        let Some(url) = url else { return };
        if super::address::web_url(&url).is_none() {
            self.send(PageEvent::Location {
                url,
                title,
                icon: String::new(),
            });
            return;
        }
        let (events, key) = (self.events.clone(), self.key.clone());
        let done = block2::RcBlock::new(move |result: *mut AnyObject, _error: *mut AnyObject| {
            // SAFETY: WebKit calls this on the main thread with the script's string result or nil.
            let icon = unsafe { nsstring(result) }.unwrap_or_default();
            let event = PageEvent::Location {
                url: url.clone(),
                title: title.clone(),
                icon,
            };
            let _ = events.unbounded_send((key.clone(), event));
        });
        // SAFETY: main thread, live WKWebView; WebKit copies the block and retains the script.
        unsafe {
            let script: *mut AnyObject =
                msg_send![class!(NSString), stringWithUTF8String: ICON_SCRIPT.as_ptr()];
            let _: () =
                msg_send![self.web(), evaluateJavaScript: script, completionHandler: &*done];
        }
    }

    fn evaluate(&mut self, request: &str, script: &str) {
        let (done, world) = (self.answer(request), self.world());
        let (web, zoom) = (self.web.clone(), self.zoom);
        let call = perch_core::browser_agent::call_of(script);
        let (again_world, again_call) = (world.clone(), call.clone());
        // What the script planned as real input is sent now, and the agent is told it was real (not synthetic).
        let done: Done = Box::new(move |result| {
            let Ok(Value::Object(mut answer)) = result else {
                return done(result);
            };
            let Some(plan) = answer.remove("plan") else {
                return done(Ok(Value::Object(answer)));
            };
            let page = Retained::as_ptr(&web) as *mut AnyObject;
            // SAFETY (all sends): WebKit answers the script on the main thread; the WKWebView is alive (held).
            let plan = super::input::plan_of(&plan);
            let refused =
                |code: &str| Ok(json!({ "ok": false, "error": code, "mayHaveStarted": false }));
            match plan {
                // A double click: the first click, then the page is asked again whether the same element is under the
                // same point; the second is sent only if it is, else nothing more is (a native menu must not open).
                Some(super::input::Plan::Click {
                    at,
                    clicks: 2,
                    from: 1,
                    flags,
                }) => {
                    let first = super::input::Plan::Click {
                        at,
                        clicks: 1,
                        from: 1,
                        flags,
                    };
                    if let Err(code) = unsafe { super::input::send(page, &first, zoom) } {
                        return done(refused(code));
                    }
                    let Some(mut call) = again_call else {
                        return done(refused("no_native_input"));
                    };
                    call["recheck"] = json!({ "x": at.x, "y": at.y });
                    let script = perch_core::browser_agent::page_script(&call);
                    let second: Done = Box::new(move |again| {
                        let planned = match &again {
                            Ok(again) if again["ok"] == json!(true) => {
                                super::input::plan_of(&again["plan"])
                            }
                            _ => None,
                        };
                        match planned {
                            Some(plan) => match unsafe { super::input::send(page, &plan, zoom) } {
                                Ok(()) => {
                                    answer.insert("synthetic".into(), json!(false));
                                    done(Ok(Value::Object(answer)))
                                }
                                Err(code) => done(Ok(
                                    json!({ "ok": false, "error": code, "mayHaveStarted": true }),
                                )),
                            },
                            // The page said it moved, or could not be asked: what the first click did is left.
                            None => done(match again {
                                Ok(Value::Object(refusal)) if refusal["ok"] == json!(false) => {
                                    Ok(Value::Object(refusal))
                                }
                                _ => Ok(
                                    json!({ "ok": false, "error": "moved", "mayHaveStarted": true }),
                                ),
                            }),
                        }
                    });
                    // SAFETY: main thread, live WKWebView.
                    unsafe { evaluate_in_world(page, again_world, &script, second, true) }
                }
                Some(plan) => match unsafe { super::input::send(page, &plan, zoom) } {
                    Ok(()) => {
                        answer.insert("synthetic".into(), json!(false));
                        done(Ok(Value::Object(answer)))
                    }
                    Err(code) => done(refused(code)),
                },
                None => done(refused("no_native_input")),
            }
        });
        // A list the page draws when it likes is waited for in the script, which answers when it has chosen.
        let asynchronous = call.is_some_and(|call| call["action"] == "select");
        // SAFETY: main thread, live WKWebView.
        unsafe { evaluate_in_world(self.web(), world, script, done, asynchronous) }
    }

    fn picture(&mut self, request: &str, script: &str, zoom: f64) {
        let agents = !request.starts_with(super::design::REQUEST);
        let answer = self.answer(request);
        let (done, world) = (self.recounted(script, answer), self.world());
        let web = self.web.clone();
        let found: Done = Box::new(move |answer| {
            let found = answer.and_then(|answer| {
                let counts = json!({ "foreign": answer["foreign"], "secrets": answer["secrets"], "box": answer["box"], "doc": answer["doc"] });
                let rect = element_rect(&answer, zoom)?;
                if agents {
                    nothing_withheld(&answer)?;
                }
                Ok((rect, counts))
            });
            match found {
                // SAFETY: WebKit answers the script on the main thread.
                Ok((rect, counts)) => unsafe { take_picture(web, rect, counts, done) },
                Err(code) => done(Err(code)),
            }
        });
        // SAFETY: main thread, live WKWebView.
        unsafe { evaluate_in_world(self.web(), world, script, found, false) }
    }

    fn highlight(&mut self, rect: Option<Frame>) {
        // SAFETY: main thread; the WKWebView is live; the overlay is made here, nil-checked, and retained by us and by
        // its superview while shown.
        unsafe {
            if let Some(old) = self.highlight.take() {
                let _: () = msg_send![&*old, removeFromSuperview];
            }
            let Some(rect) = rect else { return };
            let flipped: Bool = msg_send![self.web(), isFlipped];
            let bounds: CgRect = msg_send![self.web(), bounds];
            let (width, height) = (
                f64::from(rect.width).max(1.),
                f64::from(rect.height).max(1.),
            );
            let y = if flipped.as_bool() {
                f64::from(rect.y)
            } else {
                bounds.size.height - f64::from(rect.y) - height
            };
            let frame = CgRect {
                origin: CgPoint {
                    x: f64::from(rect.x),
                    y,
                },
                size: CgSize { width, height },
            };
            let made: *mut AnyObject = msg_send![class!(NSView), alloc];
            let view: *mut AnyObject = msg_send![made, initWithFrame: frame];
            let Some(view) = Retained::from_raw(view) else {
                return;
            };
            let _: () = msg_send![&*view, setWantsLayer: Bool::YES];
            let layer: *mut AnyObject = msg_send![&*view, layer];
            if !layer.is_null() {
                let colour = |alpha: f64| -> *mut CgColor {
                    let ns: *mut AnyObject = msg_send![class!(NSColor), colorWithSRGBRed: 0.92f64, green: 0.25f64, blue: 0.2f64, alpha: alpha];
                    msg_send![ns, CGColor]
                };
                let _: () = msg_send![layer, setBorderWidth: 2.0f64];
                let _: () = msg_send![layer, setBorderColor: colour(1.0)];
                let _: () = msg_send![layer, setBackgroundColor: colour(0.12)];
            }
            let _: () = msg_send![self.web(), addSubview: &*view];
            self.highlight = Some(view);
        }
    }

    fn network(&mut self, request: &str, script: &str) {
        let (mut done, world) = (self.answer(request), self.world());
        if let Some(capture) = &self.capture {
            done = capture.with_navigation(done);
        }
        // SAFETY: main thread, live WKWebView.
        unsafe { evaluate_in_world(self.web(), world, script, done, false) }
    }

    fn pdf(&mut self, request: &str, script: &str) {
        let answer = self.answer(request);
        let (done, world) = (self.recounted(script, answer), self.world());
        let web = self.web.clone();
        let counted: Done = Box::new(move |answer| match answer {
            Ok(answer) if answer["ok"] == json!(true) => {
                if let Err(code) = nothing_withheld(&answer) {
                    return done(Err(code));
                }
                let counts = json!({ "foreign": answer["foreign"], "secrets": answer["secrets"], "doc": answer["doc"] });
                // SAFETY: WebKit answers the script on the main thread.
                unsafe { super::capture::make_pdf(web, counts, done) }
            }
            Ok(answer) => done(Err(answer["error"]
                .as_str()
                .unwrap_or("engine_error")
                .to_string())),
            Err(code) => done(Err(code)),
        });
        // SAFETY: main thread, live WKWebView.
        unsafe { evaluate_in_world(self.web(), world, script, counted, false) }
    }

    fn find(&mut self, query: &str, backwards: bool) {
        let (events, name, asked) = (self.events.clone(), self.name.clone(), query.to_string());
        let done = Box::new(move |found| {
            let event = PageEvent::Found {
                query: asked,
                found,
            };
            let _ = events.unbounded_send((name.borrow().clone(), event));
        });
        // SAFETY: main thread, live WKWebView.
        unsafe { super::webkit::find(self.web(), query, backwards, done) }
    }

    fn rename(&mut self, key: &str) {
        self.key = key.into();
        *self.name.borrow_mut() = key.into();
    }

    fn set_inspectable(&mut self, on: bool) {
        // SAFETY: main thread, live WKWebView; `isInspectable` exists from macOS 13.3, and is looked up first.
        unsafe {
            let responds: Bool = msg_send![self.web(), respondsToSelector: sel!(setInspectable:)];
            if responds.as_bool() {
                let _: () = msg_send![self.web(), setInspectable: on];
            }
        }
    }

    fn set_appearance(&mut self, dark: Option<bool>) {
        // SAFETY: main thread, live WKWebView, an NSView; a nil appearance follows the window's (the system's).
        unsafe {
            let appearance: *mut AnyObject = match dark {
                None => std::ptr::null_mut(),
                Some(dark) => {
                    let name = if dark {
                        "NSAppearanceNameDarkAqua"
                    } else {
                        "NSAppearanceNameAqua"
                    };
                    let name = objc2_foundation::NSString::from_str(name);
                    msg_send![class!(NSAppearance), appearanceNamed: &*name]
                }
            };
            let _: () = msg_send![self.web(), setAppearance: appearance];
        }
    }

    fn close(mut self: Box<Self>) {
        self.release_focus();
        super::keys::forget(self.web());
        // Its late dialog notes go with it: a later view at the same address is another page.
        super::unseen::take_late(self.web());
        // A released WKWebView leaves its WebContent process (tens of MB) running for the life of the app; the
        // private `_close` ends it within a second (measured). Guarded: without it the view is just released.
        // SAFETY: main thread, live WKWebView; the selector takes no arguments and returns nothing.
        unsafe {
            let responds: Bool = msg_send![self.web(), respondsToSelector: sel!(_close)];
            if responds.as_bool() {
                let _: () = msg_send![self.web(), _close];
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_element_picture_is_clipped_to_the_viewport_and_zoomed() {
        let answer = json!({ "ok": true, "box": [-10, 20, 110, 30], "viewport": [80, 600] });
        let rect = element_rect(&answer, 2.).unwrap();
        assert_eq!((rect.origin.x, rect.origin.y), (0., 40.));
        assert_eq!((rect.size.width, rect.size.height), (160., 60.));
        let off = json!({ "ok": true, "box": [0, 900, 10, 10], "viewport": [80, 600] });
        assert_eq!(element_rect(&off, 1.).unwrap_err(), "not_in_view");
        let stale = json!({ "ok": false, "error": "stale_ref" });
        assert_eq!(element_rect(&stale, 1.).unwrap_err(), "stale_ref");
    }

    #[test]
    fn the_window_takes_no_picture_of_another_sites_frame_or_a_secret_field() {
        let counted = |foreign: Value, secrets: Value| json!({ "ok": true, "foreign": foreign, "secrets": secrets });
        assert_eq!(nothing_withheld(&counted(json!(0), json!(0))), Ok(()));
        assert_eq!(
            nothing_withheld(&counted(json!(1), json!(0))).unwrap_err(),
            "needs_consent"
        );
        assert_eq!(
            nothing_withheld(&counted(json!(0), json!(2))).unwrap_err(),
            "secret_field"
        );
        // A count the page did not give is not taken for none.
        assert_eq!(
            nothing_withheld(&json!({ "ok": true })).unwrap_err(),
            "needs_consent"
        );
        assert_eq!(
            nothing_withheld(&counted(json!(0), Value::Null)).unwrap_err(),
            "secret_field"
        );
    }

    #[test]
    fn a_picture_or_pdf_is_kept_only_when_the_second_count_matches() {
        let made = json!({ "pdf": "JVBERi0=", "foreign": 0, "secrets": 0 });
        let again = |foreign: u64, secrets: u64| {
            Ok(json!({ "ok": true, "foreign": foreign, "secrets": secrets }))
        };
        assert_eq!(counted_alike(made.clone(), again(0, 0)), Ok(made.clone()));
        assert_eq!(
            counted_alike(made.clone(), again(0, 1)).unwrap_err(),
            "page_changed"
        );
        assert_eq!(
            counted_alike(made.clone(), again(1, 0)).unwrap_err(),
            "page_changed"
        );
        let pictured = json!({ "png": "iVBO", "foreign": 0, "secrets": 0, "box": [0, 40, 100, 20], "doc": "d1" });
        let navigated = Ok(
            json!({ "ok": true, "foreign": 0, "secrets": 0, "box": [0, 40, 100, 20], "doc": "d2" }),
        );
        assert_eq!(
            counted_alike(pictured.clone(), navigated).unwrap_err(),
            "page_changed",
            "a page that loaded another document meanwhile"
        );
        let still = Ok(
            json!({ "ok": true, "foreign": 0, "secrets": 0, "box": [0, 40, 100, 20], "doc": "d1" }),
        );
        assert_eq!(counted_alike(pictured.clone(), still), Ok(pictured.clone()));
        // The second count of a picture is over the box it was taken of, not the element's box now.
        let script = recount_script("whole page", &pictured);
        assert!(script.starts_with(perch_core::browser_agent::PAGE_SCRIPT));
        let call = &script[perch_core::browser_agent::PAGE_SCRIPT.len()..];
        let call: Value = serde_json::from_str(&call[1..call.len() - 1]).unwrap();
        assert_eq!(call, json!({ "verb": "box", "area": [0, 40, 100, 20] }));
        assert_eq!(recount_script("whole page", &made), "whole page");
        let gone = Ok(json!({ "ok": false, "error": "stale_ref" }));
        assert_eq!(
            counted_alike(made.clone(), gone).unwrap_err(),
            "page_changed"
        );
        assert_eq!(
            counted_alike(made, Err("engine_error".into())).unwrap_err(),
            "engine_error"
        );
    }

    #[test]
    fn a_popup_takes_the_page_only_where_the_page_may_go() {
        for ok in ["https://a.test/", "http://localhost:3000/", "about:blank"] {
            assert!(popup_opens(ok), "{ok}");
        }
        // A frame may hold these, but a page may not become one by opening a window.
        for refused in [
            "data:text/html,<form>",
            "blob:https://a.test/1",
            "about:srcdoc",
            "file:///etc/hosts",
            "javascript:alert(1)",
        ] {
            assert!(!popup_opens(refused), "{refused}");
        }
    }

    #[test]
    fn frames_may_load_the_web_and_inline_content_only() {
        for ok in [
            "https://a.test/",
            "http://localhost:3000/",
            "about:blank",
            "about:srcdoc",
            "data:text/html,x",
            "blob:https://a.test/1",
        ] {
            assert!(frame_navigation_allowed(ok), "{ok}");
        }
        for refused in [
            "perch://open?x",
            "mailto:a@b",
            "javascript:alert(1)",
            "file:///no/such/file",
            "file:///etc/hosts",
            "slack://open",
            "ftp://x/",
        ] {
            assert!(!frame_navigation_allowed(refused), "{refused}");
        }
    }
}
