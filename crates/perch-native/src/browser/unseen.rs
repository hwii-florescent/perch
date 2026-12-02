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

pub(super) struct Inner(Retained<AnyObject>);

define_class!(
    /// The UI delegate of a page an agent opened (over wry's, which gets every other call): a file panel opens, and the
    /// microphone or camera is used, only when the person just used the page themselves. An agent's click would
    /// otherwise open a panel over whatever they are doing.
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
            if !asked(web) {
                return done.call((std::ptr::null_mut(),));
            }
            // SAFETY: passed on as WebKit gave it, main thread.
            unsafe {
                msg_send![&*self.ivars().0, webView: web, runOpenPanelWithParameters: parameters, initiatedByFrame: frame, completionHandler: done]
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
            if !asked(web) {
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

impl Unasked {
    /// Puts one over `web`'s UI delegate; the page holds it while it lives (the view holds its delegates weakly).
    ///
    /// # Safety
    /// `web` is a live `WKWebView` with wry's delegates set.
    pub(super) unsafe fn watch(web: *mut AnyObject) -> Option<Retained<Self>> {
        let mtm = MainThreadMarker::new()?;
        unsafe {
            let inner: Option<Retained<AnyObject>> = msg_send![web, UIDelegate];
            let watch = Self::alloc(mtm).set_ivars(Inner(inner?));
            let watch: Retained<Self> = msg_send![super(watch), init];
            let _: () = msg_send![web, setUIDelegate: &*watch];
            Some(watch)
        }
    }
}
