//! Design mode's picker on one page, the window's half (docs/CONTEXT-BRIDGE.md, "Browser notes"). While the person
//! picks, the window takes the mouse and the picking keys over the page (`keys.rs`), so the page receives none of them
//! and can neither see nor block the picker. The window asks the core's page script, in its isolated world, for the
//! element at the pointer (`point`), the next control (`focusable`) and a picked element's details (`details`); it draws
//! the highlight itself ([`PageView::highlight`]) and takes the element's picture with WebKit's own snapshot. Every
//! request is named `design\n…` and answered here, never to the core.
//!
//! A pick ends picking: the window saves the note ([`Picked`]) and the tray opens it for the person's comment.

use super::{Browsers, Frame};
use perch_core::browser_notes::picker_script;
use serde_json::{json, Value};

/// What every picker request's name starts with.
pub const REQUEST: &str = "design\n";

/// One page's Design mode.
#[derive(Default)]
pub(super) struct Design {
    picking: bool,
    /// The element the highlight is on: its ref and box (the page's CSS pixels).
    hover: Option<(String, [f64; 4])>,
    /// A `point` request is out; the latest point the pointer reached meanwhile.
    asking: bool,
    waiting: Option<(f64, f64)>,
    /// A picked element's details, waiting for its picture.
    pending: Option<Value>,
    /// The pick in progress: its `details` or `picture` request, the only answer that counts. One pick at a time.
    awaiting: Option<u64>,
    /// Design mode was turned off while the last pick's picture was being taken: it ends once that picture comes.
    ending: bool,
    /// The latest request's number (from [`Browsers::requests`]), so an answer to an older one is known.
    count: u64,
    /// The document the hovered or pressed element came from: details and the picture ask in it, so a ref of an earlier
    /// document answers `navigated` rather than another document's element.
    doc: Value,
}

/// A pointer event over a picking page, in window points.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Pointer {
    Move(f64, f64),
    Press(f64, f64),
}

/// A finished pick, for the window to save: the element's details as the page script gave them (the core checks
/// them) and its picture as base64 PNG, which is left out where it would show a secret field or another site's frame.
#[derive(Debug, PartialEq)]
pub struct Picked {
    pub element: Value,
    pub picture: Option<String>,
}

impl Browsers {
    /// Design mode for `key` on or off. On, it starts picking, and the page gets the keyboard so the picking keys reach
    /// the window first. Whether it is on now.
    pub fn design_toggle(&mut self, key: &str) -> bool {
        if self.designing(key) {
            self.design_off(key);
            return false;
        }
        if !self.pages.get(key).is_some_and(|page| page.started()) {
            return false;
        }
        self.designs.entry(key.to_string()).or_default().ending = false;
        self.design_pick(key, true);
        true
    }

    /// Leaves Design mode on `key`: the highlight goes. A pick whose picture is being taken is finished first.
    pub fn design_off(&mut self, key: &str) {
        let Some(design) = self.designs.get_mut(key) else {
            return;
        };
        if design.pending.is_some() {
            design.ending = true;
            design.picking = false;
            design.hover = None;
            design.waiting = None;
        } else {
            self.designs.remove(key);
        }
        self.highlight(key, None);
    }

    pub fn designing(&self, key: &str) -> bool {
        self.designs.get(key).is_some_and(|design| !design.ending)
    }

    pub fn design_picking(&self, key: &str) -> bool {
        self.designs.get(key).is_some_and(|design| design.picking)
    }

    /// Start (or stop) picking on a page in Design mode.
    pub fn design_pick(&mut self, key: &str, on: bool) {
        let Some(design) = self.designs.get_mut(key) else {
            return;
        };
        design.picking = on;
        design.hover = None;
        design.waiting = None;
        if !on && design.pending.is_none() {
            // A pick whose details had not come yet is dropped, not saved; one whose picture is being taken is kept.
            design.awaiting = None;
        }
        self.highlight(key, None);
        if on {
            self.focus(key);
        }
    }

    /// The pages picking now and where they are drawn, for the key monitor. A page hidden (another tab shown in its
    /// place) keeps picking but takes no keys: they are the shown page's.
    pub fn picking_frames(&self) -> Vec<(String, Frame)> {
        self.designs
            .iter()
            .filter(|(_, design)| design.picking)
            .filter_map(|(key, _)| {
                let page = self.pages.get(key).filter(|page| page.visible)?;
                Some((key.clone(), page.frame?))
            })
            .collect()
    }

    /// The pointer moved or pressed over a picking page: ask what is under it (one request at a time; the latest
    /// point waits), or pick it.
    pub fn design_pointer(&mut self, key: &str, pointer: Pointer) {
        let (Some(page), Some(design)) = (self.pages.get_mut(key), self.designs.get_mut(key))
        else {
            return;
        };
        let (Some(frame), Some(view)) = (page.frame, page.view.as_mut()) else {
            return;
        };
        if !design.picking {
            return;
        }
        let zoom = page.zoom.unwrap_or(1.0);
        let at = |x: f64, y: f64| {
            (
                (x - f64::from(frame.x)) / zoom,
                (y - f64::from(frame.y)) / zoom,
            )
        };
        match pointer {
            Pointer::Move(x, y) if design.asking => design.waiting = Some(at(x, y)),
            Pointer::Move(x, y) => {
                let (x, y) = at(x, y);
                design.asking = true;
                self.requests += 1;
                design.count = self.requests;
                let request = format!("{REQUEST}point\n{}", design.count);
                view.evaluate(
                    &request,
                    &picker_script(&json!({ "verb": "point", "x": x, "y": y })),
                );
            }
            Pointer::Press(x, y) => {
                let (x, y) = at(x, y);
                self.requests += 1;
                design.count = self.requests;
                let request = format!("{REQUEST}press\n{}", design.count);
                view.evaluate(
                    &request,
                    &picker_script(&json!({ "verb": "point", "x": x, "y": y })),
                );
            }
        }
    }

    /// A picking key on `key` (`escape`, `tab`, `shift-tab`, `enter`): whether it was one.
    pub fn design_key(&mut self, key: &str, name: &str) -> bool {
        if !self.design_picking(key) {
            return false;
        }
        match name {
            "escape" => self.design_pick(key, false),
            "tab" | "shift-tab" => {
                let (Some(page), Some(design)) =
                    (self.pages.get_mut(key), self.designs.get_mut(key))
                else {
                    return false;
                };
                let Some(view) = page.view.as_mut() else {
                    return true;
                };
                self.requests += 1;
                design.count = self.requests;
                let request = format!("{REQUEST}walk\n{}", design.count);
                let from = design.hover.as_ref().map(|(element, _)| element.clone());
                let call =
                    json!({ "verb": "focusable", "element": from, "back": name == "shift-tab" });
                view.evaluate(&request, &picker_script(&call));
            }
            "enter" => {
                let hover = self
                    .designs
                    .get(key)
                    .and_then(|design| design.hover.clone());
                if let Some((element, _)) = hover {
                    self.ask_details(key, &element);
                }
            }
            _ => return false,
        }
        true
    }

    fn ask_details(&mut self, key: &str, element: &str) {
        let (Some(page), Some(design)) = (self.pages.get_mut(key), self.designs.get_mut(key))
        else {
            return;
        };
        if design.awaiting.is_some() {
            return;
        }
        if let Some(view) = page.view.as_mut() {
            self.requests += 1;
            design.count = self.requests;
            design.awaiting = Some(design.count);
            let request = format!("{REQUEST}details\n{}", design.count);
            view.evaluate(
                &request,
                &picker_script(
                    &json!({ "verb": "details", "element": element, "doc": design.doc }),
                ),
            );
        }
    }

    /// The highlight on `key`'s view: an element box of the page's CSS pixels, drawn in the view's points.
    fn highlight(&mut self, key: &str, bounds: Option<[f64; 4]>) {
        let Some(page) = self.pages.get_mut(key) else {
            return;
        };
        let zoom = page.zoom.unwrap_or(1.0);
        if let Some(view) = page.view.as_mut() {
            view.highlight(bounds.map(|[x, y, width, height]| Frame {
                x: (x * zoom) as f32,
                y: (y * zoom) as f32,
                width: (width * zoom) as f32,
                height: (height * zoom) as f32,
            }));
        }
    }

    /// A picker request's answer (its name starts with [`REQUEST`]); a finished pick once its picture came.
    pub fn design_answer(
        &mut self,
        key: &str,
        request: &str,
        result: Result<Value, String>,
    ) -> Option<Picked> {
        let mut parts = request.strip_prefix(REQUEST)?.split('\n');
        let (kind, count) = (parts.next()?, parts.next()?.parse::<u64>().ok()?);
        let design = self.designs.get_mut(key)?;
        if kind == "picture" {
            // WebKit's picture: `{png, url, foreign, secrets}`, or a refusal (the element left the view).
            if design.awaiting != Some(count) {
                return None;
            }
            design.awaiting = None;
            let ending = design.ending;
            let element = design.pending.take()?;
            let picture = result
                .ok()
                .filter(|shot| shot["foreign"] == json!(0) && shot["secrets"] == json!(0))
                .and_then(|shot| shot["png"].as_str().map(str::to_string));
            if ending {
                self.designs.remove(key);
            }
            return Some(Picked { element, picture });
        }
        let answer = result.ok().filter(|answer| answer["ok"] == json!(true));
        let doc = answer
            .as_ref()
            .map_or(Value::Null, |answer| answer["doc"].clone());
        let element = answer
            .as_ref()
            .map(|answer| answer["element"].clone())
            .filter(Value::is_object);
        let hovered = |element: &Value| {
            let bounds = &element["box"];
            let side = |at: usize| bounds[at].as_f64().unwrap_or(0.);
            Some((
                element["ref"].as_str()?.to_string(),
                [side(0), side(1), side(2), side(3)],
            ))
        };
        match kind {
            "point" | "walk" => {
                if kind == "point" {
                    design.asking = false;
                }
                // An older walk's answer, or one after picking stopped, changes nothing.
                if !design.picking || (kind == "walk" && count != design.count) {
                    return None;
                }
                design.hover = element.as_ref().and_then(hovered);
                design.doc = doc;
                let (bounds, waiting) = (
                    design.hover.as_ref().map(|(_, b)| *b),
                    design.waiting.take(),
                );
                self.highlight(key, bounds);
                if let Some((x, y)) = waiting {
                    // The page's own coordinates already: ask again where the pointer is now.
                    let (page, design) = (self.pages.get_mut(key)?, self.designs.get_mut(key)?);
                    let view = page.view.as_mut()?;
                    design.asking = true;
                    self.requests += 1;
                    design.count = self.requests;
                    let request = format!("{REQUEST}point\n{}", design.count);
                    view.evaluate(
                        &request,
                        &picker_script(&json!({ "verb": "point", "x": x, "y": y })),
                    );
                }
                None
            }
            "press" => {
                let element = element.filter(|_| design.picking)?;
                let picked = element["ref"].as_str()?.to_string();
                design.doc = doc;
                self.ask_details(key, &picked);
                None
            }
            "details" => {
                if design.awaiting != Some(count) {
                    return None;
                }
                design.awaiting = None;
                // The address and title the details came with: the page's own, even just after a redirect.
                let mut element = element?;
                for name in ["url", "title"] {
                    if let Some(value) = answer.as_ref().filter(|a| a[name].is_string()) {
                        element[name] = value[name].clone();
                    }
                }
                self.design_pick(key, false);
                let page = self.pages.get_mut(key)?;
                let (visible, zoom) = (page.visible, page.zoom.unwrap_or(1.0));
                let view = page.view.as_mut()?;
                // A secret field is never pictured; nor is a page out of sight.
                if element["secret"] != json!(false) || !visible {
                    return Some(Picked {
                        element,
                        picture: None,
                    });
                }
                let design = self.designs.get_mut(key)?;
                self.requests += 1;
                design.count = self.requests;
                design.awaiting = Some(design.count);
                let request = format!("{REQUEST}picture\n{}", design.count);
                let script = picker_script(
                    &json!({ "verb": "box", "element": element["ref"], "doc": design.doc }),
                );
                view.picture(&request, &script, zoom);
                design.pending = Some(element);
                None
            }
            _ => None,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::super::fake::{browsers, Calls};
    use super::*;
    use std::cell::RefCell;
    use std::rc::Rc;

    const F: Frame = Frame {
        x: 10.,
        y: 20.,
        width: 300.,
        height: 200.,
    };

    /// Page `a` drawn at [`F`] with the window's `zoom`, picking, its log cleared.
    fn picking(zoom: f64) -> (Browsers, Rc<RefCell<Calls>>) {
        let (mut b, calls) = browsers();
        b.ensure("a", "https://a.test/");
        b.begin_frame();
        b.painted("a", F);
        b.end_frame(false, zoom);
        assert!(b.design_toggle("a"));
        // The keyboard follows at the next frame, as any page's.
        b.begin_frame();
        b.painted("a", F);
        b.end_frame(false, zoom);
        assert!(
            calls.borrow().log.contains(&"a focus".to_string()),
            "the picking keys reach the window"
        );
        calls.borrow_mut().log.clear();
        (b, calls)
    }

    fn take(calls: &Rc<RefCell<Calls>>) -> Vec<String> {
        std::mem::take(&mut calls.borrow_mut().log)
    }

    fn found(element: &str, bounds: [f64; 4]) -> Result<Value, String> {
        Ok(json!({ "ok": true, "element": { "ref": element, "box": bounds } }))
    }

    /// Press on page "a" and answer what is under the pointer: the details request that follows, if one does.
    fn press(b: &mut Browsers, calls: &Rc<RefCell<Calls>>, at: (f64, f64)) -> Option<String> {
        b.design_pointer("a", Pointer::Press(at.0, at.1));
        let asked = take(calls).pop()?;
        b.design_answer(
            "a",
            asked.strip_prefix("a evaluate ")?,
            found("e1", [1., 2., 3., 4.]),
        );
        Some(take(calls).pop()?.strip_prefix("a evaluate ")?.to_string())
    }

    /// The picture request just made.
    fn shot(calls: &Rc<RefCell<Calls>>) -> String {
        take(calls)
            .iter()
            .find_map(|l| {
                Some(
                    l.strip_prefix("a picture ")?
                        .split(" zoom")
                        .next()?
                        .to_string(),
                )
            })
            .expect("a picture was asked for")
    }

    fn details(secret: bool) -> Value {
        json!({ "ref": "e1", "tag": "button", "name": "Save", "box": [1, 2, 3, 4], "secret": secret })
    }

    #[test]
    fn a_pick_keeps_the_address_its_details_came_with() {
        let (mut b, calls) = picking(1.0);
        let asked = press(&mut b, &calls, (20., 30.)).unwrap();
        let answer = json!({ "ok": true, "doc": "d2", "url": "https://b.test/after", "title": "After", "element": details(true) });
        let picked = b
            .design_answer("a", &asked, Ok(answer))
            .expect("a secret field is picked without a picture");
        assert_eq!(picked.element["url"], "https://b.test/after");
        assert_eq!(picked.element["title"], "After");
    }

    #[test]
    fn an_old_answer_never_counts_and_a_hidden_page_takes_no_keys() {
        let (mut b, calls) = picking(1.0);
        let asked = press(&mut b, &calls, (20., 30.)).unwrap();
        // Design mode off and on again before the details came: the old answer is not the new pick's.
        b.design_off("a");
        assert!(b.design_toggle("a"));
        take(&calls);
        let fresh = press(&mut b, &calls, (20., 30.)).unwrap();
        assert_ne!(asked, fresh);
        b.design_answer(
            "a",
            &asked,
            Ok(json!({ "ok": true, "element": details(false) })),
        );
        assert!(
            take(&calls).iter().all(|l| !l.contains("picture")),
            "the old answer is ignored"
        );
        b.design_answer(
            "a",
            &fresh,
            Ok(json!({ "ok": true, "element": details(false) })),
        );
        shot(&calls);
        // Another tab shown in the page's place: it keeps picking but the keys are the shown page's.
        b.design_pick("a", true);
        assert_eq!(b.picking_frames().len(), 1);
        b.begin_frame();
        b.end_frame(false, 1.0);
        assert!(b.design_picking("a") && b.picking_frames().is_empty());
    }

    #[test]
    fn one_point_at_a_time_and_the_latest_point_follows() {
        let (mut b, calls) = picking(1.0);
        assert_eq!(b.picking_frames(), [("a".to_string(), F)]);
        b.design_pointer("a", Pointer::Move(20., 30.));
        b.design_pointer("a", Pointer::Move(40., 50.));
        b.design_pointer("a", Pointer::Move(60., 70.));
        assert_eq!(
            take(&calls),
            ["a evaluate design\npoint\n1"],
            "one request out at a time"
        );
        assert_eq!(
            b.design_answer("a", "design\npoint\n1", found("e1", [1., 2., 3., 4.])),
            None
        );
        assert_eq!(
            take(&calls),
            ["a highlight 1,2,3,4", "a evaluate design\npoint\n2"],
            "the highlight follows, then the latest point is asked"
        );
        b.design_answer(
            "a",
            "design\npoint\n2",
            Ok(json!({ "ok": true, "element": null })),
        );
        assert_eq!(
            take(&calls),
            ["a highlight none"],
            "nothing under the pointer"
        );
    }

    #[test]
    fn the_highlight_is_drawn_at_the_page_zoom() {
        let (mut b, calls) = picking(2.0);
        b.design_pointer("a", Pointer::Move(30., 40.));
        take(&calls);
        b.design_answer("a", "design\npoint\n1", found("e1", [1., 2., 3., 4.]));
        assert_eq!(take(&calls), ["a highlight 2,4,6,8"]);
    }

    #[test]
    fn a_press_picks_with_details_and_picture_then_picking_ends() {
        let (mut b, calls) = picking(1.0);
        b.design_pointer("a", Pointer::Press(20., 30.));
        assert_eq!(take(&calls), ["a evaluate design\npress\n1"]);
        assert_eq!(
            b.design_answer("a", "design\npress\n1", found("e1", [1., 2., 3., 4.])),
            None
        );
        assert_eq!(take(&calls), ["a evaluate design\ndetails\n2"]);
        assert_eq!(
            b.design_answer(
                "a",
                "design\ndetails\n2",
                Ok(json!({ "ok": true, "element": details(false) }))
            ),
            None
        );
        assert_eq!(
            take(&calls),
            ["a highlight none", "a picture design\npicture\n3 zoom 1"]
        );
        assert!(
            b.designing("a") && !b.design_picking("a"),
            "a pick ends picking, not Design mode"
        );
        assert!(
            b.picking_frames().is_empty(),
            "the mouse is the page's again"
        );
        let shot =
            Ok(json!({ "png": "iVBOR", "url": "https://a.test/", "foreign": 0, "secrets": 0 }));
        assert_eq!(
            b.design_answer("a", "design\npicture\n3", shot),
            Some(Picked {
                element: details(false),
                picture: Some("iVBOR".into())
            })
        );
        b.design_pointer("a", Pointer::Move(20., 30.));
        assert!(take(&calls).is_empty(), "no more asking once picking ended");
    }

    #[test]
    fn nothing_is_pictured_of_a_secret_field_another_site_or_a_refusal() {
        let (mut b, calls) = picking(1.0);
        let secret = Ok(json!({ "ok": true, "element": details(true) }));
        let asked = press(&mut b, &calls, (20., 30.)).unwrap();
        assert_eq!(
            b.design_answer("a", &asked, secret),
            Some(Picked {
                element: details(true),
                picture: None
            })
        );
        assert!(
            !take(&calls).iter().any(|l| l.contains("picture")),
            "{:?}",
            calls.borrow().log
        );
        for answer in [
            Ok(json!({ "png": "iVBOR", "foreign": 1, "secrets": 0 })),
            Ok(json!({ "png": "iVBOR", "foreign": 0, "secrets": 2 })),
            Err("not_in_view".to_string()),
        ] {
            b.design_pick("a", true);
            take(&calls);
            let asked = press(&mut b, &calls, (20., 30.)).unwrap();
            b.design_answer(
                "a",
                &asked,
                Ok(json!({ "ok": true, "element": details(false) })),
            );
            let picked = b.design_answer("a", &shot(&calls), answer).unwrap();
            assert_eq!(picked.picture, None);
        }
    }

    #[test]
    fn one_pick_at_a_time_and_only_its_own_answers_count() {
        let (mut b, calls) = picking(1.0);
        let first = press(&mut b, &calls, (20., 30.)).unwrap();
        assert_eq!(
            press(&mut b, &calls, (40., 50.)),
            None,
            "a second press before the first pick's details asks nothing"
        );
        let ok = |secret| Ok(json!({ "ok": true, "element": details(secret) }));
        assert_eq!(b.design_answer("a", "design\ndetails\n99", ok(false)), None);
        assert!(
            take(&calls).is_empty(),
            "an answer to no request of this pick changes nothing"
        );
        assert_eq!(b.design_answer("a", &first, ok(false)), None);
        let picture = shot(&calls);
        let png = || Ok(json!({ "png": "iVBOR", "foreign": 0, "secrets": 0 }));
        assert_eq!(
            b.design_answer("a", "design\npicture\n1", png()),
            None,
            "a stale picture"
        );
        let picked = b.design_answer("a", &picture, png()).unwrap();
        assert_eq!(picked.element, details(false));
        assert_eq!(
            b.design_answer("a", &picture, png()),
            None,
            "an answer counts once"
        );
        // A picture being taken is kept when picking starts again and stops (Esc)…
        let pick = |b: &mut Browsers| {
            b.design_pick("a", true);
            take(&calls);
            let asked = press(b, &calls, (20., 30.)).unwrap();
            b.design_answer("a", &asked, ok(false));
            shot(&calls)
        };
        let picture = pick(&mut b);
        b.design_pick("a", true);
        assert!(b.design_key("a", "escape"));
        assert!(
            b.design_answer("a", &picture, png()).is_some(),
            "Esc keeps it"
        );
        // …and when Design mode goes off, which then ends with it.
        let picture = pick(&mut b);
        b.design_off("a");
        assert!(
            !b.designing("a"),
            "the toolbar shows Design mode off at once"
        );
        assert!(
            b.design_answer("a", &picture, png()).is_some(),
            "the pick is still saved"
        );
        assert!(b.design_toggle("a"), "and Design mode starts afresh");
        take(&calls);
        // Esc before the details came: the press is no note.
        b.design_pick("a", true);
        take(&calls);
        let asked = press(&mut b, &calls, (20., 30.)).unwrap();
        assert!(b.design_key("a", "escape"));
        assert_eq!(b.design_answer("a", &asked, ok(false)), None);
    }

    #[test]
    fn keys_walk_pick_and_stop() {
        let (mut b, calls) = picking(1.0);
        assert!(b.design_key("a", "tab"));
        assert!(b.design_key("a", "shift-tab"));
        assert_eq!(
            take(&calls),
            ["a evaluate design\nwalk\n1", "a evaluate design\nwalk\n2"]
        );
        b.design_answer("a", "design\nwalk\n1", found("old", [9., 9., 9., 9.]));
        assert!(
            take(&calls).is_empty(),
            "an older walk's answer changes nothing"
        );
        b.design_answer("a", "design\nwalk\n2", found("e2", [1., 2., 3., 4.]));
        assert_eq!(take(&calls), ["a highlight 1,2,3,4"]);
        assert!(b.design_key("a", "enter"));
        assert_eq!(
            take(&calls),
            ["a evaluate design\ndetails\n3"],
            "Enter picks the highlighted element"
        );
        assert!(b.design_key("a", "escape"));
        assert!(!b.design_picking("a"));
        assert_eq!(take(&calls), ["a highlight none"]);
        assert!(
            !b.design_key("a", "escape"),
            "not picking: the key is the page's"
        );
        assert!(!b.design_toggle("a"), "the toggle turns it off");
        assert!(!b.designing("a"));
    }

    #[test]
    fn a_blank_page_has_no_design_mode_and_closing_ends_it() {
        let (mut b, _) = browsers();
        b.ensure("blank", "");
        assert!(!b.design_toggle("blank"));
        let (mut b, _) = picking(1.0);
        b.close("a");
        assert!(!b.designing("a") && b.picking_frames().is_empty());
    }
}
