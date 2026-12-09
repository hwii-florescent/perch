//! Real input for an agent's action (phase 10C), macOS only: what the page script planned (a click, a drag or a key
//! press, in the page's own CSS pixels) is sent to the page's `WKWebView` as the `NSEvent`s a person's hand makes, so the page
//! sees trusted input (`isTrusted`).
//!
//! Measured in a window never shown (`tests/browser_webkit.rs`, DECISIONS 2026-12-02): an event handed to the view's own
//! methods reaches the page whether or not the window is shown, key, or the app active, and the pointer never moves; handed to
//! the window or the application it reaches nothing. WebKit takes the window's keyboard for a page whose element
//! gets focus unless its own switch is on (`unseen::keep_keyboard`), which the view turns on for an action.
//!
//! Never sent: a right click or a Control-click (WebKit opens its context menu over the person's screen), a click on
//! what opens a picker, and a drag that starts WebKit's drag session. The page script plans none of them; the checks
//! here are the second line, as the page cannot be trusted with numbers that reach AppKit.

use objc2::runtime::{AnyObject, Bool};
use objc2::{class, msg_send};
use serde_json::Value;

use super::view::CgPoint;

const SHIFT: usize = 1 << 17;
const CONTROL: usize = 1 << 18;
const ALT: usize = 1 << 19;
const COMMAND: usize = 1 << 20;

/// A point of the page, in CSS pixels from the top left of what shows.
#[derive(Clone, Copy, Debug, PartialEq)]
pub(super) struct At {
    pub x: f64,
    pub y: f64,
}

#[derive(Clone, Debug, PartialEq)]
pub(super) enum Plan {
    /// Clicks `from` to `clicks` (a double click's second one is sent alone, after the page was asked again).
    Click {
        at: At,
        clicks: isize,
        from: isize,
        flags: usize,
    },
    Drag {
        from: At,
        to: At,
    },
    Press {
        characters: String,
        ignoring: String,
        code: u16,
        flags: usize,
    },
}

fn point(value: &Value) -> Option<At> {
    let (x, y) = (value["x"].as_f64()?, value["y"].as_f64()?);
    (x.is_finite()
        && y.is_finite()
        && (0. ..=100_000.).contains(&x)
        && (0. ..=100_000.).contains(&y))
    .then_some(At { x, y })
}

/// Flags of the modifiers a plan names (Shift, Alt and Meta only: Control with a click is a right click to AppKit).
fn flags(list: &Value, click: bool) -> Option<usize> {
    let mut flags = 0;
    for name in list.as_array()? {
        flags |= match name.as_str()? {
            "Shift" => SHIFT,
            "Alt" => ALT,
            "Meta" if !click => COMMAND,
            "Control" if !click => CONTROL,
            _ => return None,
        };
    }
    Some(flags)
}

/// The key a name or character is: what it types, what it types without Shift, and its (ANSI) virtual key code.
fn key_of(name: &str) -> Option<(String, String, u16)> {
    let named = |chars: &str, code: u16| Some((chars.to_string(), chars.to_string(), code));
    match name {
        "Enter" => return named("\r", 36),
        "Tab" => return named("\t", 48),
        "Escape" => return named("\u{1b}", 53),
        "Backspace" => return named("\u{7f}", 51),
        "Delete" => return named("\u{f728}", 117),
        "Space" | " " => return named(" ", 49),
        "ArrowLeft" => return named("\u{f702}", 123),
        "ArrowRight" => return named("\u{f703}", 124),
        "ArrowDown" => return named("\u{f701}", 125),
        "ArrowUp" => return named("\u{f700}", 126),
        "Home" => return named("\u{f729}", 115),
        "End" => return named("\u{f72b}", 119),
        "PageUp" => return named("\u{f72c}", 116),
        "PageDown" => return named("\u{f72d}", 121),
        _ => {}
    }
    if let Some(number) = name.strip_prefix('F').and_then(|n| n.parse::<u32>().ok()) {
        const CODES: [u16; 12] = [122, 120, 99, 118, 96, 97, 98, 100, 101, 109, 103, 111];
        let at = usize::try_from(number).ok()?.checked_sub(1)?;
        let chars = char::from_u32(0xf703 + number)?.to_string();
        return Some((chars.clone(), chars, *CODES.get(at)?));
    }
    let mut chars = name.chars();
    let (c, None) = (chars.next()?, chars.next()) else {
        return None;
    };
    if c.is_control() {
        return None;
    }
    // ANSI layout: a character's key (0 when it has none here, which a page sees as keyCode 0).
    const KEYS: &str = "asdfhgzxcv\0bqweryt123465=97-80]ou[ip\0lj'k;\\,/nm.\0\0`";
    let base = c.to_lowercase().next().unwrap_or(c);
    let code = KEYS
        .chars()
        .position(|k| k == base && k != '\0')
        .map_or(0, |at| at as u16);
    Some((c.to_string(), base.to_string(), code))
}

/// What the page script planned, checked: only what the window would itself build from numbers and names.
pub(super) fn plan_of(plan: &Value) -> Option<Plan> {
    match plan["kind"].as_str()? {
        "click" => {
            let clicks = plan["clicks"].as_i64().filter(|c| (1..=2).contains(c))?;
            Some(Plan::Click {
                at: point(plan)?,
                clicks: clicks as isize,
                from: plan["from"]
                    .as_i64()
                    .filter(|f| (1..=2).contains(f))
                    .unwrap_or(1) as isize,
                flags: flags(&plan["modifiers"], true)?,
            })
        }
        "drag" => Some(Plan::Drag {
            from: point(&plan["from"])?,
            to: point(&plan["to"])?,
        }),
        "press" => {
            let (characters, ignoring, code) = key_of(plan["key"].as_str()?)?;
            Some(Plan::Press {
                characters,
                ignoring,
                code,
                flags: flags(&plan["modifiers"], false)?,
            })
        }
        _ => None,
    }
}

/// Sends the plan to `web`: the events, in order, now.
///
/// ponytail: the page script checked what is under the point a few milliseconds ago; a page that swaps the element
/// in that gap (a `select` under the point) gets a click it did not get checked. File choosers and permission
/// prompts that click raises are denied meanwhile (`unseen.rs`), and the pointer never moves. Upgrade path: check
/// the hit again in the page at the instant of the click, which WebKit's own hit test API does not offer.
///
/// # Safety
/// `web` is a live `WKWebView` in a window; main thread.
pub(super) unsafe fn send(web: *mut AnyObject, plan: &Plan, zoom: f64) -> Result<(), &'static str> {
    unsafe {
        let window: *mut AnyObject = msg_send![web, window];
        if window.is_null() {
            return Err("page_not_shown");
        }
        let number: isize = msg_send![window, windowNumber];
        let info: *mut AnyObject = msg_send![class!(NSProcessInfo), processInfo];
        let now = || -> f64 { msg_send![info, systemUptime] };
        // The view's points, then the window's: the view is flipped and the page is scaled by its zoom.
        let in_window = |at: At| -> CgPoint {
            msg_send![web, convertPoint: CgPoint { x: at.x * zoom, y: at.y * zoom }, toView: std::ptr::null_mut::<AnyObject>()]
        };
        let mouse = |kind: usize, at: At, clicks: isize, flags: usize| {
            let event: *mut AnyObject = msg_send![class!(NSEvent), mouseEventWithType: kind, location: in_window(at),
                modifierFlags: flags, timestamp: now(), windowNumber: number, context: std::ptr::null_mut::<AnyObject>(),
                eventNumber: 0isize, clickCount: clicks, pressure: 1.0f32];
            // The view's own responder methods, typed: nothing goes through the window or the application.
            if !event.is_null() {
                match kind {
                    1 => msg_send![web, mouseDown: event],
                    2 => msg_send![web, mouseUp: event],
                    _ => msg_send![web, mouseDragged: event],
                }
            }
        };
        match plan {
            Plan::Click {
                at,
                clicks,
                from,
                flags,
            } => {
                for n in *from..=*clicks {
                    mouse(1, *at, n, *flags);
                    mouse(2, *at, n, *flags);
                }
            }
            Plan::Drag { from, to } => {
                mouse(1, *from, 1, 0);
                // A page that follows the pointer sees it travel, not jump.
                for step in 1..=8 {
                    let t = f64::from(step) / 8.;
                    let at = At {
                        x: from.x + (to.x - from.x) * t,
                        y: from.y + (to.y - from.y) * t,
                    };
                    mouse(6, at, 1, 0);
                }
                mouse(2, *to, 1, 0);
            }
            Plan::Press {
                characters,
                ignoring,
                code,
                flags,
            } => {
                let text = |s: &str| -> *mut AnyObject {
                    let c = std::ffi::CString::new(s).unwrap_or_default();
                    msg_send![class!(NSString), stringWithUTF8String: c.as_ptr()]
                };
                for kind in [10usize, 11] {
                    let event: *mut AnyObject = msg_send![class!(NSEvent), keyEventWithType: kind,
                        location: CgPoint { x: 0., y: 0. }, modifierFlags: *flags, timestamp: now(), windowNumber: number,
                        context: std::ptr::null_mut::<AnyObject>(), characters: text(characters),
                        charactersIgnoringModifiers: text(ignoring), isARepeat: Bool::NO, keyCode: *code];
                    if !event.is_null() {
                        if kind == 10 {
                            let _: () = msg_send![web, keyDown: event];
                        } else {
                            let _: () = msg_send![web, keyUp: event];
                        }
                    }
                }
            }
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn a_plan_is_only_what_the_window_would_build_from_numbers_and_names() {
        let click = |plan: Value| plan_of(&plan);
        assert_eq!(
            click(
                json!({ "kind": "click", "x": 10.5, "y": 4, "clicks": 2, "modifiers": ["Shift", "Alt"] })
            ),
            Some(Plan::Click {
                at: At { x: 10.5, y: 4. },
                clicks: 2,
                from: 1,
                flags: SHIFT | ALT
            })
        );
        // Control and Meta make a click a menu or a new window: the script never plans them, and this refuses them.
        for modifiers in [
            json!(["Control"]),
            json!(["Meta"]),
            json!(["Hyper"]),
            json!("Shift"),
        ] {
            assert_eq!(
                click(
                    json!({ "kind": "click", "x": 1, "y": 1, "clicks": 1, "modifiers": modifiers })
                ),
                None
            );
        }
        for bad in [
            json!({ "kind": "click", "x": -1, "y": 1, "clicks": 1, "modifiers": [] }),
            json!({ "kind": "click", "x": 1, "y": 1e9, "clicks": 1, "modifiers": [] }),
            json!({ "kind": "click", "x": 1, "y": 1, "clicks": 3, "modifiers": [] }),
            json!({ "kind": "click", "x": "1", "y": 1, "clicks": 1, "modifiers": [] }),
            json!({ "kind": "menu" }),
            json!({ "kind": "drag", "from": { "x": 1, "y": 1 } }),
            json!({ "kind": "press", "key": "", "modifiers": [] }),
        ] {
            assert_eq!(plan_of(&bad), None, "{bad}");
        }
    }

    #[test]
    fn keys_have_the_characters_and_codes_of_a_us_keyboard() {
        let key = key_of;
        assert_eq!(key("a"), Some(("a".into(), "a".into(), 0)));
        assert_eq!(key("A"), Some(("A".into(), "a".into(), 0)));
        assert_eq!(key("b"), Some(("b".into(), "b".into(), 11)));
        assert_eq!(key("1"), Some(("1".into(), "1".into(), 18)));
        assert_eq!(key("-"), Some(("-".into(), "-".into(), 27)));
        assert_eq!(key("Enter"), Some(("\r".into(), "\r".into(), 36)));
        assert_eq!(key("ArrowLeft").map(|k| k.2), Some(123));
        assert_eq!(key("Home").map(|k| k.2), Some(115));
        assert_eq!(key("End").map(|k| k.2), Some(119));
        assert_eq!(key("F1").map(|k| k.2), Some(122));
        assert_eq!(key("F12").map(|k| k.2), Some(111));
        assert_eq!(key("F13"), None);
        assert_eq!(key("ab"), None);
        assert_eq!(key("\u{7}"), None);
    }
}
