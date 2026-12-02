//! The WebKit calls everyday browsing (`everyday.rs`) needs that wry does not make, macOS only.
//!
//! - [`PageWatch`] wraps a page's navigation delegate (on top of `capture.rs`'s, as that one wraps wry's): a load that
//!   starts or fails and a content process that ended become [`Heard::Load`], and each download is watched: its own
//!   delegate (wry's) is wrapped by a [`DownloadWatch`], which hears where it is written, how it ends, and checks the
//!   quarantine attribute of a finished one ([`quarantine`]); [`Downloads`] asks each how far it is and cancels it.
//! - [`PopupWatch`] wraps a popup's UI delegate for its `window.close()`.
//! - [`find`] is WebKit's own find; [`reveal`] shows a download in Finder (never opens it); [`one_of_each_script`] keeps a
//!   popup's shared scripts single.
//!
//! The wrapped delegates still get every call. Nothing here gives a page a message handler or any other way to reach
//! Perch. Every call runs on the main thread.
//!
//! The Tauri app shares this file (`perch-desktop/src/browser.rs` includes it by path): it needs only `objc2`, `block2`
//! and `objc2-foundation`, and says what it hears through a [`Sink`].

use super::shelf::DownloadNews;
use objc2::rc::Retained;
use objc2::runtime::{AnyClass, AnyObject, Bool, NSObject, Sel};
use objc2::{
    class, define_class, msg_send, sel, DefinedClass, MainThreadMarker, MainThreadOnly, Message,
};
use objc2_foundation::NSString;
use std::cell::{Cell, RefCell};
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::rc::Rc;

/// A page's key, as it is now (a popup's changes when it becomes a tab).
pub type Name = Rc<RefCell<String>>;

/// What a page's watches hear, with the page's key.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Heard {
    /// A load failed (its address and WebKit's reason), or (None) another load started.
    Load(Option<(String, String)>),
    /// A popup closed itself (`window.close()`).
    Closed,
    /// A download the page started.
    Download(DownloadNews),
    /// The page committed its first document of its own (not `about:`).
    Shown,
}

/// Where the watches say what they hear: the page's key, and what.
pub type Sink = Rc<dyn Fn(&str, Heard)>;

/// Copy an NSString's bytes; None for nil.
///
/// # Safety
/// `text` is nil or a live NSString; main thread.
unsafe fn text(text: *mut AnyObject) -> Option<String> {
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

/// The URL an `NSURL` holds; "" for nil.
///
/// # Safety
/// `url` is nil or a live NSURL; main thread.
pub unsafe fn absolute(url: *mut AnyObject) -> String {
    if url.is_null() {
        return String::new();
    }
    unsafe { text(msg_send![url, absoluteString]) }.unwrap_or_default()
}

/// A failed load's address and WebKit's reason; None when it was only replaced: by another load (cancelled), by a
/// download or a refused navigation (interrupted by policy), or by a plug-in.
///
/// # Safety
/// `error` is a live NSError; main thread.
pub unsafe fn load_failure(error: &AnyObject) -> Option<(String, String)> {
    // SAFETY: as the caller promised; every result is nil- and class-checked.
    let (domain, code, reason, url) = unsafe {
        let code: isize = msg_send![error, code];
        let domain = text(msg_send![error, domain]).unwrap_or_default();
        let reason = text(msg_send![error, localizedDescription]).unwrap_or_default();
        let info: *mut AnyObject = msg_send![error, userInfo];
        let url = if info.is_null() {
            String::new()
        } else {
            let key = NSString::from_str("NSErrorFailingURLKey");
            let url: *mut AnyObject = msg_send![info, objectForKey: &*key];
            let is_url: bool = !url.is_null() && msg_send![url, isKindOfClass: class!(NSURL)];
            if is_url {
                absolute(url)
            } else {
                let key = NSString::from_str("NSErrorFailingURLStringKey");
                let found: *mut AnyObject = msg_send![info, objectForKey: &*key];
                let is_text: bool =
                    !found.is_null() && msg_send![found, isKindOfClass: class!(NSString)];
                if is_text {
                    text(found).unwrap_or_default()
                } else {
                    String::new()
                }
            }
        };
        (domain, code, reason, url)
    };
    let replaced = matches!(
        (domain.as_str(), code),
        ("NSURLErrorDomain", -999) | ("WebKitErrorDomain", 102 | 204)
    );
    (!replaced).then_some((url, reason))
}

/// A file URL for `path`.
///
/// # Safety
/// Main thread.
unsafe fn file_url(path: &Path) -> Option<Retained<AnyObject>> {
    let path = NSString::from_str(&path.to_string_lossy());
    unsafe { msg_send![class!(NSURL), fileURLWithPath: &*path, isDirectory: false] }
}

/// What a page's watches hand on: the page's current key and where to.
pub struct Said {
    name: Name,
    sink: Sink,
}

impl Said {
    fn say(&self, heard: Heard) {
        let name = self.name.borrow().clone();
        (self.sink)(&name, heard);
    }
}

pub struct Watching {
    /// The delegate before this one, which every call reaches.
    inner: Retained<AnyObject>,
    said: Said,
    downloads: Rc<Downloads>,
    /// The page has shown a document of its own (not `about:`).
    shown: Cell<bool>,
    /// A popup opened at an address (not a blank one its opener fills): a download before it shows a document is
    /// the popup sent straight to a file, even one a redirect sent there.
    sent: bool,
}

define_class!(
    /// A page's navigation delegate with its loads and downloads noted on the way.
    #[unsafe(super(NSObject))]
    #[thread_kind = MainThreadOnly]
    #[name = "PerchPageWatch"]
    #[ivars = Watching]
    pub struct PageWatch;

    impl PageWatch {
        /// What this or the delegate before answers: WebKit asks once, when the delegate is set.
        #[unsafe(method(respondsToSelector:))]
        fn responds(&self, selector: Sel) -> bool {
            let own: bool = unsafe { msg_send![super(self), respondsToSelector: selector] };
            own || self.inner_responds(selector)
        }

        #[unsafe(method(forwardingTargetForSelector:))]
        fn forward(&self, _selector: Sel) -> *mut AnyObject {
            Retained::as_ptr(&self.ivars().inner) as *mut AnyObject
        }

        #[unsafe(method(webView:didStartProvisionalNavigation:))]
        fn started(&self, web: &AnyObject, navigation: *mut AnyObject) {
            self.ivars().said.say(Heard::Load(None));
            if self.inner_responds(sel!(webView:didStartProvisionalNavigation:)) {
                // SAFETY: passed on as WebKit gave it, main thread.
                let _: () = unsafe { msg_send![&*self.ivars().inner, webView: web, didStartProvisionalNavigation: navigation] };
            }
        }

        #[unsafe(method(webView:didFailProvisionalNavigation:withError:))]
        fn failed_early(&self, web: &AnyObject, navigation: *mut AnyObject, error: &AnyObject) {
            self.failed(error);
            if self.inner_responds(sel!(webView:didFailProvisionalNavigation:withError:)) {
                // SAFETY: passed on as WebKit gave it, main thread.
                let _: () = unsafe { msg_send![&*self.ivars().inner, webView: web, didFailProvisionalNavigation: navigation, withError: error] };
            }
        }

        #[unsafe(method(webView:didFailNavigation:withError:))]
        fn failed_late(&self, web: &AnyObject, navigation: *mut AnyObject, error: &AnyObject) {
            self.failed(error);
            if self.inner_responds(sel!(webView:didFailNavigation:withError:)) {
                // SAFETY: passed on as WebKit gave it, main thread.
                let _: () = unsafe { msg_send![&*self.ivars().inner, webView: web, didFailNavigation: navigation, withError: error] };
            }
        }

        #[unsafe(method(webViewWebContentProcessDidTerminate:))]
        fn ended(&self, web: &AnyObject) {
            // SAFETY: the WKWebView WebKit passed, main thread.
            let url = unsafe { absolute(msg_send![web, URL]) };
            let reason = "The page stopped working.".to_string();
            self.ivars().said.say(Heard::Load(Some((url, reason))));
            if self.inner_responds(sel!(webViewWebContentProcessDidTerminate:)) {
                // SAFETY: passed on as WebKit gave it, main thread.
                let _: () = unsafe { msg_send![&*self.ivars().inner, webViewWebContentProcessDidTerminate: web] };
            }
        }

        #[unsafe(method(webView:didCommitNavigation:))]
        fn committed(&self, web: &AnyObject, navigation: *mut AnyObject) {
            // SAFETY: the WKWebView WebKit passed, main thread.
            let url = unsafe { absolute(msg_send![web, URL]) };
            if !url.is_empty() && !url.starts_with("about:") && !self.ivars().shown.replace(true) {
                self.ivars().said.say(Heard::Shown);
            }
            if self.inner_responds(sel!(webView:didCommitNavigation:)) {
                // SAFETY: passed on as WebKit gave it, main thread.
                let _: () = unsafe { msg_send![&*self.ivars().inner, webView: web, didCommitNavigation: navigation] };
            }
        }

        #[unsafe(method(webView:navigationAction:didBecomeDownload:))]
        fn action_download(&self, web: &AnyObject, action: &AnyObject, download: &AnyObject) {
            if self.inner_responds(sel!(webView:navigationAction:didBecomeDownload:)) {
                // SAFETY: passed on as WebKit gave it (wry sets its download delegate), main thread.
                let _: () = unsafe { msg_send![&*self.ivars().inner, webView: web, navigationAction: action, didBecomeDownload: download] };
            }
            self.downloaded(download);
        }

        #[unsafe(method(webView:navigationResponse:didBecomeDownload:))]
        fn response_download(&self, web: &AnyObject, response: &AnyObject, download: &AnyObject) {
            if self.inner_responds(sel!(webView:navigationResponse:didBecomeDownload:)) {
                // SAFETY: passed on as WebKit gave it (wry sets its download delegate), main thread.
                let _: () = unsafe { msg_send![&*self.ivars().inner, webView: web, navigationResponse: response, didBecomeDownload: download] };
            }
            self.downloaded(download);
        }
    }
);

impl PageWatch {
    fn inner_responds(&self, selector: Sel) -> bool {
        // SAFETY: a live object, main thread.
        unsafe { msg_send![&*self.ivars().inner, respondsToSelector: selector] }
    }

    /// A failed load of the page, unless it was only replaced.
    fn failed(&self, error: &AnyObject) {
        // SAFETY: an NSError, main thread.
        if let Some(failure) = unsafe { load_failure(error) } {
            self.ivars().said.say(Heard::Load(Some(failure)));
        }
    }

    fn downloaded(&self, download: &AnyObject) {
        let carried = self.ivars();
        let close = carried.sent && !carried.shown.get();
        // SAFETY: the WKDownload WebKit passed, main thread.
        unsafe {
            carried
                .downloads
                .watch(download, carried.said.name.clone(), close)
        };
    }
}

pub struct Carried {
    /// The download's delegate before this one (wry's, which picks its file): every call reaches it.
    inner: Retained<AnyObject>,
    id: u64,
    /// The page that started it, renamed with it (a popup may start one before it is adopted).
    page: Name,
    /// A popup sent straight to the file: it closes once the file is chosen (`Heard::Closed`), as Safari's does.
    close: bool,
    sink: Sink,
    /// Where it came from, for the quarantine record.
    source: String,
    /// Where it is written, once known.
    path: RefCell<Option<PathBuf>>,
    /// It ended (finished, failed or cancelled).
    over: Cell<bool>,
}

define_class!(
    /// A download's delegate (wry's) with where it goes and how it ends noted on the way.
    #[unsafe(super(NSObject))]
    #[thread_kind = MainThreadOnly]
    #[name = "PerchDownloadWatch"]
    #[ivars = Carried]
    pub struct DownloadWatch;

    impl DownloadWatch {
        #[unsafe(method(respondsToSelector:))]
        fn responds(&self, selector: Sel) -> bool {
            let own: bool = unsafe { msg_send![super(self), respondsToSelector: selector] };
            own || self.inner_responds(selector)
        }

        #[unsafe(method(forwardingTargetForSelector:))]
        fn forward(&self, _selector: Sel) -> *mut AnyObject {
            Retained::as_ptr(&self.ivars().inner) as *mut AnyObject
        }

        #[unsafe(method(download:decideDestinationUsingResponse:suggestedFilename:completionHandler:))]
        fn destination(
            &self,
            download: &AnyObject,
            response: &AnyObject,
            suggested: &AnyObject,
            decide: &block2::DynBlock<dyn Fn(*mut AnyObject)>,
        ) {
            let decide = decide.copy();
            let this = self.retain();
            // wry picks the file (a new name in Downloads) and may refuse; WebKit hears it through this.
            let noted = block2::RcBlock::new(move |file: *mut AnyObject| {
                this.chosen(file);
                decide.call((file,));
            });
            // SAFETY: passed on as WebKit gave it, with the answer noted on its way back; main thread.
            let _: () = unsafe { msg_send![&*self.ivars().inner, download: download, decideDestinationUsingResponse: response, suggestedFilename: suggested, completionHandler: &*noted] };
        }

        #[unsafe(method(downloadDidFinish:))]
        fn finished(&self, download: &AnyObject) {
            let carried = self.ivars();
            carried.over.set(true);
            let path = carried.path.borrow().clone();
            // SAFETY: main thread.
            let quarantined = path.is_some_and(|path| unsafe { quarantine(&path, &carried.source) });
            self.say(Heard::Download(DownloadNews::Done { id: carried.id, quarantined }));
            if self.inner_responds(sel!(downloadDidFinish:)) {
                // SAFETY: passed on as WebKit gave it, main thread.
                let _: () = unsafe { msg_send![&*carried.inner, downloadDidFinish: download] };
            }
        }

        #[unsafe(method(download:didFailWithError:resumeData:))]
        fn failed(&self, download: &AnyObject, error: &AnyObject, resume: *mut AnyObject) {
            let carried = self.ivars();
            carried.over.set(true);
            // SAFETY: an NSError, main thread.
            let reason = unsafe { text(msg_send![error, localizedDescription]) }.unwrap_or_default();
            self.say(Heard::Download(DownloadNews::Failed { id: carried.id, reason }));
            if self.inner_responds(sel!(download:didFailWithError:resumeData:)) {
                // SAFETY: passed on as WebKit gave it, main thread.
                let _: () = unsafe { msg_send![&*carried.inner, download: download, didFailWithError: error, resumeData: resume] };
            }
        }
    }
);

impl DownloadWatch {
    fn inner_responds(&self, selector: Sel) -> bool {
        // SAFETY: a live object, main thread.
        unsafe { msg_send![&*self.ivars().inner, respondsToSelector: selector] }
    }

    fn say(&self, heard: Heard) {
        let carried = self.ivars();
        let page = carried.page.borrow().clone();
        (carried.sink)(&page, heard);
    }

    /// The file WebKit was told to write (nil: refused, and WebKit cancels it).
    fn chosen(&self, file: *mut AnyObject) {
        // SAFETY: nil or the NSURL wry made, main thread.
        let path = (!file.is_null())
            .then(|| unsafe { text(msg_send![file, path]) })
            .flatten();
        match path.map(PathBuf::from) {
            Some(path) => {
                *self.ivars().path.borrow_mut() = Some(path.clone());
                self.say(Heard::Download(DownloadNews::Started {
                    id: self.ivars().id,
                    path,
                }));
            }
            None => self.ivars().over.set(true),
        }
        if self.ivars().close {
            self.say(Heard::Closed);
        }
    }
}

/// A window's downloads in flight.
pub struct Downloads {
    sink: Sink,
    next: Cell<u64>,
    flights: RefCell<Vec<(Retained<AnyObject>, Retained<DownloadWatch>)>>,
}

impl Downloads {
    pub fn new(sink: Sink) -> Rc<Self> {
        Rc::new(Downloads {
            sink,
            next: Cell::new(0),
            flights: RefCell::default(),
        })
    }

    /// Watch `download`, which page `page` started, once its delegate is set (wry's, which this one wraps).
    ///
    /// # Safety
    /// `download` is a live WKDownload; main thread.
    unsafe fn watch(&self, download: &AnyObject, page: Name, close: bool) {
        let Some(mtm) = MainThreadMarker::new() else {
            return;
        };
        unsafe {
            let inner: Option<Retained<AnyObject>> = msg_send![download, delegate];
            let Some(inner) = inner else {
                return;
            };
            let request: *mut AnyObject = msg_send![download, originalRequest];
            let source = if request.is_null() {
                String::new()
            } else {
                absolute(msg_send![request, URL])
            };
            self.next.set(self.next.get() + 1);
            let watch = DownloadWatch::alloc(mtm).set_ivars(Carried {
                inner,
                id: self.next.get(),
                page,
                close,
                sink: self.sink.clone(),
                source,
                path: RefCell::new(None),
                over: Cell::new(false),
            });
            let watch: Retained<DownloadWatch> = msg_send![super(watch), init];
            // The download holds its delegate weakly: this list keeps it, until it has ended and another starts or
            // the next poll comes (never from inside one of its own calls).
            let _: () = msg_send![download, setDelegate: &*watch];
            let mut flights = self.flights.borrow_mut();
            flights.retain(|(_, watch)| !watch.ivars().over.get());
            flights.push((download.retain(), watch));
        }
    }

    /// Each started download's progress, as WebKit counts it; ended ones are let go.
    pub fn poll(&self) {
        self.flights
            .borrow_mut()
            .retain(|(_, watch)| !watch.ivars().over.get());
        for (download, watch) in self.flights.borrow().iter() {
            if watch.ivars().path.borrow().is_none() {
                continue;
            }
            // SAFETY: a live WKDownload and its NSProgress, main thread.
            let (received, total) = unsafe {
                let progress: *mut AnyObject = msg_send![&**download, progress];
                if progress.is_null() {
                    continue;
                }
                let received: i64 = msg_send![progress, completedUnitCount];
                let total: i64 = msg_send![progress, totalUnitCount];
                (received, total)
            };
            watch.say(Heard::Download(DownloadNews::Progress {
                id: watch.ivars().id,
                received,
                total,
            }));
        }
    }

    /// Cancel download `id`.
    pub fn cancel(&self, id: u64) {
        let found = self
            .flights
            .borrow()
            .iter()
            .find(|(_, watch)| watch.ivars().id == id && !watch.ivars().over.get())
            .map(|(download, watch)| (download.clone(), watch.clone()));
        let Some((download, watch)) = found else {
            return;
        };
        watch.ivars().over.set(true);
        let done = block2::RcBlock::new(|_resume: *mut AnyObject| {});
        // SAFETY: a live WKDownload, main thread.
        let _: () = unsafe { msg_send![&*download, cancel: &*done] };
    }
}

pub struct Closing {
    inner: Retained<AnyObject>,
    said: Said,
}

define_class!(
    /// A popup's UI delegate (wry's) with its own `window.close()` noted.
    #[unsafe(super(NSObject))]
    #[thread_kind = MainThreadOnly]
    #[name = "PerchPopupWatch"]
    #[ivars = Closing]
    pub struct PopupWatch;

    impl PopupWatch {
        #[unsafe(method(respondsToSelector:))]
        fn responds(&self, selector: Sel) -> bool {
            let own: bool = unsafe { msg_send![super(self), respondsToSelector: selector] };
            // SAFETY: a live object, main thread.
            own || unsafe { msg_send![&*self.ivars().inner, respondsToSelector: selector] }
        }

        #[unsafe(method(forwardingTargetForSelector:))]
        fn forward(&self, _selector: Sel) -> *mut AnyObject {
            Retained::as_ptr(&self.ivars().inner) as *mut AnyObject
        }

        #[unsafe(method(webViewDidClose:))]
        fn closed(&self, _web: &AnyObject) {
            self.ivars().said.say(Heard::Closed);
        }
    }
);

/// A page's watches, which the page holds while it lives (the view holds its delegates weakly).
pub struct Watch {
    _page: Retained<PageWatch>,
    _popup: Option<Retained<PopupWatch>>,
}

/// Watch page `web`, called `name`, for everyday browsing; a `popup` (the address it was opened at) for its own close
/// too. The page may open windows only from a click, as in Safari (WebKit's default lets a timer open them). Call it
/// once the recorder is in (`capture.rs`), before the first load.
///
/// # Safety
/// `web` is a live WKWebView with wry's delegates set; main thread.
pub unsafe fn watch(
    web: *mut AnyObject,
    name: Name,
    sink: &Sink,
    downloads: &Rc<Downloads>,
    popup: Option<&str>,
) -> Option<Watch> {
    let mtm = MainThreadMarker::new()?;
    let said = || Said {
        name: name.clone(),
        sink: sink.clone(),
    };
    unsafe {
        // The configuration's preferences are the page's own (shared with the copy WebKit hands out), and its popups'.
        let configuration: Option<Retained<AnyObject>> = msg_send![web, configuration];
        if let Some(configuration) = configuration {
            let preferences: Option<Retained<AnyObject>> = msg_send![&*configuration, preferences];
            if let Some(preferences) = preferences {
                let _: () =
                    msg_send![&*preferences, setJavaScriptCanOpenWindowsAutomatically: Bool::NO];
            }
        }
        let inner: Option<Retained<AnyObject>> = msg_send![web, navigationDelegate];
        let page = PageWatch::alloc(mtm).set_ivars(Watching {
            inner: inner?,
            said: said(),
            downloads: downloads.clone(),
            shown: Cell::new(false),
            sent: popup.is_some_and(|url| !url.is_empty() && !url.starts_with("about:")),
        });
        let page: Retained<PageWatch> = msg_send![super(page), init];
        let _: () = msg_send![web, setNavigationDelegate: &*page];
        let ui: Option<Retained<AnyObject>> = msg_send![web, UIDelegate];
        let popup = match ui.filter(|_| popup.is_some()) {
            Some(inner) => {
                let watch = PopupWatch::alloc(mtm).set_ivars(Closing {
                    inner,
                    said: said(),
                });
                let watch: Retained<PopupWatch> = msg_send![super(watch), init];
                let _: () = msg_send![web, setUIDelegate: &*watch];
                Some(watch)
            }
            None => None,
        };
        Some(Watch {
            _page: page,
            _popup: popup,
        })
    }
}

/// Whether a popup may be made now: making a WebKit view brings the app forward (wry activates it), so only while the
/// app is in front, or when it can never come forward (a background process such as the WebKit probe). A popup an
/// agent's script opens while the person is in another app is refused.
pub fn may_make_popup() -> bool {
    // SAFETY: the shared NSApplication, nil-checked; WebKit asks for new windows on the main thread.
    unsafe {
        let app: *mut AnyObject = msg_send![class!(NSApplication), sharedApplication];
        if app.is_null() {
            return false;
        }
        let active: Bool = msg_send![app, isActive];
        let policy: isize = msg_send![app, activationPolicy];
        // NSApplicationActivationPolicyProhibited
        active.as_bool() || policy == 2
    }
}

/// WebKit's find: the next match of `query` in the page (or, `backwards`, the one before), wrapping, ignoring case,
/// selected and scrolled to. `done` hears whether there was one.
///
/// # Safety
/// `web` is a live WKWebView; main thread.
pub unsafe fn find(web: *mut AnyObject, query: &str, backwards: bool, done: Box<dyn FnOnce(bool)>) {
    unsafe {
        let finds: bool = msg_send![web, respondsToSelector: sel!(findString:withConfiguration:completionHandler:)];
        let config: Option<Retained<AnyObject>> = match AnyClass::get(c"WKFindConfiguration") {
            Some(class) if finds => msg_send![class, new],
            _ => None,
        };
        let Some(config) = config else {
            return done(false);
        };
        let _: () = msg_send![&*config, setBackwards: backwards];
        let _: () = msg_send![&*config, setCaseSensitive: false];
        let _: () = msg_send![&*config, setWraps: true];
        let query = NSString::from_str(query);
        let done = Cell::new(Some(done));
        let block = block2::RcBlock::new(move |result: *mut AnyObject| {
            let Some(done) = done.take() else { return };
            // SAFETY: WebKit answers once on the main thread with a WKFindResult.
            let found: bool = !result.is_null() && msg_send![result, matchFound];
            done(found);
        });
        let _: () = msg_send![web, findString: &*query, withConfiguration: &*config, completionHandler: &*block];
    }
}

/// Whether the downloaded file at `path` carries the quarantine attribute, given it here (a web download from
/// `source`, by Perch) when WebKit did not: the system then checks the file the first time it is opened.
///
/// # Safety
/// Main thread.
pub unsafe fn quarantine(path: &Path, source: &str) -> bool {
    unsafe {
        let Some(file) = file_url(path) else {
            return false;
        };
        let key = NSString::from_str("NSURLQuarantinePropertiesKey");
        let mut found: *mut AnyObject = std::ptr::null_mut();
        let read: bool = msg_send![&*file, getResourceValue: &mut found, forKey: &*key, error: std::ptr::null_mut::<*mut AnyObject>()];
        if read && !found.is_null() {
            return true;
        }
        let record: Option<Retained<AnyObject>> =
            msg_send![class!(NSMutableDictionary), dictionary];
        let Some(record) = record else {
            return false;
        };
        let put = |key: &str, value: &AnyObject| {
            let key = NSString::from_str(key);
            let _: () = msg_send![&*record, setObject: value, forKey: &*key];
        };
        put("LSQuarantineAgentName", &NSString::from_str("Perch"));
        put(
            "LSQuarantineType",
            &NSString::from_str("LSQuarantineTypeWebDownload"),
        );
        if source.starts_with("http://") || source.starts_with("https://") {
            let text = NSString::from_str(source);
            let from: Option<Retained<AnyObject>> = msg_send![class!(NSURL), URLWithString: &*text];
            if let Some(from) = from {
                put("LSQuarantineDataURL", &from);
            }
        }
        msg_send![&*file, setResourceValue: &*record, forKey: &*key, error: std::ptr::null_mut::<*mut AnyObject>()]
    }
}

/// Whether WebKit keeps named data stores (macOS 14 and later), which every browser profile but Default needs.
pub fn named_stores() -> bool {
    // SAFETY: asks a class whether it answers a class method.
    unsafe {
        let named: Bool = msg_send![class!(WKWebsiteDataStore), respondsToSelector: sel!(dataStoreForIdentifier:)];
        named.as_bool()
    }
}

/// Remove every cookie and all site data of `store` (None: the default store); `done` once WebKit has. A named store
/// only where [`named_stores`].
///
/// # Safety
/// Main thread.
pub unsafe fn clear_store(store: Option<[u8; 16]>, done: impl FnOnce() + 'static) {
    let data: *mut AnyObject = match store {
        None => msg_send![class!(WKWebsiteDataStore), defaultDataStore],
        Some(_) if !named_stores() => return,
        Some(bytes) => {
            let id = objc2_foundation::NSUUID::from_bytes(bytes);
            msg_send![class!(WKWebsiteDataStore), dataStoreForIdentifier: &*id]
        }
    };
    let every: *mut AnyObject = msg_send![class!(WKWebsiteDataStore), allWebsiteDataTypes];
    let ever: *mut AnyObject = msg_send![class!(NSDate), distantPast];
    let done = RefCell::new(Some(done));
    let block = block2::RcBlock::new(move || {
        if let Some(done) = done.borrow_mut().take() {
            done();
        }
    });
    let _: () =
        msg_send![data, removeDataOfTypes: every, modifiedSince: ever, completionHandler: &*block];
}

/// Show `path` selected in Finder; nothing is opened.
///
/// # Safety
/// Main thread.
pub unsafe fn reveal(path: &Path) {
    unsafe {
        let Some(file) = file_url(path) else {
            return;
        };
        let list: Option<Retained<AnyObject>> = msg_send![class!(NSArray), arrayWithObject: &*file];
        let workspace: *mut AnyObject = msg_send![class!(NSWorkspace), sharedWorkspace];
        if let (Some(list), false) = (list, workspace.is_null()) {
            let _: () = msg_send![workspace, activateFileViewerSelectingURLs: &*list];
        }
    }
}

/// One copy of each user script of page `web`: a popup is made with its opener's configuration, whose scripts (wry's
/// and the recorder's) were then added again. The same script objects go back, in their worlds; a document loaded
/// from now on runs each once.
///
/// # Safety
/// `web` is a live WKWebView; main thread.
pub unsafe fn one_of_each_script(web: *mut AnyObject) {
    unsafe {
        let config: Option<Retained<AnyObject>> = msg_send![web, configuration];
        let Some(config) = config else { return };
        let controller: Option<Retained<AnyObject>> = msg_send![&*config, userContentController];
        let Some(controller) = controller else { return };
        let scripts: Option<Retained<AnyObject>> = msg_send![&*controller, userScripts];
        let Some(scripts) = scripts else { return };
        // The scripts themselves, held: `userScripts` (and its copy) is the controller's own list, which
        // removeAllUserScripts empties.
        let count: usize = msg_send![&*scripts, count];
        let all: Vec<(Retained<AnyObject>, String)> = (0..count)
            .filter_map(|i| {
                let script: Option<Retained<AnyObject>> = msg_send![&*scripts, objectAtIndex: i];
                script.map(|s| {
                    let source = text(msg_send![&*s, source]).unwrap_or_default();
                    (s, source)
                })
            })
            .collect();
        if all
            .iter()
            .map(|(_, source)| source)
            .collect::<HashSet<_>>()
            .len()
            == all.len()
        {
            return;
        }
        let _: () = msg_send![&*controller, removeAllUserScripts];
        let mut seen = HashSet::new();
        for (script, source) in &all {
            if seen.insert(source) {
                let _: () = msg_send![&*controller, addUserScript: &**script];
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_load_that_was_not_replaced_is_a_failure() {
        let error = |domain: &str, code: isize, url: Option<&str>| -> Retained<AnyObject> {
            // SAFETY: the test's thread; Foundation's own classes.
            unsafe {
                let info: Retained<AnyObject> = msg_send![class!(NSMutableDictionary), dictionary];
                if let Some(url) = url {
                    let text = NSString::from_str(url);
                    let url: Retained<AnyObject> = msg_send![class!(NSURL), URLWithString: &*text];
                    let key = NSString::from_str("NSErrorFailingURLKey");
                    let _: () = msg_send![&*info, setObject: &*url, forKey: &*key];
                }
                let domain = NSString::from_str(domain);
                msg_send![class!(NSError), errorWithDomain: &*domain, code: code, userInfo: &*info]
            }
        };
        let fails = |domain, code, url| {
            // SAFETY: a live NSError.
            unsafe { load_failure(&error(domain, code, url)) }
        };
        assert_eq!(
            fails("NSURLErrorDomain", -999, None),
            None,
            "cancelled by another load"
        );
        assert_eq!(
            fails("WebKitErrorDomain", 102, None),
            None,
            "became a download"
        );
        assert_eq!(
            fails("WebKitErrorDomain", 204, None),
            None,
            "a plug-in took it"
        );
        let (url, reason) =
            fails("NSURLErrorDomain", -1003, Some("https://nowhere.test/")).unwrap();
        assert_eq!(url, "https://nowhere.test/");
        assert!(!reason.is_empty());
        assert!(fails("WebKitErrorDomain", 101, None).is_some());
    }

    #[test]
    fn a_file_without_quarantine_gets_it_and_keeps_it() {
        let dir = std::env::temp_dir().join(format!("perch-quarantine-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let file = dir.join("download.txt");
        std::fs::write(&file, "x").unwrap();
        let attribute = |path: &Path| {
            std::process::Command::new("xattr")
                .args(["-p", "com.apple.quarantine"])
                .arg(path)
                .output()
                .map(|out| String::from_utf8_lossy(&out.stdout).trim().to_string())
                .unwrap_or_default()
        };
        assert_eq!(attribute(&file), "");
        // SAFETY: the test's main thread.
        objc2::rc::autoreleasepool(|_| unsafe {
            assert!(quarantine(&file, "https://example.test/download.txt"));
            assert!(quarantine(&file, ""), "kept");
        });
        // flags;time;agent;id (the system names the agent from the app's bundle, none for a test).
        let kept = attribute(&file);
        assert_eq!(kept.split(';').count(), 4, "{kept:?}");
        let _ = std::fs::remove_dir_all(&dir);
    }
}
