//! The SDK's dropdown (`stock:select`) opened by a click and recorded on every frame GPUI draws: the list is drawn at
//! its settled place and size from its first frame (never unplaced at the window's top, never moved or resized a frame
//! later), it stays inside the window, and it is as wide as its widest row (a label or a description, and the tick of the chosen row) plus the menu's padding, not the field's width.
//! Cases: the parity demo (its field at the right edge, and options with descriptions), and the review's Compare and file pickers with 88 files in
//! a review tab and in the 420 px drawer.
//!
//! Offscreen: no window is shown or focused and no core runs.

#[path = "common/parity.rs"]
mod parity;
#[path = "common/parity_screens.rs"]
mod parity_screens;

use gpui::{Bounds, Pixels};
use gpui_shell::probe::ProbeRecord;
use serde_json::json;
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

/// `EDGE` in the stock select: the list keeps this far from the window's edges.
const EDGE: f32 = 8.;
/// The option rows' side padding, as the menu items' (`px-[0.9rem]`).
const PADDING: f32 = 0.9 * 16.;
/// The app's scrollbar (`--scrollbar-size`), beside the rows of a list that scrolls, as on the web.
const SCROLLBAR: f32 = 6.;
/// The gap between a row's text and its tick (`gap-3`).
const ROW_GAP: f32 = 0.75 * 16.;
/// The stock select cuts its list here (`Math.min(room, 320)`), so a list of more rows scrolls.
const MAX_HEIGHT: f32 = 320.;

/// A user mods folder whose review is the stock one with the dropdown's list named for the probe (`alsoNamed`).
fn review_mods(scratch: &Path) -> PathBuf {
    let dir = scratch.join("mods");
    std::fs::create_dir_all(&dir).unwrap();
    perch_native::mods::ModHost::new(dir.clone()).expect("the stock mods are written");
    let status = std::process::Command::new("cp")
        .arg("-R")
        .arg(dir.join(".stock/review"))
        .arg(dir.join("review"))
        .status()
        .expect("cp runs");
    assert!(status.success(), "the stock review is copied");
    let main = dir.join("review/main.js");
    let text = std::fs::read_to_string(&main).unwrap();
    let named = text.replace(
        "keyboard: \"in-flow\",",
        "keyboard: \"in-flow\", alsoNamed: [\"select\"],",
    );
    assert_ne!(text, named, "the review's screen options are found");
    std::fs::write(&main, named).unwrap();
    dir
}

fn right(b: &Bounds<Pixels>) -> f32 {
    f32::from(b.origin.x + b.size.width)
}

/// Opens the dropdown in `state` and checks every frame that draws its list.
fn check(
    cx: &mut gpui::HeadlessAppContext,
    fixture: &parity_screens::ScreenFixture,
    state: &str,
    mods: &Path,
    window_width: f32,
    scrolls: Option<bool>,
    out: &Path,
) {
    parity_screens::collect_frames();
    let _ = parity_screens::capture(
        cx,
        &parity_screens::ScreenCapture {
            fixture,
            state,
            theme: parity::Theme::Dark,
            mods: Some(mods),
            out,
        },
    );
    let frames: Vec<BTreeMap<_, ProbeRecord>> = parity_screens::take_frames();
    let lists: Vec<Bounds<Pixels>> = frames
        .iter()
        .filter_map(|f| f.get("select-list").map(|r| r.bounds))
        .collect();
    let settled = *lists
        .last()
        .unwrap_or_else(|| panic!("{state}: the list is drawn"));
    for (i, list) in lists.iter().enumerate() {
        assert_eq!(
            *list, settled,
            "{state}: the list's {i}th frame is where and as big as it settles ({lists:?})"
        );
    }
    assert!(
        f32::from(settled.origin.x) >= EDGE - 0.5 && right(&settled) <= window_width - EDGE + 0.5,
        "{state}: the list stays inside the window: {settled:?}"
    );
    // The widest row's content (a label, or a label and its tick) ends one row padding (and the scrollbar of a list
    // that scrolls) before the list's edge: the list is not stretched to a wide field.
    let last = frames.last().unwrap();
    // Each row's own width: its text (label, and a description's second line) and, on the chosen row, the gap and the tick.
    // The tick is not taken where it is drawn: a row is as wide as the list, and the tick sits at that row's far end, so
    // its place says where the list ends, not how much the rows need.
    let mut rows_need: BTreeMap<&str, f32> = BTreeMap::new();
    for (name, r) in last {
        for part in ["select-option-label:", "select-option-description:"] {
            if let Some(value) = name.strip_prefix(part) {
                let need = rows_need.entry(value).or_insert(f32::MIN);
                *need = need.max(right(&r.bounds));
            }
        }
    }
    assert!(
        !rows_need.is_empty(),
        "{state}: the options' text is probed"
    );
    for (name, r) in last {
        if let Some(need) = name
            .strip_prefix("select-option-check:")
            .and_then(|v| rows_need.get_mut(v))
        {
            *need += ROW_GAP + f32::from(r.bounds.size.width);
        }
    }
    let content = rows_need.values().copied().fold(f32::MIN, f32::max); // The list scrolls when its rows (and the menu's inset above and below them) are taller than it: the Compare list's
                                                                        // seven rows now carry a description each and come to 320.5 px, past the 320 px the list is cut at. `Some` is a list
                                                                        // that must (or must not) scroll; `None` takes what its rows need, which this reads from their own boxes.
    let rows = last
        .iter()
        .filter(|(name, _)| name.starts_with("select-option:"));
    let top = rows
        .clone()
        .map(|(_, r)| f32::from(r.bounds.origin.y))
        .fold(f32::MAX, f32::min);
    let bottom = rows
        .map(|(_, r)| f32::from(r.bounds.origin.y + r.bounds.size.height))
        .fold(f32::MIN, f32::max);
    let inset = top - f32::from(settled.origin.y);
    let needs = (bottom - top) + 2. * inset > f32::from(settled.size.height) + 0.01;
    // Every window here leaves room for the cap: a list never passes it, and one that scrolls is exactly as tall.
    let height = f32::from(settled.size.height);
    assert!(
        height <= MAX_HEIGHT + 0.01 && (!needs || height >= MAX_HEIGHT - 0.01),
        "{state}: the list is cut at {MAX_HEIGHT} px, not {settled:?}"
    );
    if let Some(expected) = scrolls {
        assert_eq!(
            needs, expected,
            "{state}: the list scrolls only when its rows need it"
        );
    }
    let room = right(&settled) - content;
    let want = PADDING + if needs { SCROLLBAR } else { 0. };
    assert!(
        (room - want).abs() <= 1.5,
        "{state}: the list ends a row padding after its widest content, not {room} px after it"
    );
    // The tick sits one row padding (and the scrollbar of a list that scrolls) in from the list's edge.
    for (name, r) in last
        .iter()
        .filter(|(n, _)| n.starts_with("select-option-check:"))
    {
        let gap = right(&settled) - right(&r.bounds);
        assert!(
            (gap - want).abs() <= 1.5,
            "{name}: the tick is a row padding in from the list's edge, not {gap} px"
        );
    }
    println!(
        "{state}: {} frames drew the list, all at {settled:?}",
        lists.len()
    );
}

fn main() {
    let scratch = std::env::temp_dir().join(format!("perch-select-frames-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&scratch);
    std::fs::create_dir_all(scratch.join("home")).unwrap();
    std::env::set_var("HOME", scratch.join("home"));
    let mut cx = parity_screens::headless();
    let out = scratch.join("out");
    // Where the list is drawn is checked here, not how fast: a loaded machine can take a review of 88 files past the
    // 50 ms render budget, which would leave the last frame drawn and fail this for the wrong reason.
    gpui_shell::probe::set_budget(Some(std::time::Duration::from_secs(5)));

    let demo = parity_screens::select_demo_mods();
    let select = parity_screens::ScreenFixture::load("select");
    for state in ["open", "right-edge", "described"] {
        check(&mut cx, &select, state, &demo, 1280., Some(false), &out);
    }
    let _ = std::fs::remove_dir_all(&demo);

    let mods = review_mods(&scratch);
    let base = parity_screens::ScreenFixture::load("review");
    // The owner's review: 88 changed files, so the list scrolls and is wider than the drawer leaves it.
    let mut many = base.props("tab-900").expect("a review state has props")["review"].clone();
    let first = many["diff"]["files"][0].clone();
    many["diff"]["files"] = (0..88)
        .map(|i| {
            let mut file = first.clone();
            let path = format!("crates/perch-native/src/mods/module_{i}.rs");
            file["oldPath"] = json!(path);
            file["newPath"] = json!(path);
            file
        })
        .collect();
    let files = json!([{ "clickTestId": "git-diff-file-select" }]);
    // Beside the rail the tree picks the file: the tab shuts the rail to bring the file picker in.
    let files_tab =
        json!([{ "clickTestId": "git-rail-toggle" }, { "clickTestId": "git-diff-file-select" }]);
    let target = json!([{ "click": "[data-testid=\"git-diff-target\"]" }]);
    let review = base
        .with("tab-900", "files-tab", json!({ "props": { "review": many }, "steps": files_tab }))
        // The drawer as wide as the window, so the list is wider than the room right of the field and slides back.
        .with("drawer-420", "files-drawer", json!({ "props": { "review": many }, "steps": files, "window": { "width": 420, "height": 720 } }))
        .with("tab-900", "target-tab", json!({ "steps": target }));
    for (state, width, scrolls) in [
        ("files-tab", 900., Some(true)),
        ("files-drawer", 420., Some(true)),
        ("target-tab", 900., None),
    ] {
        check(&mut cx, &review, state, &mods, width, scrolls, &out);
    }
    let _ = std::fs::remove_dir_all(&scratch);
    println!("select_popup_frames: ok");
}
