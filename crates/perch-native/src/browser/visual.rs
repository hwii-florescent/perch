//! A page an agent showed in the chat (`perch show` of an HTML file, kind `html`; DECISIONS 2026-12-01), in a WebKit
//! view of its own, beside the chat. GPUI runs no script, so this is the one place a page an agent wrote runs.
//!
//! A visual's tab id is the web's file tab key of kind `visual` (`fileTabKey`): `<workspace id>\n\0visual\n<id>`,
//! this window's only (the core never shares it, `shared_tabs::shareable`). Its view is made the first time the tab is
//! drawn and dropped when the tab closes, which ends its WebContent process: closing is how its memory comes back
//! (the browser pane's +100 MB budget, `scripts/measure-native-memory.sh`).
//!
//! What the view may do (`view::create`, macOS), as the web's frame does (`VisualFrame.tsx`):
//! - a non-persistent data store (`with_incognito`): no cookies, storage or logins of the person's, none kept;
//! - two addresses, both served by its scheme handler and nothing else ([`answer`]): `perch-visual://page/<id as hex>`
//!   is a document with no script that frames the page with `sandbox="allow-scripts"` and may frame nothing else, and
//!   `…/page` is the core's served copy (`GET visual?id=`, bootstrap and Perch's libraries in place) under the core's
//!   own policy, `perch_core::visuals::HTML_CSP` (no network). The frame's sandbox gives the page an opaque origin
//!   (WebKit does not apply a policy's `sandbox` to a view's own document);
//! - each of those loads once ([`may_navigate`]): a link, `location` or reload is refused; popups and downloads are
//!   refused;
//! - one message channel, the bootstrap's (`window.ipc`, given to the framed page by [`CHANNEL`]), read as data
//!   ([`asked`]): a size report (unused here: a tab fills its pane) and a request to open a web link, honoured only
//!   within [`PRESS_WINDOW`] of a press in the view ([`Visuals::press`], from the window's mouse monitor).
//!
//! [`Visuals`] holds the views and has them follow what was drawn, as `Browsers` does for pages: each frame the window
//! begins, each visual slot drawn records its place, and the end shows, moves or hides the views. Under a cover (a
//! menu, a dialog) a view is hidden, since it would draw over it.

use super::Frame;
use std::collections::HashMap;
use std::time::{Duration, Instant};

/// What follows a visual tab id's workspace (`fileTabKey`'s kind marker).
const VISUAL: &str = "\0visual\n";
/// The scheme a view loads its one page from.
pub const SCHEME: &str = "perch-visual";
/// How long after a press in the view a link it asks for is opened.
pub const PRESS_WINDOW: Duration = Duration::from_secs(5);
/// The bounds a size report is clamped to, as the web's frame clamps it.
pub const MIN_HEIGHT: u32 = 80;
pub const MAX_HEIGHT: u32 = 2000;
/// The most bytes of a page the view takes from the core: the core's own cap and Perch's largest library, with room.
pub const MAX_PAGE_BYTES: u64 = 16 * 1024 * 1024;

/// Visual `id`'s tab in `workspace`.
pub fn tab_id(workspace: &str, id: &str) -> String {
    format!("{workspace}\n{VISUAL}{id}")
}

/// The visual a tab shows, if it is a visual's tab.
pub fn visual_of(tab: &str) -> Option<&str> {
    tab.split_once('\n')?
        .1
        .strip_prefix(VISUAL)
        .filter(|id| !id.is_empty())
}

/// Whether `tab` is a visual's tab.
pub fn is_visual_tab(tab: &str) -> bool {
    visual_of(tab).is_some()
}

/// The address a view of visual `id` loads: the document that frames its page.
pub fn address(id: &str) -> String {
    let hex: String = id.bytes().map(|b| format!("{b:02x}")).collect();
    format!("{SCHEME}://page/{hex}")
}

/// The framed page's address, under the view's `own` address.
fn page_address(own: &str) -> String {
    format!("{own}/page")
}

/// The bootstrap's channel in every frame, the framed page's too (wry gives the view's own document only).
pub const CHANNEL: &str = "if(!window.ipc)Object.defineProperty(window,'ipc',{value:Object.freeze({postMessage:function(s){\
window.webkit.messageHandlers.ipc.postMessage(String(s))}})});";

/// What the view's own document is: no script, a policy that lets it frame only its page, and that frame.
fn frame_document(own: &str) -> Vec<u8> {
    format!(
        "<!doctype html><html><head><meta charset=\"utf-8\">\
<meta http-equiv=\"Content-Security-Policy\" content=\"{policy}\"><meta name=\"color-scheme\" content=\"light dark\">\
<style>html,body{{margin:0;height:100%;overflow:hidden}}iframe{{display:block;border:0;width:100%;height:100%}}</style>\
</head><body><iframe sandbox=\"allow-scripts\" referrerpolicy=\"no-referrer\" src=\"{page}\"></iframe></body></html>",
        policy = FRAME_POLICY,
        page = page_address(own),
    )
    .into_bytes()
}

/// The view's own document's policy: nothing but its style and the frame.
const FRAME_POLICY: &str = "default-src 'none'; style-src 'unsafe-inline'; frame-src perch-visual:";

/// Whether a view whose address is `own` may go to `url`; `loads` holds what it has loaded. Its own document, then its
/// framed page, each once; afterwards only a jump within one (`#`), which loads nothing.
pub fn may_navigate(own: &str, url: &str, loads: &mut Vec<String>) -> bool {
    let page = page_address(own);
    let first = match loads.len() {
        0 => url == own,
        1 => url == page,
        _ => false,
    };
    if first {
        loads.push(url.to_string());
        return true;
    }
    url.split_once('#')
        .is_some_and(|(at, _)| loads.iter().any(|loaded| loaded == at))
}

/// What a page asks through the bootstrap's channel.
#[derive(Clone, Debug, PartialEq)]
pub enum Asked {
    /// Its height in CSS pixels, clamped to [`MIN_HEIGHT`]..=[`MAX_HEIGHT`].
    Size(u32),
    /// A web link (https only) the person pressed.
    Link(String),
}

/// What `body` (a message the page posted) asks, or None for anything but the bootstrap's two shapes.
pub fn asked(body: &str) -> Option<Asked> {
    let value: serde_json::Value = serde_json::from_str(body).ok()?;
    match value["perch"].as_str()? {
        "size" => {
            let height = value["height"].as_f64().filter(|h| h.is_finite())?;
            Some(Asked::Size(
                height.round().clamp(MIN_HEIGHT as f64, MAX_HEIGHT as f64) as u32,
            ))
        }
        "link" => {
            let href = value["href"].as_str()?;
            // https only, as `handoff::open_link` opens and the web asks: never the page's own address
            // (`perch-visual:`) nor Perch's core, which this app reaches over plain http.
            let web = href
                .get(..8)
                .is_some_and(|s| s.eq_ignore_ascii_case("https://"));
            let plain = !href.chars().any(|c| c.is_control() || c.is_whitespace());
            (web && plain && href.len() <= 4096).then(|| Asked::Link(href.to_string()))
        }
        _ => None,
    }
}

/// The scheme handler's answer: status, headers and body.
#[derive(Debug, PartialEq)]
pub struct Answer {
    pub status: u16,
    pub headers: Vec<(&'static str, String)>,
    pub body: Vec<u8>,
}

/// The answer for a request of `url` to the view whose address is `own`: its document framing the page; the page
/// (`fetched` from the core) under the core's own policy, or a plain note when the core has no page; nothing for any
/// other address.
pub fn answer(own: &str, url: &str, fetched: impl FnOnce() -> anyhow::Result<Vec<u8>>) -> Answer {
    let headers = |kind: &str, policy: &str| {
        vec![
            ("content-type", kind.to_string()),
            ("content-security-policy", policy.to_string()),
            ("referrer-policy", "no-referrer".into()),
            ("x-content-type-options", "nosniff".into()),
            ("cache-control", "no-store".into()),
        ]
    };
    let headers = |kind: &str| headers(kind, perch_core::visuals::HTML_CSP);
    if url == own {
        return Answer {
            status: 200,
            headers: vec![
                ("content-type", "text/html; charset=utf-8".into()),
                ("content-security-policy", FRAME_POLICY.into()),
                ("referrer-policy", "no-referrer".into()),
                ("x-content-type-options", "nosniff".into()),
                ("cache-control", "no-store".into()),
            ],
            body: frame_document(own),
        };
    }
    if url != page_address(own) {
        return Answer {
            status: 404,
            headers: headers("text/plain; charset=utf-8"),
            body: Vec::new(),
        };
    }
    // Only a page the core served (its policy and Perch's bootstrap first) is run: any other visual (an SVG, say) is
    // not a page.
    let page = |body: &[u8]| {
        body.strip_prefix(b"<!DOCTYPE html>".as_slice())
            .is_some_and(|rest| rest.starts_with(perch_core::visuals::BOOTSTRAP.as_bytes()))
    };
    Answer {
        status: 200,
        headers: headers("text/html; charset=utf-8"),
        body: match fetched() {
            Ok(body) if page(&body) => body,
            _ => perch_core::visuals::MISSING_PAGE.as_bytes().to_vec(),
        },
    }
}

/// A view of one visual, as the window drives it.
pub trait VisualView {
    fn set_frame(&mut self, frame: Frame);
    fn set_visible(&mut self, visible: bool);
    /// The colour scheme its page's `prefers-color-scheme` follows.
    fn set_light(&mut self, light: bool);
    /// Whether WebKit made it: a view that could not be made is not live, and its pane says so.
    fn made(&self) -> bool {
        true
    }
}

/// A view that could not be made (the reason went to stderr).
pub struct Gone;

impl VisualView for Gone {
    fn set_frame(&mut self, _: Frame) {}
    fn set_visible(&mut self, _: bool) {}
    fn set_light(&mut self, _: bool) {}
    fn made(&self) -> bool {
        false
    }
}

/// Makes views: the window's real WebKit views (`view_for`, macOS), or a test's.
pub trait VisualFactory {
    /// A view of visual `id` for tab `key`, at `frame`, in a light or dark colour scheme.
    fn create(&mut self, key: &str, id: &str, frame: Frame, light: bool) -> Box<dyn VisualView>;
}

/// The window's visual views.
pub struct Visuals {
    factory: Box<dyn VisualFactory>,
    views: HashMap<String, Box<dyn VisualView>>,
    /// Where each visual slot was drawn this frame.
    drawn: HashMap<String, Frame>,
    /// Where each view is on screen, as of the last frame.
    shown: Vec<(String, Frame)>,
    /// The last press in each view.
    pressed: HashMap<String, Instant>,
    /// The theme's colour scheme, which every view follows ([`Visuals::set_light`]).
    light: bool,
}

impl Visuals {
    pub fn new(factory: Box<dyn VisualFactory>) -> Self {
        Visuals {
            factory,
            views: HashMap::new(),
            drawn: HashMap::new(),
            shown: Vec::new(),
            pressed: HashMap::new(),
            light: false,
        }
    }

    /// The theme is light (or dark): every view, and each one made later, follows it.
    pub fn set_light(&mut self, light: bool) {
        if light != self.light {
            self.light = light;
            self.views
                .values_mut()
                .for_each(|view| view.set_light(light));
        }
    }

    /// A frame starts: nothing is drawn yet.
    pub fn begin_frame(&mut self) {
        self.drawn.clear();
    }

    /// Tab `key`'s slot was drawn at `frame`.
    pub fn painted(&mut self, key: &str, frame: Frame) {
        self.drawn.insert(key.to_string(), frame);
    }

    /// The frame is drawn: each drawn visual's view is made (the first time) and placed, shown unless `cover`; every
    /// other view is hidden. True when a view was made.
    pub fn end_frame(&mut self, cover: bool) -> bool {
        let mut made = false;
        let mut shown = Vec::new();
        for (key, frame) in &self.drawn {
            let Some(id) = visual_of(key) else { continue };
            if frame.tiny() {
                // Too small to show: hidden, as one not drawn.
                if let Some(view) = self.views.get_mut(key) {
                    view.set_visible(false);
                }
                continue;
            }
            let view = self.views.entry(key.clone()).or_insert_with(|| {
                made = true;
                self.factory.create(key, id, *frame, self.light)
            });
            view.set_frame(*frame);
            view.set_visible(!cover);
            if !cover {
                shown.push((key.clone(), *frame));
            }
        }
        for (key, view) in &mut self.views {
            if !self.drawn.contains_key(key) {
                view.set_visible(false);
            }
        }
        self.shown = shown;
        made
    }

    /// Tab `key` closed: its view goes, and WebKit with it once it was the last.
    pub fn close(&mut self, key: &str) {
        self.views.remove(key);
        self.pressed.remove(key);
    }

    /// Only the visuals `open` keeps stay (tabs closed from anywhere).
    pub fn retain(&mut self, open: impl Fn(&str) -> bool) {
        self.views.retain(|key, _| open(key));
        self.pressed.retain(|key, _| open(key));
    }

    /// How many views are alive.
    pub fn live_views(&self) -> usize {
        self.views.values().filter(|view| view.made()).count()
    }

    /// Whether tab `key`'s view could not be made. Closing the tab forgets it, so opening the page again tries again.
    pub fn failed(&self, key: &str) -> bool {
        self.views.get(key).is_some_and(|view| !view.made())
    }

    /// Where the views are on screen, as of the last frame.
    pub fn frames(&self) -> &[(String, Frame)] {
        &self.shown
    }

    /// A press at `(x, y)` in the window (points, origin top left): the view under it, if any, was pressed now.
    pub fn press(&mut self, x: f64, y: f64) {
        self.press_at(x, y, Instant::now());
    }

    fn press_at(&mut self, x: f64, y: f64, at: Instant) {
        let (x, y) = (x as f32, y as f32);
        let under = self
            .shown
            .iter()
            .find(|(_, f)| x >= f.x && x < f.x + f.width && y >= f.y && y < f.y + f.height);
        if let Some((key, _)) = under {
            self.pressed.insert(key.clone(), at);
        }
    }

    /// Whether view `key` was pressed within [`PRESS_WINDOW`], using the press up: one press opens one link.
    pub fn take_press(&mut self, key: &str) -> bool {
        self.pressed
            .remove(key)
            .is_some_and(|at| at.elapsed() < PRESS_WINDOW)
    }
}

#[cfg(target_os = "macos")]
pub use view::{FetchPage, WryVisuals};

#[cfg(target_os = "macos")]
mod view {
    use super::{answer, asked, may_navigate, Asked, Frame, VisualFactory, VisualView};
    use futures::channel::mpsc::UnboundedSender;
    use objc2::rc::Retained;
    use objc2::runtime::AnyObject;
    use objc2::runtime::Bool;
    use objc2::{class, msg_send, sel};
    use raw_window_handle::{
        AppKitWindowHandle, HandleError, HasWindowHandle, RawWindowHandle, WindowHandle,
    };
    use std::cell::RefCell;
    use std::ffi::c_void;
    use std::ptr::NonNull;
    use std::rc::Rc;
    use std::sync::Arc;
    use wry::dpi::{LogicalPosition, LogicalSize};
    use wry::{NewWindowResponse, WebViewBuilder, WebViewExtMacOS};

    /// Reads a visual's served page from the core (`Core::fetch_visual`), off the main thread.
    pub type FetchPage = Arc<dyn Fn(&str) -> anyhow::Result<Vec<u8>> + Send + Sync>;

    #[derive(Clone, Copy)]
    struct Parent(NonNull<c_void>);

    impl HasWindowHandle for Parent {
        fn window_handle(&self) -> Result<WindowHandle<'_>, HandleError> {
            let raw = RawWindowHandle::AppKit(AppKitWindowHandle::new(self.0));
            // SAFETY: the window's view outlives its visuals: the window drops them before it goes.
            Ok(unsafe { WindowHandle::borrow_raw(raw) })
        }
    }

    /// Real WebKit views over one window.
    pub struct WryVisuals {
        parent: Parent,
        fetch: FetchPage,
        asks: UnboundedSender<(String, Asked)>,
    }

    impl WryVisuals {
        /// `window`: the GPUI window views go over (None where it has no AppKit view); `fetch` reads a page; what
        /// a page asks goes to `asks`, tagged with its tab.
        pub fn new(
            window: &impl HasWindowHandle,
            fetch: FetchPage,
            asks: UnboundedSender<(String, Asked)>,
        ) -> Option<Self> {
            let RawWindowHandle::AppKit(handle) = window.window_handle().ok()?.as_raw() else {
                return None;
            };
            Some(WryVisuals {
                parent: Parent(handle.ns_view),
                fetch,
                asks,
            })
        }
    }

    fn rect(frame: Frame) -> wry::Rect {
        wry::Rect {
            position: LogicalPosition::new(frame.x as f64, frame.y as f64).into(),
            size: LogicalSize::new(frame.width as f64, frame.height as f64).into(),
        }
    }

    impl VisualFactory for WryVisuals {
        fn create(
            &mut self,
            key: &str,
            id: &str,
            frame: Frame,
            light: bool,
        ) -> Box<dyn VisualView> {
            let own = super::address(id);
            let loads = Rc::new(RefCell::new(Vec::new()));
            let (fetch, page_id, served) = (self.fetch.clone(), id.to_string(), own.clone());
            let (asks, tab) = (self.asks.clone(), key.to_string());
            let navigation_own = own.clone();
            let builder = WebViewBuilder::new()
                .with_bounds(rect(frame))
                .with_focused(false)
                .with_incognito(true)
                .with_devtools(false)
                .with_clipboard(false)
                .with_autoplay(false)
                .with_back_forward_navigation_gestures(false)
                .with_asynchronous_custom_protocol(
                    super::SCHEME.into(),
                    move |_, request, responder| {
                        let (fetch, id, own) = (fetch.clone(), page_id.clone(), served.clone());
                        let url = request.uri().to_string();
                        std::thread::spawn(move || {
                            let found = answer(&own, &url, || fetch(&id));
                            let mut response = wry::http::Response::builder().status(found.status);
                            for (name, value) in found.headers {
                                response = response.header(name, value);
                            }
                            if let Ok(response) = response.body(found.body) {
                                responder.respond(response);
                            }
                        });
                    },
                )
                .with_navigation_handler(move |url| {
                    may_navigate(&navigation_own, &url, &mut loads.borrow_mut())
                })
                .with_initialization_script_for_main_only(super::CHANNEL, false)
                .with_new_window_req_handler(|_, _| NewWindowResponse::Deny)
                .with_ipc_handler(move |request| {
                    if let Some(what) = asked(request.body()) {
                        let _ = asks.unbounded_send((tab.clone(), what));
                    }
                });
            // Built with nothing loaded: WebRTC, capture and connection hints go off first, then the page loads.
            match builder.build_as_child(&self.parent) {
                Ok(view) => {
                    let web = view.webview();
                    let raw = Retained::as_ptr(&web) as *mut AnyObject;
                    // SAFETY: main thread, the live WKWebView.
                    if !unsafe { no_side_channels(raw) } {
                        eprintln!(
                            "perch-native: WebKit would not turn WebRTC or connection hints off, so the page is not shown"
                        );
                        return Box::new(super::Gone);
                    }
                    // SAFETY: as above.
                    unsafe { set_scheme(raw, light) };
                    if let Err(error) = view.load_url(&own) {
                        eprintln!("perch-native: a page could not be loaded: {error}");
                        return Box::new(super::Gone);
                    }
                    let page = Page { view };
                    // wry gives a new view the keyboard even when told not to.
                    page.release_focus();
                    Box::new(page)
                }
                Err(error) => {
                    eprintln!("perch-native: a page could not be shown: {error}");
                    Box::new(super::Gone)
                }
            }
        }
    }

    /// The view's WebRTC (peer connections), media capture, connection hints (`<link rel=preconnect>`) and DNS
    /// prefetching off, before its page loads: no page policy governs any of them, and each reaches the network (STUN,
    /// TURN, a connection, a lookup) from a page that may reach nothing. True only when WebKit says peer connections
    /// and connection hints are off.
    ///
    /// # Safety
    /// `web` is a live `WKWebView`; main thread.
    unsafe fn no_side_channels(web: *mut AnyObject) -> bool {
        unsafe {
            let configuration: *mut AnyObject = msg_send![web, configuration];
            if configuration.is_null() {
                return false;
            }
            // The view's own preferences, which a configuration's copy shares.
            let preferences: *mut AnyObject = msg_send![configuration, preferences];
            let can = |selector| -> bool {
                let can: Bool = msg_send![preferences, respondsToSelector: selector];
                can.as_bool()
            };
            if preferences.is_null()
                || !can(sel!(_setPeerConnectionEnabled:))
                || !can(sel!(_peerConnectionEnabled))
            {
                return false;
            }
            let _: () = msg_send![preferences, _setPeerConnectionEnabled: Bool::NO];
            if can(sel!(_setMediaDevicesEnabled:)) {
                let _: () = msg_send![preferences, _setMediaDevicesEnabled: Bool::NO];
            }
            if can(sel!(_setMediaStreamEnabled:)) {
                let _: () = msg_send![preferences, _setMediaStreamEnabled: Bool::NO];
            }
            if can(sel!(_setDNSPrefetchingEnabled:)) {
                let _: () = msg_send![preferences, _setDNSPrefetchingEnabled: Bool::NO];
            }
            let peers: Bool = msg_send![preferences, _peerConnectionEnabled];
            !peers.as_bool() && no_hints(preferences)
        }
    }

    /// WebKit's `LinkPreconnect` feature off in `preferences`: WebKit opens a connection for a preconnect hint without
    /// asking the page policy. True when WebKit says it is off.
    ///
    /// # Safety
    /// `preferences` is a live `WKPreferences`; main thread.
    unsafe fn no_hints(preferences: *mut AnyObject) -> bool {
        unsafe {
            let class = class!(WKPreferences);
            let listed: Bool = msg_send![class, respondsToSelector: sel!(_features)];
            let set: Bool =
                msg_send![preferences, respondsToSelector: sel!(_setEnabled:forFeature:)];
            let read: Bool =
                msg_send![preferences, respondsToSelector: sel!(_isEnabledForFeature:)];
            if !listed.as_bool() || !set.as_bool() || !read.as_bool() {
                return false;
            }
            let features: *mut AnyObject = msg_send![class, _features];
            let name: *mut AnyObject =
                msg_send![class!(NSString), stringWithUTF8String: c"LinkPreconnect".as_ptr()];
            if features.is_null() || name.is_null() {
                return false;
            }
            let count: usize = msg_send![features, count];
            for at in 0..count {
                let feature: *mut AnyObject = msg_send![features, objectAtIndex: at];
                let key: *mut AnyObject = msg_send![feature, key];
                let same: Bool = msg_send![key, isEqualToString: name];
                if same.as_bool() {
                    let _: () = msg_send![preferences, _setEnabled: Bool::NO, forFeature: feature];
                    let on: Bool = msg_send![preferences, _isEnabledForFeature: feature];
                    return !on.as_bool();
                }
            }
            false
        }
    }

    /// The view's appearance, which its page's `prefers-color-scheme` (and so Perch's theme variables) follows.
    ///
    /// # Safety
    /// `web` is a live `WKWebView`; main thread.
    unsafe fn set_scheme(web: *mut AnyObject, light: bool) {
        unsafe {
            let name = if light {
                "NSAppearanceNameAqua"
            } else {
                "NSAppearanceNameDarkAqua"
            };
            let name = objc2_foundation::NSString::from_str(name);
            let appearance: *mut AnyObject =
                msg_send![class!(NSAppearance), appearanceNamed: &*name];
            if !appearance.is_null() {
                let _: () = msg_send![web, setAppearance: appearance];
            }
        }
    }

    struct Page {
        view: wry::WebView,
    }

    impl Page {
        fn release_focus(&self) {
            let web = self.view.webview();
            // SAFETY: main thread; the view and its window are live.
            unsafe {
                let web = Retained::as_ptr(&web) as *mut AnyObject;
                let window: *mut AnyObject = msg_send![web, window];
                if window.is_null() {
                    return;
                }
                let responder: *mut AnyObject = msg_send![window, firstResponder];
                if responder == web {
                    let parent: *mut AnyObject = msg_send![web, superview];
                    let _: objc2::runtime::Bool = msg_send![window, makeFirstResponder: parent];
                }
            }
        }
    }

    impl VisualView for Page {
        fn set_frame(&mut self, frame: Frame) {
            let _ = self.view.set_bounds(rect(frame));
        }
        fn set_visible(&mut self, visible: bool) {
            let _ = self.view.set_visible(visible);
        }
        fn set_light(&mut self, light: bool) {
            let web = self.view.webview();
            // SAFETY: main thread, the live WKWebView.
            unsafe { set_scheme(Retained::as_ptr(&web) as *mut AnyObject, light) };
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::RefCell;
    use std::rc::Rc;

    #[derive(Default)]
    struct Calls {
        made: Vec<(String, String)>,
        visible: HashMap<String, bool>,
        frames: HashMap<String, Frame>,
        light: HashMap<String, bool>,
    }

    struct Fake(String, Rc<RefCell<Calls>>);
    impl VisualView for Fake {
        fn set_frame(&mut self, frame: Frame) {
            self.1.borrow_mut().frames.insert(self.0.clone(), frame);
        }
        fn set_visible(&mut self, visible: bool) {
            self.1.borrow_mut().visible.insert(self.0.clone(), visible);
        }
        fn set_light(&mut self, light: bool) {
            self.1.borrow_mut().light.insert(self.0.clone(), light);
        }
    }
    impl Drop for Fake {
        fn drop(&mut self) {
            self.1.borrow_mut().visible.remove(&self.0);
        }
    }
    struct Factory(Rc<RefCell<Calls>>);
    impl VisualFactory for Factory {
        fn create(&mut self, key: &str, id: &str, _: Frame, _: bool) -> Box<dyn VisualView> {
            self.0.borrow_mut().made.push((key.into(), id.into()));
            Box::new(Fake(key.into(), self.0.clone()))
        }
    }

    const AT: Frame = Frame {
        x: 100.,
        y: 50.,
        width: 400.,
        height: 300.,
    };

    #[test]
    fn a_visual_tab_names_its_visual() {
        let tab = tab_id("w1", "v-1");
        assert_eq!(tab, "w1\n\0visual\nv-1");
        assert_eq!(visual_of(&tab), Some("v-1"));
        assert!(is_visual_tab(&tab));
        for other in [
            "w1\nsrc/a.rs",
            "w1\n\0browser\nhttps://x",
            "s1",
            "w1\n\0visual\n",
        ] {
            assert!(!is_visual_tab(other), "{other:?}");
        }
        assert_eq!(address("a/b"), "perch-visual://page/612f62");
    }

    #[test]
    fn a_view_webkit_could_not_make_is_not_live_and_is_tried_again_once_closed() {
        struct Fails;
        impl VisualFactory for Fails {
            fn create(&mut self, _: &str, _: &str, _: Frame, _: bool) -> Box<dyn VisualView> {
                Box::new(Gone)
            }
        }
        let mut visuals = Visuals::new(Box::new(Fails));
        let tab = tab_id("w1", "v1");
        visuals.begin_frame();
        visuals.painted(&tab, AT);
        visuals.end_frame(false);
        assert_eq!(visuals.live_views(), 0, "no WebKit view is alive");
        assert!(visuals.failed(&tab), "its pane says it could not be shown");
        visuals.close(&tab);
        assert!(!visuals.failed(&tab), "opened again, it is tried again");
    }

    #[test]
    fn a_view_is_made_when_drawn_hidden_under_a_cover_and_released_when_closed() {
        let calls = Rc::new(RefCell::new(Calls::default()));
        let mut visuals = Visuals::new(Box::new(Factory(calls.clone())));
        let tab = tab_id("w1", "v1");
        // Nothing until it is drawn: no WebKit for a closed or unshown tab.
        visuals.begin_frame();
        assert!(!visuals.end_frame(false));
        assert_eq!(visuals.live_views(), 0);
        visuals.begin_frame();
        visuals.painted(&tab, AT);
        assert!(visuals.end_frame(false));
        assert_eq!(calls.borrow().made, vec![(tab.clone(), "v1".to_string())]);
        assert!(calls.borrow().visible[&tab]);
        assert_eq!(calls.borrow().frames[&tab], AT);
        // The theme turns light: the open view follows it, once.
        visuals.set_light(true);
        visuals.set_light(true);
        assert_eq!(calls.borrow().light.get(&tab), Some(&true));
        // A menu over the window hides it; another frame without it hides it; drawn again, it is the same view.
        visuals.begin_frame();
        visuals.painted(&tab, AT);
        visuals.end_frame(true);
        assert!(!calls.borrow().visible[&tab]);
        assert!(visuals.frames().is_empty(), "a covered view takes no press");
        visuals.begin_frame();
        visuals.end_frame(false);
        assert!(!calls.borrow().visible[&tab]);
        visuals.begin_frame();
        visuals.painted(&tab, AT);
        assert!(!visuals.end_frame(false));
        assert_eq!(calls.borrow().made.len(), 1);
        // A slot too small to show hides it too (it would stay over the panes beside it), until it has room again.
        visuals.begin_frame();
        visuals.painted(&tab, Frame { width: 1., ..AT });
        visuals.end_frame(false);
        assert!(!calls.borrow().visible[&tab]);
        visuals.begin_frame();
        visuals.painted(&tab, AT);
        visuals.end_frame(false);
        assert!(calls.borrow().visible[&tab]);
        // A slot that is not a visual's makes nothing.
        visuals.begin_frame();
        visuals.painted("w1\nsrc/a.rs", AT);
        visuals.end_frame(false);
        assert_eq!(visuals.live_views(), 1);
        // Closing the tab drops the view (and with the last, WebKit).
        visuals.close(&tab);
        assert_eq!(visuals.live_views(), 0);
        assert!(
            !calls.borrow().visible.contains_key(&tab),
            "the view was dropped"
        );
    }

    #[test]
    fn a_link_opens_only_after_a_press_in_its_view() {
        let calls = Rc::new(RefCell::new(Calls::default()));
        let mut visuals = Visuals::new(Box::new(Factory(calls)));
        let tab = tab_id("w1", "v1");
        visuals.begin_frame();
        visuals.painted(&tab, AT);
        visuals.end_frame(false);
        assert!(!visuals.take_press(&tab));
        // A press beside the view is not one in it.
        visuals.press(90., 60.);
        visuals.press(300., 400.);
        assert!(!visuals.take_press(&tab));
        visuals.press(120., 60.);
        assert!(visuals.take_press(&tab));
        // One press opens one link: it is used up.
        assert!(!visuals.take_press(&tab));
        // Too long ago.
        let long_ago = Instant::now() - PRESS_WINDOW - Duration::from_millis(10);
        visuals.press_at(120., 60., long_ago);
        assert!(!visuals.take_press(&tab));
        visuals.press(120., 60.);
        visuals.close(&tab);
        assert!(!visuals.take_press(&tab));
    }

    #[test]
    fn a_navigation_away_is_refused() {
        let own = address("v1");
        let page = format!("{own}/page");
        // Its own document first, never the page or anything else first.
        for first in [page.as_str(), "https://example.com/", "about:blank"] {
            assert!(!may_navigate(&own, first, &mut Vec::new()), "{first}");
        }
        let mut loads = Vec::new();
        assert!(may_navigate(&own, &own, &mut loads));
        // Then its framed page, once.
        assert!(!may_navigate(&own, &own, &mut loads.clone()), "no reload");
        assert!(may_navigate(&own, &page, &mut loads));
        // Then nothing but a jump within either: no other address, no reload, no other visual.
        assert!(may_navigate(&own, &format!("{page}#totals"), &mut loads));
        assert!(may_navigate(&own, &format!("{own}#x"), &mut loads));
        for url in [
            own.clone(),
            page.clone(),
            format!("{}/page", address("v2")),
            "https://example.com/".into(),
            "http://127.0.0.1:9/x".into(),
            address("v2"),
            "about:blank".into(),
            "data:text/html,x".into(),
            "file:///etc/hosts".into(),
            format!("{}#x", address("v2")),
        ] {
            assert!(!may_navigate(&own, &url, &mut loads), "{url}");
        }
    }

    #[test]
    fn the_scheme_serves_only_its_own_page_under_the_cores_policy() {
        let own = address("v1");
        // Its own document frames the page, sandboxed to scripts alone, runs nothing and may frame nothing else.
        let framing = answer(&own, &own, || {
            panic!("the framing document fetches nothing")
        });
        let text = String::from_utf8(framing.body.clone()).unwrap();
        assert_eq!(framing.status, 200);
        assert!(text.contains(&format!(
            "<iframe sandbox=\"allow-scripts\" referrerpolicy=\"no-referrer\" src=\"{own}/page\"></iframe>"
        )));
        assert_eq!(text.matches("<iframe").count(), 1);
        assert!(!text.contains("<script"));
        assert!(framing
            .headers
            .contains(&("content-security-policy", FRAME_POLICY.into())));
        assert!(text.contains(FRAME_POLICY));
        let page = format!("{own}/page");
        let hi = perch_core::visuals::served_page(b"<!doctype html><p>hi");
        let served = answer(&own, &page, || Ok(hi.clone()));
        assert_eq!(served.status, 200);
        assert_eq!(served.body, hi);
        let header = |answer: &Answer, name: &str| {
            answer
                .headers
                .iter()
                .find(|(n, _)| *n == name)
                .map(|(_, v)| v.clone())
        };
        assert_eq!(
            header(&served, "content-security-policy").as_deref(),
            Some(perch_core::visuals::HTML_CSP)
        );
        assert_eq!(
            header(&served, "content-type").as_deref(),
            Some("text/html; charset=utf-8")
        );
        // Another visual's address, or anything else, is not this view's: nothing is fetched.
        for url in [
            address("v2"),
            format!("{}/page", address("v2")),
            format!("{own}/x"),
            format!("{own}?id=v2"),
            format!("{page}/"),
            "perch-visual://page/".into(),
        ] {
            let other = answer(&own, &url, || panic!("{url} must fetch nothing"));
            assert_eq!((other.status, other.body.len()), (404, 0), "{url}");
        }
        // The core has no page: a note, still under the policy.
        let gone = answer(&own, &page, || anyhow::bail!("no such visual"));
        assert_eq!(gone.body, perch_core::visuals::MISSING_PAGE.as_bytes());
        assert!(header(&gone, "content-security-policy").is_some());
        // Another kind of visual opened as a page (its scripts would run here): not a page, so not run.
        let svg = answer(&own, &page, || {
            Ok(
                b"<svg xmlns=\"http://www.w3.org/2000/svg\"><script>alert(1)</script></svg>"
                    .to_vec(),
            )
        });
        assert_eq!(svg.body, perch_core::visuals::MISSING_PAGE.as_bytes());
    }

    #[test]
    fn a_page_asks_only_for_a_size_or_a_web_link() {
        assert_eq!(
            asked(r#"{"perch":"size","height":640.4}"#),
            Some(Asked::Size(640))
        );
        assert_eq!(
            asked(r#"{"perch":"size","height":1}"#),
            Some(Asked::Size(MIN_HEIGHT))
        );
        assert_eq!(
            asked(r#"{"perch":"size","height":1e9}"#),
            Some(Asked::Size(MAX_HEIGHT))
        );
        assert_eq!(
            asked(r#"{"perch":"link","href":"https://example.com/a?b=1"}"#),
            Some(Asked::Link("https://example.com/a?b=1".into()))
        );
        for body in [
            r#"{"perch":"link","href":"javascript:alert(1)"}"#,
            r#"{"perch":"link","href":"file:///etc/hosts"}"#,
            r#"{"perch":"link","href":"perch-visual://page/00"}"#,
            r#"{"perch":"link","href":"https://a b"}"#,
            // Plain http (Perch's core is reached over it) is not opened, as on the web.
            r#"{"perch":"link","href":"http://example.com/a"}"#,
            r#"{"perch":"link","href":"http://127.0.0.1:7432/api/sessions"}"#,
            r#"{"perch":"size","height":"9"}"#,
            r#"{"perch":"eval","code":"1"}"#,
            "not json",
            "[]",
        ] {
            assert_eq!(asked(body), None, "{body}");
        }
    }
}
