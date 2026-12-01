//! PERCH: what a test needs to compare a script's elements with another renderer's: for each
//! element the script named with `.id("...")`, its laid-out box in logical pixels, its resolved
//! colours and its font. Only with the `render-test-support` feature.
//!
//! Every named node is wrapped in [`Probe`], which lays out exactly as the element it wraps (it
//! hands back the inner layout id) and, when GPUI prepaints it, records the box GPUI gave it and
//! the style the script set on it, resolved against the text style it inherits there. Records
//! accumulate on the thread until [`clear`]; a frame GPUI replays from its view cache prepaints
//! nothing, so call `window.refresh()` before the draw a test reads.

use std::{cell::RefCell, collections::BTreeMap};

use gpui::{
    AbsoluteLength, AnyElement, App, Bounds, Element, ElementId, FontStyle, FontWeight,
    GlobalElementId, Hsla, InspectorElementId, IntoElement, LayoutId, Pixels, Refineable,
    SharedString, StyleRefinement, Window,
};

/// One named element as GPUI last laid it out.
#[derive(Clone, Debug, PartialEq)]
pub struct ProbeRecord {
    /// The name the script gave with `.id(...)`.
    pub name: SharedString,
    /// Its box, in logical pixels from the window's top left.
    pub bounds: Bounds<Pixels>,
    /// PERCH: the content mask it is drawn under (the clip of every overflow-hidden or scrolling
    /// ancestor), so a test can tell what of `bounds` actually shows.
    pub mask: Bounds<Pixels>,
    /// Its own background, when it sets a solid one.
    pub background: Option<Hsla>,
    /// Its own border colour, when it sets one.
    pub border_color: Option<Hsla>,
    /// Its border widths (top, right, bottom, left), resolved.
    pub border_widths: [Pixels; 4],
    /// Its corner radii (top left, top right, bottom right, bottom left), resolved.
    pub corner_radii: [Pixels; 4],
    /// The text style its text is drawn with: inherited, then refined by its own.
    pub text_color: Hsla,
    pub font_family: SharedString,
    pub font_size: Pixels,
    pub font_weight: FontWeight,
    pub font_style: FontStyle,
    /// The line height GPUI draws: the requested one rounded to whole pixels.
    pub line_height: Pixels,
    /// PERCH: the line height the style asks for, before GPUI's rounding.
    pub line_height_requested: Pixels,
    /// Its own opacity, when it sets one.
    pub opacity: Option<f32>,
}

thread_local! {
    static RECORDS: RefCell<BTreeMap<SharedString, ProbeRecord>> = const { RefCell::new(BTreeMap::new()) };
    static NAMED: std::cell::Cell<bool> = const { std::cell::Cell::new(true) };
    static BUDGET: std::cell::Cell<Option<std::time::Duration>> = const { std::cell::Cell::new(None) };
}

/// The time budget every script call runs under while set, in place of the render and event
/// budgets: a test stops a screen part-way on purpose, as a slow machine would. `None` restores them.
pub fn set_budget(budget: Option<std::time::Duration>) {
    BUDGET.with(|cell| cell.set(budget));
}

pub(crate) fn budget() -> Option<std::time::Duration> {
    BUDGET.with(std::cell::Cell::get)
}

thread_local! {
    static SCALE: std::cell::Cell<Option<u32>> = const { std::cell::Cell::new(None) };
}

/// PERCH: how many times the app's budget a script call gets in a test while no [`set_budget`] holds:
/// twice in a debug build, as the timing tests judge a noisy machine (a debug build under load stopped
/// screens the app draws); the budgets themselves in a release build and under
/// `PERCH_BUDGET_STRICT=1` (docs/TESTING.md).
pub(crate) fn budget_scale() -> u32 {
    static STRICT: std::sync::OnceLock<bool> = std::sync::OnceLock::new();
    SCALE.with(std::cell::Cell::get).unwrap_or_else(|| {
        let strict =
            *STRICT.get_or_init(|| std::env::var("PERCH_BUDGET_STRICT").as_deref() == Ok("1"));
        if cfg!(debug_assertions) && !strict {
            2
        } else {
            1
        }
    })
}

/// PERCH: sets [`budget_scale`] on this thread: `Some(1)` for a test whose point is a call cut at the
/// app's own budget; `None` restores the default.
pub fn set_budget_scale(scale: Option<u32>) {
    SCALE.with(|cell| cell.set(scale.map(|s| s.max(1))));
}

/// Whether scripts name their elements for the probe ([`crate::probing`]); on by default.
pub fn named() -> bool {
    NAMED.with(std::cell::Cell::get)
}

/// Turns naming off (a test timing what a release build does) or back on.
pub fn set_named(on: bool) {
    NAMED.with(|named| named.set(on));
}

/// Forgets every record.
pub fn clear() {
    RECORDS.with(|records| records.borrow_mut().clear());
}

/// The last record for each name, by name.
pub fn records() -> BTreeMap<SharedString, ProbeRecord> {
    RECORDS.with(|records| records.borrow().clone())
}

/// The last record for `name`.
pub fn record(name: &str) -> Option<ProbeRecord> {
    RECORDS.with(|records| records.borrow().get(name).cloned())
}

/// PERCH: records a box the engine draws itself (no script node: a scroll area's edge fade) under
/// `name`, with no style of its own.
pub(crate) fn note(name: SharedString, bounds: Bounds<Pixels>, mask: Bounds<Pixels>) {
    let record = ProbeRecord {
        name: name.clone(),
        bounds,
        mask,
        background: None,
        border_color: None,
        border_widths: [Pixels::ZERO; 4],
        corner_radii: [Pixels::ZERO; 4],
        text_color: Hsla::default(),
        font_family: SharedString::default(),
        font_size: Pixels::ZERO,
        font_weight: FontWeight::default(),
        font_style: FontStyle::default(),
        line_height: Pixels::ZERO,
        line_height_requested: Pixels::ZERO,
        opacity: None,
    };
    RECORDS.with(|records| records.borrow_mut().insert(name, record));
}

/// Wraps a named node so its layout is recorded. PERCH: public, so a host's native element (an editor drawn in a
/// script's slot) is recorded under a name too, with the text style it sets on itself.
pub fn wrap(name: SharedString, style: StyleRefinement, element: AnyElement) -> AnyElement {
    Probe {
        name,
        style: Box::new(style),
        element,
    }
    .into_any_element()
}

pub(crate) struct Probe {
    name: SharedString,
    style: Box<StyleRefinement>,
    element: AnyElement,
}

impl Element for Probe {
    type RequestLayoutState = ();
    type PrepaintState = ();

    fn id(&self) -> Option<ElementId> {
        None
    }

    fn source_location(&self) -> Option<&'static core::panic::Location<'static>> {
        None
    }

    fn request_layout(
        &mut self,
        _: Option<&GlobalElementId>,
        _: Option<&InspectorElementId>,
        window: &mut Window,
        cx: &mut App,
    ) -> (LayoutId, ()) {
        (self.element.request_layout(window, cx), ())
    }

    fn prepaint(
        &mut self,
        _: Option<&GlobalElementId>,
        _: Option<&InspectorElementId>,
        bounds: Bounds<Pixels>,
        _: &mut (),
        window: &mut Window,
        cx: &mut App,
    ) {
        let style = &self.style;
        let mut text = window.text_style();
        text.refine(&style.text);
        let rem = window.rem_size();
        let px = |length: Option<AbsoluteLength>| length.map_or(Pixels::ZERO, |l| l.to_pixels(rem));
        let (widths, radii) = (&style.border_widths, &style.corner_radii);
        let record = ProbeRecord {
            name: self.name.clone(),
            bounds,
            mask: window.content_mask().bounds,
            background: style
                .background
                .as_ref()
                .and_then(|fill| fill.color())
                .and_then(|background| background.as_solid()),
            border_color: style.border_color,
            border_widths: [
                px(widths.top),
                px(widths.right),
                px(widths.bottom),
                px(widths.left),
            ],
            corner_radii: [
                px(radii.top_left),
                px(radii.top_right),
                px(radii.bottom_right),
                px(radii.bottom_left),
            ],
            text_color: text.color,
            font_family: text.font_family.clone(),
            font_size: text.font_size.to_pixels(rem),
            font_weight: text.font_weight,
            font_style: text.font_style,
            line_height: text.line_height_in_pixels(rem),
            line_height_requested: text.line_height.to_pixels(text.font_size, rem),
            opacity: style.opacity,
        };
        RECORDS.with(|records| records.borrow_mut().insert(self.name.clone(), record));
        self.element.prepaint(window, cx);
    }

    fn paint(
        &mut self,
        _: Option<&GlobalElementId>,
        _: Option<&InspectorElementId>,
        _: Bounds<Pixels>,
        _: &mut (),
        _: &mut (),
        window: &mut Window,
        cx: &mut App,
    ) {
        self.element.paint(window, cx);
    }
}
