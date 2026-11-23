//! `Scrollbar` — a bar the script places itself, driving a scroll area
//! somewhere else in the tree.
//!
//! `overflow_y_scrollbar()` already paints one, but only over the element it was
//! called on and only along that element's own edges. A bar beside a fixed table
//! header, a bar spanning two panes, or the bar a virtual list needs — base's
//! `VirtualList` deliberately paints none — has to be an element in its own
//! right, positioned by the script like any other.
//!
//! That leaves the question of how a bar over here reaches a scroll area over
//! there. The two are matched **by name**: a scroll area written
//! `v_flex().id("watchlist").overflow_y_scroll()` and a
//! `Scrollbar.vertical("watchlist")` share one [`ScrollHandle`], kept in window
//! element state under `ElementId::Name("watchlist")`. Both sides look it up
//! from inside `materialize`, and that is what makes the name alone enough:
//! `use_keyed_state` keys by the *path* of element ids it is called under, and
//! every node of one description is materialized at the same point in that
//! path, so two lookups of the same string land in the same slot. Calling it
//! from anywhere else — from an element's own `render`, the way
//! [`crate::scroll::Scrollable`] does — puts the ancestors' ids in front of the
//! name and reaches a different slot.
//!
//! The pairing is therefore a contract nothing in the call expresses: nothing in
//! `Scrollbar.vertical("watchlist")` says that some other element has to carry
//! that id. So a bar whose scroll area never turns up says so, rather than
//! sitting there hit-testable and refusing to move.

use gpui::{
    AnyElement, App, Bounds, ElementId, IntoElement, ListState, ParentElement, Pixels, Point,
    Refineable as _, ScrollHandle, SharedString, Size, StatefulInteractiveElement, StyleRefinement,
    Styled, UniformListScrollHandle, Window, div, px,
};
use gpui_base::{ElementExt as _, Scrollbar, ScrollbarAxis, ScrollbarHandle};

use crate::materialize::{Behavior, Children, StateStyles, warn_ignored_key, warn_unhonoured_a11y};

/// The bar. Its identity comes from `new(id)`, so `id()` is ignored.
pub(in crate::materialize) fn scrollbar(
    id: String,
    refinement: StyleRefinement,
    behavior: Behavior,
    states: StateStyles,
    children: Children,
    window: &mut Window,
    cx: &mut App,
) -> AnyElement {
    warn_ignored_key(&behavior, "Scrollbar");
    // `Scrollbar` is a painted element, not a control: it has no focus handle,
    // no role and no `Interactivity` for one to be set on.
    warn_unhonoured_a11y(&behavior, "Scrollbar", &[]);
    // HERDR: a check draws outside any view, where a bar has no area to read.
    if crate::materialize::checking() {
        return div().into_any_element();
    }
    // Its colors come from the theme's scrollbar tokens and the element around
    // it is a positioning box, so a state style here has nowhere to land.
    // Saying so beats dropping it without a word.
    if states.hover.is_some() || states.active.is_some() || states.focus.is_some() {
        tracing::warn!(
            "state styles on a Scrollbar are ignored; the bar's own colors come from the \
             theme's scrollbar tokens, and the element around it only positions it"
        );
    }

    let target = SharedString::from(id);
    let handle = shared_scroll_position(&ElementId::Name(target.clone()), window, cx)
        .read(cx)
        .clone();
    warn_if_unclaimed(&target, &handle, window, cx);

    // `new(...)` is both axes, and `Scrollbar.horizontal`/`.vertical` narrow it
    // through the same `axis` a radio group uses — one spelling of orientation
    // in the script API rather than two.
    let axis = behavior
        .axis
        .map_or(ScrollbarAxis::Both, ScrollbarAxis::from);
    let mut bar = Scrollbar::new(&handle)
        // Left alone, the id is `Scrollbar::new`'s call site — this line — which
        // every scrollbar in the application would then share, along with its
        // hover, drag and fade state. The axis is part of the id because one
        // scroll area can carry a horizontal and a vertical bar at once.
        .id((ElementId::Name(target), axis_name(axis)))
        .axis(axis);

    if let Some(mode) = behavior.scrollbar_mode {
        bar = bar.mode(mode);
    }
    if let Some(scroll_size) = behavior.scroll_size {
        bar = bar.scroll_size(scroll_size);
    }
    if behavior.viewport_from_layout {
        bar = bar.viewport_from_layout();
    }

    // `Scrollbar` lays itself out absolutely at the full size of its parent and
    // implements no `Styled` of its own, so where the bar goes and how wide its
    // lane is are styles on the box around it. Children go in the same box: it
    // is an ordinary element, and a bar drawn over a corner button should be
    // able to hold the button.
    let mut frame = div();
    frame.style().refine(&refinement);
    frame.extend(children);
    frame.child(bar).into_any_element()
}

/// Gives a scroll area the position an explicit [`Scrollbar`] reads.
///
/// Called from `flex_element` for every `overflow_*_scroll` element, which is
/// what turns `id("watchlist")` into a name a bar elsewhere can address.
pub(in crate::materialize) fn track_scroll_position<
    E: StatefulInteractiveElement + ParentElement,
>(
    element: E,
    identity: &ElementId,
    owned: Option<crate::entities::PlainScrollHandle>,
    window: &mut Window,
    cx: &mut App,
) -> E {
    // HERDR: a check draws outside any view, where there's no element state.
    if crate::materialize::checking() {
        return element;
    }
    let mut element = element;
    let handle = if let Some(owned) = owned {
        // PERCH: an area laid out before takes the request as gpui's own, in this frame's prepaint
        // against its last viewport (as the next frame would), so it does not wait for a frame the
        // platform may not ask for (a headless draw). One not laid out yet waits one frame for that.
        let laid_out = owned.handle.bounds().size != Size::default();
        if let Some(index) = owned.pending.get().filter(|_| laid_out) {
            owned.pending.set(None);
            owned.waited.set(false);
            owned.handle.scroll_to_item(index);
        } else if owned.pending.get().is_some() && !owned.waited.replace(true) {
            element = element.on_prepaint(|_, window, _| {
                window.on_next_frame(|window, _| window.refresh());
            });
        } else if let Some(index) = owned.pending.take() {
            owned.waited.set(false);
            let requested = owned.handle.clone();
            // Native scrolling needs the viewport and overflow from a completed layout.
            element = element.on_prepaint(move |_, window, _| {
                window.on_next_frame(move |window, _| {
                    requested.scroll_to_item(index);
                    window.refresh();
                });
            });
        }
        // PERCH: held at its end (`PlainScrollHandle::end`) until the person scrolls it, or presses in it: a
        // click that opens or folds something in the area keeps what is under the pointer where it was, as a page's
        // does, instead of the end staying put and the content above it moving.
        if owned.handle.holds_bottom() {
            let held = owned.handle.clone();
            element = element.on_scroll(move |_, _, _| held.release_bottom());
            let held = owned.handle.clone();
            element = element.capture_any_mouse_down(move |_, _, _| held.release_bottom());
        }
        shared_scroll_position(identity, window, cx).update(cx, |shared, _| {
            *shared = SharedScroll::Handle(owned.handle.clone());
        });
        owned.handle
    } else {
        scroll_position(identity, window, cx)
    };
    element.track_scroll(&handle)
}

/// PERCH: the width of an edge fade (`edge_fades`), which a revealed element clears (`reveal`).
pub(in crate::materialize) const EDGE_FADE: Pixels = px(28.);

/// PERCH: what a horizontal scroll area that hides content past an edge shows there: a fade into
/// `color` (the area's own background) and a chevron that scrolls about a viewport that way
/// (`edge_fades`). Read from the area's position as GPUI lays it out, in this frame's prepaint, so
/// no script runs when the area scrolls or resizes. A test reads each edge shown as
/// `<name>:edge-left` / `<name>:edge-right` in the probe.
pub(in crate::materialize) fn edge_fades(
    identity: &ElementId,
    name: Option<SharedString>,
    color: gpui::Hsla,
    window: &mut Window,
    cx: &mut App,
) -> Option<AnyElement> {
    if crate::materialize::checking() {
        return None;
    }
    let handle = match shared_scroll_position(identity, window, cx).read(cx) {
        SharedScroll::Handle(handle) => handle.clone(),
        _ => return None,
    };
    let scroller = handle.clone();
    let prepaint = move |_: Bounds<Pixels>, window: &mut Window, _: &mut App| {
        let area = handle.bounds();
        let (at, max) = (-handle.offset().x, handle.max_offset().x);
        let width = EDGE_FADE.min(area.size.width / 2.);
        let mut edges = Vec::new();
        // Layout rounds, so an area that fits can scroll by a pixel or so: that hides nothing.
        for (left, hidden) in [(true, at > px(2.)), (false, at < max - px(2.))] {
            if !hidden {
                continue;
            }
            let x = if left {
                area.left()
            } else {
                area.right() - width
            };
            let bounds = Bounds::new(
                gpui::point(x, area.top()),
                gpui::size(width, area.size.height),
            );
            edges.push((
                left,
                window.insert_hitbox(bounds, gpui::HitboxBehavior::BlockMouseExceptScroll),
            ));
        }
        edges
    };
    let paint = move |_: Bounds<Pixels>,
                      edges: Vec<(bool, gpui::Hitbox)>,
                      window: &mut Window,
                      _: &mut App| {
        #[cfg(not(feature = "render-test-support"))]
        let _ = &name;
        let ink = window.text_style().color.opacity(0.8);
        let clear = color.opacity(0.);
        for (left, hitbox) in edges {
            let b = hitbox.bounds;
            #[cfg(feature = "render-test-support")]
            if let Some(name) = &name {
                let side = if left { "left" } else { "right" };
                crate::probe::note(
                    format!("{name}:edge-{side}").into(),
                    b,
                    window.content_mask().bounds,
                );
            }
            let (from, to) = if left {
                ((color, 0.45), (clear, 1.))
            } else {
                ((clear, 0.), (color, 0.55))
            };
            window.paint_quad(gpui::fill(
                b,
                gpui::linear_gradient(
                    90.,
                    gpui::linear_color_stop(from.0, from.1),
                    gpui::linear_color_stop(to.0, to.1),
                ),
            ));
            let (cx_, cy) = (
                if left {
                    b.left() + px(9.)
                } else {
                    b.right() - px(9.)
                },
                b.center().y,
            );
            let (tip, back) = if left {
                (cx_ - px(2.), cx_ + px(2.))
            } else {
                (cx_ + px(2.), cx_ - px(2.))
            };
            let mut chevron = gpui::PathBuilder::stroke(px(1.3));
            chevron.move_to(gpui::point(back, cy - px(4.)));
            chevron.line_to(gpui::point(tip, cy));
            chevron.line_to(gpui::point(back, cy + px(4.)));
            if let Ok(path) = chevron.build() {
                window.paint_path(path, ink);
            }
            window.set_cursor_style(gpui::CursorStyle::PointingHand, &hitbox);
            let scroller = scroller.clone();
            window.on_mouse_event(move |event: &gpui::MouseDownEvent, phase, window, cx| {
                if phase != gpui::DispatchPhase::Bubble
                    || event.button != gpui::MouseButton::Left
                    || !hitbox.is_hovered(window)
                {
                    return;
                }
                let step = (scroller.bounds().size.width - EDGE_FADE * 2.).max(EDGE_FADE);
                let (offset, max) = (scroller.offset(), scroller.max_offset().x);
                let at = if left {
                    (-offset.x - step).max(px(0.))
                } else {
                    (-offset.x + step).min(max)
                };
                scroller.set_offset(gpui::point(-at, offset.y));
                cx.stop_propagation();
                window.refresh();
            });
        }
    };
    // Absolute with no insets: at the start of the content box, where it widens the content GPUI
    // scrolls by nothing (at the padding box's corner it would, by the padding).
    Some(
        gpui::canvas(prepaint, paint)
            .absolute()
            .size_0()
            .into_any_element(),
    )
}

/// The scroll position shared by a scroll area and the bars driving it.
///
/// Keyed by the element's own identity rather than by anything the description
/// carries: without a script-owned handle, window element state is the one
/// place both sides of the pairing can reach with nothing but a name.
fn scroll_position(identity: &ElementId, window: &mut Window, cx: &mut App) -> ScrollHandle {
    // The area keeps its position under a key of its own rather than in the
    // shared slot. A lazy list of the same name overwrites that slot on every
    // frame, and an area that read its handle back out of it would be handed a
    // fresh, unscrolled one every frame -- it would stop scrolling entirely
    // rather than merely lose the bar.
    let handle = window
        .use_keyed_state((identity.clone(), "scroll-area"), cx, |_, _| {
            ScrollHandle::default()
        })
        .read(cx)
        .clone();
    let shared = shared_scroll_position(identity, window, cx);
    if !matches!(shared.read(cx), SharedScroll::Handle(_)) {
        warn_about_two_scrollers(identity, window, cx);
    }
    // Last one described wins the bar, which is what two scroll areas sharing
    // a name have always done.
    shared.update(cx, |shared, _| {
        *shared = SharedScroll::Handle(handle.clone())
    });
    handle
}

/// Reports one name claimed by two things that cannot share a position.
///
/// Once per name, not once per frame: both claimants rewrite the shared slot
/// every time they are materialized, so the condition is true for as long as
/// the description stands.
fn warn_about_two_scrollers(identity: &ElementId, window: &mut Window, cx: &mut App) {
    let reported =
        window.use_keyed_state((identity.clone(), "scroll-name-collision"), cx, |_, _| {
            false
        });
    if *reported.read(cx) {
        return;
    }
    reported.update(cx, |reported, _| *reported = true);
    tracing::warn!(
        "{identity:?} names both a scroll area and a lazy list; each keeps scrolling, but a \
         Scrollbar of that name drives whichever was described last. Give one of them a name \
         of its own"
    );
}

/// The scroll position one name can carry.
///
/// A scroll area and a virtual list scroll through a [`ScrollHandle`]; GPUI's
/// own lazy lists keep their position in a handle of their own. A `Scrollbar`
/// pairs by name and does not know which it was given, so the shared slot
/// holds any of them and answers as the bar's handle itself.
#[derive(Clone)]
pub(in crate::materialize) enum SharedScroll {
    Handle(ScrollHandle),
    Uniform(UniformListScrollHandle),
    List(ListState),
}

impl Default for SharedScroll {
    fn default() -> Self {
        Self::Handle(ScrollHandle::default())
    }
}

impl SharedScroll {
    /// The handle this name carries, as the bar's own trait.
    ///
    /// Base's `Scrollbar` erases its handle to `Rc<dyn ScrollbarHandle>`
    /// anyway; the enum exists so a scroll area can still get its concrete
    /// `ScrollHandle` back, and one match is the whole of what the bar needs.
    fn inner(&self) -> &dyn ScrollbarHandle {
        match self {
            Self::Handle(handle) => handle,
            Self::Uniform(handle) => handle,
            Self::List(state) => state,
        }
    }
}

impl ScrollbarHandle for SharedScroll {
    fn viewport_bounds(&self) -> Bounds<Pixels> {
        self.inner().viewport_bounds()
    }

    fn offset(&self) -> Point<Pixels> {
        self.inner().offset()
    }

    fn set_offset(&self, offset: Point<Pixels>) {
        self.inner().set_offset(offset)
    }

    fn content_size(&self) -> Size<Pixels> {
        self.inner().content_size()
    }

    fn start_drag(&self) {
        self.inner().start_drag()
    }

    fn end_drag(&self) {
        self.inner().end_drag()
    }
}

/// The slot itself, for the one caller that has to *write* it.
///
/// A `VirtualList` brings its own retained handle — base's own type, carrying
/// the pending `scroll_to_item` alongside the offset — so the pairing works the
/// other way round there: the list puts its position in the slot rather than
/// taking one out of it. Everything else only ever reads.
pub(in crate::materialize) fn shared_scroll_position(
    identity: &ElementId,
    window: &mut Window,
    cx: &mut App,
) -> gpui::Entity<SharedScroll> {
    window.use_keyed_state(identity.clone(), cx, |_, _| SharedScroll::default())
}

/// Distinguishes the bars over one scroll area. They share a scroll position,
/// but a drag on one is not a drag on the other.
fn axis_name(axis: ScrollbarAxis) -> &'static str {
    match axis {
        ScrollbarAxis::Vertical => "vertical",
        ScrollbarAxis::Horizontal => "horizontal",
        ScrollbarAxis::Both => "both",
    }
}

/// Whether a bar has been through a frame, and whether it has already
/// complained about the scroll area it never found.
#[derive(Default)]
struct ScrollTarget {
    /// The first frame proves nothing: no element has been laid out yet, so the
    /// shared position is empty whether or not a scroll area claims this name.
    rendered_once: bool,
    reported: bool,
}

/// Reports a scrollbar whose named scroll area never turned up.
///
/// Nothing enforces the pairing, so the failure mode is a bar that is laid out,
/// painted and hit-tested and yet completely inert — which reads as a broken
/// scrollbar rather than as a misspelt name. The viewport is the evidence:
/// `track_scroll` fills it in during layout, so from the second frame onwards an
/// empty one means nothing is scrolling under this name. A scroll area that is
/// genuinely collapsed to nothing reports here too, and it should: a bar over a
/// zero-sized viewport cannot move either.
///
/// Reported once. A warning repeated every frame is a warning nobody reads.
fn warn_if_unclaimed(
    target: &SharedString,
    handle: &SharedScroll,
    window: &mut Window,
    cx: &mut App,
) {
    let viewport = handle.viewport_bounds().size;
    let unclaimed = viewport.width <= px(0.) || viewport.height <= px(0.);
    let state = window.use_keyed_state(
        (ElementId::Name(target.clone()), "scroll-target"),
        cx,
        |_, _| ScrollTarget::default(),
    );
    state.update(cx, |state, _| {
        if !state.rendered_once {
            state.rendered_once = true;
        } else if unclaimed && !state.reported {
            state.reported = true;
            tracing::warn!(
                "Scrollbar(\"{target}\") drives nothing: no element with id(\"{target}\") is \
                 scrolling, or the one that is has no size. A bar is paired with its scroll \
                 area by name, and the area owns the scrolling — give it \
                 `.id(\"{target}\").overflow_y_scroll()`. `overflow_y_scrollbar()` is the other \
                 arrangement: it paints its own bar and shares nothing"
            );
        }
    });
}
