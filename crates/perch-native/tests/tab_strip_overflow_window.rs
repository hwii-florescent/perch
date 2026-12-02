//! A strip that overflows draws its tabs only inside its own bounds: with the sidebar open and a
//! long strip (sessions, a stack, plain terminals, files), at widths that overflow, scrolled to the
//! start and to the end, after a tab is added and after a drag, no part of any tab shows left of
//! the strip's start (under the sidebar) or right of its end. The active tab stays in view.
//!
//! "Shows" is the tab's box cut by the clip GPUI draws it under (`ProbeRecord::mask`): a tab
//! scrolled out of the strip keeps its laid-out box, which is fine as long as nothing of it is
//! drawn there.
//!
//! Then the strip as a browser's, at 3, 10 and 30 tabs (`browser_like`): tabs share its width
//! evenly; a narrow tab drops its quiet × before its name and shows its icon alone only below
//! about 4rem, while the focused tab keeps room for its name and its × beside it; only tabs at their
//! least width that still do not fit scroll, with a fade and a chevron at each edge they hide tabs
//! past, and a chevron or the wheel scrolls with no script render. The focused tab's × stays shown,
//! the others' wait for the pointer, and a tab's tooltip has its whole title and folder.
//!
//! Offscreen, no core: no window is shown or focused, every event goes through the window's own
//! dispatch.

use futures::channel::mpsc::unbounded;
use gpui::{
    point, px, size, AppContext as _, Bounds, HeadlessAppContext, Modifiers, MouseButton,
    MouseDownEvent, MouseMoveEvent, MouseUpEvent, Pixels, PlatformInput, ScrollDelta, ScrollEvent,
    ScrollSource, TouchPhase, Window, WindowHandle,
};
use gpui_shell::probe::{self, ProbeRecord};
use perch_core::protocol::ServerMessage;
use perch_native::client::Update;
use perch_native::mods::{self, WindowMods, POLL};
use perch_native::sidebar::State;
use perch_native::ui::Workspace;
use serde_json::{json, Value};
use std::path::PathBuf;
use std::sync::Arc;

const HEIGHT: f32 = 700.;
const SESSIONS: usize = 15;

fn message(value: Value) -> ServerMessage {
    serde_json::from_value(value).unwrap()
}

/// `lead` with sub-sessions `sub1`, `sub2`, then `s0`.. (every third a plain terminal).
fn state() -> State {
    state_of(&ids())
}

/// These sessions in one checkout of `/work` (every third a plain terminal; `sub…` are `lead`'s).
fn state_of(ids: &[String]) -> State {
    let project = json!({"id": "p", "hostId": "local", "name": "Work", "path": "/work",
        "favorite": false, "createdAt": 0, "updatedAt": 0});
    let checkout = json!({"id": "w1", "projectId": "p", "hostId": "local", "path": "/work",
        "name": "w1", "dirty": false, "state": "active", "createdAt": 0, "updatedAt": 0,
        "pinned": false});
    let mut state = State::default();
    state.connect();
    state.apply(&message(json!({
        "type": "server.info", "hostname": "studio", "isSsh": false, "platform": "macOS",
        "capabilities": ["workspace.snapshot", "workspace.order.v1"]})));
    state.apply(&message(json!({
        "type": "project.list", "requestId": "r", "hostId": "local", "snapshotEpoch": "e",
        "snapshotRevision": 1, "projects": [project.clone()]})));
    state.apply(&message(json!({
        "type": "workspace.snapshot", "requestId": "r", "hostId": "local", "snapshotEpoch": "e",
        "snapshotRevision": 1, "projects": [project], "workspaces": [checkout]})));
    let sessions: Vec<Value> = ids
        .iter()
        .enumerate()
        .map(|(i, id)| {
            let parent = id.starts_with("sub").then_some("lead");
            let provider = (i % 3 != 2).then_some("claude");
            json!({"id": id, "title": format!("{id} a longer title"), "cwd": "/work",
                "createdAt": i, "status": "idle", "hostId": "local", "projectId": "p",
                "workspaceId": "w1", "cliProviderId": provider, "parentSessionId": parent})
        })
        .collect();
    state.apply(&message(
        json!({"type": "session.list", "sessions": sessions}),
    ));
    state
}

fn ids() -> Vec<String> {
    ["lead", "sub1", "sub2"]
        .into_iter()
        .map(str::to_string)
        .chain((0..SESSIONS).map(|n| format!("s{n}")))
        .collect()
}

struct Rig {
    cx: HeadlessAppContext,
    window: WindowHandle<Workspace>,
}

fn x(b: &Bounds<Pixels>) -> (f32, f32) {
    let l = f32::from(b.origin.x);
    (l, l + f32::from(b.size.width))
}

impl Rig {
    fn ws<R>(
        &mut self,
        f: impl FnOnce(&mut Workspace, &mut Window, &mut gpui::Context<Workspace>) -> R,
    ) -> R {
        self.window
            .update(&mut self.cx, |ws, window, cx| f(ws, window, cx))
            .unwrap()
    }

    fn draw(&mut self) -> Vec<ProbeRecord> {
        for _ in 0..3 {
            self.cx.advance_clock(POLL);
            self.cx.run_until_parked();
            self.cx
                .update_window(self.window.into(), |_, window: &mut Window, cx| {
                    probe::clear();
                    window.refresh();
                    let _ = window.draw(cx);
                })
                .unwrap();
        }
        probe::records().into_values().collect()
    }

    fn input(&mut self, input: PlatformInput) {
        self.cx
            .update_window(self.window.into(), |_, window: &mut Window, cx| {
                window.dispatch_event(input, cx);
            })
            .unwrap();
        self.cx.run_until_parked();
    }

    fn resize(&mut self, width: f32) {
        self.cx
            .update_window(self.window.into(), |_, window: &mut Window, _| {
                window.resize(size(px(width), px(HEIGHT)));
            })
            .unwrap();
    }

    /// Every tab part drawn outside the strip, and whether the active tab shows whole. Panics
    /// when the strip does not overflow: the case under test.
    fn check(&mut self, when: &str) {
        let records = self.draw();
        if let Ok(dir) = std::env::var("SHOT") {
            self.cx
                .update_window(self.window.into(), |_, window: &mut Window, _| {
                    let image = window.render_to_image().unwrap();
                    let name = when.replace(' ', "-");
                    image
                        .save(std::path::Path::new(&dir).join(format!("overflow-{name}.png")))
                        .unwrap();
                })
                .unwrap();
        }
        let strip = records
            .iter()
            .find(|r| r.name == "tab-strip")
            .unwrap_or_else(|| panic!("{when}: the strip is drawn"));
        let (sl, sr) = x(&strip.bounds);
        let sidebar_right = records
            .iter()
            .filter(|r| r.name.starts_with("session-button:"))
            .map(|r| x(&r.bounds).1)
            .fold(0f32, f32::max);
        assert!(
            sidebar_right > 0. && sidebar_right <= sl + 1.,
            "{when}: the sidebar is open, left of the strip ({sidebar_right} vs {sl})"
        );
        let parts: Vec<&ProbeRecord> = records
            .iter()
            .filter(|r| {
                ["tab-slot:", "tab:", "tab-label:", "tab-close:"]
                    .iter()
                    .any(|p| r.name.starts_with(p))
            })
            .collect();
        let overflowing = parts
            .iter()
            .any(|r| x(&r.bounds).0 < sl - 0.5 || x(&r.bounds).1 > sr + 0.5);
        assert!(overflowing, "{when}: the strip overflows ({sl}..{sr})");
        let mut astray = Vec::new();
        for r in &parts {
            let (bl, br) = x(&r.bounds);
            let (ml, mr) = x(&r.mask);
            let (l, r_) = (bl.max(ml), br.min(mr));
            if r_ - l > 0.5 && (l < sl - 0.5 || r_ > sr + 0.5) {
                astray.push(format!(
                    "{} shows {l}..{r_} (box {bl}..{br}, clip {ml}..{mr})",
                    r.name
                ));
            }
        }
        assert!(
            astray.is_empty(),
            "{when}: tab parts drawn outside the strip {sl}..{sr}: {astray:#?}"
        );
        let active = self
            .ws(|ws, _, _| ws.tabs().active().map(str::to_string))
            .unwrap();
        let slot = records
            .iter()
            .find(|r| r.name == format!("tab-slot:{active}").as_str())
            .unwrap_or_else(|| panic!("{when}: the active tab {active} is drawn"));
        let (al, ar) = x(&slot.bounds);
        assert!(
            al >= sl - 0.5 && ar <= sr + 0.5,
            "{when}: the active tab {active} is in view ({al}..{ar} in {sl}..{sr})"
        );
    }

    /// The core's sessions are now these.
    fn core_says(&mut self, state: State) {
        let model = state.model();
        self.ws(|ws, _, cx| {
            ws.sidebar()
                .update(cx, |s, cx| s.apply(Update::Model(model), cx))
        });
        self.draw();
    }

    fn show(&mut self, id: &str) {
        let id = id.to_string();
        self.ws(|ws, _, cx| {
            ws.sidebar().update(cx, |s, cx| {
                s.open("local".into(), id, Some("claude".into()), cx)
            })
        });
    }

    fn center(&mut self, name: &str) -> (f32, f32) {
        let r = self
            .draw()
            .into_iter()
            .find(|r| r.name == name)
            .unwrap_or_else(|| panic!("{name} is drawn"));
        let c = r.bounds.center();
        (f32::from(c.x), f32::from(c.y))
    }

    fn drag(&mut self, from: (f32, f32), dx: f32) {
        let at = |x: f32| point(px(x), px(from.1));
        self.input(PlatformInput::MouseDown(MouseDownEvent {
            button: MouseButton::Left,
            position: at(from.0),
            modifiers: Modifiers::default(),
            click_count: 1,
            first_mouse: false,
        }));
        self.draw();
        for k in 1..=8 {
            self.input(PlatformInput::MouseMove(MouseMoveEvent {
                position: at(from.0 + dx * k as f32 / 8.),
                pressed_button: Some(MouseButton::Left),
                modifiers: Modifiers::default(),
            }));
            self.draw();
        }
        self.input(PlatformInput::MouseUp(MouseUpEvent {
            button: MouseButton::Left,
            position: at(from.0 + dx),
            modifiers: Modifiers::default(),
            click_count: 1,
        }));
        self.draw();
    }
}

fn main() {
    let scratch: PathBuf =
        std::env::temp_dir().join(format!("perch-tab-overflow-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&scratch);
    std::fs::create_dir_all(scratch.join("home")).unwrap();
    std::env::set_var("HOME", scratch.join("home"));

    let mut cx = HeadlessAppContext::with_platform(
        gpui_platform::current_platform(true).text_system(),
        Arc::new(()),
        gpui_platform::current_headless_renderer,
    );
    let (tx, _asked) = unbounded();
    let model = state_of(&numbered(3)).model();
    let window = cx
        .open_window(size(px(1100.), px(HEIGHT)), |_, cx| {
            cx.new(|cx| {
                Workspace::new(model, Some(tx), cx)
                    .with_core(|| Err(anyhow::anyhow!("no core in this test")))
            })
        })
        .unwrap();
    let workspace = window.entity(&cx).unwrap();
    cx.update(|cx| mods::start_in(scratch.join("native-mods"), &workspace, window.into(), cx));
    let mut rig = Rig { cx, window };
    browser_like(&mut rig);
    rig.core_says(state());
    for id in ids() {
        rig.show(&id);
    }
    for name in ["notes.md", "README.md"] {
        rig.ws(|ws, _, cx| ws.open_file("w1", name, false, cx));
    }
    rig.draw();
    let strip = rig.ws(|ws, _, _| ws.tabs().strip().to_vec());
    assert!(strip.len() >= 18, "a long strip: {strip:?}");

    for width in [1100., 800., 1400.] {
        rig.resize(width);
        // Scrolled to the start, then to the end, then back to the middle.
        rig.show("lead");
        rig.check(&format!("{width} at the start"));
        rig.ws(|ws, _, cx| ws.open_file("w1", "README.md", false, cx));
        rig.check(&format!("{width} at the end"));
        rig.show("s7");
        rig.check(&format!("{width} in the middle"));
    }

    rig.resize(1000.);
    // A tab added at the end of a strip scrolled to the start.
    rig.show("lead");
    rig.check("before adding");
    rig.ws(|ws, _, cx| ws.open_file("w1", "added.md", false, cx));
    rig.check("after adding a tab");
    rig.show("s1");
    rig.check("back near the start after adding");

    // A drag along the strip, from the middle and from the start.
    rig.show("s5");
    let at = rig.center("tab:s5");
    rig.drag(at, -180.);
    rig.check("after dragging a middle tab left");
    rig.show("lead");
    let at = rig.center("tab:sub1");
    rig.drag(at, 260.);
    rig.check("after dragging a stack member");

    let _ = std::fs::remove_dir_all(&scratch);
}

/// What of `r` shows: its box cut by its clip, as (width, height).
fn shown(r: &ProbeRecord) -> (f32, f32) {
    let (b, m) = (r.bounds, r.mask);
    let w = f32::from(b.right().min(m.right())) - f32::from(b.left().max(m.left()));
    let h = f32::from(b.bottom().min(m.bottom())) - f32::from(b.top().max(m.top()));
    (w, h)
}

/// `t0`, `t1`, … (every third a plain terminal).
fn numbered(n: usize) -> Vec<String> {
    (0..n).map(|k| format!("t{k}")).collect()
}

fn browser_like(rig: &mut Rig) {
    // A name shows while its tab is at least this wide (REST in `stock-ui/tabs`, 4.125rem); 3.5rem is the least.
    const NAMED: f32 = 66.;
    // Below this (6.875rem) another tab's × gives way to its name.
    const ROOMY: f32 = 110.;
    // The focused tab's least (FOCUSED_SLOT, 5.375rem): its icon, its name's first letters and its ×.
    const FOCUSED: f32 = 86.;
    const LEAST: f32 = 56.;
    for n in [3usize, 10, 30] {
        let ids = numbered(n);
        rig.core_says(state_of(&ids));
        for id in ids.iter().rev() {
            rig.show(id);
        }
        let records = rig.draw();
        if let Ok(dir) = std::env::var("SHOT") {
            rig.cx
                .update_window(rig.window.into(), |_, window: &mut Window, _| {
                    let image = window.render_to_image().unwrap();
                    image
                        .save(std::path::Path::new(&dir).join(format!("browser-{n}.png")))
                        .unwrap();
                })
                .unwrap();
        }
        let get = |records: &[ProbeRecord], name: String| {
            records
                .iter()
                .find(|r| r.name == name)
                .cloned()
                .unwrap_or_else(|| panic!("{n} tabs: {name} is drawn"))
        };
        let has = |records: &[ProbeRecord], name: &str| records.iter().any(|r| r.name == name);
        let (sl, sr) = x(&get(&records, "tab-strip".into()).bounds);
        // `t0` is focused; the others share what is left evenly.
        let focused = {
            let (l, r) = x(&get(&records, "tab-slot:t0".into()).bounds);
            r - l
        };
        let widths: Vec<f32> = ids[1..]
            .iter()
            .map(|id| {
                let (l, r) = x(&get(&records, format!("tab-slot:{id}")).bounds);
                r - l
            })
            .collect();
        let (lo, hi) = widths
            .iter()
            .fold((f32::MAX, 0f32), |(lo, hi), w| (lo.min(*w), hi.max(*w)));
        assert!(
            hi - lo <= 1.5,
            "{n} tabs share the strip evenly: {widths:?}"
        );
        let named = ids
            .iter()
            .filter(|id| shown(&get(&records, format!("tab-label:{id}"))).1 > 1.)
            .count();
        let iconed = ids
            .iter()
            .filter(|id| shown(&get(&records, format!("tab-icon:{id}"))).0 > 1.)
            .count();
        let edges = |records: &[ProbeRecord]| {
            (
                has(records, "tab-strip:edge-left"),
                has(records, "tab-strip:edge-right"),
            )
        };
        println!("tab_strip_overflow_window: {n} tabs in {:.0} px: {lo:.1}..{hi:.1} px each, {named} named", sr - sl);
        assert!(
            focused >= FOCUSED - 0.5 && focused >= lo - 0.5,
            "{n} tabs: the focused tab keeps room for its name and × ({focused})"
        );
        // The focused tab's × shows and is in the strip; the others' wait for the pointer.
        let close = get(&records, "tab-close:t0".into());
        let label = get(&records, "tab-label:t0".into());
        assert!(
            shown(&label).0 > 20.
                && f32::from(label.bounds.right()) <= f32::from(close.bounds.left()) + 1.,
            "{n} tabs: the focused tab's name shows and stops before its × ({:?} / {:?})",
            label.bounds,
            close.bounds
        );
        assert!(
            close.opacity.is_none_or(|o| o > 0.9),
            "{n} tabs: the focused tab's × shows"
        );
        let (cl, cr) = x(&close.bounds);
        assert!(
            cl >= sl && cr <= sr && shown(&close).0 > 10.,
            "{n} tabs: the focused tab's × is reachable ({cl}..{cr} in {sl}..{sr})"
        );
        // (A fully transparent element is left out of the probe: not shown.)
        assert!(
            !has(&records, "tab-close:t1"),
            "{n} tabs: another tab's × waits for the pointer"
        );
        match n {
            3 => {
                assert!(lo >= ROOMY, "3 tabs have room for their names: {lo}");
                assert_eq!(named, n, "3 tabs show their names");
                assert_eq!(edges(&records), (false, false), "3 tabs fit: no fades");
                // The tooltip: the whole title and its folder, with no script per pointer move.
                let at = rig.center("tab:t1");
                rig.input(PlatformInput::MouseMove(MouseMoveEvent {
                    position: point(px(at.0), px(at.1)),
                    pressed_button: None,
                    modifiers: Modifiers::default(),
                }));
                rig.cx.advance_clock(std::time::Duration::from_secs(1));
                let tip = rig
                    .draw()
                    .into_iter()
                    .find_map(|r| r.name.strip_prefix("tooltip:").map(str::to_string))
                    .expect("hovering a tab shows its tooltip");
                println!("tab_strip_overflow_window: tooltip {tip:?}");
                assert!(
                    tip.starts_with("t1 a longer title\n/work"),
                    "the tooltip has the whole title, then the folder: {tip:?}"
                );
                assert!(
                    tip.lines().count() >= 3,
                    "and the host and agent state: {tip:?}"
                );
            }
            10 => {
                assert!(
                    lo < ROOMY && lo >= NAMED,
                    "10 tabs shrink below room for a name and its ×, not below a name's: {lo}"
                );
                assert_eq!(named, n, "10 narrow tabs still show their names");
                assert_eq!(iconed, n, "every narrow tab shows its icon");
                // The quiet × gave its room to the name: the name is wider than what the × would leave.
                let narrowest = ids[1..]
                    .iter()
                    .map(|id| shown(&get(&records, format!("tab-label:{id}"))).0)
                    .fold(f32::MAX, f32::min);
                assert!(
                    narrowest > 26.,
                    "a narrow tab's name takes its ×'s room: {narrowest} px"
                );
                assert_eq!(
                    edges(&records),
                    (false, false),
                    "10 tabs at {lo} px fit: no fades, no scroll"
                );
            }
            _ => {
                assert!(
                    (lo - LEAST).abs() < 0.6,
                    "30 tabs stop at the least width: {lo}"
                );
                assert_eq!(
                    named, 1,
                    "30 tabs show their icons alone, but for the focused one"
                );
                assert_eq!(
                    edges(&records),
                    (false, true),
                    "at the start only the end fades"
                );
                let host = rig.cx.update(|cx| cx.global::<WindowMods>().host.clone());
                // A chevron scrolls the strip, with no script and without picking the tab under it.
                let before = host.metrics();
                let first = x(&get(&records, "tab-slot:t0".into()).bounds).0;
                let chevron = get(&records, "tab-strip:edge-right".into()).bounds.center();
                for input in [
                    PlatformInput::MouseDown(MouseDownEvent {
                        button: MouseButton::Left,
                        position: chevron,
                        modifiers: Modifiers::default(),
                        click_count: 1,
                        first_mouse: false,
                    }),
                    PlatformInput::MouseUp(MouseUpEvent {
                        button: MouseButton::Left,
                        position: chevron,
                        modifiers: Modifiers::default(),
                        click_count: 1,
                    }),
                ] {
                    rig.input(input);
                }
                let records = rig.draw();
                let moved = first - x(&get(&records, "tab-slot:t0".into()).bounds).0;
                assert!(
                    moved > 200.,
                    "the end chevron scrolls about a strip's width: {moved}"
                );
                assert_eq!(
                    edges(&records),
                    (true, true),
                    "scrolled into the middle, both ends fade"
                );
                assert_eq!(
                    rig.ws(|ws, _, _| ws.tabs().active().map(str::to_string))
                        .as_deref(),
                    Some("t0"),
                    "the chevron picks no tab"
                );
                // The wheel scrolls it too, still with no script.
                rig.input(PlatformInput::Scroll(ScrollEvent {
                    source: ScrollSource::Pointer,
                    position: chevron,
                    delta: ScrollDelta::Pixels(point(px(-5000.), px(0.))),
                    modifiers: Modifiers::default(),
                    touch_phase: TouchPhase::Moved,
                }));
                let records = rig.draw();
                assert_eq!(
                    edges(&records),
                    (true, false),
                    "scrolled to the end only the start fades"
                );
                let spent = host.metrics().since(&before);
                assert_eq!(
                    spent.script_renders(),
                    0,
                    "scrolling the strip runs no script render"
                );
                // The active tab is shown clear of the fades.
                rig.show("t15");
                let records = rig.draw();
                assert_eq!(
                    edges(&records),
                    (true, true),
                    "in the middle both ends fade"
                );
                let (al, ar) = x(&get(&records, "tab-slot:t15".into()).bounds);
                for side in ["left", "right"] {
                    let (fl, fr) = x(&get(&records, format!("tab-strip:edge-{side}")).bounds);
                    assert!(
                        ar <= fl + 0.5 || al >= fr - 0.5,
                        "the active tab {al}..{ar} is clear of the {side} fade {fl}..{fr}"
                    );
                }
            }
        }
    }
}
