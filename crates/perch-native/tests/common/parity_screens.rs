//! The parity check for the chrome screens (tabs, status bar, Navigator, pane header and menu,
//! confirmation, dialog, notifications, New session): a screen fixture read the way the web
//! reference reads it, its state fed to the Rust models as the core's messages and the window's
//! state, what the `perch` module derives from that compared with what the web screen was fed
//! (`fixtures/sdk/<screen>.<state>.json`), and a screen mod drawn as the window places it and
//! written in the reference's schema for `compare.mjs`.
//!
//! The test crate declares both files:
//!
//! ```ignore
//! #[path = "common/parity.rs"]
//! mod parity;
//! #[path = "common/parity_screens.rs"]
//! mod parity_screens;
//!
//! let fixture = parity_screens::ScreenFixture::load("status");
//! let mut cx = parity_screens::headless();
//! let shot = parity_screens::capture(&mut cx, &parity_screens::ScreenCapture {
//!     fixture: &fixture, state: "connected", theme: parity::Theme::Dark,
//!     mods: None, // the stock mod; or Some(dir) holding `<dir>/status/main.js`
//!     out: &parity::native_dir(),
//! });
//! // then: node e2e/native-parity/compare.mjs --web-dir e2e/artifacts-native-parity/web \
//! //         --native-dir e2e/artifacts-native-parity/native
//! ```

#![allow(dead_code)]

use super::parity::{self, Theme};
use gpui::{
    div, point, px, size, AppContext as _, HeadlessAppContext, IntoElement, Keystroke, Modifiers,
    MouseButton, MouseDownEvent, MouseMoveEvent, MouseUpEvent, ParentElement, PlatformInput,
    Render, Styled, Window,
};
use gpui_shell::probe::{self, ProbeRecord};
use gpui_shell::HostArguments;
use perch_native::mods::perch::{
    from_host, inbound_items, notification_json, tab_menu_props, to_host, workspace_mates, Perch,
    WindowState,
};
use perch_native::mods::screens::{self, Place};
use perch_native::mods::{theme, ModHost, ModView};
use perch_native::sidebar::{Alert, Heard, Model, Request, Toast};
use perch_native::tabs::Tabs;
use perch_native::workspace::{Notice, Notification};
use serde_json::{json, Map, Value};
use std::path::{Path, PathBuf};
use std::sync::Arc;

/// A screen's parity fixture, with the sidebar's data under it when it says `dataFrom`.
pub struct ScreenFixture {
    pub screen: String,
    raw: Value,
    data: Value,
}

impl ScreenFixture {
    pub fn load(screen: &str) -> Self {
        let raw = parity::Fixture::load(&parity::fixture_path(screen)).0;
        let mut data = match raw["dataFrom"].as_str() {
            Some(from) => parity::Fixture::load(&parity::fixture_path(from)).0["data"].clone(),
            None => json!({}),
        };
        for (key, value) in raw["data"].as_object().into_iter().flatten() {
            data[key.as_str()] = value.clone();
        }
        Self {
            screen: screen.to_string(),
            raw,
            data,
        }
    }

    /// Adds state `id`, a copy of state `from` drawn `width` wide with `patch` over its data: a placement the web
    /// reference does not have, for a test that reads the native boxes alone.
    pub fn with_state(mut self, from: &str, id: &str, width: f64, patch: Value) -> Self {
        let mut state = self.state(from).clone();
        state["id"] = json!(id);
        state["size"]["width"] = json!(width);
        state["patch"] = patch;
        self.raw["states"].as_array_mut().unwrap().push(state);
        self
    }

    /// Adds state `id`, a copy of state `from` with `fields` set on it (`steps`, `props`, ...).
    pub fn with(mut self, from: &str, id: &str, fields: Value) -> Self {
        let mut state = self.state(from).clone();
        state["id"] = json!(id);
        for (key, value) in fields.as_object().into_iter().flatten() {
            state[key.as_str()] = value.clone();
        }
        self.raw["states"].as_array_mut().unwrap().push(state);
        self
    }

    pub fn states(&self) -> Vec<String> {
        self.raw["states"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|s| s["id"].as_str().map(str::to_string))
            .collect()
    }

    pub fn state(&self, id: &str) -> &Value {
        self.raw["states"]
            .as_array()
            .and_then(|list| list.iter().find(|s| s["id"] == id))
            .unwrap_or_else(|| panic!("{} has no state {id}", self.screen))
    }

    /// The store's data in state `id`: the patch over the data (`sessions` and `hostStates`
    /// merged by id, `keepSessions` and `addSessions` applied, every other key replaced).
    pub fn data(&self, id: &str) -> Value {
        let mut data = self.data.clone();
        let patch = self.state(id)["patch"]
            .as_object()
            .cloned()
            .unwrap_or_default();
        for (key, value) in patch {
            match key.as_str() {
                "sessions" => {
                    for session in data["sessions"].as_array_mut().into_iter().flatten() {
                        let Some(change) = session["id"].as_str().and_then(|id| value.get(id))
                        else {
                            continue;
                        };
                        for (field, v) in change.as_object().into_iter().flatten() {
                            session[field] = v.clone();
                        }
                    }
                }
                "keepSessions" => {
                    let keep = value.as_array().cloned().unwrap_or_default();
                    if let Some(list) = data["sessions"].as_array_mut() {
                        list.retain(|s| keep.contains(&s["id"]));
                    }
                }
                "addSessions" => {
                    let more = value.as_array().cloned().unwrap_or_default();
                    if let Some(list) = data["sessions"].as_array_mut() {
                        list.extend(more);
                    }
                }
                "hostStates" => {
                    for (host, state) in value.as_object().into_iter().flatten() {
                        data["hostStates"][host] = state.clone();
                    }
                }
                _ => data[key.as_str()] = value,
            }
        }
        data
    }

    /// The props in state `id`: the fixture's with the state's over them (a null removes one).
    /// None for a screen that takes none.
    pub fn props(&self, id: &str) -> Option<Value> {
        let base = self.raw.get("props");
        let over = self.state(id).get("props");
        if base.is_none() && over.is_none() {
            return None;
        }
        let mut props = base.cloned().unwrap_or_else(|| json!({}));
        for (key, value) in over.and_then(Value::as_object).into_iter().flatten() {
            match value {
                Value::Null => {
                    props.as_object_mut().unwrap().remove(key);
                }
                _ => props[key.as_str()] = value.clone(),
            }
        }
        Some(props)
    }

    /// What the person does on the way to state `id` (`type`, `key`, `click`).
    pub fn steps(&self, id: &str) -> Vec<Value> {
        self.state(id)["steps"]
            .as_array()
            .cloned()
            .unwrap_or_default()
    }

    /// The screen's logical size in state `id`, and the window's.
    pub fn size(&self, id: &str) -> ((f32, f32), (f32, f32)) {
        let pick = |key: &str| {
            let v = self.state(id).get(key).unwrap_or(&self.raw[key]);
            (
                v["width"].as_f64().unwrap_or(1280.) as f32,
                v["height"].as_f64().unwrap_or(800.) as f32,
            )
        };
        (pick("size"), pick("window"))
    }

    /// What the web screen was fed in state `id`.
    pub fn expected(&self, id: &str) -> Value {
        let path = parity::parity_dir()
            .join("fixtures/sdk")
            .join(format!("{}.{id}.json", self.screen));
        let text = std::fs::read_to_string(&path)
            .unwrap_or_else(|e| panic!("reading {}: {e}", path.display()));
        serde_json::from_str(&text).expect("the sdk file is JSON")
    }
}

fn message(value: Value) -> perch_core::protocol::ServerMessage {
    serde_json::from_value(value.clone()).unwrap_or_else(|e| panic!("{value}: {e}"))
}

/// The Rust model after the core's messages for `data`. The web store keeps `server.info`'s
/// capabilities and the workspace ones apart; the core sends them as one list.
pub fn model_from(data: &Value) -> Model {
    let mut fed = data.clone();
    let mut capabilities: Vec<Value> = data["workspaceCapabilities"]
        .as_array()
        .cloned()
        .unwrap_or_default();
    for c in data["serverInfo"]["capabilities"]
        .as_array()
        .into_iter()
        .flatten()
    {
        if !capabilities.contains(c) {
            capabilities.push(c.clone());
        }
    }
    fed["workspaceCapabilities"] = json!(capabilities);
    let mut state = parity::state_from(&fed);
    // This computer's storage scan, as the core broadcast it.
    if data["storage"].is_object() {
        let mut scan = data["storage"].clone();
        scan["type"] = json!("storage.state");
        state.apply(&message(scan));
    }
    if data["status"].is_object() {
        let mut update = data["status"].clone();
        update["type"] = json!("status.update");
        for key in ["cwd", "branch"] {
            if !update[key].is_string() {
                update[key] = json!("");
            }
        }
        state.apply(&message(update));
    }
    // Plan usage as the web's store holds it (`usage.result` as it came, received when the
    // store says). The fixture's spend predates the core's `unpriced`, so it is kept as JSON,
    // as the web keeps it.
    if data["usage"].as_array().is_some_and(|a| !a.is_empty()) {
        let at = data["usageUpdatedAt"].as_u64().unwrap_or(0);
        state.usage_result(data["usage"].clone(), data["spend"].clone(), at);
    }
    // A host's agent list as the core answered it. A list still loading keeps the last answer
    // and has been asked for again; one that failed was refused when asked.
    for (host, catalog) in data["agentManifestsByHost"]
        .as_object()
        .into_iter()
        .flatten()
    {
        let manifests = catalog["manifests"].as_array().cloned().unwrap_or_default();
        if catalog["state"] == "ready" || !manifests.is_empty() {
            let mut reply = json!({
                "type": "agent.manifest.list", "requestId": "fixture", "manifests": manifests,
            });
            if host != "local" {
                reply["hostId"] = json!(host);
            }
            state.apply(&message(reply));
        }
        let ask = Request::Providers(host.clone());
        match catalog["state"].as_str() {
            Some("loading") => state.asked(&ask, "fixture-again"),
            Some("error") => {
                state.asked(&ask, "fixture-again");
                state.apply(&message(json!({
                    "type": "error", "requestId": "fixture-again",
                    "message": catalog["error"].as_str().unwrap_or_default(),
                })));
            }
            _ => {}
        }
    }
    let mut model = state.model();
    // The person's own keys (`settings.keybindings`: a command's id to its combo, empty = none).
    for (id, keys) in data["settings"]["keybindings"]
        .as_object()
        .into_iter()
        .flatten()
    {
        if let Some(keys) = keys.as_str() {
            model.keybindings.insert(id.clone(), keys.to_string());
        }
    }
    model
}

/// What the window shows in a fixture state: the shown workspace's sessions as its tabs (oldest
/// first), the focused one active, its split beside it unless it is zoomed, the zoom at 100% and
/// the notifications (sessions, usage alerts and mods' `notify`).
pub fn window_from(data: &Value, model: &Model) -> WindowState {
    let active = data["sessionId"].as_str().map(str::to_string);
    let sessions = data["sessions"].as_array().cloned().unwrap_or_default();
    let workspace = data["activeWorkspaceId"]
        .as_str()
        .map(str::to_string)
        .or_else(|| {
            sessions
                .iter()
                .find(|s| s["id"].as_str() == active.as_deref())
                .and_then(|s| s["workspaceId"].as_str().map(str::to_string))
        });
    let mut mine: Vec<&Value> = sessions
        .iter()
        .filter(|s| workspace.is_some() && s["workspaceId"].as_str() == workspace.as_deref())
        .collect();
    mine.sort_by_key(|s| s["createdAt"].as_i64().unwrap_or(0));
    let mut strip: Vec<String> = mine
        .iter()
        .filter_map(|s| s["id"].as_str().map(str::to_string))
        .collect();
    // The web's resource tabs follow its sessions, in the order it opened them: files, the review and browser pages.
    let resources: Vec<&Value> = data["fileTabs"]["tabs"]
        .as_array()
        .into_iter()
        .flatten()
        .collect();
    let tab_id = |t: &Value| {
        let (workspace, path) = (
            t["workspaceId"].as_str().unwrap_or(""),
            t["path"].as_str().unwrap_or(""),
        );
        match t["kind"].as_str().unwrap_or("file") {
            "review" => perch_native::workspace::review_tab_id(workspace),
            "browser" => format!("{workspace}\n\0browser\n{path}"),
            _ => format!("{workspace}\n{path}"),
        }
    };
    strip.extend(resources.iter().map(|t| tab_id(t)));
    let previews: Vec<String> = resources
        .iter()
        .filter(|t| t["preview"] == true)
        .map(|t| tab_id(t))
        .collect();
    // A browser tab's entry of `useWorkspaceTabs`: its page's title is the fixture's `browserPages`.
    let browser_tabs: serde_json::Map<String, Value> = resources
        .iter()
        .filter(|t| t["kind"] == "browser")
        .map(|t| {
            let id = tab_id(t);
            let path = t["path"].as_str().unwrap_or("");
            let title = data["browserPages"][id.as_str()]["title"]
                .as_str()
                .unwrap_or(path);
            let entry = json!({
                "id": id, "kind": "browser", "label": title, "title": path, "dirty": false, "preview": false,
                "path": path, "workspaceId": t["workspaceId"], "url": path, "icon": null, "blank": false,
                "provider": null,
            });
            (id, entry)
        })
        .collect();

    // A focused file tab has the keyboard and the pane, as on the web.
    let file_focus = data["fileTabs"]["active"]
        .as_str()
        .filter(|id| strip.iter().any(|s| s == id))
        .map(str::to_string);
    let zoomed_id = data["splitSets"]["zoomedId"].as_str();
    let set = data["splitSets"]["sets"]
        .as_array()
        .into_iter()
        .flatten()
        .find(|set| {
            set["ids"]
                .as_array()
                .is_some_and(|ids| ids.iter().any(|id| id.as_str() == active.as_deref()))
        });
    let shown: Vec<String> = match (&active, set) {
        (Some(id), _) if zoomed_id == Some(id.as_str()) => vec![id.clone()],
        (Some(_), Some(set)) => set["ids"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|id| id.as_str().map(str::to_string))
            .filter(|id| strip.contains(id))
            .collect(),
        (Some(id), None) => vec![id.clone()],
        (None, _) => Vec::new(),
    };
    let notifications = data["toasts"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|toast| {
            let alert = match toast["kind"].as_str() {
                Some("done") => Alert::Done,
                Some("blocked") => Alert::Blocked,
                Some("usage") => Alert::Usage,
                _ => return None,
            };
            let session_id = toast["sessionId"].as_str()?.to_string();
            let text = |key: &str| toast[key].as_str().map(str::to_string);
            // A mod's `notify` carries its level, icon and action; the core's usage alert and a
            // session's carry none.
            let notice = session_id.starts_with("mod:").then(|| Notice {
                level: text("level"),
                icon: text("icon"),
                action: toast["action"]["command"]
                    .as_str()
                    .map(|c| (c.to_string(), toast["action"].get("args").cloned())),
                timeout: None,
            });
            let note = Notification {
                id: toast["id"].as_str()?.to_string(),
                heard: Heard {
                    alert,
                    session_id,
                    title: text("title").unwrap_or_default(),
                    sound: false,
                    file: None,
                    toast: Toast::App,
                    body: (alert == Alert::Usage).then(|| text("body")).flatten(),
                },
                notice,
            };
            Some(notification_json(&note, model))
        })
        .collect();
    let (shown, active) = match file_focus {
        Some(id) => (vec![id.clone()], Some(id)),
        None => (shown, active),
    };
    WindowState {
        zoomed: zoomed_id.is_some(),
        strip,
        previews,
        shown,
        active,
        zoom: 1.,
        notifications,
        new_tab: 0,
        terminals: Default::default(),
        browser_tabs: Value::Object(browser_tabs),
        ..WindowState::default()
    }
}

/// Publishes fixture state `id` to `perch`: the store, what the window shows and the props of
/// the screen (under its own id).
pub fn publish(perch: &Perch, fixture: &ScreenFixture, id: &str) {
    let data = fixture.data(id);
    let model = model_from(&data);
    let window = window_from(&data, &model);
    perch.set_model(model);
    let text = |key: &str| data[key].as_str().map(str::to_string);
    perch.set_active(
        text("activeHostId"),
        text("sessionId"),
        text("activeWorkspaceId"),
    );
    perch.set_window(window);
    // The window's logical size, as the window publishes it (the screen itself is drawn at the
    // state's size).
    let (_, viewport) = fixture.size(id);
    perch.set_viewport(viewport);
    if let Some(props) = fixture.props(id) {
        perch.set_props(&fixture.screen, props);
    }
}

/// What the `perch` module answers for each key of a web `sdk` object (`props` and `steps` are
/// the screen's own and are not asked for). Null for a key the module has no answer to.
pub fn native_sdk(perch: &Perch, expected: &Value, props: Option<&Value>) -> Value {
    let module = perch.module("parity");
    let call = |name: &str, args: Vec<Value>| {
        let args = HostArguments::new(args.iter().map(to_host).collect::<Vec<_>>());
        from_host(
            &module
                .call(name, &args)
                .unwrap_or_else(|e| panic!("{name}: {}", e.message())),
        )
    };
    let mut native = Map::new();
    for key in expected.as_object().into_iter().flatten().map(|(k, _)| k) {
        let value = match key.as_str() {
            "props" | "steps" => continue,
            "workspaceTabs" => call("workspaceTabs", vec![]),
            "statusLine" => call("statusLine", vec![]),
            "zoom" => call("zoom", vec![]),
            "paneLook" => call("paneLook", vec![]),
            "keybindings" => call("keybindings", vec![]),
            "planUsage" => call("planUsage", vec![]),
            "notifications" => call("notifications", vec![])["items"].clone(),
            "agentChoices" => {
                let host = props
                    .and_then(|p| p["hostId"].as_str())
                    .unwrap_or("local")
                    .to_string();
                call("agentChoices", vec![json!(host)])
            }
            _ => Value::Null,
        };
        native.insert(key.clone(), value);
    }
    Value::Object(native)
}

/// One way native differs from web, at a path.
#[derive(Clone, Debug, PartialEq)]
pub struct Difference {
    pub path: String,
    pub web: Value,
    pub native: Value,
}

impl std::fmt::Display for Difference {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(
            f,
            "{}: web {} / native {}",
            self.path, self.web, self.native
        )
    }
}

/// Every path where `native` differs from `web`. A key on one side only is a difference (its
/// missing side is null); lists of different lengths differ as a whole.
pub fn diff(path: &str, web: &Value, native: &Value, out: &mut Vec<Difference>) {
    let mut differ = || {
        out.push(Difference {
            path: path.to_string(),
            web: web.clone(),
            native: native.clone(),
        })
    };
    match (web, native) {
        (Value::Object(a), Value::Object(b)) => {
            for key in a.keys().chain(b.keys().filter(|k| !a.contains_key(*k))) {
                let at = format!("{path}.{key}");
                match (a.get(key), b.get(key)) {
                    (Some(x), Some(y)) => diff(&at, x, y, out),
                    (x, y) => out.push(Difference {
                        path: at,
                        web: x.cloned().unwrap_or(Value::Null),
                        native: y.cloned().unwrap_or(Value::Null),
                    }),
                }
            }
        }
        (Value::Array(a), Value::Array(b)) if a.len() == b.len() => {
            for (i, (x, y)) in a.iter().zip(b).enumerate() {
                diff(&format!("{path}[{i}]"), x, y, out);
            }
        }
        (Value::Number(a), Value::Number(b)) if a.as_f64() == b.as_f64() => {}
        _ if web != native => differ(),
        _ => {}
    }
}

/// Fields the core always sends that a fixture leaves out: a session's `blocked` and `unseen`
/// are false on the wire (serde defaults), so the web reads them absent only in the fixture.
pub fn fill_wire_defaults(sdk: &mut Value) {
    let Some(tabs) = sdk
        .pointer_mut("/workspaceTabs/tabs")
        .and_then(Value::as_array_mut)
    else {
        return;
    };
    for tab in tabs.iter_mut().filter(|t| t["kind"] == "session") {
        for key in ["blocked", "unseen"] {
            if tab.get(key).is_none() {
                tab[key] = json!(false);
            }
        }
    }
}

/// A difference the native client cannot remove: a path (with `[*]` for any index) in some
/// states (`*` for all) of a screen, and why.
pub struct Exception {
    pub screen: &'static str,
    pub states: &'static [&'static str],
    pub path: &'static str,
    pub reason: &'static str,
}

impl Exception {
    pub fn covers(&self, screen: &str, state: &str, path: &str) -> bool {
        self.screen == screen
            && (self.states == ["*"] || self.states.contains(&state))
            && path_matches(self.path, path)
    }
}

/// `pattern` with `[*]` for any index; a pattern covers the paths under it too.
fn path_matches(pattern: &str, path: &str) -> bool {
    let mut rest = path;
    for (i, part) in pattern.split("[*]").enumerate() {
        if i > 0 {
            let Some(close) = rest.strip_prefix('[').and_then(|r| r.find(']')) else {
                return false;
            };
            rest = &rest[close + 2..];
        }
        let Some(after) = rest.strip_prefix(part) else {
            return false;
        };
        rest = after;
    }
    rest.is_empty() || rest.starts_with('.') || rest.starts_with('[')
}

/// The keys of every object in `value`, as paths; a list's items are one shape (`[*]`).
pub fn shape(path: &str, value: &Value, out: &mut std::collections::BTreeSet<String>) {
    match value {
        Value::Object(map) => {
            for (key, v) in map {
                let at = format!("{path}.{key}");
                out.insert(at.clone());
                shape(&at, v, out);
            }
        }
        Value::Array(list) => {
            for v in list {
                shape(&format!("{path}[*]"), v, out);
            }
        }
        _ => {}
    }
}

/// A headless app that draws with the platform's text system, with the mod engine started as the
/// window starts it (`mods::init`): without it `textWidth` measures nothing and a screen's rows
/// keep GPUI's whole-pixel widths, which the window does not draw.
pub fn headless() -> HeadlessAppContext {
    let mut cx = HeadlessAppContext::with_platform(
        gpui_platform::current_platform(true).text_system(),
        Arc::new(()),
        gpui_platform::current_headless_renderer,
    );
    cx.update(perch_native::mods::init);
    cx
}

/// One screen rendering to make.
pub struct ScreenCapture<'a> {
    pub fixture: &'a ScreenFixture,
    pub state: &'a str,
    pub theme: Theme,
    /// A folder of user mods to load the screen's mod from; None for the stock one.
    pub mods: Option<&'a Path>,
    pub out: &'a Path,
}

/// What [`capture`] wrote.
pub struct Shot {
    pub png: PathBuf,
    pub json: PathBuf,
    pub report: Value,
    /// Every element the window's probe recorded (by test id too, not only the named ones), as drawn.
    pub records: Vec<ProbeRecord>,
}

/// The window as it holds a screen: in flow, the screen's region alone; floating, the screen
/// over the whole window, on the backdrop.
struct Stage {
    view: gpui::Entity<ModView>,
    backdrop: Option<gpui::Hsla>,
}

impl Render for Stage {
    fn render(&mut self, _: &mut Window, _: &mut gpui::Context<Self>) -> impl IntoElement {
        keep_frame();
        let stage = div().size_full();
        match self.backdrop {
            Some(backdrop) => stage.bg(backdrop),
            None => stage,
        }
        .child(self.view.clone())
    }
}

/// The key a web step names, as a keystroke.
fn web_key(key: &str) -> String {
    match key {
        "ArrowDown" => "down".into(),
        "ArrowUp" => "up".into(),
        "ArrowLeft" => "left".into(),
        "ArrowRight" => "right".into(),
        "Enter" => "enter".into(),
        "Escape" => "escape".into(),
        "Tab" => "tab".into(),
        "Backspace" => "backspace".into(),
        " " => "space".into(),
        other => other.to_lowercase(),
    }
}

/// The named element (`name` or `name:key`) a web step's selector means: the element whose
/// selector it is, or the one keyed by the tail of the test id it names.
fn named(screen: &str, selector: &str) -> String {
    let table: Value = serde_json::from_str(
        &std::fs::read_to_string(parity::parity_dir().join("named-elements.json")).unwrap(),
    )
    .unwrap();
    let elements = table["screens"][screen]["elements"]
        .as_array()
        .cloned()
        .unwrap_or_default();
    if let Some(e) = elements.iter().find(|e| e["selector"] == selector) {
        return e["name"].as_str().unwrap().to_string();
    }
    // One alternative of an element's selector list: that element, keyed by the test id when
    // it is keyed by its whole test id.
    if let Some(e) = elements.iter().find(|e| {
        e["selector"]
            .as_str()
            .is_some_and(|s| s.split(", ").any(|alt| alt == selector))
    }) {
        let name = e["name"].as_str().unwrap();
        let test_id = selector
            .strip_prefix("[data-testid=\"")
            .and_then(|s| s.strip_suffix("\"]"));
        return match test_id {
            Some(id) if e["key"]["attr"] == "data-testid" && e["key"]["strip"].is_null() => {
                format!("{name}:{id}")
            }
            _ => name.to_string(),
        };
    }
    let test_id = selector
        .strip_prefix("[data-testid=\"")
        .and_then(|s| s.strip_suffix("\"]"))
        .unwrap_or_else(|| panic!("no named element of {screen} is {selector}"));
    elements
        .iter()
        .find_map(|e| {
            let strip = e["key"]["strip"].as_str()?;
            let key = test_id.strip_prefix(strip)?;
            Some(format!("{}:{key}", e["name"].as_str()?))
        })
        .or_else(|| {
            // An element keyed by its whole test id (no prefix to strip).
            elements
                .iter()
                .find(|e| e["key"]["attr"] == "data-testid" && e["key"]["strip"].is_null())
                .map(|e| format!("{}:{test_id}", e["name"].as_str().unwrap()))
        })
        .unwrap_or_else(|| panic!("no named element of {screen} is {selector}"))
}

/// Draws `window` until what its screen measured has settled: an effect that measures waits for
/// the next frame's layout, and a measure-then-move takes a frame per step (`measured` in the
/// runtime), so a few frames, each after the screen's work is done.
fn draw(cx: &mut HeadlessAppContext, window: gpui::AnyWindowHandle) {
    for _ in 0..SETTLE_FRAMES {
        cx.run_until_parked();
        cx.update_window(window, |_, window: &mut Window, cx| {
            probe::clear();
            window.refresh();
            let _ = window.draw(cx);
        })
        .unwrap();
    }
}

/// Frames drawn for a screen to settle (`draw`).
const SETTLE_FRAMES: usize = 4;

thread_local! {
    /// Every frame GPUI draws of the stage, as the probe recorded it, while a test collects them
    /// (`collect_frames`): what a popup looked like on each frame, not only once settled.
    static FRAMES: std::cell::RefCell<Option<Vec<std::collections::BTreeMap<gpui::SharedString, ProbeRecord>>>> =
        const { std::cell::RefCell::new(None) };
}

/// Starts keeping each frame's probe records (`take_frames` hands them over).
pub fn collect_frames() {
    FRAMES.with(|frames| *frames.borrow_mut() = Some(Vec::new()));
}

/// The frames kept since `collect_frames`, oldest first; stops keeping them.
pub fn take_frames() -> Vec<std::collections::BTreeMap<gpui::SharedString, ProbeRecord>> {
    keep_frame();
    FRAMES.with(|frames| frames.borrow_mut().take().unwrap_or_default())
}

/// Keeps what the probe recorded of the frame drawn last and clears it for the next. Called as
/// each frame starts (`Stage::render`): GPUI draws a test window whenever it is dirty, not only
/// in `draw`.
fn keep_frame() {
    FRAMES.with(|frames| {
        if let Some(frames) = frames.borrow_mut().as_mut() {
            let records = probe::records();
            if !records.is_empty() {
                frames.push(records);
            }
            probe::clear();
        }
    });
}

/// One wheel turn over the middle of the element the probe recorded as `name`, `y` pixels down.
fn scroll_over(cx: &mut HeadlessAppContext, window: gpui::AnyWindowHandle, name: &str, y: f32) {
    draw(cx, window);
    let at = probe::record(name)
        .unwrap_or_else(|| panic!("{name} is drawn"))
        .bounds;
    let position = point(
        at.origin.x + at.size.width / 2.,
        at.origin.y + at.size.height / 2.,
    );
    cx.update_window(window, |_, window: &mut Window, cx| {
        window.dispatch_event(
            PlatformInput::Scroll(gpui::ScrollEvent {
                source: gpui::ScrollSource::Pointer,
                position,
                delta: gpui::ScrollDelta::Pixels(point(px(0.), px(-y))),
                modifiers: Modifiers::default(),
                touch_phase: gpui::TouchPhase::Moved,
            }),
            cx,
        );
    })
    .unwrap();
    cx.run_until_parked();
}

fn click(cx: &mut HeadlessAppContext, window: gpui::AnyWindowHandle, name: &str) {
    draw(cx, window);
    let at = probe::record(name)
        .unwrap_or_else(|| panic!("{name} is drawn"))
        .bounds;
    let position = point(
        at.origin.x + at.size.width / 2.,
        at.origin.y + at.size.height / 2.,
    );
    cx.update_window(window, |_, window: &mut Window, cx| {
        window.dispatch_event(
            PlatformInput::MouseDown(MouseDownEvent {
                button: MouseButton::Left,
                position,
                modifiers: Modifiers::default(),
                click_count: 1,
                first_mouse: false,
            }),
            cx,
        );
        window.dispatch_event(
            PlatformInput::MouseUp(MouseUpEvent {
                button: MouseButton::Left,
                position,
                modifiers: Modifiers::default(),
                click_count: 1,
            }),
            cx,
        );
    })
    .unwrap();
    cx.run_until_parked();
}

fn press(cx: &mut HeadlessAppContext, window: gpui::AnyWindowHandle, keystroke: Keystroke) {
    cx.update_window(window, |_, window: &mut Window, cx| {
        window.dispatch_keystroke(keystroke, cx)
    })
    .unwrap();
    cx.run_until_parked();
}

/// Does a fixture state's `steps` in the window, as events: a `type` clicks its field, selects
/// what is in it and types the text a key at a time, a `key` presses one key where the keyboard
/// is, a `click` clicks, a `scroll` turns the wheel over an element.
fn run_steps(
    cx: &mut HeadlessAppContext,
    window: gpui::AnyWindowHandle,
    screen: &str,
    steps: &[Value],
) {
    for step in steps {
        if let Some(typed) = step.get("type") {
            click(
                cx,
                window,
                &named(screen, typed["selector"].as_str().unwrap()),
            );
            // The web sets the field's value: what was in it goes, so it is selected first.
            let all = if cfg!(target_os = "macos") {
                "cmd-a"
            } else {
                "ctrl-a"
            };
            press(
                cx,
                window,
                Keystroke::parse_with_os(all, gpui::OperatingSystem::Mac).unwrap(),
            );
            for c in typed["text"].as_str().unwrap_or_default().chars() {
                let key = if c == ' ' {
                    "space".to_string()
                } else {
                    c.to_lowercase().to_string()
                };
                let modifiers = Modifiers {
                    shift: c.is_uppercase() || "~!@#$%^&*()_+{}|:\"<>?".contains(c),
                    ..Modifiers::default()
                };
                press(
                    cx,
                    window,
                    Keystroke {
                        modifiers,
                        key,
                        key_char: Some(c.to_string()),
                    },
                );
            }
        } else if let Some(key) = step.get("key") {
            let mut spec = web_key(key["key"].as_str().unwrap_or_default());
            if key["meta"] == true {
                spec = format!("cmd-{spec}");
            }
            press(
                cx,
                window,
                Keystroke::parse_with_os(&spec, gpui::OperatingSystem::Mac).unwrap(),
            );
        } else if let Some(selector) = step.get("click").and_then(Value::as_str) {
            click(cx, window, &named(screen, selector));
        } else if let Some(test_id) = step.get("clickTestId").and_then(Value::as_str) {
            // An element the parity table does not name, by the test id the probe records it under
            // (`name:test-id` when it is keyed by a name of the table).
            draw(cx, window);
            let suffix = format!(":{test_id}");
            let name = probe::records()
                .into_keys()
                .find(|n| n.as_ref() == test_id || n.ends_with(&suffix))
                .unwrap_or_else(|| panic!("{test_id} is drawn"));
            click(cx, window, &name);
        } else if let Some(scroll) = step.get("scroll") {
            scroll_over(
                cx,
                window,
                &named(screen, scroll["selector"].as_str().unwrap()),
                scroll["y"].as_f64().unwrap_or_default() as f32,
            );
        } else {
            panic!("a step this helper does not know: {step}");
        }
    }
}

/// The folder browser's listings as the web harness answers them: from the props' `tree` (path to
/// `{parent, entries}`); the folder it opens at is the state's `view.lastPath` (the folder the
/// host remembers), else `home`; `loading` never answers.
fn fixture_browser(fixture: &ScreenFixture, state: &str) -> perch_native::mods::perch::Asker {
    let props = fixture.props(state).unwrap_or_default();
    let start = fixture.state(state)["view"]["lastPath"]
        .as_str()
        .or(props["home"].as_str())
        .unwrap_or("/")
        .to_string();
    let loading = props["loading"] == true;
    let tree = props["tree"].clone();
    let unanswered = std::rc::Rc::new(std::cell::RefCell::new(Vec::new()));
    std::rc::Rc::new(move |_kind: &str, args: &Value| {
        let (tx, rx) = futures::channel::oneshot::channel();
        let path = args["path"].as_str().map(str::to_string);
        if loading {
            // Kept, so the listing is never answered and never fails.
            unanswered.borrow_mut().push(tx);
            return rx;
        }
        let path = path.unwrap_or_else(|| start.clone());
        let listing = &tree[path.as_str()];
        let _ = tx.send(Ok(json!({
            "path": path,
            "parent": listing["parent"],
            "entries": listing["entries"].as_array().cloned().unwrap_or_default(),
        })));
        rx
    })
}

/// The chat's core as the web reference's page stands it in (`chatCore` in the harness): the
/// state's `core` answers by request type, the family, suggestions and inbound answer empty and the
/// CLI's line is empty unless the state says otherwise; anything else is never answered. The
/// transcript itself is the window's chat feed (`Perch::set_chat`), not an answer.
fn fixture_chat(fixture: &ScreenFixture, state: &str) -> perch_native::mods::perch::Asker {
    let props = fixture.props(state).unwrap_or_default();
    let session = props["sessionId"].as_str().unwrap_or_default().to_string();
    let provider = props["providerId"].as_str().unwrap_or_default().to_string();
    let given = fixture.state(state)["core"].clone();
    let snapshot = fixture.state(state)["snapshot"].clone();
    let unanswered = std::rc::Rc::new(std::cell::RefCell::new(Vec::new()));
    std::rc::Rc::new(move |_kind: &str, frame: &Value| {
        let (tx, rx) = futures::channel::oneshot::channel();
        let kind = frame["type"].as_str().unwrap_or_default();
        let answer = match (given.get(kind), kind) {
            (Some(answer), _) => Some(answer.clone()),
            (None, "crew.get") => {
                Some(json!({"type": "crew.state", "sessionId": session, "rows": []}))
            }
            (None, "suggestions.get") => {
                Some(json!({"type": "suggestions.state", "sessionId": session, "cards": []}))
            }
            (None, "inbound.get") => Some(
                json!({"type": "inbound.state", "sessionId": session, "mode": "accept", "held": []}),
            ),
            (None, "agent.ui.draft") => {
                Some(json!({"type": "agent.ui.drafted", "sessionId": session}))
            }
            (None, "agent.ui.get") => {
                Some(json!({"type": "agent.ui.snapshot", "sessionId": session,
                "providerId": provider, "snapshot": snapshot}))
            }
            _ => None,
        };
        match answer {
            Some(mut answer) => {
                answer["requestId"] = frame["requestId"].clone();
                let _ = tx.send(Ok(answer));
            }
            // Kept, so the request is never answered and never fails.
            None => unanswered.borrow_mut().push(tx),
        }
        rx
    })
}

/// Settings' Agents page asks its host for the agent list: it is the fixture's `agentManifestsByHost.local`, as the web
/// reference reads it from the store. Any other question is never answered.
fn fixture_agent_catalog(fixture: &ScreenFixture, state: &str) -> perch_native::mods::perch::Asker {
    let manifests = fixture.data(state)["agentManifestsByHost"]["local"]["manifests"].clone();
    let unanswered = std::rc::Rc::new(std::cell::RefCell::new(Vec::new()));
    std::rc::Rc::new(move |kind: &str, _args: &Value| {
        let (tx, rx) = futures::channel::oneshot::channel();
        if kind == "agent.manifest.list" {
            let _ = tx.send(Ok(json!({ "manifests": manifests })));
        } else {
            unanswered.borrow_mut().push(tx);
        }
        rx
    })
}

/// The instant the web harness holds the page's clock at.
const FIXTURE_NOW_MS: f64 = 1_800_000_000_000.;

/// Instructions' and Project memory's answers as the web harness gives them, from the state's
/// props: `loaded` for `instructions.get`, `saved` for a write, `index` for `memory.list`,
/// `texts` (by file) for `memory.get`, `removed` for `memory.delete`; one the props leave out is
/// the core not answering (null), and `loading` never answers.
fn fixture_answers(fixture: &ScreenFixture, state: &str) -> perch_native::mods::perch::Asker {
    let props = fixture.props(state).unwrap_or_default();
    let unanswered = std::rc::Rc::new(std::cell::RefCell::new(Vec::new()));
    std::rc::Rc::new(move |kind: &str, args: &Value| {
        let (tx, rx) = futures::channel::oneshot::channel();
        let answer = match kind {
            "instructions.get" if props["loading"] == true => None,
            "memory.list" if props["loading"] == true => None,
            "instructions.get" => Some(props["loaded"].clone()),
            "memory.list" => Some(props["index"].clone()),
            "memory.get" => {
                let file = &props["texts"][args["name"].as_str().unwrap_or_default()];
                Some(if file.is_null() {
                    json!({"error": "That file is gone."})
                } else {
                    json!({ "file": file })
                })
            }
            "memory.delete" => Some(props["removed"].clone()),
            _ => Some(props["saved"].clone()),
        };
        match answer {
            Some(answer) => {
                let _ = tx.send(Ok(answer));
            }
            // Kept, so the question is never answered and never fails.
            None => unanswered.borrow_mut().push(tx),
        }
        rx
    })
}

/// The core's `worktree.*` answers in state `state`, as the web reference's page gives the menu
/// its fixture's: the listing is the state's `worktrees` (`listLoading`: never answered, a
/// `listAnswer` error refused), and `createAnswer`, `removePlain`, `removeForce` and
/// `deleteBranchAnswer` are what those operations answer.
fn fixture_worktree(fixture: &ScreenFixture, state: &str) -> perch_native::mods::perch::Asker {
    let props = fixture.props(state).unwrap_or_default();
    let unanswered = std::rc::Rc::new(std::cell::RefCell::new(Vec::new()));
    std::rc::Rc::new(move |kind: &str, args: &Value| {
        let (tx, rx) = futures::channel::oneshot::channel();
        // A web answer as the core says it: a refusal is `worktree.error`, else `worktree.done`.
        let reply = |given: &Value| match given["error"].as_str() {
            Some(message) => json!({"type": "worktree.error", "hostId": "local",
                "message": message, "dirty": given["dirty"] == true}),
            None => json!({"type": "worktree.done", "hostId": "local", "action": kind,
                "path": args["path"].as_str().unwrap_or("/created"),
                "preservedBranch": given["preservedBranch"]}),
        };
        let answer = match kind {
            "worktree.list" if props["listLoading"] == true => None,
            "worktree.list" if props["listAnswer"]["error"].is_string() => {
                Some(reply(&props["listAnswer"]))
            }
            "worktree.list" => {
                let list = &props["worktrees"];
                Some(json!({"type": "worktree.list.result", "hostId": "local",
                    "repoPath": props["cwd"], "worktrees": list["worktrees"].as_array().cloned().unwrap_or_default(),
                    "defaultRoot": list["defaultRoot"].as_str().unwrap_or(""),
                    "baseRef": list["baseRef"], "refs": list["refs"].as_array().cloned().unwrap_or_default()}))
            }
            "worktree.create" => Some(reply(&props["createAnswer"])),
            "worktree.remove" if args["force"] == true => Some(reply(&props["removeForce"])),
            "worktree.remove" => Some(reply(&props["removePlain"])),
            _ => Some(reply(&props["deleteBranchAnswer"])),
        };
        match answer {
            Some(answer) => {
                let _ = tx.send(Ok(answer));
            }
            // Kept, so the question is never answered and never fails.
            None => unanswered.borrow_mut().push(tx),
        }
        rx
    })
}

/// The `localStorage` mod `drawn` starts state `state` with, as the state's page has it: the
/// folder browser's last folder on its host (`view.lastPath`), else nothing kept from the state
/// drawn before.
fn seed_storage(user: &Path, drawn: &str, fixture: &ScreenFixture, state: &str) {
    let data = user.join(".data").join(drawn);
    let store = data.join("store.json");
    let _ = std::fs::remove_file(&store);
    if let Some(last) = fixture.state(state)["view"]["lastPath"].as_str() {
        let props = fixture.props(state).unwrap_or_default();
        let host = props["hostId"].as_str().unwrap_or("local");
        std::fs::create_dir_all(&data).unwrap();
        let body = json!({ format!("perch.dirBrowser.lastPath.{host}"): last });
        std::fs::write(&store, body.to_string()).unwrap();
    }
}

/// Names `named-elements.json` marks as sized by their text, for `screen`.
fn text_sized_names(screen: &str) -> Vec<String> {
    let text = std::fs::read_to_string(parity::parity_dir().join("named-elements.json"))
        .expect("named-elements.json");
    let table: Value = serde_json::from_str(&text).unwrap_or_default();
    table["screens"][screen]["elements"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|e| e["textSized"] == true)
        .filter_map(|e| e["name"].as_str().map(str::to_string))
        .collect()
}

/// The screen whose mod draws fixture screen `screen`: the sidebar's session menu is the tab
/// menu for that session.
fn drawn_by(screen: &str) -> &str {
    match screen {
        "session-menu" => "tab-menu",
        // The SDK's dropdown is no screen of the window's: a test-only mod draws it in a floating
        // screen's slot (`tests/mods/select-demo`, from a user mods folder).
        "select" => "tab-drag",
        other => other,
    }
}

/// The tab menu's props for a session menu's (`{id, x, y, extraItems}`), as the window works
/// them out (`open_session_menu`): the window's tabs in fixture state `data`, its split set
/// joined, and the session's inbound choices after the sidebar's rows.
fn session_menu_props(data: &Value, menu: &Value) -> Value {
    let model = model_from(data);
    let window = window_from(data, &model);
    let mut tabs = Tabs::default();
    for id in &window.strip {
        tabs.open(id);
    }
    for set in data["splitSets"]["sets"].as_array().into_iter().flatten() {
        let ids: Vec<&str> = set["ids"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(Value::as_str)
            .collect();
        for other in ids.iter().skip(1) {
            tabs.join(ids[0], other);
        }
    }
    let id = menu["id"]
        .as_str()
        .expect("a session menu names its session");
    let title = |tab: &str| {
        model
            .store
            .sessions
            .iter()
            .find(|s| s.id == tab)
            .map_or_else(|| tab.to_string(), |s| s.title.clone())
    };
    let mut extra = menu["extraItems"].as_array().cloned().unwrap_or_default();
    extra.extend(inbound_items(&model.store, id));
    let at = (
        menu["x"].as_f64().unwrap_or(0.) as f32,
        menu["y"].as_f64().unwrap_or(0.) as f32,
    );
    let mates = workspace_mates(&model.store, tabs.strip(), id);
    tab_menu_props(&tabs, &mates, id, at, &title, false, extra)
}

/// The ghost of tab `tab` held `grab` (`{dx, dy}`) in from its corner, as a press on it hands the
/// window (`tab.beginDrag`'s `look`), the way the web harness takes it: the stock tab strip drawn
/// out of sight, 976 px wide at the height its tabs take, with the state's data, and the tab
/// pressed there. The strip is a copy of the stock `tabs` mod whose box has no height, as the
/// harness's hidden strip; its press is answered here instead of by a window.
fn ghost_look(
    cx: &mut HeadlessAppContext,
    fixture: &ScreenFixture,
    state: &str,
    tab: &str,
    grab: &Value,
) -> Value {
    let dir = std::env::temp_dir().join(format!("perch-parity-ghost-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).expect("a scratch mods folder");
    ModHost::new(dir.clone()).expect("the stock mods are written");
    let copy = |from: &Path, to: &Path| {
        let status = std::process::Command::new("cp")
            .arg("-R")
            .arg(from)
            .arg(to)
            .status()
            .expect("cp runs");
        assert!(status.success(), "the stock tabs are copied");
    };
    copy(&dir.join(".stock/tabs"), &dir.join("tabs"));
    // The strip in a box with no height, as the harness's hidden one: an absolute box sized by
    // what is in it.
    std::fs::write(
        dir.join("tabs/main.js"),
        r#"import { screen } from "./screen.js";
import { jsx } from "react/jsx-runtime";
import TabBar from "./tabs/main.js";
const Hidden = (props) => jsx("div", { style: { position: "absolute", left: 0, top: 0, width: 976 }, children: jsx(TabBar, props) });
export default screen("tabs", Hidden, { container: { position: "relative", width: "100%", height: "100%" }, props: (raw) => raw });
"#,
    )
    .unwrap();

    let host = ModHost::new(dir.clone()).expect("the mod host starts");
    // Every React screen's host imports `perch-editor` and `perch-diff`, as the window lends them.
    // The engines draw in their slots (`perch-engine`), as in the window.
    let editors = perch_native::editor::Editors::default();
    editors.register(&host);
    let diffs = perch_native::diff::host::Diffs::default();
    diffs.register(&host);
    host.engines().register("editor", editors.clone());
    host.engines().register("diff", diffs.clone());
    let perch = Perch::new();
    publish(&perch, fixture, state);
    let pressed: std::rc::Rc<std::cell::RefCell<Option<Value>>> = Default::default();
    {
        let (lent, pressed) = (perch.clone(), pressed.clone());
        // `Perch::register`'s modules, with a `perch` whose `run` notes the drag the strip begins.
        perch.register_with(&host, move |id| {
            let pressed = pressed.clone();
            lent.module(id).async_function("run", move |args| {
                if args.string(0)? == "tab.beginDrag" {
                    *pressed.borrow_mut() = args.get(1).map(from_host);
                }
                Ok(async { Ok(gpui_shell::HostValue::Bool(true)) })
            })
        });
    }
    cx.update(|cx| perch.flush(cx));
    let window = cx
        .open_window(size(px(976.), px(800.)), |window, cx| {
            let view = host.view_keyed("tabs", "tabs", window, cx);
            cx.new(|_| Stage {
                view,
                backdrop: None,
            })
        })
        .expect("an offscreen window");
    let handle: gpui::AnyWindowHandle = window.into();
    draw(cx, handle);
    let name = format!("tab-slot:{tab}");
    let at = probe::record(&name)
        .unwrap_or_else(|| panic!("{name} is drawn on the strip"))
        .bounds;
    let offset = |key: &str| px(grab[key].as_f64().unwrap_or(0.) as f32);
    let position = point(at.origin.x + offset("dx"), at.origin.y + offset("dy"));
    cx.update_window(handle, |_, window: &mut Window, cx| {
        window.dispatch_event(
            PlatformInput::MouseDown(MouseDownEvent {
                button: MouseButton::Left,
                position,
                modifiers: Modifiers::default(),
                click_count: 1,
                first_mouse: false,
            }),
            cx,
        );
        window.dispatch_event(
            PlatformInput::MouseUp(MouseUpEvent {
                button: MouseButton::Left,
                position,
                modifiers: Modifiers::default(),
                click_count: 1,
            }),
            cx,
        );
    })
    .unwrap();
    cx.run_until_parked();
    cx.update_window(handle, |_, window, _| window.remove_window())
        .unwrap();
    cx.run_until_parked();
    let _ = std::fs::remove_dir_all(&dir);
    let args = pressed.borrow_mut().take().expect("the press began a drag");
    let look = perch_native::tab_drag::look_from(&args["look"]);
    assert!(look.is_object(), "the press copied the tab: {args}");
    look
}

/// The window's `tab-drag` props for the fixture's drag (the pointer, the pane under it and its
/// zone, the tab its ghost copies), as `TabDrag::props` makes them: the drop with the half a split
/// takes (`zone_box`), and the ghost `look`.
fn tab_drag_props(fixture: &Value, look: Value) -> Value {
    use perch_native::tab_drag::{Drop, TabDrag};
    let drag = &fixture["drag"];
    let number = |v: &Value| v.as_f64().unwrap_or(0.) as f32;
    let at = point(px(number(&drag["x"])), px(number(&drag["y"])));
    let mut native = TabDrag::new(
        drag["id"].as_str().unwrap_or_default().into(),
        drag["label"].as_str().unwrap_or_default().into(),
        at,
        Vec::new(),
    );
    let pane = &drag["pane"];
    native.drop = if drag["overStrip"] == true {
        Drop::Strip(None)
    } else if pane.is_object() {
        let pane = gpui::bounds(
            point(px(number(&pane["left"])), px(number(&pane["top"]))),
            size(px(number(&pane["width"])), px(number(&pane["height"]))),
        );
        let side = drag["zone"]
            .as_str()
            .and_then(perch_native::tabs::Side::parse);
        Drop::Pane {
            target: "pane".into(),
            pane,
            side,
        }
    } else {
        Drop::None
    };
    native.look = look;
    native.props()
}

/// Draws screen `fixture.screen`'s mod in a fixture state as the window holds it: an in-flow
/// screen alone at the state's size, a floating one over the whole of the state's window on the
/// backdrop, with `viewport` in its props. The state's `steps` are done as events. Writes
/// `<screen>.<state>.<theme>.png` and `.json` into `out`, in the web reference's schema.
/// A user mods folder in which the test-only `select-demo` mod draws the `select` fixture
/// screen in its slot (`drawn_by`), with the runtime files a stock folder has.
pub fn select_demo_mods() -> PathBuf {
    let dir = std::env::temp_dir().join(format!("perch-parity-select-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).expect("a scratch mods folder");
    ModHost::new(dir.clone()).expect("the stock mods are written");
    let slot = drawn_by("select");
    let status = std::process::Command::new("cp")
        .arg("-R")
        .arg(dir.join(".stock").join(slot))
        .arg(dir.join(slot))
        .status()
        .expect("cp runs");
    assert!(status.success(), "the slot's runtime files are copied");
    let demo = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/mods/select-demo/main.js");
    std::fs::copy(demo, dir.join(slot).join("main.js")).expect("the demo is copied");
    dir
}

pub fn capture(cx: &mut HeadlessAppContext, capture: &ScreenCapture) -> Shot {
    let fixture = capture.fixture;
    let screen_id = fixture.screen.as_str();
    let drawn = drawn_by(screen_id);
    let screen = screens::screen(drawn).unwrap_or_else(|| panic!("no screen {drawn}"));
    let ((width, height), (window_w, window_h)) = fixture.size(capture.state);
    let empty =
        std::env::temp_dir().join(format!("perch-parity-screens-{}-none", std::process::id()));
    let user = capture.mods.map_or(empty, Path::to_path_buf);
    seed_storage(&user, drawn, fixture, capture.state);
    let host = ModHost::new(user).expect("the mod host starts");
    // Every React screen's host imports `perch-editor` and `perch-diff`, as the window lends them.
    // The engines draw in their slots (`perch-engine`), as in the window.
    let editors = perch_native::editor::Editors::default();
    editors.register(&host);
    let diffs = perch_native::diff::host::Diffs::default();
    diffs.register(&host);
    host.engines().register("editor", editors.clone());
    host.engines().register("diff", diffs.clone());
    assert!(host.find(drawn).is_some(), "a mod draws screen {drawn}");
    let perch = Perch::new();
    perch.register(&host);
    publish(&perch, fixture, capture.state);
    match screen_id {
        "review" => {
            // The workspace's review as the window's Git store publishes it: the screen's
            // `useGitReview` and the diff view by workspace. The window's mods are a global while
            // the review is drawn (the diff view takes the theme on screen from them).
            let props = fixture
                .props(capture.state)
                .expect("a review state has props");
            let workspace = props["workspaceId"].as_str().expect("a workspace");
            let review = review_from(&props["review"]);
            perch.set_git_review(workspace, &review);
            cx.update(|cx| {
                cx.set_global(perch_native::mods::WindowMods {
                    host: host.clone(),
                    perch: perch.clone(),
                    editors: editors.clone(),
                    engines: host.engines().clone(),
                    diffs: diffs.clone(),
                });
                diffs.set_data(workspace, review.diff.clone(), review.comments.clone(), cx);
            });
        }
        "folder-browser" => perch.set_asker(fixture_browser(fixture, capture.state)),
        "instructions" => perch.set_asker(fixture_answers(fixture, capture.state)),
        "settings" => perch.set_asker(fixture_agent_catalog(fixture, capture.state)),
        "worktree" => perch.set_asker(fixture_worktree(fixture, capture.state)),
        // The chat's transcript as the tab's terminal hands it over, its terminal attached with
        // this window holding the input, and the rest of its core the fixture's.
        "chat" => {
            let props = fixture
                .props(capture.state)
                .expect("a chat state has props");
            let session = props["sessionId"].as_str().expect("a session");
            let provider = props["providerId"].as_str().expect("a provider");
            let snapshot = &fixture.state(capture.state)["snapshot"];
            perch.set_chat(session, provider, snapshot.clone());
            let lifecycle = if snapshot["running"] == true {
                "working"
            } else {
                "idle"
            };
            perch.set_chat_view(
                session,
                json!({"live": true, "controlling": true, "inputElsewhere": false, "canTakeControl": true,
                    "taking": false, "exited": false, "lifecycle": lifecycle}),
            );
            perch.set_asker(fixture_chat(fixture, capture.state));
            perch.hold_clock(FIXTURE_NOW_MS);
        }
        // The workspace's files as the window's store would give them (`view.files`).
        "files" => {
            let view = &fixture.state(capture.state)["view"];
            let workspace = view["workspace"]
                .as_str()
                .expect("a files state names its workspace");
            perch.set_files(workspace, view["files"].clone());
            perch.set_fetch(std::sync::Arc::new(FixtureMedia));
        }
        // The Navigator's file search as the window's store answers the typed query: the state's
        // `search`, or none yet (the screen's "Searching files…").
        "navigator" => {
            let props = fixture.props(capture.state).unwrap_or_default();
            if let Some(workspace) = props["workspace"]["id"].as_str() {
                perch.set_files(
                    workspace,
                    json!({"trees": {}, "documents": {}, "previews": {}, "search": props["search"], "wrap": false}),
                );
            }
        }
        "storage" => {
            // The window reads the scan from the core's broadcast: the state's `state` is that.
            perch.hold_clock(FIXTURE_NOW_MS);
            let mut data = fixture.data(capture.state);
            data["serverInfo"]["capabilities"] = json!(["storage.v1"]);
            data["storage"] = fixture
                .props(capture.state)
                .map(|p| p["state"].clone())
                .unwrap_or_default();
            perch.set_model(model_from(&data));
        }
        "memory" => {
            perch.set_asker(fixture_answers(fixture, capture.state));
            // The memory page's clock is held at this instant (a file's "5m ago").
            perch.hold_clock(FIXTURE_NOW_MS);
            // The page offers the switch for the project's memory unless the state has no switch
            // (`noToggle`): the core can turn memory off.
            if fixture
                .props(capture.state)
                .is_none_or(|p| p["noToggle"] != true)
            {
                let mut data = fixture.data(capture.state);
                data["serverInfo"]["capabilities"] = json!(["memory.off.v1"]);
                perch.set_model(model_from(&data));
            }
        }
        _ => {}
    }
    let floating = matches!(screen.place, Place::Floating { .. });
    let mut props = fixture.props(capture.state);
    if screen_id == "start" {
        // The app's logo, as the window gives it (the reference draws the same asset).
        let logo = host
            .file("start", "perch-logo.webp")
            .expect("the start mod's logo");
        if let Some(p) = props.as_mut().and_then(Value::as_object_mut) {
            p.insert("logo".into(), json!(logo.to_string_lossy()));
        }
        perch.set_props(screen.id, props.clone().unwrap_or_else(|| json!({})));
    }
    if screen_id == "agent-control" {
        // The fixture keeps the props under `ac`, as the harness built them for the web.
        props = props.map(|p| p["ac"].clone());
        if let Some(props) = &props {
            perch.set_props(screen.id, props.clone());
        }
    } else if screen_id == "session-menu" {
        let menu = props.take().unwrap_or_else(|| json!({}));
        props = Some(session_menu_props(&fixture.data(capture.state), &menu));
    } else if screen_id == "tab-drag" {
        props = props.map(|p| {
            let drag = &p["drag"];
            let tab = drag["tab"]
                .as_str()
                .expect("a drag names the tab it copies");
            let look = ghost_look(cx, fixture, capture.state, tab, &drag["grab"]);
            tab_drag_props(&p, look)
        });
    }
    if floating {
        // As the window gives every floating screen: its size.
        let with =
            screens::with_viewport(props.as_ref().unwrap_or(&json!({})), (window_w, window_h));
        perch.set_props(screen.id, with.clone());
        props = Some(with);
    }
    // A pane header is placed once per pane, keyed by its tab.
    let key = match (screen.id, props.as_ref().and_then(|p| p["id"].as_str())) {
        ("pane-header", Some(id)) => format!("pane-header#{id}"),
        _ => screen.id.to_string(),
    };
    if key != screen.id {
        perch.set_props(&key, props.clone().unwrap_or_else(|| json!({})));
    }
    perch.set_theme(capture.theme.name());
    cx.update(|cx| perch.flush(cx));

    let resolved = theme::resolve(capture.theme.name());
    let tokens: Map<String, Value> = theme::TOKENS
        .iter()
        .zip(resolved.tokens.iter())
        .map(|(name, value)| (name.to_string(), json!(format!("{value}ff"))))
        .collect();
    let window_size = if floating {
        (window_w, window_h)
    } else {
        (width, height)
    };
    // A floating screen over the window's backdrop; an in-flow one in its card, on the card's fill
    // (as the reference's card is).
    let backdrop = {
        let hex = tokens[if floating { "backdrop" } else { "card-bg" }]
            .as_str()
            .unwrap();
        Some(gpui::Rgba::try_from(&hex[..7]).unwrap().into())
    };
    let window = cx
        .open_window(size(px(window_size.0), px(window_size.1)), |window, cx| {
            let view = host.view_keyed(screen.id, &key, window, cx);
            cx.new(|_| Stage { view, backdrop })
        })
        .expect("an offscreen window");
    let handle: gpui::AnyWindowHandle = window.into();
    // The idle pointer sits at the window's corner and would hover what is there; a reference is
    // drawn with no pointer over it.
    cx.update_window(handle, |_, window: &mut Window, cx| {
        window.dispatch_event(
            PlatformInput::MouseMove(MouseMoveEvent {
                position: point(px(-1.), px(-1.)),
                pressed_button: None,
                modifiers: Modifiers::default(),
            }),
            cx,
        );
    })
    .unwrap();
    run_steps(cx, handle, screen_id, &fixture.steps(capture.state));
    // What the screen asks for a while after it settles (the chat's last turn), as the web page
    // waits for it.
    if let Some(wait) = fixture.state(capture.state)["wait"].as_u64() {
        // The screens' timers run on the app's clock, which a headless app moves only when told.
        for _ in 0..wait.div_ceil(20) {
            cx.advance_clock(std::time::Duration::from_millis(20));
            draw(cx, handle);
        }
    }
    cx.update_window(handle, |_, window: &mut Window, cx| {
        window.dispatch_event(
            PlatformInput::MouseMove(MouseMoveEvent {
                position: point(px(-1.), px(-1.)),
                pressed_button: None,
                modifiers: Modifiers::default(),
            }),
            cx,
        );
    })
    .unwrap();
    draw(cx, handle);
    if screen_id == "start" {
        // GPUI reads and decodes a picture on a background thread and draws it a frame later,
        // which `run_until_parked` does not wait for. ponytail: a fixed bound (the logo is one
        // small file); a capture with many pictures would wait on the image cache instead.
        for _ in 0..20 {
            std::thread::sleep(std::time::Duration::from_millis(10));
            draw(cx, handle);
        }
    }
    let (image, scale) = cx
        .update_window(handle, |_, window: &mut Window, _| {
            (
                window.render_to_image().expect("offscreen render"),
                window.scale_factor(),
            )
        })
        .unwrap();
    let records: Vec<ProbeRecord> = probe::records().into_values().collect();
    let all_records = records.clone();
    let stage = window.entity(&*cx).unwrap();
    let error = cx.update(|cx| stage.read(cx).view.read(cx).error(cx));
    assert_eq!(error, None, "the {screen_id} mod draws");

    // The Tab walk comes after the capture: the baseline image and elements never show a ring.
    let tab_order = parity::walks_tab_order(screen_id, capture.theme).then(|| {
        let view = window
            .entity(&*cx)
            .unwrap()
            .read_with(cx, |stage, _| stage.view.clone());
        parity::tab_order(cx, handle, &perch, &view, &key, !floating)
    });
    let sized = text_sized_names(screen.id);
    let mut report = json!({
        "schema": parity::SCHEMA,
        "screen": screen_id,
        "state": capture.state,
        "theme": capture.theme.word(),
        "renderer": "perch-native gpui",
        "mod": screen.id,
        "size": { "width": width, "height": height, "scale": scale },
        "window": { "width": window_w, "height": window_h },
        "tokens": tokens,
        "elements": parity::elements(records, &tokens, &|n| sized.iter().any(|s| s == n)),
        "hiddenCounts": {},
    });
    if let Some(order) = tab_order {
        report["tabOrder"] = json!(order);
    }
    std::fs::create_dir_all(capture.out).expect("the output folder");
    let stem = format!("{screen_id}.{}.{}", capture.state, capture.theme.word());
    let png = capture.out.join(format!("{stem}.png"));
    let json_path = capture.out.join(format!("{stem}.json"));
    image.save(&png).expect("the PNG is written");
    std::fs::write(
        &json_path,
        serde_json::to_string_pretty(&report).unwrap() + "\n",
    )
    .expect("the JSON is written");
    cx.update_window(handle, |_, window, _| window.remove_window())
        .unwrap();
    cx.run_until_parked();
    if screen_id == "review" {
        cx.update(|cx| cx.remove_global::<perch_native::mods::WindowMods>());
    }
    Shot {
        png,
        json: json_path,
        report,
        records: all_records,
    }
}

/// A fixture's `WorkspaceGitReviewState` as the window's Git store keeps it.
fn review_from(value: &Value) -> perch_native::git::store::WorkspaceReview {
    use perch_native::git::store::LoadState;
    let state = |v: &Value| match v.as_str() {
        Some("loading") => LoadState::Loading,
        Some("ready") => LoadState::Ready,
        Some("error") => LoadState::Error,
        _ => LoadState::Idle,
    };
    perch_native::git::store::WorkspaceReview {
        status: Some(value["status"].clone()).filter(|v| !v.is_null()),
        status_state: state(&value["statusState"]),
        diff: serde_json::from_value(value["diff"].clone())
            .ok()
            .map(Arc::new),
        diff_state: state(&value["diffState"]),
        comments: std::rc::Rc::new(
            serde_json::from_value(value["comments"].clone()).expect("the fixture's comments"),
        ),
        refs: value["refs"].as_array().cloned().unwrap_or_default(),
        action_state: state(&value["actionState"]),
        revision: 1,
        diff_revision: 1,
        comments_revision: 1,
        ..Default::default()
    }
}

/// The media states' bytes: `e2e/native-parity/fixtures/media/<name>`, as the reference build serves them.
struct FixtureMedia;

impl perch_native::files::media::Fetch for FixtureMedia {
    fn fetch(&self, _: &str, path: &str, max: u64) -> anyhow::Result<Vec<u8>> {
        let name = Path::new(path)
            .file_name()
            .ok_or_else(|| anyhow::anyhow!("no name"))?;
        let file = Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../e2e/native-parity/fixtures/media")
            .join(name);
        let bytes = std::fs::read(file)?;
        anyhow::ensure!(bytes.len() as u64 <= max, "too large");
        Ok(bytes)
    }
}
