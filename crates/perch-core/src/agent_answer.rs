//! One shape for what Perch answers an agent that uses a page or an app (DECISIONS 2026-12-02): `perch browser` now, and
//! computer use with the same fields, flags and words, so an agent learns them once. Pure, and with no word of pages or
//! apps in it; `untrusted.rs` beside it is the envelope around what a page or app said.
//!
//! - A failure ([`failure`]) says whether anything was delivered that could change the page or app ([`Sent`]), whether a
//!   retry is safe, and one command that is always safe to run next, a read.
//! - An action may wait for its result in the same call (`--expect <text>`, `--expect-gone <ref>`, `--timeout <ms>`); the
//!   answer is one of [`Expected`].
//! - A read is small and marked ([`first_read`], [`Cut`]): about [`FIRST_READ`] characters, `complete: false`, what was left
//!   out by kind, and the next command. It is never refused for its size and never cut without saying so.

use serde_json::{json, Value};
use std::collections::{BTreeMap, HashMap, HashSet};
use std::time::Duration;

/// Most characters of a read that asked for no more: agents' tools cut a command's output at about 30,000.
pub const FIRST_READ: usize = 20_000;
/// How long `--expect…` and `wait` look for their result, and the most they may be told to.
pub const WAIT_DEFAULT: Duration = Duration::from_secs(10);
pub const WAIT_MAX: Duration = Duration::from_secs(120);

/// Whether anything that could change the page or app was delivered before a failure.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Sent {
    /// Nothing was; always so for a read.
    #[default]
    No,
    /// It was, and something after it failed.
    Yes,
    /// No answer came back.
    Unknown,
}

impl Sent {
    pub fn word(self) -> &'static str {
        match self {
            Sent::No => "no",
            Sent::Yes => "yes",
            Sent::Unknown => "unknown",
        }
    }

    /// `safe`: the same command again can do nothing twice. `look_first`: it may have happened.
    pub fn retry(self) -> &'static str {
        match self {
            Sent::No => "safe",
            Sent::Yes | Sent::Unknown => "look_first",
        }
    }
}

/// A failure as an agent gets it. `next`: one read-only command made only of what Perch checked. `shows`: what the page
/// or app said about it, already inside its envelope.
pub fn failure(code: &str, message: &str, sent: Sent, next: &str, shows: Option<&str>) -> Value {
    let mut out = json!({ "error": message, "code": code });
    add_failed(&mut out, sent, next);
    if let Some(shows) = shows {
        out["shows"] = json!(shows);
    }
    out
}

/// The fields of a failure in an answer that is also something else (an action done whose result did not come).
pub fn add_failed(out: &mut Value, sent: Sent, next: &str) {
    out["sent"] = json!(sent.word());
    out["retry"] = json!(sent.retry());
    out["next"] = json!(next);
}

/// What came of the result an action was told to wait for.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Expected {
    Met,
    /// It held before the action too, so it proves nothing.
    AlreadyTrue,
    /// The action was done and its result did not come in time.
    NotMet,
}

impl Expected {
    pub fn word(self) -> &'static str {
        match self {
            Expected::Met => "met",
            Expected::AlreadyTrue => "already_true",
            Expected::NotMet => "not_met",
        }
    }

    /// The fields it adds to an action's answer.
    pub fn add_to(self, out: &mut Value, next: &str) {
        out["expect"] = json!(self.word());
        if self == Expected::NotMet {
            add_failed(out, Sent::Yes, next);
        }
    }

    /// The same in Perch's own lines.
    pub fn lines(self, next: &str) -> String {
        match self {
            Expected::Met => "expect: met\n".into(),
            Expected::AlreadyTrue => {
                "expect: already_true (it held before the action, so it proves nothing)\n".into()
            }
            Expected::NotMet => format!(
                "expect: not_met (the action was done)\nsent: {}\nretry: {}\nnext: {next}\n",
                Sent::Yes.word(),
                Sent::Yes.retry()
            ),
        }
    }
}

/// What a read left out, by kind (`controls`, `headings`, `text`, `other`; `lines` of a list of changes, `characters` of plain
/// text), and the command that shows more.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Cut {
    pub left: BTreeMap<&'static str, usize>,
    /// There is more than Perch reads at once, so the counts are the least there is.
    pub unread: bool,
    pub next: String,
}

impl Cut {
    pub fn add_to(&self, out: &mut Value) {
        out["complete"] = json!(false);
        out["leftOut"] = json!(self.left);
        if self.unread {
            out["unread"] = json!(true);
        }
        out["next"] = json!(self.next);
    }

    pub fn lines(&self) -> String {
        let mut left: Vec<String> = self
            .left
            .iter()
            .map(|(kind, count)| format!("{count} {kind}"))
            .collect();
        if self.unread {
            left.push("more than Perch reads at once".into());
        }
        format!(
            "complete: false\nleft out: {}\nnext: {}\n",
            left.join(", "),
            self.next
        )
    }
}

/// What an element is to someone who uses it.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Kind {
    Control,
    Heading,
    Text,
    Other,
}

impl Kind {
    fn plural(self) -> &'static str {
        match self {
            Kind::Control => "controls",
            Kind::Heading => "headings",
            Kind::Text => "text",
            Kind::Other => "other",
        }
    }
}

/// One element of a page's or window's tree, in its order.
#[derive(Clone, Copy, Debug)]
pub struct Item<'a> {
    pub kind: Kind,
    pub role: &'a str,
    pub name: &'a str,
    pub value: &'a str,
    pub depth: u32,
    pub focused: bool,
    /// An open dialog or sheet: what is in it is what the person can use now.
    pub dialog: bool,
    /// A row, a list item or the like: its text names the controls in it.
    pub row: bool,
    /// Characters it takes in the answer.
    pub size: usize,
}

/// What a read shows: elements by index, in the order to show them, each with what tells it from others like it.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Shown {
    pub items: Vec<(usize, Option<String>)>,
    pub left: BTreeMap<&'static str, usize>,
    /// The largest part of the tree that holds the first thing left out and fits a read of its own.
    pub within: Option<usize>,
}

/// `text` in double quotes on one line, with what would end the line or the quote escaped.
pub fn quote(text: &str) -> String {
    let mut out = String::from("\"");
    for c in text.chars() {
        match c {
            '"' => out += "\\\"",
            '\\' => out += "\\\\",
            '\n' => out += "\\n",
            c if c.is_control() => out.push(' '),
            c => out.push(c),
        }
    }
    out.push('"');
    out
}

struct Tree<'a> {
    items: &'a [Item<'a>],
    parent: Vec<Option<usize>>,
    /// One past the last element inside each.
    end: Vec<usize>,
}

impl<'a> Tree<'a> {
    fn new(items: &'a [Item<'a>]) -> Self {
        let mut parent = vec![None; items.len()];
        let mut end = vec![items.len(); items.len()];
        let mut open: Vec<usize> = Vec::new();
        for (i, item) in items.iter().enumerate() {
            while let Some(last) = open.last().copied() {
                if items[last].depth < item.depth {
                    break;
                }
                end[last] = i;
                open.pop();
            }
            parent[i] = open.last().copied();
            open.push(i);
        }
        Tree { items, parent, end }
    }

    fn ancestors(&self, i: usize) -> impl Iterator<Item = usize> + '_ {
        std::iter::successors(self.parent[i], |at| self.parent[*at])
    }

    /// Controls that share their role and name with another one, where a name alone does not say which is which.
    fn alike(&self) -> HashSet<usize> {
        let mut by: HashMap<(&str, &str), Vec<usize>> = HashMap::new();
        for (i, item) in self.items.iter().enumerate() {
            if item.kind == Kind::Control {
                by.entry((item.role, item.name)).or_default().push(i);
            }
        }
        by.into_values()
            .filter(|same| same.len() > 1)
            .flatten()
            .collect()
    }

    /// What tells control `i` from others like it: the text of its row, else the text just before it, back to the last
    /// control like it.
    fn hint(&self, i: usize, alike: &HashSet<usize>) -> Option<String> {
        const MOST: usize = 80;
        let me = &self.items[i];
        let says = |j: usize| {
            let item = &self.items[j];
            (j != i
                && !item.name.is_empty()
                && item.name != me.name
                && !(item.kind == Kind::Control && alike.contains(&j)))
            .then_some(item.name)
        };
        let row = self
            .ancestors(i)
            .find(|at| self.items[*at].row)
            .map(|row| {
                let above: HashSet<usize> = self.ancestors(i).take_while(|at| *at != row).collect();
                let text: Vec<&str> = (row..self.end[row])
                    .filter(|j| !above.contains(j))
                    .filter_map(says)
                    .take(6)
                    .collect();
                ("in", text)
            })
            .filter(|(_, text)| !text.is_empty());
        let (word, text) = row.unwrap_or_else(|| {
            let mut text: Vec<&str> = (i.saturating_sub(200)..i)
                .rev()
                .take_while(|j| {
                    let item = &self.items[*j];
                    !(item.kind == Kind::Control && item.role == me.role && item.name == me.name)
                })
                .filter(|j| matches!(self.items[*j].kind, Kind::Text | Kind::Heading))
                .filter_map(says)
                .take(3)
                .collect();
            text.reverse();
            ("after", text)
        });
        let text = text.join(" ");
        if text.is_empty() {
            return None;
        }
        let text = if text.chars().count() > MOST {
            text.chars().take(MOST - 1).collect::<String>() + "…"
        } else {
            text
        };
        Some(format!("({word}: {})", quote(&text)))
    }

    /// `picks` in their order until `max` characters are used, and what that leaves out of `wanted` (`controls`: the
    /// controls alone are read, here and in the part named next).
    fn fill(
        &self,
        picks: impl IntoIterator<Item = usize>,
        wanted: &[usize],
        hints: bool,
        controls: bool,
        max: usize,
    ) -> Shown {
        // Most a hint adds to its line.
        const HINT: usize = 95;
        let alike = if hints { self.alike() } else { HashSet::new() };
        let mut shown = Shown::default();
        let mut taken = HashSet::new();
        let mut used = 0;
        for i in picks {
            if taken.contains(&i) {
                continue;
            }
            let hint = alike.contains(&i).then(|| self.hint(i, &alike)).flatten();
            let size =
                self.items[i].size + 1 + hint.as_ref().map_or(0, |hint| hint.chars().count() + 1);
            if used + size > max && !shown.items.is_empty() {
                break;
            }
            used += size;
            taken.insert(i);
            shown.items.push((i, hint));
        }
        let left: Vec<usize> = wanted
            .iter()
            .copied()
            .filter(|i| !taken.contains(i))
            .collect();
        for i in &left {
            *shown.left.entry(self.items[*i].kind.plural()).or_default() += 1;
        }
        let size = |at: usize| -> usize {
            (at..self.end[at])
                .map(|j| match self.items[j].kind {
                    Kind::Control if controls && alike.contains(&j) => self.items[j].size + HINT,
                    Kind::Control => self.items[j].size + 1,
                    _ if controls => 0,
                    _ => self.items[j].size + 1,
                })
                .sum()
        };
        // A part that holds all of this read would be cut the same way.
        let all = |at: usize| {
            wanted.first().is_some_and(|first| *first >= at)
                && wanted.last().is_some_and(|last| *last < self.end[at])
        };
        let first = left
            .iter()
            .find(|i| self.items[**i].kind == Kind::Control)
            .or(left.first());
        shown.within = first.and_then(|first| {
            std::iter::once(*first)
                .chain(self.ancestors(*first))
                .take_while(|at| size(*at) <= max && !all(*at))
                .last()
                .filter(|at| self.end[*at] - at > 1)
        });
        shown
    }
}

/// A read of a tree in at most `max` characters. All of it in its order while it fits (`controls`: the controls alone);
/// past that the focused control, an open dialog, the controls and headings, then the rest while there is room.
pub fn first_read(items: &[Item], controls: bool, max: usize) -> Shown {
    let tree = Tree::new(items);
    let wanted: Vec<usize> = (0..items.len())
        .filter(|i| !controls || items[*i].kind == Kind::Control)
        .collect();
    let size = |of: &[usize]| of.iter().map(|i| items[*i].size + 1).sum::<usize>();
    if size(&wanted) <= max {
        let whole = tree.fill(wanted.iter().copied(), &wanted, controls, controls, max);
        if whole.left.is_empty() {
            return whole;
        }
    }
    let usable = |i: &usize| matches!(items[*i].kind, Kind::Control | Kind::Heading);
    let dialog: Vec<usize> = wanted
        .iter()
        .copied()
        .filter(|i| items[*i].dialog || tree.ancestors(*i).any(|at| items[at].dialog))
        .collect();
    let dialog: Vec<usize> = if size(&dialog) <= max / 2 {
        dialog
    } else {
        dialog.into_iter().filter(usable).collect()
    };
    let picks = wanted
        .iter()
        .copied()
        .filter(|i| items[*i].focused)
        .chain(dialog)
        .chain(wanted.iter().copied().filter(usable))
        .chain(wanted.iter().copied())
        .collect::<Vec<_>>();
    tree.fill(picks, &wanted, true, controls, max)
}

/// The elements whose name or value holds `text`, in any case, each with what it is in and the rest of its row (else its
/// neighbours), in at most `max` characters; and how many hold it.
pub fn find(items: &[Item], text: &str, controls: bool, max: usize) -> (Shown, usize) {
    const ROW: usize = 40;
    let tree = Tree::new(items);
    let text = text.to_lowercase();
    let holds: Vec<usize> = (0..items.len())
        .filter(|i| {
            let item = &items[*i];
            item.name.to_lowercase().contains(&text) || item.value.to_lowercase().contains(&text)
        })
        .collect();
    let mut keep = std::collections::BTreeSet::new();
    for i in &holds {
        keep.insert(*i);
        keep.extend(tree.ancestors(*i));
        let row = std::iter::once(*i)
            .chain(tree.ancestors(*i))
            .find(|at| items[*at].row && tree.end[*at] - at <= ROW);
        keep.extend(match row {
            Some(row) => row..tree.end[row],
            None => i.saturating_sub(2)..(i + 4).min(items.len()),
        });
    }
    let wanted: Vec<usize> = keep
        .into_iter()
        .filter(|i| !controls || items[*i].kind == Kind::Control)
        .collect();
    let mut shown = tree.fill(wanted.iter().copied(), &wanted, controls, controls, max);
    shown.within = None;
    (shown, holds.len())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn item<'a>(kind: Kind, role: &'a str, name: &'a str, depth: u32) -> Item<'a> {
        Item {
            kind,
            role,
            name,
            value: "",
            depth,
            focused: false,
            dialog: role == "dialog",
            row: role == "row",
            size: 10 + name.len(),
        }
    }

    fn names<'a>(items: &[Item<'a>], shown: &Shown) -> Vec<&'a str> {
        shown.items.iter().map(|(i, _)| items[*i].name).collect()
    }

    #[test]
    fn a_failure_says_what_was_sent_whether_to_retry_and_what_to_run_next() {
        for (sent, word, retry) in [
            (Sent::No, "no", "safe"),
            (Sent::Yes, "yes", "look_first"),
            (Sent::Unknown, "unknown", "look_first"),
        ] {
            let out = failure("stale_ref", "gone", sent, "perch browser snapshot", None);
            assert_eq!(
                out,
                json!({ "error": "gone", "code": "stale_ref", "sent": word, "retry": retry, "next": "perch browser snapshot" })
            );
        }
        let mut done = json!({ "verb": "click" });
        Expected::NotMet.add_to(&mut done, "perch browser snapshot --changes");
        assert_eq!(
            done,
            json!({ "verb": "click", "expect": "not_met", "sent": "yes", "retry": "look_first", "next": "perch browser snapshot --changes" })
        );
        let mut met = json!({});
        Expected::Met.add_to(&mut met, "x");
        assert_eq!(met, json!({ "expect": "met" }));
        assert!(Expected::AlreadyTrue.lines("x").contains("proves nothing"));
    }

    #[test]
    fn a_tree_that_fits_is_shown_whole_and_in_order() {
        let items = [
            item(Kind::Heading, "heading", "Shop", 0),
            item(Kind::Text, "text", "Mugs", 0),
            item(Kind::Control, "button", "Buy", 0),
        ];
        let shown = first_read(&items, false, 1000);
        assert_eq!(names(&items, &shown), ["Shop", "Mugs", "Buy"]);
        assert!(shown.left.is_empty() && shown.within.is_none());
        let shown = first_read(&items, true, 1000);
        assert_eq!(names(&items, &shown), ["Buy"]);
        assert!(
            shown.left.is_empty(),
            "what was not asked for is not left out"
        );
    }

    #[test]
    fn a_large_tree_shows_the_focused_control_then_a_dialog_then_controls_and_says_what_it_left_out(
    ) {
        let long = "x".repeat(60);
        let mut items = vec![item(Kind::Other, "main", "", 0)];
        for _ in 0..40 {
            items.push(item(Kind::Text, "text", &long, 1));
        }
        items.push(item(Kind::Control, "button", "First", 1));
        items.push(Item {
            focused: true,
            ..item(Kind::Control, "textbox", "Search", 1)
        });
        items.push(item(Kind::Other, "region", "Rest", 0));
        for _ in 0..30 {
            items.push(item(Kind::Control, "link", &long, 1));
        }
        items.push(item(Kind::Other, "dialog", "Sure?", 0));
        items.push(item(Kind::Text, "text", "Delete it?", 1));
        items.push(item(Kind::Control, "button", "Cancel", 1));
        let shown = first_read(&items, false, 1000);
        let order = names(&items, &shown);
        assert_eq!(
            order[..5],
            ["Search", "Sure?", "Delete it?", "Cancel", "First"]
        );
        let used: usize = shown
            .items
            .iter()
            .map(|(i, hint)| items[*i].size + 1 + hint.as_ref().map_or(0, |hint| hint.len() + 1))
            .sum();
        assert!((800..=1000).contains(&used), "{used}");
        assert_eq!(shown.left["text"], 40);
        assert_eq!(
            shown.left["controls"]
                + shown
                    .items
                    .iter()
                    .filter(|(i, _)| items[*i].kind == Kind::Control)
                    .count(),
            33
        );
        // The part named next holds something left out and can be read whole.
        let mut small = vec![item(Kind::Other, "main", "", 0)];
        for _ in 0..4 {
            small.push(item(Kind::Other, "region", "", 1));
            for _ in 0..8 {
                small.push(item(Kind::Control, "link", &long, 2));
            }
        }
        let shown = first_read(&small, false, 700);
        let within = shown.within.expect("a part to read next");
        assert_eq!((small[within].role, within), ("region", 10));
        // Nothing smaller holds it: the caller names the whole.
        let flat: Vec<Item> = (0..50)
            .map(|_| item(Kind::Control, "link", &long, 0))
            .collect();
        assert_eq!(first_read(&flat, false, 700).within, None);
    }

    #[test]
    fn controls_that_look_alike_say_which_row_or_text_they_belong_to() {
        let items = [
            item(Kind::Other, "row", "", 0),
            item(Kind::Other, "cell", "Blue mug", 1),
            item(Kind::Other, "cell", "Delete", 1),
            item(Kind::Control, "button", "Delete", 2),
            item(Kind::Other, "row", "", 0),
            item(Kind::Other, "cell", "Red \"mug\"", 1),
            item(Kind::Other, "cell", "Delete", 1),
            item(Kind::Control, "button", "Delete", 2),
            item(Kind::Text, "text", "Tea", 0),
            item(Kind::Control, "button", "Buy", 0),
            item(Kind::Text, "text", "Coffee", 0),
            item(Kind::Control, "button", "Buy", 0),
            item(Kind::Control, "button", "Pay", 0),
        ];
        let shown = first_read(&items, true, 1000);
        let hints: Vec<Option<&str>> = shown
            .items
            .iter()
            .map(|(_, hint)| hint.as_deref())
            .collect();
        assert_eq!(
            hints,
            [
                Some("(in: \"Blue mug\")"),
                Some("(in: \"Red \\\"mug\\\"\")"),
                Some("(after: \"Tea\")"),
                Some("(after: \"Coffee\")"),
                None
            ]
        );
    }

    #[test]
    fn find_keeps_matches_with_what_they_are_in_and_their_row() {
        let long = "y".repeat(50);
        let mut items = vec![item(Kind::Other, "table", "Cart", 0)];
        for name in ["Blue mug", "Red mug"] {
            items.push(item(Kind::Other, "row", "", 1));
            items.push(item(Kind::Other, "cell", name, 2));
            items.push(item(Kind::Control, "button", "Delete", 2));
        }
        items.push(item(Kind::Text, "text", &long, 0));
        let (shown, held) = find(&items, "bLUE", false, 1000);
        assert_eq!(held, 1);
        assert_eq!(names(&items, &shown), ["Cart", "", "Blue mug", "Delete"]);
        let (shown, held) = find(&items, "green", false, 1000);
        assert_eq!((held, shown.items.len()), (0, 0));
        let (shown, held) = find(&items, "mug", false, 40);
        assert_eq!(held, 2);
        assert!(!shown.left.is_empty());
    }

    #[test]
    fn the_part_named_after_a_cut_list_of_controls_can_be_read_whole() {
        let mut items = vec![item(Kind::Other, "list", "", 0)];
        let texts: Vec<String> = (0..150)
            .map(|i| format!("{i} {}", "x".repeat(60)))
            .collect();
        for text in &texts {
            items.push(Item {
                row: true,
                ..item(Kind::Other, "listitem", "", 1)
            });
            items.push(item(Kind::Text, "text", text, 2));
            items.push(item(Kind::Control, "button", "Edit", 2));
            items.push(item(Kind::Control, "button", "Delete", 2));
        }
        for item in &mut items {
            item.size = item.name.len() + 12;
        }
        let shown = first_read(&items, true, FIRST_READ);
        assert!(!shown.left.is_empty(), "the hints do not fit");
        let at = shown.within.expect("a part to read next");
        assert_ne!(at, 0, "not what was just read");
        let end = (at + 1..items.len())
            .find(|i| items[*i].depth <= items[at].depth)
            .unwrap_or(items.len());
        assert!(first_read(&items[at..end], true, FIRST_READ)
            .left
            .is_empty());
    }

    #[test]
    fn a_cut_names_its_counts_and_next_command() {
        let cut = Cut {
            left: BTreeMap::from([("controls", 4), ("text", 812)]),
            unread: true,
            next: "perch browser snapshot --within e7".into(),
        };
        assert_eq!(
            cut.lines(),
            "complete: false\nleft out: 4 controls, 812 text, more than Perch reads at once\nnext: perch browser snapshot --within e7\n"
        );
        let mut out = json!({});
        cut.add_to(&mut out);
        assert_eq!(out["complete"], false);
        assert_eq!(out["leftOut"]["text"], 812);
        assert_eq!(out["next"], "perch browser snapshot --within e7");
    }
}
