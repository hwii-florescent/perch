//! What a browser page records for agents' `perch browser console`, `network` and `pdf`, macOS only
//! (`perch_core::browser_agent::capture`, DECISIONS 2026-11-30).
//!
//! Every page gets the core's two scripts before its first load, from document start, main frame only: the recorder
//! in the isolated world `perch-agent`, and the console hook in the page's own world, which hands console text to the
//! recorder as DOM events. No script message handler is added, so nothing native is reachable from the page. Both need
//! `WKContentWorld` (macOS 11); before it a page records nothing, as it runs no page script either.
//!
//! wry's navigation delegate is wrapped by [`NavigationWatch`], which notes the main document's HTTP status and the
//! loads of it that failed before a document came, then passes the call on to wry's; every other call goes straight
//! to wry's. A committed document clears the failures, as the recorder starts empty with each document.
//!
//! A PDF is WebKit's with its annotations taken out (PDFKit): WebKit makes each link one, holding its whole address,
//! which every other read redacts.

use super::view::{nsstring, Done};
use objc2::rc::{Allocated, Retained};
use objc2::runtime::{AnyClass, AnyObject, NSObject, Sel};
use objc2::{class, define_class, msg_send, sel, DefinedClass, MainThreadMarker, MainThreadOnly};
use objc2_foundation::NSString;
use perch_core::browser_agent::capture::{CAPTURE_SCRIPT, CONSOLE_HOOK, MAX_FAILURES};
use serde_json::{json, Value};
use std::cell::{Cell, RefCell};
use std::collections::VecDeque;
use std::rc::Rc;

/// What the navigation delegate saw of the main document.
#[derive(Default)]
struct Navigation {
    /// The main document's last response, until it commits: its address and HTTP status.
    pending: Option<(String, isize)>,
    /// The committed document's.
    document: Option<(String, isize)>,
    /// Loads that failed before a document came: the address and WebKit's reason, the newest last.
    failures: VecDeque<(String, String)>,
}

impl Navigation {
    /// A document came at `url`: the status noted for its response becomes the document's, unless it was another
    /// address's (a response that became a download, then a page from the back-forward cache, which brings none).
    fn commit(&mut self, url: &str) {
        let page = |url: &str| url.split('#').next().unwrap_or_default().to_string();
        self.document = self
            .pending
            .take()
            .filter(|(seen, _)| page(seen) == page(url));
        self.failures.clear();
    }

    fn failed(&mut self, url: String, reason: String) {
        if self.failures.len() >= MAX_FAILURES {
            self.failures.pop_front();
        }
        self.failures.push_back((url, reason));
    }
}

/// The URL an `NSURL` holds; "" for nil.
///
/// # Safety
/// `url` is nil or a live NSURL; main thread.
unsafe fn absolute(url: *mut AnyObject) -> String {
    if url.is_null() {
        return String::new();
    }
    unsafe { nsstring(msg_send![url, absoluteString]) }.unwrap_or_default()
}

pub struct Watching {
    /// wry's delegate, which every call reaches.
    inner: Retained<AnyObject>,
    seen: Rc<RefCell<Navigation>>,
}

define_class!(
    /// wry's navigation delegate with the main document's status and failures noted on the way.
    #[unsafe(super(NSObject))]
    #[thread_kind = MainThreadOnly]
    #[name = "PerchNavigationWatch"]
    #[ivars = Watching]
    pub struct NavigationWatch;

    impl NavigationWatch {
        /// What this or wry's delegate answers: WebKit asks once, when the delegate is set.
        #[unsafe(method(respondsToSelector:))]
        fn responds(&self, selector: Sel) -> bool {
            let own: bool = unsafe { msg_send![super(self), respondsToSelector: selector] };
            own || self.inner_responds(selector)
        }

        #[unsafe(method(forwardingTargetForSelector:))]
        fn forward(&self, _selector: Sel) -> *mut AnyObject {
            Retained::as_ptr(&self.ivars().inner) as *mut AnyObject
        }

        #[unsafe(method(webView:decidePolicyForNavigationResponse:decisionHandler:))]
        fn response(
            &self,
            web: &AnyObject,
            response: &AnyObject,
            decide: &block2::DynBlock<dyn Fn(isize)>,
        ) {
            // SAFETY: WebKit's objects, on the main thread; every result is nil- and class-checked.
            unsafe {
                let main: bool = msg_send![response, isForMainFrame];
                let answer: *mut AnyObject = msg_send![response, response];
                if main && !answer.is_null() {
                    let http: bool = msg_send![answer, isKindOfClass: class!(NSHTTPURLResponse)];
                    self.ivars().seen.borrow_mut().pending = http.then(|| {
                        let status: isize = msg_send![answer, statusCode];
                        (absolute(msg_send![answer, URL]), status)
                    });
                }
                if self.inner_responds(sel!(webView:decidePolicyForNavigationResponse:decisionHandler:)) {
                    let _: () = msg_send![&*self.ivars().inner, webView: web, decidePolicyForNavigationResponse: response, decisionHandler: decide];
                } else {
                    // WKNavigationResponsePolicyAllow
                    decide.call((1,));
                }
            }
        }

        #[unsafe(method(webView:didCommitNavigation:))]
        fn committed(&self, web: &AnyObject, navigation: *mut AnyObject) {
            // SAFETY: the WKWebView WebKit passed, main thread.
            let url = unsafe { absolute(msg_send![web, URL]) };
            self.ivars().seen.borrow_mut().commit(&url);
            if self.inner_responds(sel!(webView:didCommitNavigation:)) {
                // SAFETY: passed on as WebKit gave it, main thread.
                let _: () = unsafe { msg_send![&*self.ivars().inner, webView: web, didCommitNavigation: navigation] };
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
    }
);

impl NavigationWatch {
    fn inner_responds(&self, selector: Sel) -> bool {
        // SAFETY: a live object, main thread.
        unsafe { msg_send![&*self.ivars().inner, respondsToSelector: selector] }
    }

    /// Notes a failed load of the main document, unless it was only replaced: by another load (cancelled), by a
    /// download or a refused navigation (interrupted by policy), or by a plug-in.
    fn failed(&self, error: &AnyObject) {
        // SAFETY: an NSError, main thread; every result is nil-checked.
        let (domain, code, reason, url) = unsafe {
            let code: isize = msg_send![error, code];
            let domain = nsstring(msg_send![error, domain]).unwrap_or_default();
            let reason = nsstring(msg_send![error, localizedDescription]).unwrap_or_default();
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
                    let text: *mut AnyObject = msg_send![info, objectForKey: &*key];
                    let is_text: bool =
                        !text.is_null() && msg_send![text, isKindOfClass: class!(NSString)];
                    if is_text {
                        nsstring(text).unwrap_or_default()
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
        if !replaced {
            self.ivars().seen.borrow_mut().failed(url, reason);
        }
    }
}

/// A page's recording: its scripts are in and wry's navigation delegate is wrapped, for as long as this lives.
pub struct Capture {
    _watch: Retained<NavigationWatch>,
    seen: Rc<RefCell<Navigation>>,
}

impl Capture {
    /// Puts the recorder (in `world`, the isolated world) and the console hook (in the page's world) into `web` and
    /// wraps its navigation delegate. Call it before the page's first load. `None` without content worlds
    /// (before macOS 11), where nothing is recorded.
    ///
    /// # Safety
    /// `web` is a live WKWebView with wry's delegate set; main thread.
    pub unsafe fn install(web: *mut AnyObject, world: Option<&AnyObject>) -> Option<Capture> {
        let world = world?;
        let mtm = MainThreadMarker::new()?;
        let scripts = AnyClass::get(c"WKUserScript")?;
        unsafe {
            let makes: bool = msg_send![scripts, instancesRespondToSelector: sel!(initWithSource:injectionTime:forMainFrameOnly:inContentWorld:)];
            let page_world: Option<Retained<AnyObject>> =
                msg_send![AnyClass::get(c"WKContentWorld")?, pageWorld];
            let page_world = page_world?;
            if !makes {
                return None;
            }
            let config: Option<Retained<AnyObject>> = msg_send![web, configuration];
            let controller: Option<Retained<AnyObject>> =
                msg_send![&*config?, userContentController];
            let controller = controller?;
            for (source, world) in [(CONSOLE_HOOK, &*page_world), (CAPTURE_SCRIPT, world)] {
                let source = NSString::from_str(source);
                let made: Allocated<AnyObject> = msg_send![scripts, alloc];
                // WKUserScriptInjectionTimeAtDocumentStart
                let script: Option<Retained<AnyObject>> = msg_send![made, initWithSource: &*source, injectionTime: 0isize, forMainFrameOnly: true, inContentWorld: world];
                let _: () = msg_send![&*controller, addUserScript: &*script?];
            }
            let inner: Option<Retained<AnyObject>> = msg_send![web, navigationDelegate];
            let seen = Rc::new(RefCell::new(Navigation::default()));
            let watch = NavigationWatch::alloc(mtm).set_ivars(Watching {
                inner: inner?,
                seen: seen.clone(),
            });
            let watch: Retained<NavigationWatch> = msg_send![super(watch), init];
            // The view holds its delegate weakly: `Capture` keeps it, and wry keeps its own.
            let _: () = msg_send![web, setNavigationDelegate: &*watch];
            Some(Capture {
                _watch: watch,
                seen,
            })
        }
    }

    /// What answers a `network` command with what the navigation delegate saw added to the page script's answer.
    pub fn with_navigation(&self, done: Done) -> Done {
        let seen = self.seen.clone();
        Box::new(move |answer| {
            done(answer.map(|mut answer| {
                if answer["ok"] == json!(true) && answer.is_object() {
                    let seen = seen.borrow();
                    if let Some((url, status)) = &seen.document {
                        answer["document"] = json!({ "url": url, "status": status });
                    }
                    answer["failures"] = seen
                        .failures
                        .iter()
                        .map(|(url, error)| json!({ "url": url, "error": error }))
                        .collect();
                }
                answer
            }))
        })
    }
}

/// WebKit's PDF of the whole page (`createPDFWithConfiguration:`, macOS 11) as `{pdf, url, foreign, secrets, doc}`: the
/// URL read when it is made, and the page script's `counts` of other sites' frames and typed secret fields in the
/// whole page (the core refuses a PDF that would show either).
///
/// # Safety
/// Main thread.
pub unsafe fn make_pdf(web: Retained<wry::WryWebView>, counts: Value, done: Done) {
    use base64::Engine as _;
    let target = Retained::as_ptr(&web) as *mut AnyObject;
    unsafe {
        let makes: bool = msg_send![target, respondsToSelector: sel!(createPDFWithConfiguration:completionHandler:)];
        if !makes {
            return done(Err("engine_unavailable".into()));
        }
        let page = web.clone();
        let done = Cell::new(Some(done));
        let block = block2::RcBlock::new(move |data: *mut AnyObject, _error: *mut AnyObject| {
            let Some(done) = done.take() else { return };
            // SAFETY: WebKit calls this once on the main thread with NSData or nil; the view is retained.
            let (pdf, url) = (
                if data.is_null() {
                    Err("no_pdf")
                } else {
                    unlinked(data)
                },
                absolute(msg_send![&*page, URL]),
            );
            done(match pdf {
                Ok(pdf) => Ok(json!({
                    "pdf": base64::engine::general_purpose::STANDARD.encode(pdf),
                    "url": url,
                    "foreign": counts["foreign"],
                    "secrets": counts["secrets"],
                    "closed": counts["closed"],
                    "doc": counts["doc"],
                })),
                Err(code) => Err(code.into()),
            });
        });
        let _: () = msg_send![target, createPDFWithConfiguration: std::ptr::null_mut::<AnyObject>(), completionHandler: &*block];
    }
}

#[link(name = "PDFKit", kind = "framework")]
unsafe extern "C" {}

/// WebKit's PDF without its annotations, copied out, or why not. Its size is checked before anything is copied: in
/// base64 a PDF bigger than a picture may be would not fit in one frame to the core.
///
/// # Safety
/// `data` is a live NSData; main thread.
unsafe fn unlinked(data: *mut AnyObject) -> Result<Vec<u8>, &'static str> {
    let fits = |data: *mut AnyObject| {
        // SAFETY: a live NSData.
        let length: usize = unsafe { msg_send![data, length] };
        length <= perch_core::browser_agent::PICTURE_MAX
    };
    if !fits(data) {
        return Err("pdf_too_large");
    }
    unsafe {
        let made: Allocated<AnyObject> =
            msg_send![AnyClass::get(c"PDFDocument").ok_or("no_pdf")?, alloc];
        let document: Option<Retained<AnyObject>> = msg_send![made, initWithData: data];
        let document = document.ok_or("no_pdf")?;
        let pages: usize = msg_send![&*document, pageCount];
        for n in 0..pages {
            let page: *mut AnyObject = msg_send![&*document, pageAtIndex: n];
            let annotations: Option<Retained<AnyObject>> = if page.is_null() {
                None
            } else {
                msg_send![page, annotations]
            };
            let Some(annotations) = annotations else {
                continue;
            };
            // A copy, as removing one changes the page's own list.
            let annotations: Retained<AnyObject> = msg_send![&*annotations, copy];
            let count: usize = msg_send![&*annotations, count];
            for i in 0..count {
                let annotation: *mut AnyObject = msg_send![&*annotations, objectAtIndex: i];
                let _: () = msg_send![page, removeAnnotation: annotation];
            }
        }
        let out: Option<Retained<AnyObject>> = msg_send![&*document, dataRepresentation];
        let out = out.ok_or("no_pdf")?;
        let out = Retained::as_ptr(&out) as *mut AnyObject;
        if !fits(out) {
            return Err("pdf_too_large");
        }
        let length: usize = msg_send![out, length];
        let start: *const u8 = msg_send![out, bytes];
        if start.is_null() || length == 0 {
            return Err("no_pdf");
        }
        Ok(std::slice::from_raw_parts(start, length).to_vec())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_status_is_the_documents_only_when_it_came_for_its_address() {
        let mut seen = Navigation {
            pending: Some(("http://localhost:3000/a".into(), 404)),
            ..Navigation::default()
        };
        seen.failed("http://localhost:9/".into(), "down".into());
        seen.commit("http://localhost:3000/a#top");
        assert_eq!(seen.document, Some(("http://localhost:3000/a".into(), 404)));
        assert!(seen.failures.is_empty());
        seen.pending = Some(("http://localhost:3000/report.zip".into(), 200));
        seen.commit("http://localhost:3000/a");
        assert_eq!(seen.document, None, "a download's status is not the page's");
        assert_eq!(seen.pending, None);
    }

    #[test]
    fn only_the_newest_failures_are_kept() {
        let mut seen = Navigation::default();
        for n in 0..MAX_FAILURES + 5 {
            seen.failed(format!("http://localhost:{n}/"), "down".into());
        }
        assert_eq!(seen.failures.len(), MAX_FAILURES);
        assert_eq!(seen.failures[0].0, "http://localhost:5/");
    }
}
