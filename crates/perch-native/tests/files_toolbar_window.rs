//! The file editor's header where Context Bridge is: "Ask agent…" has its words in the middle of its button and on the
//! line of the actions beside it (a button taller than its text keeps the text mid-height, as WebKit does), and in a
//! 300 px drawer the path keeps room to be read while the actions wrap under it rather than squeezing it out. Natively a
//! container query matches the window's width, not the pane's, so the header must wrap by its own layout. The boxes are
//! the named elements of the Files screen's `editor` state with the capability on, at 760 and at 300 px.
//!
//! Offscreen: no window is shown or focused and no core runs.

#[path = "common/parity.rs"]
mod parity;
#[path = "common/parity_screens.rs"]
mod parity_screens;

use parity_screens::{ScreenCapture, ScreenFixture};
use serde_json::{json, Value};

fn boxed(report: &Value, name: &str) -> [f64; 4] {
    let element = report["elements"]
        .as_array()
        .unwrap()
        .iter()
        .find(|e| e["name"] == name)
        .unwrap_or_else(|| panic!("{name} is drawn"));
    let b = &element["box"];
    [
        b["x"].as_f64().unwrap(),
        b["y"].as_f64().unwrap(),
        b["width"].as_f64().unwrap(),
        b["height"].as_f64().unwrap(),
    ]
}

fn main() {
    let scratch = std::env::temp_dir().join(format!("perch-files-toolbar-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&scratch);
    std::fs::create_dir_all(scratch.join("home")).unwrap();
    std::env::set_var("HOME", scratch.join("home"));
    let out = scratch.join("out");
    let mut cx = parity_screens::headless();
    let bridge = json!({"serverInfo": {"type": "server.info", "hostname": "studio", "isSsh": false,
        "platform": "macOS", "capabilities": ["workspace.snapshot", "context.bridge.v1"]}});
    let fixture = ScreenFixture::load("files")
        .with_state("editor", "ask-wide", 760., bridge.clone())
        .with_state("editor", "ask-drawer", 300., bridge);
    for (state, width) in [("ask-wide", 760.), ("ask-drawer", 300.)] {
        for theme in [parity::Theme::Dark, parity::Theme::Light] {
            let label = format!("files {state} {}", theme.word());
            let shot = parity_screens::capture(
                &mut cx,
                &ScreenCapture {
                    fixture: &fixture,
                    state,
                    theme,
                    mods: None,
                    out: &out,
                },
            );
            let at = |name: &str| boxed(&shot.report, name);
            let [_, title_y, title_w, title_h] = at("files-file-title");
            let [ask_x, ask_y, ask_w, ask_h] = at("files-ask-agent");
            let [_, word_y, _, word_h] = at("files-ask-agent-label");
            let [save_x, save_y, save_w, save_h] = at("files-save");

            assert!(
                title_w >= 60.,
                "{label}: the path is squeezed to {title_w} px"
            );
            for (name, left, w) in [("Ask agent", ask_x, ask_w), ("Save", save_x, save_w)] {
                assert!(
                    left >= 0. && left + w <= width + 0.5,
                    "{label}: {name} ({left}, {w}) runs past the {width} px pane"
                );
            }
            assert!(
                ((ask_y + ask_h / 2.) - (word_y + word_h / 2.)).abs() <= 1.,
                "{label}: Ask agent's words ({word_y}, {word_h}) are not in the middle of its button ({ask_y}, {ask_h})"
            );
            assert!(
                ((ask_y + ask_h / 2.) - (save_y + save_h / 2.)).abs() <= 1.,
                "{label}: Ask agent ({ask_y}, {ask_h}) is not on Save's line ({save_y}, {save_h})"
            );
            let under = title_y + title_h <= ask_y.min(save_y) + 0.5;
            assert_eq!(
                under,
                width < 400.,
                "{label}: the actions wrap under the path only in the drawer (path {title_y}+{title_h}, actions at {ask_y})"
            );
        }
    }
    let _ = std::fs::remove_dir_all(&scratch);
    println!("files_toolbar_window: ok");
}
