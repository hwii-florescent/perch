//! One chat's transcript as the window keeps it for its screen (`useNativeChat` in the native `@perch/sdk`).
//!
//! The core sends the whole `NativeUiSnapshot` on every change (a hook event, a streamed line), and a long chat
//! holds hundreds of messages and run rows with their tool output. Copying all of it into the screen's script on
//! each change, and comparing it there part by part, would cost the screen its render budget (the Git view's
//! lesson, `perch.rs` `gitReviewDiff`). So the snapshot stays here: [`ChatFeed::summary`] gives the screen
//! the snapshot without its messages and blocks (`head`), plus each message's and block's id with a version
//! that moves only when that entry changed, and the screen reads just the entries whose version it does not hold
//! ([`ChatFeed::parts`]). An unchanged message keeps its object in the screen, so its memoised row skips.

use serde_json::{json, Map, Value};
use std::collections::HashMap;

/// The entries of one list (`messages`, or the transcript's `blocks`), by key, each with its version.
#[derive(Default)]
struct Entries {
    order: Vec<(String, u64)>,
    by_key: HashMap<String, (Value, u64)>,
}

impl Entries {
    /// Take `list` as the entries now; a key whose value is unchanged keeps its version.
    fn apply(&mut self, list: Vec<Value>, next: &mut u64) -> bool {
        let mut seen: HashMap<String, usize> = HashMap::new();
        let mut order = Vec::with_capacity(list.len());
        let mut by_key = HashMap::with_capacity(list.len());
        let mut changed = list.len() != self.order.len();
        for value in list {
            let id = value["id"].as_str().unwrap_or("").to_string();
            // Ids are the core's and unique; a repeat still gets a key of its own.
            let n = seen.entry(id.clone()).or_default();
            let key = if *n == 0 { id } else { format!("{id}#{n}") };
            *n += 1;
            let version = match self.by_key.remove(&key) {
                Some((old, version)) if old == value => version,
                _ => {
                    *next += 1;
                    *next
                }
            };
            changed |= self
                .order
                .get(order.len())
                .is_none_or(|(k, v)| *k != key || *v != version);
            order.push((key.clone(), version));
            by_key.insert(key, (value, version));
        }
        self.order = order;
        self.by_key = by_key;
        changed
    }

    fn listed(&self) -> Value {
        Value::Array(
            self.order
                .iter()
                .map(|(key, version)| json!([key, version]))
                .collect(),
        )
    }
}

/// One chat's latest snapshot, split for its screen.
#[derive(Default)]
pub struct ChatFeed {
    revision: u64,
    next_version: u64,
    head: Value,
    messages: Entries,
    blocks: Entries,
}

impl ChatFeed {
    /// Take the core's snapshot (`NativeUiSnapshot` as JSON). False when nothing the screen reads changed.
    pub fn apply(&mut self, mut snapshot: Value) -> bool {
        let messages = take_list(&mut snapshot, &["messages"]);
        let blocks = take_list(&mut snapshot, &["transcript", "blocks"]);
        let mut changed = self.messages.apply(messages, &mut self.next_version);
        changed |= self.blocks.apply(blocks, &mut self.next_version);
        if snapshot != self.head {
            self.head = snapshot;
            changed = true;
        }
        if changed {
            self.revision += 1;
        }
        changed
    }

    /// Moves when [`Self::summary`] would answer differently.
    pub fn revision(&self) -> u64 {
        self.revision
    }

    /// `{revision, head, messages: [[key, version]], blocks: [[key, version]]}`: `head` is the snapshot without
    /// `messages` and `transcript.blocks`, which the screen puts back from [`Self::parts`].
    pub fn summary(&self) -> Value {
        json!({
            "revision": self.revision,
            "head": self.head,
            "messages": self.messages.listed(),
            "blocks": self.blocks.listed(),
        })
    }

    /// The entries of `list` (`messages` or `blocks`) under `keys`, as `[key, version, value]`; a key no longer
    /// held is left out.
    pub fn parts(&self, list: &str, keys: &[String]) -> Value {
        let entries = match list {
            "messages" => &self.messages,
            "blocks" => &self.blocks,
            _ => return Value::Array(vec![]),
        };
        Value::Array(
            keys.iter()
                .filter_map(|key| {
                    entries
                        .by_key
                        .get(key)
                        .map(|(value, version)| json!([key, version, value]))
                })
                .collect(),
        )
    }
}

/// The array at `path` in `value`, taken out (an empty list when there is none).
fn take_list(value: &mut Value, path: &[&str]) -> Vec<Value> {
    let (last, parents) = path.split_last().expect("a path");
    let mut at = value;
    for key in parents {
        match at.get_mut(*key) {
            Some(next) if next.is_object() => at = next,
            _ => return vec![],
        }
    }
    match at
        .as_object_mut()
        .and_then(|object: &mut Map<String, Value>| object.remove(*last))
    {
        Some(Value::Array(list)) => list,
        _ => vec![],
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn snapshot(texts: &[&str], running: bool) -> Value {
        let messages: Vec<Value> = texts
            .iter()
            .enumerate()
            .map(|(n, text)| json!({"id": format!("m{n}"), "role": "assistant", "text": text}))
            .collect();
        let blocks: Vec<Value> = (0..texts.len())
            .map(|n| json!({"kind": "message", "id": format!("m{n}"), "turn": "m0"}))
            .collect();
        json!({"revision": 1, "running": running, "messages": messages, "transcript": {"blocks": blocks, "working": null}})
    }

    fn versions(feed: &ChatFeed, list: &str) -> Vec<u64> {
        feed.summary()[list]
            .as_array()
            .unwrap()
            .iter()
            .map(|e| e[1].as_u64().unwrap())
            .collect()
    }

    #[test]
    fn a_snapshot_moves_only_the_entries_that_changed() {
        let mut feed = ChatFeed::default();
        assert!(feed.apply(snapshot(&["a", "b", "c"], true)));
        let first = versions(&feed, "messages");
        assert!(
            !feed.apply(snapshot(&["a", "b", "c"], true)),
            "the same snapshot again is no change"
        );
        assert_eq!(feed.revision(), 1);
        // The last message streams on: only its version moves.
        assert!(feed.apply(snapshot(&["a", "b", "c, more"], true)));
        let next = versions(&feed, "messages");
        assert_eq!((next[0], next[1]), (first[0], first[1]));
        assert_ne!(next[2], first[2]);
        assert_eq!(versions(&feed, "blocks")[..], versions(&feed, "blocks")[..]);
        // The head carries the rest, without the lists.
        assert!(feed.apply(snapshot(&["a", "b", "c, more"], false)));
        let summary = feed.summary();
        assert_eq!(summary["head"]["running"], false);
        assert!(
            summary["head"].get("messages").is_none()
                && summary["head"]["transcript"].get("blocks").is_none()
        );
        // Parts are read by key, with their version.
        let parts = feed.parts("messages", &["m2".into(), "gone".into()]);
        assert_eq!(parts.as_array().unwrap().len(), 1);
        assert_eq!(parts[0][2]["text"], "c, more");
    }

    #[test]
    fn repeated_ids_keep_entries_of_their_own() {
        let mut feed = ChatFeed::default();
        feed.apply(json!({"messages": [{"id": "x", "text": "1"}, {"id": "x", "text": "2"}]}));
        let keys: Vec<String> = feed.summary()["messages"]
            .as_array()
            .unwrap()
            .iter()
            .map(|e| e[0].as_str().unwrap().to_string())
            .collect();
        assert_eq!(keys, ["x", "x#1"]);
    }
}
