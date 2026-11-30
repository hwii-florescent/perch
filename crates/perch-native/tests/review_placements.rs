//! The Git review screen in every placement it has (the drawer at 300, 420 and 600 px, a review tab at 900, 1400 and
//! 2000 px), a long agent name, both themes: its header and toolbar never overlap and never run past the screen's edge,
//! the send target's chip is cut at 12rem and draws nothing beyond it, and the toolbar's tools wrap under the pickers
//! only where the diff's column is narrower than the toolbar needs. The boxes are the ones GPUI laid out (the window's
//! probe), by test id, so a control the web reference does not gate is checked too.
//!
//! Offscreen: no window is shown or focused and no core runs. The states are `fixtures/review.json`'s `drawer-*` and
//! `tab-*`; `PERCH_REVIEW_SHOTS=dir` keeps their PNGs.

#[path = "common/parity.rs"]
mod parity;
#[path = "common/parity_screens.rs"]
mod parity_screens;

use gpui::{Bounds, Pixels};
use gpui_shell::probe::ProbeRecord;
use parity_screens::{ScreenCapture, ScreenFixture};

/// The send target's chip is `max-w-[12rem]`.
const CHIP_MAX: f32 = 192.;

fn find(records: &[ProbeRecord], id: &str) -> Option<Bounds<Pixels>> {
    records
        .iter()
        .find(|r| r.name == id || r.name.ends_with(&format!(":{id}")))
        .map(|r| r.bounds)
}

fn f(p: Pixels) -> f32 {
    f32::from(p)
}

fn main() {
    let scratch =
        std::env::temp_dir().join(format!("perch-review-placements-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&scratch);
    std::fs::create_dir_all(scratch.join("home")).unwrap();
    std::env::set_var("HOME", scratch.join("home"));
    let out = std::env::var_os("PERCH_REVIEW_SHOTS")
        .map(std::path::PathBuf::from)
        .unwrap_or_else(|| scratch.join("out"));
    let mut cx = parity_screens::headless();
    let fixture = ScreenFixture::load("review");
    let mut checked = 0;
    for state in fixture.states() {
        if !state.starts_with("drawer-") && !state.starts_with("tab-") {
            continue;
        }
        for theme in [parity::Theme::Dark, parity::Theme::Light] {
            let label = format!("review {state} {}", theme.word());
            let shot = parity_screens::capture(
                &mut cx,
                &ScreenCapture {
                    fixture: &fixture,
                    state: &state,
                    theme,
                    mods: None,
                    out: &out,
                },
            );
            let at = |id: &str| find(&shot.records, id);
            let root = at("review-root").unwrap_or_else(|| panic!("{label}: the review is drawn"));
            let width = f(root.size.width);

            // Every control is inside the screen; the header's and the toolbar's do not overlap each other.
            let header = [
                "git-branch",
                "git-session-picker",
                "git-status-pill",
                "git-rail-toggle",
                "git-open-tab",
                "git-refresh",
            ];
            let toolbar = [
                "git-diff-target",
                "git-turn-session",
                "git-diff-file-select",
                "git-viewed-count",
                "git-tools",
            ];
            for group in [&header[..], &toolbar[..]] {
                let present: Vec<(&str, Bounds<Pixels>)> = group
                    .iter()
                    .filter_map(|id| at(id).map(|b| (*id, b)))
                    .collect();
                for (id, b) in &present {
                    assert!(
                        f(b.left()) >= f(root.left()) - 0.5
                            && f(b.right()) <= f(root.right()) + 0.5,
                        "{label}: {id} {b:?} runs past the screen {root:?}"
                    );
                }
                for (i, (a_id, a)) in present.iter().enumerate() {
                    for (b_id, b) in &present[i + 1..] {
                        assert!(
                            !a.intersects(b),
                            "{label}: {a_id} {a:?} overlaps {b_id} {b:?}"
                        );
                    }
                }
            }
            assert!(
                present_all(&shot.records, &["git-session-picker", "git-review-session"]),
                "{label}: the send target is offered"
            );

            // The chip is cut at its maximum, inside its label, and nothing is drawn between it and what follows it.
            let chip = at("git-review-session").unwrap();
            let picker = at("git-session-picker").unwrap();
            assert!(
                f(chip.size.width) <= CHIP_MAX + 0.5,
                "{label}: the chip {chip:?} is wider than 12rem"
            );
            assert!(
                f(chip.right()) <= f(picker.right()) + 0.5,
                "{label}: the chip {chip:?} leaves its label {picker:?}"
            );
            let next = at("git-status-pill")
                .filter(|pill| f(pill.left()) > f(chip.right()))
                .map(|pill| f(pill.left()))
                .unwrap_or(f(root.right()) - 11.);
            let scale = shot.report["size"]["scale"].as_f64().unwrap() as f32;
            let image = image::open(&shot.png).expect("the capture").to_rgba8();
            let px = |x: f32, y: f32| *image.get_pixel((x * scale) as u32, (y * scale) as u32);
            let ground = px(
                f(chip.right()) + 1.,
                f(chip.top()) + f(chip.size.height) / 2.,
            );
            for x in (f(chip.right()) + 1.) as u32..(next - 1.) as u32 {
                for y in (f(chip.top()) + 1.) as u32..(f(chip.bottom()) - 1.) as u32 {
                    assert_eq!(
                        px(x as f32, y as f32),
                        ground,
                        "{label}: ink at ({x}, {y}) beyond the send target's chip {chip:?}"
                    );
                }
            }

            // The tools sit beside the pickers when the diff's column is wide enough, under them when it is not. (The
            // Compare picker sits in the rail's header while the rail is beside the diff: the file picker leads the
            // toolbar's pickers.)
            if let (Some(target), Some(tools)) = (at("git-diff-file-select"), at("git-tools")) {
                let column = width
                    - if state.starts_with("drawer-") {
                        0.
                    } else {
                        272.
                    };
                let beside = (f(tools.top()) - f(target.top())).abs() < 6.;
                let narrow = width <= 700.;
                if !narrow {
                    assert_eq!(
                        beside,
                        column >= 660.,
                        "{label}: the tools are {} the pickers in a column of {column} px",
                        if beside { "beside" } else { "under" }
                    );
                }
            }
            checked += 1;
        }
    }
    assert!(checked >= 12, "the placements were drawn: {checked}");
    let _ = std::fs::remove_dir_all(&scratch);
    println!("review_placements: ok ({checked} states)");
}

fn present_all(records: &[ProbeRecord], ids: &[&str]) -> bool {
    ids.iter().all(|id| find(records, id).is_some())
}
