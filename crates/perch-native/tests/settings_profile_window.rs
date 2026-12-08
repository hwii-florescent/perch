//! The Browser group's "New profile" name field in Settings > General keeps a usable width: the form is a row the
//! column of profiles sizes by its content, and a `flex-1` field with a zero basis there used to collapse to its padding
//! (an empty pill left of Add). The box is the field's test id in a General page with one saved profile.
//!
//! Offscreen: no window is shown or focused and no core runs.

#[path = "common/parity.rs"]
mod parity;
#[path = "common/parity_screens.rs"]
mod parity_screens;

use parity_screens::{ScreenCapture, ScreenFixture};
use serde_json::json;

fn main() {
    let scratch =
        std::env::temp_dir().join(format!("perch-settings-profile-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&scratch);
    std::fs::create_dir_all(scratch.join("home")).unwrap();
    std::env::set_var("HOME", scratch.join("home"));
    let out = scratch.join("out");
    let mut cx = parity_screens::headless();
    let fixture = ScreenFixture::load("settings");
    let mut settings = fixture.data("general")["settings"].clone();
    settings["browserProfiles"] = json!([{"id": "work", "name": "Work"}]);
    let fixture = fixture.with_state(
        "general",
        "profiles",
        1100.,
        json!({ "settings": settings }),
    );
    for theme in [parity::Theme::Dark, parity::Theme::Light] {
        let shot = parity_screens::capture(
            &mut cx,
            &ScreenCapture {
                fixture: &fixture,
                state: "profiles",
                theme,
                mods: None,
                out: &out,
            },
        );
        let field = shot
            .records
            .iter()
            .find(|r| r.name.ends_with(":settings-browser-profile-name"))
            .unwrap_or_else(|| panic!("{}: the name field is drawn", theme.word()));
        let width = f32::from(field.bounds.size.width);
        assert!(
            width >= 120.,
            "{}: the new-profile name field is {width} px wide, an empty pill beside Add",
            theme.word()
        );
    }
    let _ = std::fs::remove_dir_all(&scratch);
    println!("settings_profile_window: ok");
}
