//! What an agent's page needs to run where nobody looks at it (`Browsers::background`), macOS only: WebKit keeps it
//! running ([`keep_running`]), making its view does not bring Perch forward ([`quietly`]), and nothing it does opens a
//! panel or uses the microphone or camera without the person's own hand on it ([`Unasked`]). Every call runs on the main
//! thread.

use objc2::rc::Retained;
use objc2::runtime::{AnyObject, Bool, Imp, NSObject, Sel};
use objc2::{class, define_class, msg_send, sel, DefinedClass, MainThreadMarker, MainThreadOnly};

/// Keep `web` running while nobody sees it. Parked outside the window (`super::PARKED`) it counts as visible only while
/// WebKit does not look at what covers the window, and its timers slow less while the window is hidden or minimised (no
/// animation frames run then, whatever is set). These are WebKit's own switches, not API: one that a later macOS lacks is
/// left out, and the page then runs as slowly as any hidden one.
///
/// # Safety
/// `web` is a live `WKWebView`.
pub(super) unsafe fn keep_running(web: *mut AnyObject) {
    unsafe {
        let off = |object, switch| turn(object, switch, false);
        off(web, sel!(_setWindowOcclusionDetectionEnabled:));
        let configuration: *mut AnyObject = msg_send![web, configuration];
        let preferences: *mut AnyObject = msg_send![configuration, preferences];
        off(preferences, sel!(_setHiddenPageDOMTimerThrottlingEnabled:));
        off(
            preferences,
            sel!(_setPageVisibilityBasedProcessSuppressionEnabled:),
        );
    }
}

/// Whether `web` is parked: its scripts then cannot take the window's keyboard, not for a moment. Without this switch of
/// WebKit's own, `Browsers::keep_keyboard_out` gives it back.
///
/// # Safety
/// `web` is a live `WKWebView`.
pub(super) unsafe fn keep_keyboard(web: *mut AnyObject, parked: bool) {
    unsafe { turn(web, sel!(_setShouldSuppressFirstResponderChanges:), parked) }
}

/// Sets `object`'s `switch`, a method of one Bool, when it has it.
unsafe fn turn(object: *mut AnyObject, switch: Sel, on: bool) {
    unsafe {
        let has: Bool = msg_send![object, respondsToSelector: switch];
        if has.as_bool() {
            let set: unsafe extern "C-unwind" fn(*mut AnyObject, Sel, Bool) =
                std::mem::transmute(objc2::ffi::objc_msgSend as *const ());
            set(object, switch, Bool::new(on));
        }
    }
}

/// `make` without it bringing the app forward: wry activates the app for every view it makes, and an agent opens a page
/// while the person is in another app. Only for views made with nobody asking for them.
pub(super) fn quietly<T>(make: impl FnOnce() -> T) -> T {
    extern "C-unwind" fn activate(_: *mut AnyObject, _: Sel) {}
    extern "C-unwind" fn ignoring(_: *mut AnyObject, _: Sel, _: Bool) {}
    // SAFETY: main thread, where alone these are called; each stand-in has the signature of the method it stands in for,
    // and the method is put back before anything else runs.
    unsafe {
        let stand_ins = [
            (
                sel!(activate),
                std::mem::transmute::<extern "C-unwind" fn(*mut AnyObject, Sel), Imp>(activate),
            ),
            (
                sel!(activateIgnoringOtherApps:),
                std::mem::transmute::<extern "C-unwind" fn(*mut AnyObject, Sel, Bool), Imp>(
                    ignoring,
                ),
            ),
        ];
        let app = class!(NSApplication);
        let held: Vec<_> = stand_ins
            .into_iter()
            .filter_map(|(name, stand_in)| {
                let method = app.instance_method(name)?;
                Some((method, method.set_implementation(stand_in)))
            })
            .collect();
        let made = make();
        for (method, own) in held {
            method.set_implementation(own);
        }
        made
    }
}

pub(super) struct Inner(Retained<AnyObject>, bool);

thread_local! {
    /// How an agent chose to answer a dialog its last action raises, by `WKWebView`, and when it acted.
    static ARMED: std::cell::RefCell<std::collections::HashMap<usize, (String, std::time::Instant, String)>> =
        std::cell::RefCell::new(std::collections::HashMap::new());
    /// Dialogs dismissed after their action's settle window, by `WKWebView`, until a read of where the page is hands
    /// them over (`take_late`).
    static LATE: std::cell::RefCell<std::collections::HashMap<usize, Vec<serde_json::Value>>> =
        std::cell::RefCell::new(std::collections::HashMap::new());
    /// Dialogs answered for an agent, by `WKWebView`: how many so far, and the latest.
    static NOTES: std::cell::RefCell<std::collections::HashMap<usize, (u64, std::collections::VecDeque<serde_json::Value>)>> =
        std::cell::RefCell::new(std::collections::HashMap::new());
}

/// How long an agent's answer to a dialog lives: the settle window of its action, in which the core reads what the
/// action did. A dialog after it is dismissed (never another action's answer) and told with the agent's next action,
/// until the person uses the page or `LATE_UNTIL` has passed.
const DIALOG_WINDOW: std::time::Duration =
    perch_core::browser_agent::SETTLE.saturating_add(std::time::Duration::from_millis(500));
const LATE_UNTIL: std::time::Duration = std::time::Duration::from_secs(600);

/// An agent acts on `web`: a dialog its action raises is answered as `answer` (`accept`, `dismiss` or a prompt's text).
pub(super) fn arm(web: *mut AnyObject, answer: &str, origin: &str) {
    ARMED.with(|armed| {
        armed.borrow_mut().insert(
            web as usize,
            (
                answer.to_string(),
                std::time::Instant::now(),
                origin.to_string(),
            ),
        )
    });
}

/// The dialogs answered for agents on `web` so far, and the latest ones (at most 20).
pub(super) fn notes(web: *mut AnyObject) -> (u64, Vec<serde_json::Value>) {
    NOTES.with(|notes| {
        notes
            .borrow()
            .get(&(web as usize))
            .map_or((0, Vec::new()), |(count, latest)| {
                (*count, latest.iter().cloned().collect())
            })
    })
}

/// Whether an agent acted on `web` and the person has not used it since: what the page asks for is no one's (a file
/// chooser, say), and a dialog it raises is the agent's, answered or dismissed.
fn agent_acted_on(web: &AnyObject) -> bool {
    armed(web).is_some()
}

/// The answer armed for `web`, the origin it was armed for, and whether the settle window of that action is over.
fn armed(web: &AnyObject) -> Option<(String, String, bool)> {
    let page = web as *const AnyObject as *mut AnyObject;
    let (answer, at, origin) = ARMED.with(|armed| armed.borrow().get(&(page as usize)).cloned())?;
    let age = at.elapsed();
    (age < LATE_UNTIL && super::keys::input_at(page).is_none_or(|input| input < at)).then_some((
        answer,
        origin,
        age >= DIALOG_WINDOW,
    ))
}

/// How a dialog of `frame` is answered for an agent, and whether it is a late one: as the agent chose when it is from the
/// origin it acted on and its action is still settling, else dismissed (a page the action passed through on to another
/// site, or a later dialog, gets none of what the agent typed or another action chose).
fn agents_answer_for(web: &AnyObject, frame: &AnyObject) -> Option<(String, bool)> {
    let (answer, origin, late) = armed(web)?;
    Some(if !late && origin_of(frame) == origin {
        (answer, false)
    } else {
        ("dismiss".into(), late)
    })
}

/// The dialogs dismissed after their action settled, since the last call (what `where` hands the core).
pub(super) fn take_late(web: *mut AnyObject) -> Vec<serde_json::Value> {
    LATE.with(|late| {
        late.borrow_mut()
            .remove(&(web as usize))
            .unwrap_or_default()
    })
}

/// The origin of the frame that raised a dialog, as `scheme://host[:port]` (no port when it is the default one).
fn origin_of(frame: &AnyObject) -> String {
    // SAFETY: WebKit's frame info is live for the call; its origin's strings are nil or live NSStrings, main thread.
    unsafe {
        let origin: *mut AnyObject = msg_send![frame, securityOrigin];
        if origin.is_null() {
            return String::new();
        }
        let (scheme, host): (*mut AnyObject, *mut AnyObject) =
            (msg_send![origin, protocol], msg_send![origin, host]);
        let port: isize = msg_send![origin, port];
        let (scheme, host) = (
            super::view::nsstring(scheme).unwrap_or_default(),
            super::view::nsstring(host).unwrap_or_default(),
        );
        if port > 0 {
            format!("{scheme}://{host}:{port}")
        } else {
            format!("{scheme}://{host}")
        }
    }
}

fn note(
    web: &AnyObject,
    frame: &AnyObject,
    kind: &str,
    late: bool,
    message: *mut AnyObject,
    answer: &str,
) {
    // SAFETY: WebKit's message is nil or a live NSString, main thread.
    let message = unsafe { super::view::nsstring(message) }.unwrap_or_default();
    let origin = origin_of(frame);
    if late {
        LATE.with(|late| {
            let mut late = late.borrow_mut();
            let list = late.entry(web as *const AnyObject as usize).or_default();
            list.push(serde_json::json!({ "kind": kind, "message": message, "answer": answer, "origin": origin }));
            if list.len() > 20 {
                list.remove(0);
            }
        });
        return;
    }
    NOTES.with(|notes| {
        let mut notes = notes.borrow_mut();
        let entry = notes.entry(web as *const AnyObject as usize).or_default();
        entry.0 += 1;
        entry
            .1
            .push_back(serde_json::json!({ "kind": kind, "message": message, "answer": answer, "origin": origin }));
        while entry.1.len() > 20 {
            entry.1.pop_front();
        }
    });
}

define_class!(
    /// The UI delegate of a page (over wry's, which gets every other call). On a page an agent opened, a file panel
    /// opens, and the microphone or camera is used, only when the person just used the page themselves: an agent's
    /// click would otherwise open a panel over whatever they are doing. On every page, a dialog (`alert`,
    /// `confirm`, `prompt`) an agent's action raises is answered as the agent chose, and one the person's own input
    /// raises goes where it went before.
    #[unsafe(super(NSObject))]
    #[thread_kind = MainThreadOnly]
    #[name = "PerchUnaskedWatch"]
    #[ivars = Inner]
    pub(super) struct Unasked;

    impl Unasked {
        #[unsafe(method(respondsToSelector:))]
        fn responds(&self, selector: Sel) -> bool {
            let own: bool = unsafe { msg_send![super(self), respondsToSelector: selector] };
            // SAFETY: a live object, main thread.
            own || unsafe { msg_send![&*self.ivars().0, respondsToSelector: selector] }
        }

        #[unsafe(method(forwardingTargetForSelector:))]
        fn forward(&self, _selector: Sel) -> *mut AnyObject {
            Retained::as_ptr(&self.ivars().0) as *mut AnyObject
        }

        #[unsafe(method(webView:runOpenPanelWithParameters:initiatedByFrame:completionHandler:))]
        fn file_panel(
            &self,
            web: &AnyObject,
            parameters: &AnyObject,
            frame: &AnyObject,
            done: &block2::DynBlock<dyn Fn(*mut AnyObject)>,
        ) {
            if self.theirs_to_deny(web) {
                return done.call((std::ptr::null_mut(),));
            }
            // SAFETY: passed on as WebKit gave it, main thread.
            unsafe {
                msg_send![&*self.ivars().0, webView: web, runOpenPanelWithParameters: parameters, initiatedByFrame: frame, completionHandler: done]
            }
        }

        #[unsafe(method(webView:runJavaScriptAlertPanelWithMessage:initiatedByFrame:completionHandler:))]
        fn alert(
            &self,
            web: &AnyObject,
            message: *mut AnyObject,
            frame: &AnyObject,
            done: &block2::DynBlock<dyn Fn()>,
        ) {
            if let Some((answer, late)) = agents_answer_for(web, frame) {
                note(web, frame, "alert", late, message, if answer == "dismiss" { "dismissed" } else { "accepted" });
                return done.call(());
            }
            let inner = &*self.ivars().0;
            // SAFETY: a live object, main thread; passed on as WebKit gave it.
            unsafe {
                let has: bool = msg_send![inner, respondsToSelector: sel!(webView:runJavaScriptAlertPanelWithMessage:initiatedByFrame:completionHandler:)];
                if has {
                    let _: () = msg_send![inner, webView: web, runJavaScriptAlertPanelWithMessage: message, initiatedByFrame: frame, completionHandler: done];
                } else {
                    done.call(());
                }
            }
        }

        #[unsafe(method(webView:runJavaScriptConfirmPanelWithMessage:initiatedByFrame:completionHandler:))]
        fn confirm(
            &self,
            web: &AnyObject,
            message: *mut AnyObject,
            frame: &AnyObject,
            done: &block2::DynBlock<dyn Fn(Bool)>,
        ) {
            if let Some((answer, late)) = agents_answer_for(web, frame) {
                let accept = answer != "dismiss";
                note(web, frame, "confirm", late, message, if accept { "accepted" } else { "dismissed" });
                return done.call((Bool::new(accept),));
            }
            let inner = &*self.ivars().0;
            // SAFETY: a live object, main thread; passed on as WebKit gave it.
            unsafe {
                let has: bool = msg_send![inner, respondsToSelector: sel!(webView:runJavaScriptConfirmPanelWithMessage:initiatedByFrame:completionHandler:)];
                if has {
                    let _: () = msg_send![inner, webView: web, runJavaScriptConfirmPanelWithMessage: message, initiatedByFrame: frame, completionHandler: done];
                } else {
                    done.call((Bool::NO,));
                }
            }
        }

        #[unsafe(method(webView:runJavaScriptTextInputPanelWithPrompt:defaultText:initiatedByFrame:completionHandler:))]
        fn prompt(
            &self,
            web: &AnyObject,
            message: *mut AnyObject,
            default: *mut AnyObject,
            frame: &AnyObject,
            done: &block2::DynBlock<dyn Fn(*mut AnyObject)>,
        ) {
            if let Some((answer, late)) = agents_answer_for(web, frame) {
                if answer == "dismiss" {
                    note(web, frame, "prompt", late, message, "dismissed");
                    return done.call((std::ptr::null_mut(),));
                }
                // SAFETY: WebKit's default text is nil or a live NSString, main thread.
                let given = if answer == "accept" {
                    unsafe { super::view::nsstring(default) }.unwrap_or_default()
                } else {
                    answer
                };
                note(web, frame, "prompt", late, message, if given.is_empty() { "accepted" } else { &given });
                let text = objc2_foundation::NSString::from_str(&given);
                return done.call((Retained::as_ptr(&text) as *mut AnyObject,));
            }
            let inner = &*self.ivars().0;
            // SAFETY: a live object, main thread; passed on as WebKit gave it.
            unsafe {
                let has: bool = msg_send![inner, respondsToSelector: sel!(webView:runJavaScriptTextInputPanelWithPrompt:defaultText:initiatedByFrame:completionHandler:)];
                if has {
                    let _: () = msg_send![inner, webView: web, runJavaScriptTextInputPanelWithPrompt: message, defaultText: default, initiatedByFrame: frame, completionHandler: done];
                } else {
                    done.call((std::ptr::null_mut(),));
                }
            }
        }

        #[unsafe(method(webView:requestMediaCapturePermissionForOrigin:initiatedByFrame:type:decisionHandler:))]
        fn capture(
            &self,
            web: &AnyObject,
            origin: &AnyObject,
            frame: &AnyObject,
            kind: isize,
            decide: &block2::DynBlock<dyn Fn(isize)>,
        ) {
            if self.theirs_to_deny(web) {
                // WKPermissionDecisionDeny
                return decide.call((2,));
            }
            // SAFETY: passed on as WebKit gave it, main thread.
            unsafe {
                msg_send![&*self.ivars().0, webView: web, requestMediaCapturePermissionForOrigin: origin, initiatedByFrame: frame, type: kind, decisionHandler: decide]
            }
        }
    }
);

/// The person used `web` a moment ago: no agent acts on a page within that time, so what it asks for is theirs.
fn asked(web: &AnyObject) -> bool {
    super::keys::input_at(web as *const AnyObject as *mut AnyObject)
        .is_some_and(|at| at.elapsed() < perch_core::browser_agent::QUIET)
}

/// Whether a panel or permission `web` asks for goes to no one (`Unasked::theirs_to_deny`).
fn denies(agent_page: bool, web: &AnyObject) -> bool {
    (agent_page || agent_acted_on(web)) && !asked(web)
}

impl Unasked {
    /// Whether a panel or a permission the page asks for is for no one: a page an agent opened, or any page an agent just
    /// acted on (its click has the user activation a page needs to open a file chooser), when the person has not used
    /// it a moment ago. What the person's own input asks for goes on to wry.
    fn theirs_to_deny(&self, web: &AnyObject) -> bool {
        denies(self.ivars().1, web)
    }

    /// Puts one over `web`'s UI delegate; the page holds it while it lives (the view holds its delegates weakly).
    ///
    /// # Safety
    /// `web` is a live `WKWebView` with wry's delegates set.
    pub(super) unsafe fn watch(web: *mut AnyObject, agent: bool) -> Option<Retained<Self>> {
        let mtm = MainThreadMarker::new()?;
        unsafe {
            let inner: Option<Retained<AnyObject>> = msg_send![web, UIDelegate];
            let watch = Self::alloc(mtm).set_ivars(Inner(inner?, agent));
            let watch: Retained<Self> = msg_send![super(watch), init];
            let _: () = msg_send![web, setUIDelegate: &*watch];
            Some(watch)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_page_an_agent_just_acted_on_opens_no_panel_until_the_person_uses_it() {
        // SAFETY: a plain NSObject stands for the page; main thread is not needed for a pointer key.
        let page: *mut AnyObject = unsafe { msg_send![class!(NSObject), new] };
        let page_ref = unsafe { &*page };
        assert!(
            !denies(false, page_ref),
            "a person's page with no agent's action on it asks as ever"
        );
        assert!(denies(true, page_ref), "an agent's own page asks nothing");
        arm(page, "dismiss", "https://a.test");
        assert!(
            denies(false, page_ref),
            "a click of an agent has the activation a file chooser needs: no panel"
        );
        assert!(agent_acted_on(page_ref));
        super::super::keys::stamp(page);
        assert!(
            !denies(false, page_ref) && !denies(true, page_ref),
            "the person's own use is theirs"
        );
        assert!(
            !agent_acted_on(page_ref),
            "a dialog after the person used the page is theirs"
        );
    }

    #[test]
    fn an_answer_lives_only_as_long_as_its_actions_settle_window() {
        // SAFETY: a plain NSObject stands for the page.
        let page: *mut AnyObject = unsafe { msg_send![class!(NSObject), new] };
        let page_ref = unsafe { &*page };
        let armed_ago = |seconds: u64| {
            ARMED.with(|armed| {
                armed.borrow_mut().insert(
                    page as usize,
                    (
                        "accept".to_string(),
                        std::time::Instant::now() - std::time::Duration::from_secs(seconds),
                        "https://a.test".to_string(),
                    ),
                )
            });
            armed(page_ref)
        };
        let (answer, _, late) = armed_ago(0).expect("just acted");
        assert_eq!(
            (answer.as_str(), late),
            ("accept", false),
            "inside the settle window it is the action's answer"
        );
        let (_, _, late) = armed_ago(5).expect("still the agent's page");
        assert!(
            late,
            "after it the dialog is late: dismissed, never that answer"
        );
        assert!(
            armed_ago(700).is_none(),
            "long after, it is no one's but the page's own default"
        );
        assert_eq!(take_late(page), Vec::<serde_json::Value>::new());
    }
}
