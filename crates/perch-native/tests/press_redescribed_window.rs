//! A press survives the screen describing new elements above it before the button comes up.
//!
//! GPUI keeps a press in the state of the element it landed on, filed under the element's id path.
//! An element the script gave no `id(...)` was named by the order it was described in, so marks
//! described before it while the button was down (in the app, the Git status landing on earlier
//! rows of the Files tree) named its boxes anew, the press was forgotten and the click never came.
//!
//! Elements without an id must still never share one: GPUI would give them one scroll place. Two
//! scroll areas without an id, in boxes of the same name in two panes, are scrolled apart, and so are
//! one in a control's slot and one among its children, and two in rows of one list. A list row that is an
//! element of another description, which a script can hand over by mistake, is drawn empty.
//!
//! The screen here is that shape and nothing else: a row with an id inside two boxes without one
//! (each with a handler, so GPUI gives it a place in the path), and the row's own press describes
//! marks before those boxes and attaches an element it had described, unused, before the root.
//! Offscreen, as the other render
//! tests: no window is shown or focused, no core runs, every event goes through the window's own
//! dispatch.

use gpui::{px, size, AppContext as _, HeadlessAppContext, Modifiers, PlatformInput, Window};
use gpui_shell::probe;
use perch_native::mods::{self, POLL};
use perch_native::sidebar::State;
use perch_native::ui::Workspace;
use serde_json::json;
use std::sync::Arc;

const SCREEN: &str = r##"
import { View, div, list, uniform_list } from "gpui-kit";
import { Collapsible } from "gpui-base";
export default class extends View {
  init() { this.marks = 0; this.clicks = 0; }
  render() {
    const area = (name) =>
      div().h(40).w(100).overflow_y_scroll().child(div().id(`${name}-text`).h(400).w(100));
    const pane = (side) => div().id(side).child(div().id("body").child(area(side)));
    // Described before the root, and part of the screen only once the row is pressed.
    const banner = div().h(1).w(1);
    // Described first, so each mark comes before the boxes below in the description's order.
    const marks = [];
    for (let i = 0; i < this.marks; i++) marks.push(div().h(1).w(1));
    const root = div().id("root").size_full().flex().flex_col()
      .child(div().flex().children(marks))
      .child(div().id(`clicks-${this.clicks}`).h(1).w(1))
      .child(div().id(`marks-${this.marks}`).h(1).w(1))
      // Boxes with a handler (here a hover) take part in GPUI's id path, as the Files tree's do.
      .child(div().flex().flex_col().on_hover(() => {})
        .child(div().flex().flex_col().on_hover(() => {})
          .child(div().id("row").h(40).w(200)
            .on_mouse_down("left", (_e, cx) => { this.marks = 30; cx.notify(); })
            .on_click((_e, cx) => { this.clicks += 1; cx.notify(); }))))
      .child(pane("left"))
      .child(pane("right"))
      .child(Collapsible.new().open(true)
        .children(Array.from({ length: 12 }, () => div().h(1).w(1)))
        .child(div().child(div().h(1).w(1)).child(area("child")))
        .content(area("slot")))
      .child(div().h(80).w(200).child(list("rows", 2, (index) => `row-${index}`,
        (index) => div().h(40).child(area(`row-${index}`)))))
      .child(div().h(80).w(200).child(uniform_list("stale", 2, (index) => `stale-${index}`,
        (range) => [area("fresh"), header].slice(range.start, range.end))));
    // Of this description, not of the list's rows.
    const header = div().h(40).w(100);
    return this.marks ? root.child(banner) : root;
  }
}
"##;

fn main() {
    let scratch = std::env::temp_dir().join(format!("perch-press-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&scratch);
    std::fs::create_dir_all(scratch.join("home")).unwrap();
    std::env::set_var("HOME", scratch.join("home"));
    let user = scratch.join("native-mods");
    std::fs::create_dir_all(user.join("instructions")).unwrap();
    std::fs::write(user.join("instructions/mod.json"), r#"{ "name": "Press" }"#).unwrap();
    std::fs::write(user.join("instructions/main.js"), SCREEN).unwrap();

    let mut cx = HeadlessAppContext::with_platform(
        gpui_platform::current_platform(true).text_system(),
        Arc::new(()),
        gpui_platform::current_headless_renderer,
    );
    let (tx, _asked) = futures::channel::mpsc::unbounded();
    let mut state = State::default();
    state.connect();
    let model = state.model();
    let window = cx
        .open_window(size(px(1024.), px(600.)), |_, cx| {
            cx.new(|cx| {
                Workspace::new(model, Some(tx), cx)
                    .with_core(|| Err(anyhow::anyhow!("no core in this test")))
            })
        })
        .unwrap();
    let workspace = window.entity(&cx).unwrap();
    cx.update(|cx| mods::start_in(user.clone(), &workspace, window.into(), cx));
    let opened = window
        .update(&mut cx, |ws, _, cx| {
            ws.open_screen("instructions", json!({}), None, None, cx)
        })
        .unwrap();
    assert!(opened, "the screen is drawn in the instructions slot");

    // Runs what is due and draws a fresh frame; answers where `name` is drawn.
    let step = |cx: &mut HeadlessAppContext, name: &str| {
        cx.advance_clock(POLL);
        cx.run_until_parked();
        cx.update_window(window.into(), |_, window: &mut Window, cx| {
            probe::clear();
            window.refresh();
            let _ = window.draw(cx);
        })
        .unwrap();
        probe::records().get(name).map(|r| r.bounds)
    };
    let input = |cx: &mut HeadlessAppContext, input: PlatformInput| {
        cx.update_window(window.into(), |_, window: &mut Window, cx| {
            window.dispatch_event(input, cx);
        })
        .unwrap();
    };

    let at = (0..200)
        .find_map(|_| step(&mut cx, "row"))
        .expect("the row is drawn")
        .center();
    assert!(step(&mut cx, "clicks-0").is_some(), "no click yet");
    input(
        &mut cx,
        PlatformInput::MouseDown(gpui::MouseDownEvent {
            button: gpui::MouseButton::Left,
            position: at,
            modifiers: Modifiers::default(),
            click_count: 1,
            first_mouse: false,
        }),
    );
    // The press made the script describe its marks; the row is still under the pointer.
    let row = step(&mut cx, "row").expect("the row is drawn while pressed");
    assert!(
        step(&mut cx, "marks-30").is_some(),
        "the press described the marks before the button came up"
    );
    assert!(
        row.contains(&at),
        "the row is still under the pointer: {row:?}"
    );
    input(
        &mut cx,
        PlatformInput::MouseUp(gpui::MouseUpEvent {
            button: gpui::MouseButton::Left,
            position: at,
            modifiers: Modifiers::default(),
            click_count: 1,
        }),
    );
    assert!(
        step(&mut cx, "clicks-1").is_some(),
        "the press, released on the same row, is its click though marks were described above it"
    );

    for (wheeled, other) in [
        ("left-text", "right-text"),
        ("slot-text", "child-text"),
        ("row-0-text", "row-1-text"),
    ] {
        let before = step(&mut cx, wheeled).expect("the wheeled area is drawn");
        let still = step(&mut cx, other).expect("the other area is drawn");
        input(
            &mut cx,
            PlatformInput::Scroll(gpui::ScrollEvent {
                source: gpui::ScrollSource::Pointer,
                position: before.origin + gpui::point(px(10.), px(10.)),
                delta: gpui::ScrollDelta::Pixels(gpui::point(px(0.), px(-50.))),
                modifiers: Modifiers::default(),
                touch_phase: gpui::TouchPhase::Moved,
            }),
        );
        step(&mut cx, wheeled);
        let moved = step(&mut cx, wheeled).expect("the wheeled area is drawn");
        assert!(moved.top() < before.top(), "the wheel scrolls {wheeled}");
        assert_eq!(
            step(&mut cx, other).map(|b| b.top()),
            Some(still.top()),
            "{other} stays where it was when {wheeled} is scrolled"
        );
    }
    let _ = std::fs::remove_dir_all(&scratch);
    println!("press_redescribed_window: ok");
}
