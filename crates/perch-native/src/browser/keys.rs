//! The window's shortcuts and click-to-focus while a browser page has the keyboard, macOS only.
//!
//! A page is a `WKWebView` over GPUI's view; when it is first responder AppKit hands it every key, window
//! shortcuts included, and GPUI never hears of them (measured). So, as the Tauri app does (`shortcuts.rs`), a
//! local `NSEvent` monitor, installed with the first page and removed with the last, looks at each key-down first:
//! a press that resolves to one of the window's own commands is taken from the page and handed to the window;
//! anything else (typing, Escape, the site's own keys) reaches the page untouched. A key during IME composition is
//! never a shortcut.
//!
//! The same monitor gives the keyboard to whatever a press lands on: a page, or GPUI's view. AppKit's own
//! click-to-focus is not relied on (it cannot be proven headless, and GPUI never asks for first responder back).
//!
//! While Design mode picks on a page (`design.rs`), the monitor also gives the window every mouse event over that
//! page (moves, presses, releases, drags, scrolls, and the page's tracking-area events) before AppKit dispatches it,
//! so the page receives none: the window asks the page script what is under the pointer instead.
//!
//! All AppKit focus juggling for pages is here and in `view.rs`; nothing else touches first responder.
//!
//! The monitor also stamps the person's own input to a page (a key in it, a press or a scroll wheel on it): an
//! agent's action waits until the person has been quiet for `perch_core::browser_agent::QUIET` ([`input_at`]).
//!
//! A page an agent acted on ([`agent_acted`]) may hold the keyboard only when the person gave it (a press on it, or
//! picking it) after the window last had it ([`may_hold`]): a scroll or any other use gives nothing. WebKit hands the
//! keyboard to a page whose own script focuses something, whenever that runs; a key that would then reach such a page is
//! the window's, the monitor taking the keyboard back before AppKit delivers it, so nothing typed reaches the page.

use crate::keymap::Hit;
use gpui::{Keystroke, Modifiers};
use objc2::runtime::{AnyObject, Bool};
use objc2::{class, msg_send, Encode, Encoding};
use std::cell::RefCell;
use std::collections::HashMap;
use std::rc::Rc;
use std::time::Instant;

thread_local! {
    /// The person's last input to each page, by its `WKWebView`.
    static INPUT: RefCell<HashMap<usize, Instant>> = RefCell::new(HashMap::new());
    /// Pages an agent acted on, by their `WKWebView`.
    static ACTED: RefCell<HashMap<usize, Instant>> = RefCell::new(HashMap::new());
    /// When the person last gave each page the keyboard.
    static GIVEN: RefCell<HashMap<usize, Instant>> = RefCell::new(HashMap::new());
    /// When each page was last seen without the keyboard (the window took it, or it went elsewhere).
    static TAKEN: RefCell<HashMap<usize, Instant>> = RefCell::new(HashMap::new());
}

fn note(
    map: &'static std::thread::LocalKey<RefCell<HashMap<usize, Instant>>>,
    page: *mut AnyObject,
) {
    map.with(|m| m.borrow_mut().insert(page as usize, Instant::now()));
}

fn read(
    map: &'static std::thread::LocalKey<RefCell<HashMap<usize, Instant>>>,
    page: *mut AnyObject,
) -> Option<Instant> {
    map.with(|m| m.borrow().get(&(page as usize)).copied())
}

/// An agent is about to act on the page `web`.
pub fn agent_acted(web: *mut AnyObject) {
    note(&ACTED, web);
}

/// The person gave the page the keyboard: a press on it, or picking it (`view.rs`).
pub(super) fn give(page: *mut AnyObject) {
    note(&GIVEN, page);
    stamp(page);
    // The person's press ends WebKit's hold on the keyboard for an agent's action (`view.rs`) before it takes it.
    // SAFETY: `page` is a live WKWebView, main thread.
    unsafe { super::unseen::keep_keyboard(page, false) };
}

/// The page does not have the keyboard (now, or as of this moment).
pub(super) fn taken(page: *mut AnyObject) {
    note(&TAKEN, page);
}

/// Whether a page may hold the keyboard: any page no agent acted on; one an agent did, only when the person gave it the
/// keyboard since it last went without.
fn may_hold_at(acted: Option<Instant>, given: Option<Instant>, taken: Option<Instant>) -> bool {
    acted.is_none() || given.is_some_and(|given| taken.is_none_or(|taken| given > taken))
}

/// Whether an event of `kind` over a page gives it the keyboard: a press does; a scroll is only use.
fn gives_keyboard(kind: usize) -> bool {
    kind == LEFT_MOUSE_DOWN
}

/// Whether the page `web` may hold the keyboard ([`may_hold_at`]).
pub fn may_hold(web: *mut AnyObject) -> bool {
    may_hold_at(read(&ACTED, web), read(&GIVEN, web), read(&TAKEN, web))
}

/// The person used the page: a key in it, a press or a scroll on it.
pub(super) fn stamp(page: *mut AnyObject) {
    note(&INPUT, page);
}

/// When the person last pressed a key in, clicked or scrolled the page `web` (its `WKWebView`).
pub fn input_at(web: *mut AnyObject) -> Option<Instant> {
    INPUT.with(|input| input.borrow().get(&(web as usize)).copied())
}

/// The page `web` closed.
pub fn forget(web: *mut AnyObject) {
    for map in [&INPUT, &ACTED, &GIVEN, &TAKEN] {
        map.with(|m| m.borrow_mut().remove(&(web as usize)));
    }
}

#[repr(C)]
#[derive(Clone, Copy)]
struct Point {
    x: f64,
    y: f64,
}

// SAFETY: the layout of `CGPoint` (two doubles), as AppKit passes it.
unsafe impl Encode for Point {
    const ENCODING: Encoding = Encoding::Struct("CGPoint", &[Encoding::Double, Encoding::Double]);
}

#[repr(C)]
#[derive(Clone, Copy)]
struct Size {
    width: f64,
    height: f64,
}

#[repr(C)]
#[derive(Clone, Copy)]
struct Rect {
    origin: Point,
    size: Size,
}

// SAFETY: the layouts of `CGSize` and `CGRect`, as AppKit passes them.
unsafe impl Encode for Size {
    const ENCODING: Encoding = Encoding::Struct("CGSize", &[Encoding::Double, Encoding::Double]);
}
unsafe impl Encode for Rect {
    const ENCODING: Encoding = Encoding::Struct("CGRect", &[Point::ENCODING, Size::ENCODING]);
}

const KEY_DOWN: usize = 10;
const LEFT_MOUSE_DOWN: usize = 1;
const SCROLL_WHEEL: usize = 22;
const MOUSE_MOVED: usize = 5;
const LEFT_MOUSE_DRAGGED: usize = 6;
/// The mouse events the picker takes over a page: every button's down, up and drag (1-4, 6, 7, 25-27), moves (5),
/// tracking-area enter and exit (8, 9), cursor updates (17) and scrolls (22).
const MOUSE: [usize; 14] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 17, 22, 25, 26, 27];
const SHIFT: usize = 1 << 17;
const CONTROL: usize = 1 << 18;
const OPTION: usize = 1 << 19;
const COMMAND: usize = 1 << 20;
const FUNCTION: usize = 1 << 23;

/// GPUI's name for a key AppKit reports by virtual key code, for keys that type no character.
fn named(code: u16) -> Option<&'static str> {
    Some(match code {
        36 | 76 => "enter",
        48 => "tab",
        49 => "space",
        51 => "backspace",
        53 => "escape",
        117 => "delete",
        123 => "left",
        124 => "right",
        125 => "down",
        126 => "up",
        115 => "home",
        119 => "end",
        116 => "pageup",
        121 => "pagedown",
        122 => "f1",
        120 => "f2",
        99 => "f3",
        118 => "f4",
        96 => "f5",
        97 => "f6",
        98 => "f7",
        100 => "f8",
        101 => "f9",
        109 => "f10",
        103 => "f11",
        111 => "f12",
        _ => return None,
    })
}

/// The press as GPUI would report it: `base` is the key's character with no modifiers applied (AppKit's
/// `charactersByApplyingModifiers: 0`), `typed` what it would type (`characters`).
pub fn keystroke(base: &str, typed: &str, code: u16, flags: usize) -> Keystroke {
    let modifiers = Modifiers {
        control: flags & CONTROL != 0,
        alt: flags & OPTION != 0,
        shift: flags & SHIFT != 0,
        platform: flags & COMMAND != 0,
        // The arrows and other named keys carry the function flag on their own; GPUI drops it for them.
        function: flags & FUNCTION != 0 && named(code).is_none(),
    };
    let key = named(code)
        .map(str::to_string)
        .unwrap_or_else(|| base.to_lowercase());
    let key_char =
        (!typed.is_empty() && named(code).is_none() && !modifiers.control && !modifiers.platform)
            .then(|| typed.to_string());
    Keystroke {
        modifiers,
        key,
        key_char,
    }
}

/// Whether the window takes a press from the page: what the window's keymap made of it, in a page's context
/// (not a terminal; plain keys are typing). Commands, a broken binding and the leader's own Escape are the
/// window's; text a binding would type into a terminal, and everything unbound, are the page's.
pub fn window_takes(hit: Option<&Hit>, key: &str) -> bool {
    match hit {
        Some(Hit::Run { .. } | Hit::Fault(_)) => true,
        Some(Hit::LeaderEnded) => key == "escape",
        Some(Hit::Send(_) | Hit::Edit(_) | Hit::Terminal) | None => false,
    }
}

/// A mouse event, as the picker reads it.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Mouse {
    Move,
    Press,
    /// Anything else: taken, but nothing to do.
    Other,
}

impl Mouse {
    fn of(kind: usize) -> Self {
        match kind {
            LEFT_MOUSE_DOWN => Mouse::Press,
            MOUSE_MOVED | LEFT_MOUSE_DRAGGED => Mouse::Move,
            _ => Mouse::Other,
        }
    }
}

/// The installed monitor; removed when dropped.
pub struct Monitor {
    token: *mut AnyObject,
}

impl Drop for Monitor {
    fn drop(&mut self) {
        // SAFETY: `token` is the monitor AppKit returned; main thread.
        unsafe {
            let _: () = msg_send![class!(NSEvent), removeMonitor: self.token];
        }
    }
}

/// Whether `view` is a `WKWebView` or inside one; that view.
///
/// # Safety
/// `view` is nil or a live `NSView`; main thread.
unsafe fn page_of(mut view: *mut AnyObject) -> Option<*mut AnyObject> {
    unsafe {
        while !view.is_null() {
            let is_page: Bool = msg_send![view, isKindOfClass: class!(WKWebView)];
            if is_page.as_bool() {
                return Some(view);
            }
            view = msg_send![view, superview];
        }
    }
    None
}

/// What the monitor asks of the window for a key-down on a page: the key, the middle of that page; whether it takes it.
pub type TakeKey = Rc<dyn Fn(&Keystroke, (f64, f64)) -> bool>;

/// `at`, in `from`'s coordinates (the window's for null), in `parent`'s points with the origin top left.
///
/// # Safety
/// `parent` is a live `NSView`, `from` nil or a view of the same window; main thread.
unsafe fn in_parent(parent: *mut AnyObject, at: Point, from: *mut AnyObject) -> (f64, f64) {
    unsafe {
        let local: Point = msg_send![parent, convertPoint: at, fromView: from];
        let flipped: Bool = msg_send![parent, isFlipped];
        let bounds: Rect = msg_send![parent, bounds];
        let y = if flipped.as_bool() {
            local.y
        } else {
            bounds.size.height - local.y
        };
        (local.x, y)
    }
}

/// Watch key-downs and mouse events for the window whose GPUI view is `parent`. `take` gets each key-down made while
/// a page has the keyboard, with the middle of that page (points in the window, origin top left, as `pointer`'s),
/// and says whether the window takes it (it then runs it later, on its own turn); `pointer` gets each mouse event at
/// its point in the window and says whether the picker takes it.
///
/// # Safety
/// `parent` is the live GPUI `NSView` pages are children of, alive until the monitor is dropped; main thread.
pub unsafe fn install(
    parent: *mut AnyObject,
    take: TakeKey,
    pointer: Rc<dyn Fn(Mouse, f64, f64) -> bool>,
) -> Monitor {
    let parent_addr = parent as usize;
    let block = block2::RcBlock::new(move |event: *mut AnyObject| -> *mut AnyObject {
        let parent = parent_addr as *mut AnyObject;
        // SAFETY: AppKit hands a live NSEvent on the main thread; every object reached is nil-checked.
        unsafe {
            let window: *mut AnyObject = msg_send![parent, window];
            let target: *mut AnyObject = msg_send![event, window];
            if window.is_null() || target != window {
                return event;
            }
            let kind: usize = msg_send![event, type];
            let responder: *mut AnyObject = msg_send![window, firstResponder];
            let is_view: Bool = msg_send![responder, isKindOfClass: class!(NSView)];
            let in_page = if is_view.as_bool() {
                page_of(responder)
            } else {
                None
            };
            if MOUSE.contains(&kind) {
                let at: Point = msg_send![event, locationInWindow];
                let (x, y) = in_parent(parent, at, std::ptr::null_mut());
                if pointer(Mouse::of(kind), x, y) {
                    return std::ptr::null_mut();
                }
            }
            if kind == LEFT_MOUSE_DOWN || kind == SCROLL_WHEEL {
                let content: *mut AnyObject = msg_send![window, contentView];
                let frame: *mut AnyObject = msg_send![content, superview];
                let at: Point = msg_send![event, locationInWindow];
                let local: Point =
                    msg_send![frame, convertPoint: at, fromView: std::ptr::null_mut::<AnyObject>()];
                let hit: *mut AnyObject = msg_send![frame, hitTest: local];
                let on_page = page_of(hit);
                // A scroll is use, not a choice of where keys go: only a press gives a page the keyboard.
                if !gives_keyboard(kind) {
                    if let Some(page) = on_page {
                        stamp(page);
                    }
                    return event;
                }
                if let Some(page) = on_page {
                    give(page);
                }
                match on_page {
                    Some(page) if in_page != Some(page) => {
                        if let Some(old) = in_page {
                            taken(old);
                        }
                        let _: Bool = msg_send![window, makeFirstResponder: page];
                    }
                    None if in_page.is_some() => {
                        taken(in_page.unwrap());
                        let _: Bool = msg_send![window, makeFirstResponder: parent];
                    }
                    _ => {}
                }
                return event;
            }
            let Some(page) = in_page.filter(|_| kind == KEY_DOWN) else {
                return event;
            };
            if !may_hold(page) {
                // AppKit sends the key to the first responder after the monitor returns: now the window's own view.
                taken(page);
                let _: Bool = msg_send![window, makeFirstResponder: parent];
                return event;
            }
            stamp(page);
            let has_marked: Bool =
                msg_send![responder, respondsToSelector: objc2::sel!(hasMarkedText)];
            if has_marked.as_bool() {
                let composing: Bool = msg_send![responder, hasMarkedText];
                if composing.as_bool() {
                    return event;
                }
            }
            let flags: usize = msg_send![event, modifierFlags];
            let code: u16 = msg_send![event, keyCode];
            let base: *mut AnyObject = msg_send![event, charactersByApplyingModifiers: 0usize];
            let typed: *mut AnyObject = msg_send![event, characters];
            let text = |s: *mut AnyObject| -> String {
                if s.is_null() {
                    return String::new();
                }
                let bytes: *const std::ffi::c_char = msg_send![s, UTF8String];
                if bytes.is_null() {
                    String::new()
                } else {
                    std::ffi::CStr::from_ptr(bytes)
                        .to_string_lossy()
                        .into_owned()
                }
            };
            let bounds: Rect = msg_send![page, bounds];
            let middle = Point {
                x: bounds.origin.x + bounds.size.width / 2.,
                y: bounds.origin.y + bounds.size.height / 2.,
            };
            let at = in_parent(parent, middle, page);
            if take(&keystroke(&text(base), &text(typed), code, flags), at) {
                std::ptr::null_mut()
            } else {
                event
            }
        }
    });
    // SAFETY: main thread; AppKit copies the block. Mask: key down (1 << 10) and the mouse events above.
    let mask = MOUSE
        .iter()
        .fold(1u64 << KEY_DOWN, |mask, kind| mask | (1u64 << kind));
    let token: *mut AnyObject = unsafe {
        msg_send![class!(NSEvent), addLocalMonitorForEventsMatchingMask: mask, handler: &*block]
    };
    Monitor { token }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keystrokes_read_like_gpuis() {
        let k = keystroke("t", "t", 17, COMMAND);
        assert_eq!(
            (k.key.as_str(), k.modifiers.platform, k.key_char),
            ("t", true, None)
        );
        // Shift with a symbol: the base key and the shift flag, as GPUI binds `cmd-shift-]`.
        let k = keystroke("]", "}", 30, COMMAND | SHIFT);
        assert_eq!((k.key.as_str(), k.modifiers.shift), ("]", true));
        let k = keystroke("", "", 123, FUNCTION | CONTROL);
        assert_eq!(
            (k.key.as_str(), k.modifiers.function, k.modifiers.control),
            ("left", false, true)
        );
        let k = keystroke("a", "A", 0, SHIFT);
        assert_eq!((k.key.as_str(), k.key_char.as_deref()), ("a", Some("A")));
        assert_eq!(keystroke("\u{1b}", "\u{1b}", 53, 0).key, "escape");
    }

    #[test]
    fn a_page_an_agent_acted_on_holds_the_keyboard_only_when_the_person_gave_it_since_it_went_without(
    ) {
        let now = Instant::now();
        let at = |ms| now - std::time::Duration::from_millis(ms);
        assert!(
            may_hold_at(None, None, Some(at(1))),
            "no agent acted: as before"
        );
        assert!(!may_hold_at(Some(at(100)), None, None), "never given");
        assert!(
            may_hold_at(Some(at(100)), Some(at(500)), None),
            "given before the action and never left"
        );
        assert!(
            !may_hold_at(Some(at(100)), Some(at(500)), Some(at(50))),
            "the person went back to the terminal: a later focus by the page holds nothing"
        );
        assert!(
            may_hold_at(Some(at(600_000)), Some(at(10)), Some(at(50))),
            "given again since"
        );
        // A scroll stamps the person's use (an action waits) and gives nothing: only a press does. (The WebKit probe
        // cannot place a scroll: AppKit gives one made in-process the real cursor's position.)
        assert!(gives_keyboard(LEFT_MOUSE_DOWN) && !gives_keyboard(SCROLL_WHEEL));
    }

    #[test]
    fn window_takes_commands_but_not_typing_or_unbound_keys() {
        let run = Hit::Run {
            name: "tabs.next".into(),
            args: None,
        };
        assert!(window_takes(Some(&run), "]"));
        assert!(window_takes(Some(&Hit::Fault("bad".into())), "k"));
        assert!(window_takes(Some(&Hit::LeaderEnded), "escape"));
        assert!(
            !window_takes(Some(&Hit::LeaderEnded), "x"),
            "any other key still reaches the page"
        );
        assert!(!window_takes(Some(&Hit::Send("ls\n".into())), "l"));
        assert!(!window_takes(Some(&Hit::Edit("\u{1}")), "left"));
        assert!(!window_takes(Some(&Hit::Terminal), "c"));
        assert!(!window_takes(None, "escape"), "Escape is the page's");
    }
}
