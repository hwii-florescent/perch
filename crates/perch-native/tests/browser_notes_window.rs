//! Design mode in a real window against a real perch-core, over a fake page (no WebKit runs headless): the toolbar
//! offers Design mode on a local workspace's page, the toggle starts picking with the notes tray beside the page, a
//! press asks the page script what is under it, then its details, then WebKit's picture of it, and the pick is saved
//! in the core as a note the tray opens. Three picks make three notes (a secret field's without a picture); one gets a
//! comment and a drawing the core draws. Escape stops picking. The tray's Send opens Ask agent on the page's notes with
//! their pictures as files, and nothing is sent. Turning Design mode off closes the tray and the highlight.
//!
//! The core is a child of this test, private to a scratch directory, and stopped and checked gone by PID (`common`).

mod common;

use common::{Harness, Rig};
use perch_native::browser::design::Pointer;
use perch_native::browser::{fake, PageEvent};
use perch_native::client::follow;
use perch_native::mods;
use perch_native::workspace::DesignInput;
use serde_json::{json, Value};
use std::time::Duration;

fn main() {
    common::run("browser_notes_window", window);
}

fn run(h: &mut Harness, name: &str, args: Value) -> Result<(), String> {
    let result = h
        .window
        .update(&mut h.cx, |ws, window, cx| {
            ws.run_command(name, Some(&args), window, cx)
        })
        .unwrap();
    h.draw();
    result
}

/// A floating screen's props (Ask agent's), or an in-flow copy's (`browser-toolbar#…`, `browser-notes#…`).
fn props(h: &mut Harness, id: &str) -> Option<Value> {
    if id.contains('#') {
        let shown = h.ws(|ws, _| ws.screen_view(id).is_some());
        return shown
            .then(|| {
                h.cx.update(|cx| cx.global::<mods::WindowMods>().perch.props_of(id))
            })
            .flatten();
    }
    h.ws(|ws, _| ws.screen_props(id).cloned())
}

/// A small PNG as base64, as WebKit's picture gives it.
fn png() -> String {
    use base64::Engine as _;
    let mut bytes = Vec::new();
    image::RgbaImage::from_pixel(40, 20, image::Rgba([30, 90, 200, 255]))
        .write_to(
            &mut std::io::Cursor::new(&mut bytes),
            image::ImageFormat::Png,
        )
        .unwrap();
    base64::engine::general_purpose::STANDARD.encode(bytes)
}

/// The page's last request of `kind` (`design\n<kind>\n<n>`) in the fake view's log.
fn request(calls: &fake::Calls, kind: &str) -> Option<String> {
    let wanted = format!("design\n{kind}\n");
    calls.log.iter().rev().find_map(|line| {
        let at = line.find(&wanted)?;
        // A picture's line ends with its zoom; a request name has no space.
        line[at..].split(' ').next().map(str::to_string)
    })
}

fn element(tag: &str, name: &str, secret: bool) -> Value {
    json!({
        "ref": format!("e-{name}"), "tag": tag, "role": tag, "name": name, "selector": format!("main > {tag}"),
        "text": name, "html": format!("<{tag}>{name}</{tag}>"), "styles": { "display": "block" },
        "attributes": { "class": "x" }, "box": [10, 20, 120, 30], "secret": secret,
    })
}

fn window(rig: &mut Rig) {
    let folder = rig.scratch.join("site");
    std::fs::create_dir_all(&folder).unwrap();
    let folder = folder.to_string_lossy().into_owned();
    let runtime = tokio::runtime::Builder::new_multi_thread()
        .worker_threads(2)
        .enable_all()
        .build()
        .unwrap();
    let (_, core) = rig.start_core(&runtime);
    runtime.block_on(async {
        let mut connection = core.connect().await.expect("connect");
        connection.create_project(&folder).await.expect("project");
    });
    let (commands, command_rx) = futures::channel::mpsc::unbounded();
    let (update_tx, updates) = futures::channel::mpsc::unbounded();
    let followed = core.clone();
    let _follower = runtime.spawn(follow(
        move || Ok(followed.clone()),
        command_rx,
        update_tx,
        Duration::from_millis(100),
    ));
    let (pages, calls) = fake::browsers();
    let mut h = Harness::with_pages(core, commands, updates, pages);
    let user = rig.scratch.join("native-mods");
    let workspace = h.window.entity(&h.cx).unwrap();
    let handle = h.window.into();
    h.cx.update(|cx| mods::start_in(user, &workspace, handle, cx));

    let mut workspace_id = None;
    h.wait("the local workspace, with notes", |h| {
        workspace_id = h.ws(|ws, cx| {
            let store = ws.sidebar().read(cx).model().store.clone();
            let notes = store
                .local_capabilities
                .iter()
                .any(|c| c == "browser.notes.v1");
            store
                .workspaces
                .iter()
                .find(|w| w.path == folder)
                .map(|w| w.id.clone())
                .filter(|w| notes && perch_native::workspace::bridge_available(&store, w))
        });
        workspace_id.is_some()
    });
    let workspace_id = workspace_id.unwrap();
    let url = "http://127.0.0.1:5173/settings";
    run(
        &mut h,
        "browser.open",
        json!({ "url": url, "workspaceId": workspace_id }),
    )
    .unwrap();
    let key = format!("{workspace_id}\n\0browser\n{url}");
    let event = PageEvent::Location {
        url: url.into(),
        title: "Settings".into(),
        icon: String::new(),
    };
    h.window
        .update(&mut h.cx, |ws, _, cx| ws.page_event(&key, event, cx))
        .unwrap();
    h.draw();

    // The toolbar offers Design mode; the toggle starts picking with the tray beside the page.
    let toolbar = format!("browser-toolbar#{key}");
    let tray = format!("browser-notes#{key}");
    h.wait("the toolbar offers Design mode", |h| {
        props(h, &toolbar).is_some_and(|p| p["design"] == json!({ "on": false }))
    });
    run(&mut h, "browser.design", json!({ "key": key })).unwrap();
    h.wait("the tray, picking", |h| {
        props(h, &tray).is_some_and(|p| p["picking"] == true && p["notes"] == json!([]))
    });
    assert_eq!(
        props(&mut h, &toolbar).unwrap()["design"],
        json!({ "on": true })
    );
    assert!(h.ws(|ws, cx| ws.screen_error(&tray, cx)).is_none());
    assert!(
        calls.borrow().log.contains(&format!("{key} focus")),
        "picking takes the page's keys"
    );

    // A pick: the element under the press, its details, its picture, then the note.
    let shots = |c: &fake::Calls| {
        c.log
            .iter()
            .filter(|l| l.contains(" picture design\n"))
            .count()
    };
    let pick = |h: &mut Harness, tag: &str, name: &str, secret: bool| -> String {
        let shots_before = shots(&calls.borrow());
        run(h, "browser.notes.pick", json!({ "key": key })).unwrap();
        let frame = h.ws(|ws, _| ws.browser_pages().unwrap().borrow().picking_frames());
        let (_, at) = frame.first().cloned().expect("the picking page was drawn");
        let input =
            DesignInput::Pointer(Pointer::Press(f64::from(at.x) + 30., f64::from(at.y) + 30.));
        h.window
            .update(&mut h.cx, |ws, _, cx| ws.design_input(&key, input, cx))
            .unwrap();
        let answer = |h: &mut Harness, request: String, result: Value| {
            let event = PageEvent::Answer {
                request,
                result: Ok(result),
            };
            h.window
                .update(&mut h.cx, |ws, _, cx| ws.page_event(&key, event, cx))
                .unwrap();
        };
        let pressed = request(&calls.borrow(), "press").expect("the press asks the page script");
        let found = element(tag, name, secret);
        answer(
            h,
            pressed,
            json!({ "ok": true, "element": { "ref": found["ref"], "box": found["box"] } }),
        );
        let details = request(&calls.borrow(), "details").expect("then its details");
        answer(h, details, json!({ "ok": true, "element": found }));
        if !secret {
            let shot = request(&calls.borrow(), "picture").expect("then its picture");
            answer(
                h,
                shot,
                json!({ "png": png(), "url": url, "foreign": 0, "secrets": 0 }),
            );
        } else {
            assert_eq!(
                shots(&calls.borrow()),
                shots_before,
                "a secret field is never pictured"
            );
        }
        let mut picked = String::new();
        h.wait("the note the pick made", |h| {
            picked = props(h, &tray)
                .and_then(|p| p["picked"].as_str().map(str::to_string))
                .filter(|id| {
                    props(h, &tray).is_some_and(|p| {
                        // A secret field's name, text and markup are never kept.
                        let shown = if secret { "" } else { name };
                        p["notes"].as_array().unwrap().iter().any(|n| {
                            n["id"] == json!(id)
                                && n["element"]["tag"] == tag
                                && n["element"]["name"] == shown
                        })
                    })
                })
                .unwrap_or_default();
            !picked.is_empty()
        });
        picked
    };
    let first = pick(&mut h, "button", "Save", false);
    let second = pick(&mut h, "h1", "Settings", false);
    let third = pick(&mut h, "input", "Password", true);
    let notes = props(&mut h, &tray).unwrap()["notes"]
        .as_array()
        .unwrap()
        .clone();
    assert_eq!(notes.len(), 3, "{notes:?}");
    let has = |id: &str, field: &str| {
        notes
            .iter()
            .any(|n| n["id"] == json!(id) && n[field] == true)
    };
    assert!(has(&first, "hasPicture") && has(&second, "hasPicture"));
    assert!(
        !has(&third, "hasPicture"),
        "a secret field is never pictured"
    );
    assert!(
        !props(&mut h, &tray).unwrap()["picking"].as_bool().unwrap(),
        "a pick ends picking"
    );

    // A comment and a drawing on the first: the core draws the strokes on its picture.
    let strokes = json!([{ "tool": "box", "points": [[0.1, 0.1], [0.9, 0.9]] }]);
    run(&mut h, "browser.notes.save", json!({
        "key": key, "id": first, "comment": "Make this green", "intent": "fix", "strokes": strokes,
    }))
    .unwrap();
    h.wait("the drawing", |h| {
        props(h, &tray).is_some_and(|p| {
            p["notes"].as_array().unwrap().iter().any(|n| {
                n["id"] == json!(first)
                    && n["hasDrawing"] == true
                    && n["comment"] == "Make this green"
            })
        })
    });

    // Escape stops picking; the highlight goes.
    run(&mut h, "browser.notes.pick", json!({ "key": key })).unwrap();
    assert_eq!(props(&mut h, &tray).unwrap()["picking"], true);
    h.window
        .update(&mut h.cx, |ws, _, cx| {
            ws.design_input(&key, DesignInput::Key("escape"), cx)
        })
        .unwrap();
    h.draw();
    assert_eq!(props(&mut h, &tray).unwrap()["picking"], false);
    assert!(calls
        .borrow()
        .log
        .contains(&format!("{key} highlight none")));

    // F6 from the page gives the keyboard back, and the window's next part takes it; Shift-F6 comes back to the page,
    // and once more to its toolbar.
    h.ws(|ws, _| ws.browser_pages().unwrap().borrow_mut().focus(&key));
    h.wait("the page has the keyboard", |_| {
        calls.borrow().focused.as_deref() == Some(key.as_str())
    });
    let mut region = |h: &mut Harness, command: &str| {
        h.window
            .update(&mut h.cx, |ws, window, cx| {
                ws.run_command(command, None, window, cx)
            })
            .unwrap()
            .unwrap();
        h.draw();
        h.wait("the screen answers", |h| {
            h.ws(|ws, _| ws.keyboard_holder().is_some()) || calls.borrow().focused.is_some()
        });
        h.ws(|ws, _| ws.keyboard_holder().map(str::to_string))
    };
    assert_eq!(
        region(&mut h, "focus.region.next").as_deref(),
        Some("status")
    );
    assert_eq!(
        calls.borrow().focused,
        None,
        "the page let go of the keyboard"
    );
    assert_eq!(region(&mut h, "focus.region.prev"), None);
    assert_eq!(
        calls.borrow().focused.as_deref(),
        Some(key.as_str()),
        "the page has it again"
    );
    assert_eq!(
        region(&mut h, "focus.region.prev").as_deref(),
        Some(toolbar.as_str())
    );
    assert_eq!(calls.borrow().focused, None);

    // Send: Ask agent opens on the page's notes with their pictures (the drawing for the first); nothing is sent.
    run(
        &mut h,
        "browser.notes.send",
        json!({ "key": key, "ids": [first, second, third] }),
    )
    .unwrap();
    let mut bridge = Value::Null;
    h.wait("Ask agent with the pictures", |h| {
        bridge = props(h, "context-bridge").unwrap_or_default();
        bridge["pictures"].as_array().is_some_and(|p| p.len() == 2)
    });
    let source = &bridge["capture"]["source"];
    assert_eq!(source["kind"], "browser", "{bridge}");
    assert_eq!(source["noteIds"], json!([first, second, third]));
    assert_eq!(
        bridge["sendState"]["attempted"], false,
        "nothing is sent before Send"
    );
    for file in bridge["pictures"].as_array().unwrap() {
        let path = std::path::Path::new(file.as_str().unwrap());
        assert!(image::open(path).is_ok(), "{path:?} is a picture");
    }
    assert!(
        bridge["pictures"][0]
            .as_str()
            .unwrap()
            .ends_with("-drawing.png"),
        "{bridge}"
    );
    assert!(h
        .ws(|ws, cx| ws.screen_error("context-bridge", cx))
        .is_none());
    run(&mut h, "browser.notes.close", json!({ "key": key })).ok();

    // Design mode off: the tray goes.
    h.wait("the tray closes", |h| props(h, &tray).is_none());
    assert_eq!(
        props(&mut h, &toolbar).unwrap()["design"],
        json!({ "on": false })
    );
    h.close();
}
