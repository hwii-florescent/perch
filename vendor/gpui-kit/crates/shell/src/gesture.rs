//! PERCH: the person's input a script is handling right now, for a host that grants something only on a real gesture
//! (a paste reads the clipboard, a drop hands over its files, a press may open a file picker), as a browser does.
//! A dispatch of a key press, a file drop or a mouse press or click holds a [`Gesture`] until its handler returns;
//! nothing else does, so a render, a timer or a task finds none.

use std::cell::RefCell;
use std::path::PathBuf;

/// One input the person gave.
#[derive(Clone, Debug)]
pub enum Gesture {
    /// A key pressed (not released).
    Key(gpui::Keystroke),
    /// Files dropped from outside, these paths.
    Drop(Vec<PathBuf>),
    /// A mouse button pressed or released on the element whose handler runs, or a click on it.
    Press,
}

impl Gesture {
    /// Whether this is the paste chord: Cmd+V or Ctrl+V, without Alt or Shift.
    pub fn is_paste(&self) -> bool {
        matches!(self, Gesture::Key(k) if k.key.eq_ignore_ascii_case("v")
            && (k.modifiers.platform || k.modifiers.control) && !k.modifiers.alt && !k.modifiers.shift)
    }
}

thread_local! {
    static CURRENT: RefCell<Vec<Gesture>> = const { RefCell::new(Vec::new()) };
}

/// Holds `gesture` as the current one until dropped.
pub(crate) struct Held;

pub(crate) fn hold(gesture: Gesture) -> Held {
    CURRENT.with(|stack| stack.borrow_mut().push(gesture));
    Held
}

impl Drop for Held {
    fn drop(&mut self) {
        CURRENT.with(|stack| stack.borrow_mut().pop());
    }
}

/// The gesture whose handler is running, if any.
pub fn current() -> Option<Gesture> {
    CURRENT.with(|stack| stack.borrow().last().cloned())
}
