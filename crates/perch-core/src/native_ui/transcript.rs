//! What the native chat draws, derived from a snapshot's raw provider messages. The web renders
//! this and holds no transcript logic.
//!
//! Ported from Orca's `shared/native-chat` (commit 308b5000): `tools/native-chat-tool-pairs.ts`
//! (call ↔ result pairing), `native-chat-tool-icon.ts` (categories), `native-chat-tool-line-label.ts`
//! and `native-chat-tool-summary.ts` (a call's verb and target), `native-chat-tool-run-sentence.ts`
//! (the run header), `native-chat-tool-activity.ts` (the live line), `native-chat-work-run.ts` and
//! `native-chat-turn-grouping.ts` (runs and turns).
//!
//! The input is `NativeUiMessage`s, which come from four different providers, so everything here
//! is tolerant: a call without an id pairs with the oldest unanswered call; an input that is not
//! JSON is shown as written; a result with no call is kept as its own row. Where Orca reads
//! structured journal fields we do not have (timestamps, ask/plan frames, subagent rosters) the
//! slice is not ported; see `docs/NATIVE-UI-PARITY.md`.
use crate::protocol::{NativeUiMessage, NativeUiSnapshot, NativeUiTool, NativeUiToolState};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{collections::HashMap, sync::OnceLock};

const MAX_PREVIEW: usize = 80;
const MAX_DETAIL: usize = 4000;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeUiTranscript {
    pub blocks: Vec<NativeUiBlock>,
    /// The live activity line while a turn runs and nothing waits on the person:
    /// "Running npm test", "Thinking" or "Working…".
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub working: Option<String>,
    /// The agent's own to-do list as of its latest plan call (`native_ui/tasks.rs`), docked above
    /// the composer; absent when it has none.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tasks: Option<super::tasks::TaskList>,
    /// What each turn's landed edits changed, once per file (`native_ui/turn_diffs.rs`); a turn
    /// without a landed edit has none. Each is drawn after the block named in `after`.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub turn_diffs: Vec<super::turn_diffs::NativeUiTurnDiff>,
    /// The subagents each spawning turn started, one roster per turn (`native_ui/subagents.rs`),
    /// drawn after the block named in `after`.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub subagents: Vec<super::subagents::NativeUiSubagentGroup>,
    /// What the agent showed with `perch show` (`crate::visuals`), oldest first, each drawn after the block named in
    /// `after`. The core adds them when it sends the snapshot to a viewer ([`place_visuals`]).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub visuals: Vec<crate::protocol::NativeUiVisual>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum NativeUiBlock {
    /// A message the reader reads. `id` is the `NativeUiMessage` it draws.
    #[serde(rename_all = "camelCase")]
    Message {
        id: String,
        turn: String,
        #[serde(default, skip_serializing_if = "std::ops::Not::not")]
        live: bool,
        /// A user row that is a banner Perch delivered (another session's message, the person's
        /// text through the family strip, a status roster): the chat draws a card from this instead
        /// of the row's text (`crate::agent_mail::parse_envelope`).
        #[serde(default, skip_serializing_if = "Option::is_none")]
        sender: Option<crate::agent_mail::Envelope>,
    },
    /// Consecutive thinking and tool calls, folded into one row.
    #[serde(rename_all = "camelCase")]
    Run {
        id: String,
        /// The user message that opened the turn this block belongs to; empty before the first.
        turn: String,
        #[serde(default, skip_serializing_if = "std::ops::Not::not")]
        live: bool,
        /// "Read 3 files and ran 2 commands" (present tense while live).
        summary: String,
        calls: u32,
        failed: u32,
        steps: Vec<NativeUiStep>,
    },
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeUiStep {
    pub id: String,
    pub kind: StepKind,
    /// "Ran npm test", "Read lib.rs", "Thinking".
    pub label: String,
    /// The call's input (a command is shown as the command), the thinking, or an unpaired result.
    pub body: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tool: Option<NativeUiToolLine>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum StepKind {
    Thinking,
    Tool,
    Result,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeUiToolLine {
    pub category: ToolCategory,
    pub state: LineState,
    /// The result this call owns.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub output: Option<String>,
    /// What a landed file edit changed (`native_ui/edits.rs`), one card per file. Absent for a
    /// call that is not an edit, has not landed, or whose cards were dropped for size.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub edit: Option<Vec<super::edits::EditFile>>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ToolCategory {
    Read,
    Search,
    ListFiles,
    Command,
    FileChange,
    WebSearch,
    Mcp,
    Subagent,
    Todo,
    Other,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum LineState {
    Running,
    Completed,
    Failed,
    /// No result and the turn is over: neither success nor failure is known.
    Unfinished,
}

// ---- Tool vocabulary ------------------------------------------------------------------------

const COMMAND_NAMES: &[&str] = &[
    "bash",
    "shell",
    "powershell",
    "terminal",
    "execute",
    "run_command",
    "run_shell_command",
    "shell_command",
    "exec_command",
    "run_terminal_cmd",
    "run_terminal_command",
    "exec",
    "local_shell",
];

/// Claude, Codex (app-server item names), Pi, OMP and OpenCode tool names, lowercased.
fn category(name: &str) -> ToolCategory {
    let word = name.trim().to_lowercase();
    if word.starts_with("mcp__") {
        return ToolCategory::Mcp;
    }
    if COMMAND_NAMES.contains(&word.as_str()) {
        return ToolCategory::Command;
    }
    match word.as_str() {
        "read" => ToolCategory::Read,
        "search" | "grep" | "glob" | "find" => ToolCategory::Search,
        "list" | "ls" => ToolCategory::ListFiles,
        "edit" | "multiedit" | "write" | "str_replace" | "apply_patch" | "notebookedit"
        | "diff" | "file changes" => ToolCategory::FileChange,
        "webfetch" | "websearch" | "web search" | "web_search" => ToolCategory::WebSearch,
        "task" | "agent" | "subagent" => ToolCategory::Subagent,
        "todowrite" | "update_plan" | "todo" => ToolCategory::Todo,
        _ => ToolCategory::Other,
    }
}

fn clause(category: ToolCategory, count: usize, live: bool) -> String {
    let (one, many): (&str, &str) = match (category, live) {
        (ToolCategory::Read, false) => ("Read 1 file", "Read {} files"),
        (ToolCategory::Read, true) => ("Reading 1 file", "Reading {} files"),
        (ToolCategory::Search, false) => ("Searched 1 time", "Searched {} times"),
        (ToolCategory::Search, true) => ("Searching 1 time", "Searching {} times"),
        (ToolCategory::ListFiles, false) => ("Listed 1 directory", "Listed {} directories"),
        (ToolCategory::ListFiles, true) => ("Listing 1 directory", "Listing {} directories"),
        (ToolCategory::Command, false) => ("Ran 1 command", "Ran {} commands"),
        (ToolCategory::Command, true) => ("Running 1 command", "Running {} commands"),
        (ToolCategory::FileChange, false) => ("Edited 1 file", "Edited {} files"),
        (ToolCategory::FileChange, true) => ("Editing 1 file", "Editing {} files"),
        (ToolCategory::WebSearch, false) => {
            ("Searched the web 1 time", "Searched the web {} times")
        }
        (ToolCategory::WebSearch, true) => {
            ("Searching the web 1 time", "Searching the web {} times")
        }
        (ToolCategory::Mcp, false) => ("Used 1 integration", "Used {} integrations"),
        (ToolCategory::Mcp, true) => ("Using 1 integration", "Using {} integrations"),
        // "subagent", never "agent": a Perch sub-session is also an agent (docs/DECISIONS.md, vocabulary).
        (ToolCategory::Subagent, false) => ("Started 1 subagent", "Started {} subagents"),
        (ToolCategory::Subagent, true) => ("Starting 1 subagent", "Starting {} subagents"),
        (ToolCategory::Todo, false) => ("Updated the plan", "Updated the plan {} times"),
        (ToolCategory::Todo, true) => ("Updating the plan", "Updating the plan {} times"),
        (ToolCategory::Other, false) => ("Used 1 tool", "Used {} tools"),
        (ToolCategory::Other, true) => ("Using 1 tool", "Using {} tools"),
    };
    if count == 1 {
        one.into()
    } else {
        many.replace("{}", &count.to_string())
    }
}

/// Categories in first-use order, so the sentence follows the work: "Read 2 files, searched 1 time
/// and ran 3 commands". Only the first clause is capitalised.
fn sentence(categories: &[ToolCategory], live: bool) -> String {
    let mut counts: Vec<(ToolCategory, usize)> = vec![];
    for category in categories {
        match counts.iter_mut().find(|(seen, _)| seen == category) {
            Some((_, count)) => *count += 1,
            None => counts.push((*category, 1)),
        }
    }
    let clauses: Vec<String> = counts
        .iter()
        .enumerate()
        .map(|(index, (category, count))| {
            let text = clause(*category, *count, live);
            if index == 0 {
                return text;
            }
            let mut chars = text.chars();
            chars.next().map_or(String::new(), |first| {
                first.to_lowercase().chain(chars).collect()
            })
        })
        .collect();
    match clauses.as_slice() {
        [] => String::new(),
        [only] => only.clone(),
        [first, second] => format!("{first} and {second}"),
        [leading @ .., last] => format!("{}, and {last}", leading.join(", ")),
    }
}

// ---- Tool input ------------------------------------------------------------------------------

/// An input as plain lines for a row's body: `name: value`, a multi-line string on indented lines
/// under its name, a list as `- item`s. Reads as the call, not as the JSON it arrived in.
fn readable(value: &Value) -> String {
    fn put(out: &mut String, indent: usize, name: Option<&str>, value: &Value) {
        let pad = "  ".repeat(indent);
        let head = name.map_or_else(|| format!("{pad}-"), |name| format!("{pad}{name}:"));
        match value {
            Value::String(text) if !text.contains('\n') => {
                out.push_str(&format!("{head} {text}\n"));
            }
            Value::String(text) => {
                out.push_str(&format!("{head}\n"));
                for line in text.lines() {
                    out.push_str(&format!("{pad}  {line}\n"));
                }
            }
            Value::Object(map) if !map.is_empty() => {
                out.push_str(&format!("{head}\n"));
                for (key, inner) in map {
                    put(out, indent + 1, Some(key), inner);
                }
            }
            Value::Array(items) if !items.is_empty() => {
                out.push_str(&format!("{head}\n"));
                for inner in items {
                    put(out, indent + 1, None, inner);
                }
            }
            Value::Null | Value::Object(_) | Value::Array(_) => {
                out.push_str(&format!("{head} -\n"))
            }
            other => out.push_str(&format!("{head} {other}\n")),
        }
    }
    let mut out = String::new();
    match value {
        Value::Object(map) => {
            for (key, inner) in map {
                put(&mut out, 0, Some(key), inner);
            }
        }
        other => put(&mut out, 0, None, other),
    }
    out.trim_end().to_string()
}

/// A provider's input text as a value: JSON objects and arrays are parsed, anything else (a Codex
/// shell command, input clipped mid-JSON) stays a string. A clipped object keeps the few fields a
/// row is named by, so a long edit still says which file it touched.
fn normalize(input: &str) -> Value {
    let trimmed = input.trim_start();
    if trimmed.starts_with('{') || trimmed.starts_with('[') {
        if let Ok(value @ (Value::Object(_) | Value::Array(_))) = serde_json::from_str(input) {
            return value;
        }
        static FIELD: OnceLock<regex::Regex> = OnceLock::new();
        let field = FIELD.get_or_init(|| {
            regex::Regex::new(
                r#""(file_path|filePath|path|command|cmd|query|pattern|url|description)"\s*:\s*"((?:[^"\\]|\\.)*)""#,
            )
            .unwrap()
        });
        let salvaged: serde_json::Map<String, Value> = field
            .captures_iter(input)
            .filter_map(|capture| {
                let text = serde_json::from_str::<String>(&format!("\"{}\"", &capture[2])).ok()?;
                Some((capture[1].to_string(), Value::String(text)))
            })
            .collect();
        if !salvaged.is_empty() {
            return Value::Object(salvaged);
        }
    }
    Value::String(input.to_string())
}

fn clip_chars(text: &str, limit: usize) -> String {
    if text.chars().count() <= limit {
        return text.to_string();
    }
    let mut clipped: String = text.chars().take(limit - 1).collect();
    clipped.push('…');
    clipped
}

fn collapse(text: &str) -> String {
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// Strip a login-shell wrapper (`/bin/zsh -lc '…'`) only when the rest is one quoted shell word.
pub fn unwrap_login_shell(command: &str) -> String {
    static PREFIX: OnceLock<regex::Regex> = OnceLock::new();
    let prefix = PREFIX.get_or_init(|| {
        regex::Regex::new(
            r#"^\s*(?:[^'"]*[\\/])?(?:ba|z|k|da|fi)?sh(?:\.exe)?\s+-[a-zA-Z]*c\s+(['"])"#,
        )
        .unwrap()
    });
    let Some(found) = prefix.captures(command) else {
        return command.to_string();
    };
    // The quote belongs to the word that follows.
    let start = found.get(1).unwrap().start();
    decode_shell_word(command[start..].trim_end()).unwrap_or_else(|| command.to_string())
}

/// Undo POSIX quoting of one word; `None` for anything else (pipelines, unpaired quotes).
fn decode_shell_word(word: &str) -> Option<String> {
    let chars: Vec<char> = word.chars().collect();
    let mut out = String::new();
    let mut index = 0;
    while index < chars.len() {
        match chars[index] {
            '\'' => {
                let end = chars[index + 1..].iter().position(|c| *c == '\'')? + index + 1;
                out.extend(&chars[index + 1..end]);
                index = end + 1;
            }
            '"' => {
                index += 1;
                loop {
                    let c = *chars.get(index)?;
                    if c == '"' {
                        index += 1;
                        break;
                    }
                    if c == '\\' {
                        match chars.get(index + 1) {
                            Some('\n') => index += 2,
                            Some(next) if "$`\"\\".contains(*next) => {
                                out.push(*next);
                                index += 2;
                            }
                            _ => {
                                out.push('\\');
                                index += 1;
                            }
                        }
                    } else {
                        out.push(c);
                        index += 1;
                    }
                }
            }
            '\\' if index + 1 < chars.len() => {
                if chars[index + 1] != '\n' {
                    out.push(chars[index + 1]);
                }
                index += 2;
            }
            c if c.is_alphanumeric() || "_@%+=:,./-".contains(c) => {
                out.push(c);
                index += 1;
            }
            _ => return None,
        }
    }
    Some(out)
}

/// A label-worthy string argument: non-blank text, or an argv array of strings.
fn primary(value: &Value) -> Option<String> {
    match value {
        Value::String(text) if !text.trim().is_empty() => {
            Some(preview(&Value::String(text.clone())))
        }
        Value::Array(parts) if !parts.is_empty() && parts.iter().all(Value::is_string) => {
            let joined: Vec<&str> = parts.iter().filter_map(Value::as_str).collect();
            Some(preview(&Value::String(joined.join(" "))))
        }
        _ => None,
    }
}

fn first_primary(object: &serde_json::Map<String, Value>, keys: &[&str]) -> Option<String> {
    keys.iter()
        .find_map(|key| object.get(*key).and_then(primary))
}

/// One line of an input: a string as written. A structure with no argument worth naming says
/// nothing here (its JSON is in the row's body), rather than printing `{"questions":[{"head…`.
fn preview(input: &Value) -> String {
    let raw = match input {
        Value::String(text) => text.clone(),
        Value::Number(_) | Value::Bool(_) => input.to_string(),
        _ => String::new(),
    };
    clip_chars(&collapse(&unwrap_login_shell(&raw)), MAX_PREVIEW)
}

fn file_path(input: &Value) -> Option<String> {
    // Codex's file changes are a list of `{path, kind, diff}`.
    let first_path = |changes: &Value| {
        changes
            .as_array()?
            .iter()
            .find_map(|change| change.get("path").filter(|path| path.is_string()).cloned())
    };
    if input.is_array() {
        return first_path(input)?
            .as_str()
            .filter(|p| !p.is_empty())
            .map(str::to_string);
    }
    let object = input.as_object()?;
    let searching = object.get("query").and_then(primary).is_some()
        || object.get("pattern").and_then(primary).is_some();
    let first_change = || first_path(object.get("changes")?);
    let path = object
        .get("file_path")
        .or_else(|| object.get("filePath"))
        .or_else(|| if searching { None } else { object.get("path") })
        .or_else(|| object.get("notebook_path"))
        .cloned()
        .or_else(first_change)?;
    path.as_str()
        .filter(|path| !path.is_empty())
        .map(str::to_string)
}

/// The command a shell call ran, unwrapped from its login shell.
fn full_command(input: &Value) -> Option<String> {
    let text = |key: &str| match input {
        Value::String(raw) => (key == "command").then(|| raw.clone()),
        Value::Object(object) => match object.get(key)? {
            Value::String(text) => Some(text.clone()),
            Value::Array(parts) if parts.iter().all(Value::is_string) => Some(
                parts
                    .iter()
                    .filter_map(Value::as_str)
                    .collect::<Vec<_>>()
                    .join(" "),
            ),
            _ => None,
        },
        _ => None,
    };
    let command = text("command")
        .filter(|c| !c.trim().is_empty())
        .or_else(|| text("cmd"))?;
    let command = unwrap_login_shell(&command);
    let command = command.trim();
    (!command.is_empty()).then(|| command.to_string())
}

fn text_field(input: &Value, key: &str) -> Option<String> {
    input.as_object()?.get(key)?.as_str().map(str::to_string)
}

/// A path trimmed from the front, so the file name survives.
fn summarize_path(path: &str) -> String {
    let collapsed = collapse(path);
    let count = collapsed.chars().count();
    if count <= MAX_PREVIEW {
        return collapsed;
    }
    let tail: String = collapsed.chars().skip(count - (MAX_PREVIEW - 1)).collect();
    match tail.find(['/', '\\']) {
        Some(boundary) if boundary > 0 => format!("…{}", &tail[boundary..]),
        _ => format!("…{tail}"),
    }
}

const PRIMARY_KEYS: &[&str] = &[
    "query",
    "pattern",
    "directory",
    "command",
    "cmd",
    "url",
    "description",
];

fn mcp_name(name: &str) -> String {
    let rest = name.trim().strip_prefix("mcp__").unwrap_or(name);
    let Some((server, tool)) = rest.split_once("__") else {
        return name.to_string();
    };
    let words = |text: &str| text.replace(['_', '-'], " ");
    let server = words(server);
    let mut chars = server.chars();
    let server: String = chars.next().map_or(String::new(), |first| {
        first.to_uppercase().chain(chars).collect()
    });
    format!("{server}: {}", words(tool))
}

// ---- A call as one row -----------------------------------------------------------------------

struct Line {
    label: String,
    body: String,
    category: ToolCategory,
}

fn verb(category: ToolCategory, state: LineState) -> Option<&'static str> {
    use LineState::*;
    use ToolCategory::*;
    let pick = |running, done, failed| match state {
        Running => Some(running),
        Completed => Some(done),
        Failed => Some(failed),
        Unfinished => None,
    };
    match category {
        Command => match state {
            Running => Some("Running"),
            _ => Some("Ran"),
        },
        Read => pick("Reading", "Read", "Tried to read"),
        FileChange => pick("Editing", "Edited", "Tried to edit"),
        Search => pick("Searching", "Searched", "Tried to search"),
        ListFiles => pick("Listing", "Listed", "Tried to list"),
        Subagent => Some("Subagent"),
        _ => None,
    }
}

fn line(tool: &NativeUiTool, state: LineState) -> Line {
    let input = normalize(&tool.input);
    let category = category(&tool.name);
    let path = file_path(&input);
    let mut target = match &path {
        Some(path) => summarize_path(path),
        None => input
            .as_object()
            .and_then(|object| first_primary(object, PRIMARY_KEYS))
            .unwrap_or_else(|| preview(&input)),
    };
    let mut body = match &input {
        Value::String(text) => text.clone(),
        other => readable(other),
    };
    let name = if category == ToolCategory::Mcp {
        mcp_name(&tool.name)
    } else {
        tool.name.clone()
    };
    let mut verb_word = verb(category, state);
    match category {
        ToolCategory::Command => {
            if let Some(command) = full_command(&input) {
                target = preview(&Value::String(command.clone()));
                body = command;
            }
        }
        ToolCategory::Read | ToolCategory::FileChange => {
            if let Some(path) = &path {
                target = path
                    .rsplit(['/', '\\'])
                    .find(|part| !part.is_empty())
                    .unwrap_or(path)
                    .to_string();
            }
        }
        ToolCategory::Subagent => {
            if let Some(description) = text_field(&input, "description") {
                target = description;
            }
        }
        ToolCategory::WebSearch if tool.name.trim().eq_ignore_ascii_case("webfetch") => {
            let url = text_field(&input, "url").unwrap_or_else(|| target.clone());
            target = url
                .split_once("://")
                .map_or(url.clone(), |(_, rest)| rest.to_string());
            verb_word = match state {
                LineState::Running => Some("Fetching"),
                LineState::Completed => Some("Fetched"),
                LineState::Failed => Some("Tried to fetch"),
                LineState::Unfinished => None,
            };
        }
        ToolCategory::WebSearch => {
            verb_word = match state {
                LineState::Running => Some("Searching the web"),
                LineState::Completed => Some("Searched the web"),
                LineState::Failed => Some("Tried to search the web"),
                LineState::Unfinished => None,
            };
        }
        _ => {}
    }
    if body.chars().count() > MAX_DETAIL {
        body = format!("{}…", body.chars().take(MAX_DETAIL).collect::<String>());
    }
    let label = match verb_word {
        // A web search is named by what it searched for, not by its tool.
        Some(verb) if target.is_empty() => verb.to_string(),
        Some(verb) => format!("{verb} {target}"),
        None if target.is_empty() => name,
        None => format!("{name} {target}"),
    };
    Line {
        label,
        body,
        category,
    }
}

/// What a running call is doing, for the live line: a shell command reads as itself.
fn activity(tool: &NativeUiTool) -> String {
    let input = normalize(&tool.input);
    let target = input
        .as_object()
        .and_then(|object| first_primary(object, PRIMARY_KEYS))
        .or_else(|| file_path(&input).map(|path| summarize_path(&path)))
        .unwrap_or_else(|| preview(&input));
    let target = full_command(&input)
        .filter(|_| category(&tool.name) == ToolCategory::Command)
        .map_or(target, |command| preview(&Value::String(command)));
    match (
        category(&tool.name) == ToolCategory::Command,
        target.is_empty(),
    ) {
        (true, true) => "Running command".into(),
        (true, false) => format!("Running {target}"),
        (false, true) => format!("Running {}", tool.name),
        (false, false) => format!("Running {} {target}", tool.name),
    }
}

// ---- Pairing and projection ------------------------------------------------------------------

/// `(message index, tool index)` of each call, and which result message answers each.
/// Named results answer the oldest unanswered call with that id; unnamed results answer the oldest
/// unanswered call. A result no call claims stays its own row.
fn pair(messages: &[NativeUiMessage]) -> (HashMap<(usize, usize), usize>, Vec<bool>) {
    let mut answered = HashMap::new();
    let mut absorbed = vec![false; messages.len()];
    let mut pending: Vec<(usize, usize)> = vec![];
    for (index, message) in messages.iter().enumerate() {
        if message.role == "toolResult" {
            let slot = pending
                .iter()
                .position(|(m, t)| match &message.tool_call_id {
                    Some(id) => messages[*m].tools[*t].id.as_ref() == Some(id),
                    None => true,
                });
            if let Some(slot) = slot {
                answered.insert(pending.remove(slot), index);
                absorbed[index] = true;
            }
        } else {
            pending.extend((0..message.tools.len()).map(|tool| (index, tool)));
        }
    }
    (answered, absorbed)
}

fn line_state(tool: &NativeUiTool, result: Option<&NativeUiMessage>, running: bool) -> LineState {
    if result.is_some_and(|result| result.is_error) || tool.state == Some(NativeUiToolState::Failed)
    {
        return LineState::Failed;
    }
    let settled = result.is_some() || tool.state == Some(NativeUiToolState::Completed);
    match (settled, running) {
        (true, _) => LineState::Completed,
        (false, true) => LineState::Running,
        (false, false) => LineState::Unfinished,
    }
}

/// Fold thinking, tool calls and their results into runs between the messages the reader reads,
/// pair each result with its call, and group everything into turns.
pub fn project(snapshot: &NativeUiSnapshot) -> NativeUiTranscript {
    let messages = &snapshot.messages;
    let running = snapshot.running;
    let (answered, absorbed) = pair(messages);
    let mut blocks: Vec<NativeUiBlock> = vec![];
    let mut turn = String::new();
    let mut task_history = super::tasks::History::default();
    // Each landed edit call: its turn, its step and the files it changed.
    let mut landed: Vec<(String, String, Vec<super::turn_diffs::Landed>)> = vec![];
    // Each tool call that has a provider id: (id, its turn, its step), which place a subagent's roster.
    let mut calls: Vec<(String, String, String)> = vec![];
    // The steps of the run being built, and the categories of its calls.
    let work = |blocks: &mut Vec<NativeUiBlock>, turn: &str, step: NativeUiStep| {
        if let Some(NativeUiBlock::Run { steps, .. }) = blocks.last_mut() {
            steps.push(step);
        } else {
            blocks.push(NativeUiBlock::Run {
                id: step.id.clone(),
                turn: turn.to_string(),
                live: false,
                summary: String::new(),
                calls: 0,
                failed: 0,
                steps: vec![step],
            });
        }
    };
    for (index, message) in messages.iter().enumerate() {
        match message.role.as_str() {
            "toolResult" if absorbed[index] => {}
            "toolResult" => work(
                &mut blocks,
                &turn,
                NativeUiStep {
                    id: format!("{}:result", message.id),
                    kind: StepKind::Result,
                    label: format!("{} result", message.tool_name.as_deref().unwrap_or("Tool")),
                    body: message.text.clone(),
                    tool: None,
                },
            ),
            "assistant" => {
                if !message.thinking.is_empty() {
                    work(
                        &mut blocks,
                        &turn,
                        NativeUiStep {
                            id: format!("{}:thinking", message.id),
                            kind: StepKind::Thinking,
                            label: "Thinking".into(),
                            body: message.thinking.clone(),
                            tool: None,
                        },
                    );
                }
                if !message.text.is_empty() || message.error.is_some() {
                    blocks.push(NativeUiBlock::Message {
                        id: message.id.clone(),
                        turn: turn.clone(),
                        live: false,
                        sender: None,
                    });
                }
                for (position, tool) in message.tools.iter().enumerate() {
                    let result = answered.get(&(index, position)).map(|at| &messages[*at]);
                    let state = line_state(tool, result, running);
                    let Line {
                        label,
                        mut body,
                        category,
                    } = line(tool, state);
                    // A plan call that was accepted reads as what it changed.
                    let rejected = state == LineState::Failed || result.is_some_and(|r| r.is_error);
                    if let Some(changes) = (!rejected)
                        .then(|| {
                            task_history.accept(
                                &tool.name,
                                &tool.input,
                                result.map(|result| result.text.as_str()),
                            )
                        })
                        .flatten()
                    {
                        body = changes;
                    }
                    if let Some(id) = &tool.id {
                        calls.push((
                            id.clone(),
                            turn.clone(),
                            format!("{}:tool:{position}", message.id),
                        ));
                    }
                    let edit = super::edits::files_from_tool_pair(
                        &tool.name,
                        &tool.input,
                        tool.state,
                        result
                            .map(|result| super::edits::EditResult {
                                output: &result.text,
                                is_error: result.is_error,
                                edit_patch: result.edit_patch.as_ref(),
                            })
                            .as_ref(),
                    );
                    if let Some(files) = &edit {
                        landed.push((
                            turn.clone(),
                            format!("{}:tool:{position}", message.id),
                            files.iter().map(Into::into).collect(),
                        ));
                    }
                    work(
                        &mut blocks,
                        &turn,
                        NativeUiStep {
                            id: format!("{}:tool:{position}", message.id),
                            kind: StepKind::Tool,
                            label,
                            body,
                            tool: Some(NativeUiToolLine {
                                category,
                                state,
                                output: result.map(|result| result.text.clone()),
                                edit,
                            }),
                        },
                    );
                }
            }
            role => {
                if role == "user" {
                    turn = message.id.clone();
                }
                blocks.push(NativeUiBlock::Message {
                    id: message.id.clone(),
                    turn: turn.clone(),
                    live: false,
                    sender: (role == "user")
                        .then(|| crate::agent_mail::parse_envelope(&message.text))
                        .flatten(),
                });
            }
        }
    }
    // The run header reads its calls once the run is complete.
    let last = blocks.len().saturating_sub(1);
    for (index, block) in blocks.iter_mut().enumerate() {
        let live = running && index == last;
        match block {
            NativeUiBlock::Message { live: flag, .. } => *flag = live,
            NativeUiBlock::Run {
                live: flag,
                summary,
                calls,
                failed,
                steps,
                ..
            } => {
                *flag = live;
                let tools: Vec<&NativeUiToolLine> =
                    steps.iter().filter_map(|step| step.tool.as_ref()).collect();
                *calls = tools.len() as u32;
                *failed = tools
                    .iter()
                    .filter(|tool| tool.state == LineState::Failed)
                    .count() as u32;
                let categories: Vec<ToolCategory> =
                    tools.iter().map(|tool| tool.category).collect();
                *summary = run_summary(steps, &categories, live);
            }
        }
    }
    // Counted from the cards before the size cap takes any away.
    let mut turn_diffs = super::turn_diffs::rollups(
        landed
            .iter()
            .map(|(turn, step, files)| (turn.as_str(), step.as_str(), files.as_slice())),
    );
    for diff in &mut turn_diffs {
        diff.after = blocks
            .iter()
            .rev()
            .find_map(|block| match block {
                NativeUiBlock::Message { id, turn, .. } | NativeUiBlock::Run { id, turn, .. }
                    if *turn == diff.turn =>
                {
                    Some(id.clone())
                }
                _ => None,
            })
            .unwrap_or_default();
    }
    cap_edit_cards(&mut blocks);
    let subagents = subagent_groups(snapshot, &blocks, &calls);
    let working = (running && !snapshot.blocked).then(|| working_line(snapshot, &blocks));
    NativeUiTranscript {
        blocks,
        working,
        tasks: task_history.docked(),
        turn_diffs,
        subagents,
        visuals: vec![],
    }
}

/// The block a visual shown now is drawn after: the run block that is live (the step that ran `perch show`), else the
/// last block, which is the end of the latest turn. Empty for a conversation with no blocks yet.
pub fn visual_anchor(transcript: &NativeUiTranscript) -> String {
    live_run(transcript)
        .or_else(|| transcript.blocks.last().map(block_id))
        .unwrap_or_default()
}

/// The latest run whose call ran `perch show` naming `visual`'s file or title.
fn run_that_showed(
    transcript: &NativeUiTranscript,
    visual: &crate::protocol::NativeUiVisual,
) -> Option<String> {
    let file = visual
        .path
        .as_deref()
        .and_then(|path| path.rsplit('/').next());
    let names: Vec<&str> = file
        .into_iter()
        .chain([visual.title.as_str()])
        .filter(|name| !name.is_empty())
        .collect();
    transcript
        .blocks
        .iter()
        .rev()
        .find_map(|block| match block {
            NativeUiBlock::Run { id, steps, .. }
                if steps.iter().any(|step| {
                    step.kind == StepKind::Tool
                        && step.body.contains("perch show")
                        && names.iter().any(|name| step.body.contains(name))
                }) =>
            {
                Some(id.clone())
            }
            _ => None,
        })
}

/// The run block that is live, if one is.
pub fn live_run(transcript: &NativeUiTranscript) -> Option<String> {
    transcript
        .blocks
        .iter()
        .rev()
        .find(|block| matches!(block, NativeUiBlock::Run { live: true, .. }))
        .map(block_id)
}

fn block_id(block: &NativeUiBlock) -> String {
    match block {
        NativeUiBlock::Message { id, .. } | NativeUiBlock::Run { id, .. } => id.clone(),
    }
}

/// Keeps the visuals this transcript can place: those after one of its blocks, and those shown before the chat had a
/// snapshot (after nothing). One after a block this snapshot does not hold (older history not loaded, or another
/// conversation of the session) is left out. One after nothing is placed in its own turn, after the run whose call ran
/// `perch show` naming it, so later turns draw below it; those are returned, `(id, after)`, for the core to keep.
/// Only the conversation that ran it holds that run: another of the session's leaves it unplaced, drawn at the end.
// ponytail: the run is found by its command naming the file or title; one shown by a script, or whose run is older
// than the loaded history, stays at the end. The provider and turn recorded at show time would make it exact.
pub fn place_visuals(
    transcript: &mut NativeUiTranscript,
    mut visuals: Vec<crate::protocol::NativeUiVisual>,
) -> Vec<(String, String)> {
    let mut pinned = vec![];
    if !transcript.blocks.is_empty() {
        for visual in visuals.iter_mut().filter(|visual| visual.after.is_empty()) {
            if let Some(run) = run_that_showed(transcript, visual) {
                visual.after = run;
                pinned.push((visual.id.clone(), visual.after.clone()));
            }
        }
    }
    let ids: std::collections::HashSet<&str> = transcript
        .blocks
        .iter()
        .map(|block| match block {
            NativeUiBlock::Message { id, .. } | NativeUiBlock::Run { id, .. } => id.as_str(),
        })
        .collect();
    let kept = visuals
        .into_iter()
        .filter(|visual| visual.after.is_empty() || ids.contains(visual.after.as_str()))
        .collect();
    transcript.visuals = kept;
    pinned
}

/// Place each child's roster after the block that holds its spawn call.
fn subagent_groups(
    snapshot: &NativeUiSnapshot,
    blocks: &[NativeUiBlock],
    calls: &[(String, String, String)],
) -> Vec<super::subagents::NativeUiSubagentGroup> {
    if snapshot.subagents.is_empty() {
        return vec![];
    }
    let block_of = |step: &str| {
        blocks
            .iter()
            .enumerate()
            .find_map(|(index, block)| match block {
                NativeUiBlock::Run { id, steps, .. } if steps.iter().any(|s| s.id == step) => {
                    Some((index, id.as_str()))
                }
                _ => None,
            })
    };
    let sites: Vec<super::subagents::SpawnSite> = calls
        .iter()
        .filter_map(|(call, turn, step)| {
            let (index, block) = block_of(step)?;
            Some(super::subagents::SpawnSite {
                call_id: call,
                turn,
                block,
                index,
            })
        })
        .collect();
    let last = blocks.last().map(|block| match block {
        NativeUiBlock::Message { id, .. } | NativeUiBlock::Run { id, .. } => id.as_str(),
    });
    super::subagents::groups(&snapshot.subagents, &sites, last)
}

/// The transcript goes out with every snapshot, so the cards of the whole history share one row
/// budget: the newest edits keep theirs and older ones fall back to their plain row.
const MAX_CARD_ROWS: usize = 4_000;

fn cap_edit_cards(blocks: &mut [NativeUiBlock]) {
    let mut rows = 0;
    for block in blocks.iter_mut().rev() {
        let NativeUiBlock::Run { steps, .. } = block else {
            continue;
        };
        for tool in steps.iter_mut().rev().filter_map(|step| step.tool.as_mut()) {
            let Some(files) = &tool.edit else {
                continue;
            };
            rows += files.iter().map(|file| file.lines.len()).sum::<usize>();
            if rows > MAX_CARD_ROWS {
                tool.edit = None;
            }
        }
    }
}

fn run_summary(steps: &[NativeUiStep], categories: &[ToolCategory], live: bool) -> String {
    if categories.is_empty() {
        return if steps.iter().any(|step| step.kind == StepKind::Result) {
            "Tool results".into()
        } else {
            "Thinking".into()
        };
    }
    // A settled lone shell call reads as the command itself.
    if let ([ToolCategory::Command], false) = (categories, live) {
        if let Some(step) = steps.iter().find(|step| step.kind == StepKind::Tool) {
            if !step.body.is_empty() {
                return preview(&Value::String(step.body.clone()));
            }
        }
    }
    sentence(categories, live)
}

fn working_line(snapshot: &NativeUiSnapshot, blocks: &[NativeUiBlock]) -> String {
    if let Some(NativeUiBlock::Run { steps, .. }) = blocks.last() {
        let running = steps.iter().rev().find(|step| {
            step.tool
                .as_ref()
                .is_some_and(|tool| tool.state == LineState::Running)
        });
        if let Some(step) = running {
            // The step id is `<message id>:tool:<position>`.
            let tool = step
                .id
                .rsplit_once(":tool:")
                .and_then(|(message, position)| {
                    let message = snapshot.messages.iter().find(|m| m.id == message)?;
                    message.tools.get(position.parse::<usize>().ok()?)
                });
            if let Some(tool) = tool {
                return activity(tool);
            }
        }
        if steps
            .last()
            .is_some_and(|step| step.kind == StepKind::Thinking)
        {
            return "Thinking".into();
        }
    }
    "Working…".into()
}

/// Ids of the blocks whose text contains `query`, case-insensitively, in transcript order.
pub fn find(
    snapshot: &NativeUiSnapshot,
    transcript: &NativeUiTranscript,
    query: &str,
) -> Vec<String> {
    let needle = query.trim().to_lowercase();
    if needle.is_empty() {
        return vec![];
    }
    let by_id: HashMap<&str, &NativeUiMessage> = snapshot
        .messages
        .iter()
        .map(|m| (m.id.as_str(), m))
        .collect();
    transcript
        .blocks
        .iter()
        .filter_map(|block| {
            let (id, text) = match block {
                NativeUiBlock::Message { id, .. } => {
                    let message = by_id.get(id.as_str())?;
                    (
                        id,
                        format!(
                            "{}\n{}",
                            message.text,
                            message.error.as_deref().unwrap_or("")
                        ),
                    )
                }
                NativeUiBlock::Run { id, steps, .. } => (
                    id,
                    steps
                        .iter()
                        .map(|step| {
                            let output = step.tool.as_ref().and_then(|tool| tool.output.as_deref());
                            format!("{}\n{}\n{}", step.label, step.body, output.unwrap_or(""))
                        })
                        .collect::<Vec<_>>()
                        .join("\n"),
                ),
            };
            text.to_lowercase().contains(&needle).then(|| id.clone())
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn message(id: &str, role: &str) -> NativeUiMessage {
        NativeUiMessage {
            id: id.into(),
            role: role.into(),
            ..Default::default()
        }
    }
    fn call(name: &str, input: &str, id: Option<&str>) -> NativeUiTool {
        NativeUiTool {
            name: name.into(),
            input: input.into(),
            id: id.map(Into::into),
            state: None,
        }
    }
    fn assistant(id: &str, tools: Vec<NativeUiTool>) -> NativeUiMessage {
        NativeUiMessage {
            tools,
            ..message(id, "assistant")
        }
    }
    fn result(id: &str, call: Option<&str>, text: &str, is_error: bool) -> NativeUiMessage {
        NativeUiMessage {
            text: text.into(),
            tool_call_id: call.map(Into::into),
            is_error,
            ..message(id, "toolResult")
        }
    }
    #[test]
    fn a_delivered_banner_in_a_user_row_becomes_a_sender_card_and_nothing_else_does() {
        let banner = crate::agent_mail::format_banner(
            &crate::agent_mail::Sender {
                label: "fix the parser",
                provider: "codex",
                session: "s-7",
            },
            crate::agent_mail::MailKind::Message,
            "m1",
            0,
            &crate::agent_mail::BodyText::Whole("found it"),
        );
        let mut from_peer = message("u1", "user");
        from_peer.text = banner.clone();
        let mut typed = message("u2", "user");
        typed.text = "hello".into();
        // Only a user row is an envelope: an assistant that quotes one is just talking.
        let mut quoted = message("a1", "assistant");
        quoted.text = banner;
        let transcript = project(&snapshot(vec![from_peer, quoted, typed], false));
        let senders: Vec<Option<String>> = transcript
            .blocks
            .iter()
            .map(|block| match block {
                NativeUiBlock::Message { sender, .. } => {
                    Some(sender.as_ref().map(|s| s.body.clone()).unwrap_or_default())
                }
                NativeUiBlock::Run { .. } => None,
            })
            .collect();
        assert_eq!(
            senders,
            [
                Some("found it".into()),
                Some(String::new()),
                Some(String::new())
            ]
        );
        let NativeUiBlock::Message { sender, .. } = &transcript.blocks[0] else {
            panic!("a message");
        };
        assert_eq!(sender.as_ref().unwrap().session.as_deref(), Some("s-7"));
        let wire = serde_json::to_value(&transcript.blocks).unwrap();
        assert_eq!(wire[0]["sender"]["label"], "fix the parser");
        assert!(wire[2].get("sender").is_none());
    }

    #[test]
    fn a_roster_is_drawn_after_the_block_holding_its_spawn_call_and_one_row_per_turn() {
        let mut snap = snapshot(
            vec![
                message("u1", "user"),
                assistant(
                    "a1",
                    vec![call("Agent", r#"{"description":"audit"}"#, Some("c1"))],
                ),
                result("r1", Some("c1"), "Async agent launched", false),
                assistant(
                    "a2",
                    vec![call("Agent", r#"{"description":"review"}"#, Some("c2"))],
                ),
                result("r2", Some("c2"), "Async agent launched", false),
                NativeUiMessage {
                    text: "waiting".into(),
                    ..message("a3", "assistant")
                },
            ],
            false,
        );
        let child =
            |id: &str, label: &str, state: &str, call: &str| crate::protocol::NativeUiSubagent {
                id: id.into(),
                label: label.into(),
                state: state.into(),
                tool_use_id: Some(call.into()),
                ..Default::default()
            };
        snap.subagents = vec![
            child("x", "audit", "working", "c1"),
            child("y", "review", "completed", "c2"),
            child("z", "lost one", "working", "gone"),
        ];
        let transcript = project(&snap);
        let rows = &transcript.subagents;
        assert_eq!(rows.len(), 2);
        // Both calls belong to the turn of u1: one row, after the block of the later call.
        assert_eq!(rows[0].turn, "u1");
        assert_eq!(
            rows[0]
                .agents
                .iter()
                .map(|a| a.id.as_str())
                .collect::<Vec<_>>(),
            ["x", "y"]
        );
        let run = transcript.blocks.iter().find_map(|block| match block {
            NativeUiBlock::Run { id, steps, .. }
                if steps.iter().any(|step| step.id == "a2:tool:0") =>
            {
                Some(id.clone())
            }
            _ => None,
        });
        assert_eq!(Some(rows[0].after.clone()), run);
        assert_eq!(rows[0].header.headline, "Kicked off 2 subagents");
        // The child whose spawn call is not in the history gets a row after the last block.
        assert_eq!((rows[1].turn.as_str(), rows[1].after.as_str()), ("", "a3"));
        assert!(project(&snapshot(vec![message("u", "user")], false))
            .subagents
            .is_empty());
    }

    fn snapshot(messages: Vec<NativeUiMessage>, running: bool) -> NativeUiSnapshot {
        NativeUiSnapshot {
            version: 1,
            revision: 1,
            pid: 1,
            provider_session_id: "s".into(),
            cwd: "/".into(),
            model: None,
            running,
            blocked: false,
            request: None,
            context: None,
            messages,
            truncated: false,
            can_load_older: false,
            transcript: None,
            ..Default::default()
        }
    }
    fn run(transcript: &NativeUiTranscript, index: usize) -> (&str, &[NativeUiStep]) {
        match &transcript.blocks[index] {
            NativeUiBlock::Run { summary, steps, .. } => (summary, steps),
            other => panic!("expected a run, got {other:?}"),
        }
    }

    #[test]
    fn folds_a_turn_into_prompt_run_answer_and_pairs_results_by_id() {
        let mut thinking = assistant(
            "a1",
            vec![call(
                "Read",
                r#"{"file_path":"/repo/src/lib.rs"}"#,
                Some("t1"),
            )],
        );
        thinking.thinking = "hm".into();
        let mut answer = message("a3", "assistant");
        answer.text = "done".into();
        let mut prompt = message("u", "user");
        prompt.text = "fix it".into();
        let transcript = project(&snapshot(
            vec![
                prompt,
                thinking,
                assistant(
                    "a2",
                    vec![
                        call("Bash", r#"{"command":"ls"}"#, Some("t2")),
                        call("Bash", r#"{"command":"pwd"}"#, Some("t3")),
                    ],
                ),
                // Results arrive out of order and name their call.
                result("r3", Some("t3"), "/repo", false),
                result("r1", Some("t1"), "file", false),
                result("r2", Some("t2"), "a b", true),
                answer,
            ],
            false,
        ));
        let kinds: Vec<_> = transcript
            .blocks
            .iter()
            .map(|block| matches!(block, NativeUiBlock::Run { .. }))
            .collect();
        assert_eq!(kinds, [false, true, false]);
        let (summary, steps) = run(&transcript, 1);
        assert_eq!(summary, "Read 1 file and ran 2 commands");
        assert_eq!(
            steps.iter().map(|s| s.kind).collect::<Vec<_>>(),
            [
                StepKind::Thinking,
                StepKind::Tool,
                StepKind::Tool,
                StepKind::Tool
            ]
        );
        assert_eq!(steps[1].label, "Read lib.rs");
        assert_eq!(
            steps[1].tool.as_ref().unwrap().output.as_deref(),
            Some("file")
        );
        assert_eq!(steps[2].label, "Ran ls");
        assert_eq!(steps[2].tool.as_ref().unwrap().state, LineState::Failed);
        assert_eq!(
            steps[3].tool.as_ref().unwrap().output.as_deref(),
            Some("/repo")
        );
        let NativeUiBlock::Run {
            failed,
            calls,
            turn,
            ..
        } = &transcript.blocks[1]
        else {
            unreachable!()
        };
        assert_eq!((*failed, *calls, turn.as_str()), (1, 3, "u"));
        assert!(transcript.working.is_none());
    }

    #[test]
    fn unnamed_results_answer_the_oldest_call_and_orphans_keep_their_row() {
        let transcript = project(&snapshot(
            vec![
                assistant(
                    "a",
                    vec![
                        call("bash", "echo 1", Some("x")),
                        call("bash", "echo 2", None),
                    ],
                ),
                result("r1", None, "1", false),
                // Names a call this history no longer holds: it must not take an unrelated call's place.
                result("r0", Some("gone"), "old", false),
                // A second result for the first call's id finds it already answered.
                result("r9", Some("x"), "again", false),
            ],
            false,
        ));
        let (_, steps) = run(&transcript, 0);
        assert_eq!(steps.len(), 4);
        assert_eq!(steps[3].body, "again");
        assert_eq!(steps[0].tool.as_ref().unwrap().output.as_deref(), Some("1"));
        assert_eq!(steps[0].tool.as_ref().unwrap().state, LineState::Completed);
        assert_eq!(steps[1].tool.as_ref().unwrap().state, LineState::Unfinished);
        assert_eq!(
            (steps[2].kind, steps[2].body.as_str()),
            (StepKind::Result, "old")
        );
        assert_eq!(steps[1].id, "a:tool:1");
    }

    #[test]
    fn states_follow_the_provider_then_the_result_then_the_turn() {
        let mut done = call("shell", "ls", Some("x"));
        done.state = Some(NativeUiToolState::Completed);
        let mut failed = call("shell", "false", Some("y"));
        failed.state = Some(NativeUiToolState::Failed);
        let mut live = call("shell", "sleep 9", Some("z"));
        live.state = Some(NativeUiToolState::Running);
        let messages = vec![assistant("a", vec![done, failed, live])];
        let states = |running| {
            let transcript = project(&snapshot(messages.clone(), running));
            run(&transcript, 0)
                .1
                .iter()
                .map(|s| s.tool.as_ref().unwrap().state)
                .collect::<Vec<_>>()
        };
        assert_eq!(
            states(true),
            [LineState::Completed, LineState::Failed, LineState::Running]
        );
        // A call the provider calls running, in a turn that has ended, is not claimed to run.
        assert_eq!(
            states(false),
            [
                LineState::Completed,
                LineState::Failed,
                LineState::Unfinished
            ]
        );
    }

    #[test]
    fn rows_name_the_target_in_the_right_tense() {
        let line =
            |name: &str, input: &str, state| super::line(&call(name, input, None), state).label;
        assert_eq!(
            line(
                "Edit",
                r#"{"file_path":"/a/b/c.rs","old_string":"x"}"#,
                LineState::Running
            ),
            "Editing c.rs"
        );
        assert_eq!(
            line(
                "edit",
                r#"{"path":"crates/x/Cargo.toml","edits":[]}"#,
                LineState::Completed
            ),
            "Edited Cargo.toml"
        );
        assert_eq!(
            line("Read", r#"{"file_path":"/nope"}"#, LineState::Failed),
            "Tried to read nope"
        );
        assert_eq!(
            line(
                "Grep",
                r#"{"pattern":"TODO","path":"src"}"#,
                LineState::Completed
            ),
            "Searched TODO"
        );
        assert_eq!(
            line(
                "shell",
                "/bin/zsh -lc 'cargo test -p perch-core'",
                LineState::Completed
            ),
            "Ran cargo test -p perch-core"
        );
        assert_eq!(
            line(
                "Bash",
                r#"{"command":"ls","description":"List"}"#,
                LineState::Running
            ),
            "Running ls"
        );
        assert_eq!(
            line(
                "WebFetch",
                r#"{"url":"https://example.com/a"}"#,
                LineState::Completed
            ),
            "Fetched example.com/a"
        );
        assert_eq!(
            line(
                "mcp__chrome_devtools__take_snapshot",
                "{}",
                LineState::Completed
            ),
            "Chrome devtools: take snapshot"
        );
        assert_eq!(
            line(
                "file changes",
                r#"[{"path":"a.txt"}]"#,
                LineState::Completed
            ),
            "Edited a.txt"
        );
        assert_eq!(
            line(
                "Agent",
                r#"{"description":"Explore","prompt":"p"}"#,
                LineState::Completed
            ),
            "Subagent Explore"
        );
        // An input with nothing to name says only the tool's name, never a slice of its JSON.
        assert_eq!(
            line(
                "AskUserQuestion",
                r#"{"questions":[{"header":"Colour"}]}"#,
                LineState::Running
            ),
            "AskUserQuestion"
        );
    }

    #[test]
    fn a_clipped_input_still_names_its_file() {
        let clipped = r#"{"content":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","file_path":"/repo/notes/out.md","old"#;
        let label = super::line(&call("Write", clipped, None), LineState::Completed).label;
        assert_eq!(label, "Edited out.md");
    }

    #[test]
    fn a_landed_edit_carries_its_card_and_a_rejected_one_does_not() {
        let edit = r#"{"file_path":"/repo/a.ts","old_string":"was","new_string":"now"}"#;
        let mut landed = result("r1", Some("1"), "updated", false);
        landed.edit_patch = Some(crate::protocol::NativeUiEditPatch {
            file_path: Some("/repo/a.ts".into()),
            hunks: vec![crate::protocol::NativeUiEditHunk {
                old_start: 7,
                old_lines: 1,
                new_start: 7,
                new_lines: 1,
                lines: vec!["-was".into(), "+now".into()],
            }],
        });
        let transcript = project(&snapshot(
            vec![
                assistant("a1", vec![call("Edit", edit, Some("1"))]),
                landed,
                assistant("a2", vec![call("Edit", edit, Some("2"))]),
                result("r2", Some("2"), "not found", true),
                assistant("a3", vec![call("Edit", edit, Some("3"))]),
            ],
            false,
        ));
        let (_, steps) = run(&transcript, 0);
        let cards = |index: usize| steps[index].tool.as_ref().unwrap().edit.as_ref();
        // The resolved hunks win over the snippet pair and carry real positions.
        let first = &cards(0).unwrap()[0];
        assert!(first.line_numbers_known);
        assert_eq!(first.lines[0].old_line_number, Some(7));
        assert_eq!((first.added, first.removed), (1, 1));
        // A rejected call and one nobody answered keep their plain rows.
        assert!(cards(1).is_none() && cards(2).is_none());
        assert_eq!(steps[1].tool.as_ref().unwrap().state, LineState::Failed);
    }

    #[test]
    fn each_turn_rolls_up_its_landed_edits_after_its_last_block() {
        let edit = |path: &str| {
            format!(r#"{{"file_path":"{path}","old_string":"a","new_string":"b\nc"}}"#)
        };
        let mut first = message("u1", "user");
        first.text = "fix".into();
        let mut second = message("u2", "user");
        second.text = "again".into();
        let mut done = message("done", "assistant");
        done.text = "done".into();
        let transcript = project(&snapshot(
            vec![
                // Before any prompt: no known turn, so not rolled up.
                assistant("x", vec![call("Edit", &edit("/r/orphan.ts"), Some("0"))]),
                result("r0", Some("0"), "ok", false),
                first,
                assistant("a1", vec![call("Edit", &edit("/r/a.ts"), Some("1"))]),
                result("r1", Some("1"), "ok", false),
                assistant("a2", vec![call("Edit", &edit("/r/a.ts"), Some("2"))]),
                result("r2", Some("2"), "ok", false),
                assistant("a3", vec![call("Edit", &edit("/r/rejected.ts"), Some("3"))]),
                result("r3", Some("3"), "nope", true),
                done,
                second,
                assistant("a4", vec![call("Edit", &edit("/r/b.ts"), Some("4"))]),
                result("r4", Some("4"), "ok", false),
            ],
            false,
        ));
        let diffs = &transcript.turn_diffs;
        assert_eq!(diffs.len(), 2);
        assert_eq!(diffs[0].turn, "u1");
        assert_eq!(diffs[0].after, "done");
        assert_eq!(diffs[0].files.len(), 1);
        assert_eq!(diffs[0].files[0].path, "/r/a.ts");
        assert_eq!((diffs[0].added, diffs[0].removed), (4, 2));
        assert_eq!(diffs[0].files[0].edits.len(), 2);
        // A turn that ends in a run is drawn after that run.
        assert_eq!(diffs[1].turn, "u2");
        assert_eq!(diffs[1].after, "a4:tool:0");
        assert!(project(&snapshot(vec![], false)).turn_diffs.is_empty());
    }

    #[test]
    fn only_the_newest_edit_cards_keep_their_rows_when_the_history_is_large() {
        let write = |rows: usize| {
            serde_json::json!({"file_path": "/repo/a.ts", "content": "x\n".repeat(rows)})
                .to_string()
        };
        // A card holds at most MAX_EDIT_LINES rows, so three of them pass the shared budget.
        let big = write(1_900);
        let transcript = project(&snapshot(
            vec![
                assistant("a1", vec![call("Write", &big, Some("1"))]),
                result("r1", Some("1"), "ok", false),
                assistant("a2", vec![call("Write", &big, Some("2"))]),
                result("r2", Some("2"), "ok", false),
                assistant("a3", vec![call("Write", &big, Some("3"))]),
                result("r3", Some("3"), "ok", false),
            ],
            false,
        ));
        let (_, steps) = run(&transcript, 0);
        let kept = |index: usize| steps[index].tool.as_ref().unwrap().edit.is_some();
        assert!(!kept(0) && kept(1) && kept(2));
    }

    /// `cargo test -p perch-core visuals` runs it with the rest of `perch show`.
    mod visuals {
        use super::*;

        #[test]
        fn places_a_visual_after_the_live_run_block() {
            let visual = |id: &str, after: &str| crate::protocol::NativeUiVisual {
                id: id.into(),
                after: after.into(),
                kind: "picture".into(),
                title: id.into(),
                width: None,
                height: None,
                path: None,
            };
            let mut ask = message("u1", "user");
            ask.text = "chart it".into();
            let mut said = message("a1", "assistant");
            said.text = "Making the chart.".into();
            let running = snapshot(
                vec![
                    ask.clone(),
                    said.clone(),
                    assistant("a2", vec![call("Bash", "perch show chart.png", Some("1"))]),
                ],
                true,
            );
            // Mid-turn: the run that holds the call, not the message before it.
            let live = project(&running);
            assert_eq!(visual_anchor(&live), "a2:tool:0");
            // Between turns, or from a plain shell: after the last block of the latest turn.
            let mut reply = message("a3", "assistant");
            reply.text = "Here it is.".into();
            let idle = project(&snapshot(
                vec![ask.clone(), said.clone(), reply.clone()],
                false,
            ));
            assert_eq!(visual_anchor(&idle), "a3");
            assert_eq!(visual_anchor(&project(&snapshot(vec![], false))), "");

            // Each is kept after its block; one after a block this snapshot does not hold is left out, and one shown
            // before the chat had a snapshot is placed after the run that showed it, else drawn at the end.
            let mut later = project(&snapshot(
                vec![
                    ask,
                    said,
                    assistant("a2", vec![call("Bash", "perch show chart.png", Some("1"))]),
                    result("r1", Some("1"), "Shown", false),
                    reply,
                ],
                false,
            ));
            let pinned = place_visuals(
                &mut later,
                vec![
                    visual("v1", "a2:tool:0"),
                    visual("v2", "gone"),
                    visual("v3", ""),
                ],
            );
            // No run here names v3 (another conversation's, or a script's): nothing kept for it.
            assert!(pinned.is_empty());
            let kept: Vec<(&str, &str)> = later
                .visuals
                .iter()
                .map(|v| (v.id.as_str(), v.after.as_str()))
                .collect();
            assert_eq!(kept, [("v1", "a2:tool:0"), ("v3", "")]);
            // One shown while no one watched the chat lands in its own turn, after the run that showed it, not at the
            // end below later turns.
            let mut ask2 = message("u2", "user");
            ask2.text = "and another".into();
            let mut done = message("a5", "assistant");
            done.text = "Done.".into();
            let mut history = project(&snapshot(
                vec![
                    message("u1", "user"),
                    assistant(
                        "a2",
                        vec![call(
                            "Bash",
                            "perch show out/chart.png --title Latency",
                            Some("1"),
                        )],
                    ),
                    result("r1", Some("1"), "Shown", false),
                    message("a3", "assistant"),
                    ask2,
                    assistant("a4", vec![call("Bash", "ls", Some("2"))]),
                    result("r2", Some("2"), "x", false),
                    done,
                ],
                false,
            ));
            let shown = crate::protocol::NativeUiVisual {
                path: Some("out/chart.png".into()),
                ..visual("v5", "")
            };
            let titled = visual("Latency", "");
            assert_eq!(
                place_visuals(&mut history, vec![shown, titled]),
                [
                    ("v5".to_string(), "a2:tool:0".to_string()),
                    ("Latency".to_string(), "a2:tool:0".to_string())
                ]
            );
            // With no blocks yet there is nowhere to keep it: it is drawn at the end until there is.
            let mut empty = project(&snapshot(vec![], false));
            assert!(place_visuals(&mut empty, vec![visual("v4", "")]).is_empty());
            assert_eq!(empty.visuals[0].after, "");
            let json = serde_json::to_value(&later).unwrap();
            assert_eq!(json["visuals"][0]["after"], "a2:tool:0");
            assert!(json["visuals"][0].get("width").is_none());
            // None to place: the field is left out, as an older core sends it.
            assert!(serde_json::to_value(&live)
                .unwrap()
                .get("visuals")
                .is_none());
        }
    }

    #[test]
    fn an_input_reads_as_lines_not_json() {
        let value = serde_json::json!({"file_path":"a.rs","old":"x\ny","n":3,"edits":[{"find":"p"}],"none":null});
        assert_eq!(
            readable(&value),
            // Keys keep the order the agent wrote them in (serde_json's `preserve_order`, which merman turns on).
            "file_path: a.rs\nold:\n  x\n  y\nn: 3\nedits:\n  -\n    find: p\nnone: -"
        );
    }

    #[test]
    fn plan_calls_read_as_their_changes_and_the_latest_list_is_docked() {
        let todos = |content: &str, status: &str| {
            format!(r#"{{"todos":[{{"content":"{content}","status":"{status}"}}]}}"#)
        };
        let snap = snapshot(
            vec![
                assistant(
                    "a1",
                    vec![call("TodoWrite", &todos("Test", "pending"), Some("1"))],
                ),
                result("r1", Some("1"), "ok", false),
                assistant(
                    "a2",
                    vec![call("TodoWrite", &todos("Test", "completed"), Some("2"))],
                ),
                result("r2", Some("2"), "ok", false),
                // Rejected: neither a change nor the docked list.
                assistant(
                    "a3",
                    vec![call("TodoWrite", &todos("Other", "pending"), Some("3"))],
                ),
                result("r3", Some("3"), "denied", true),
            ],
            false,
        );
        let transcript = project(&snap);
        let (_, steps) = run(&transcript, 0);
        assert_eq!(steps[0].body, "Added Test");
        assert_eq!(steps[1].body, "Completed Test");
        assert!(steps[2].body.contains("content: Other") && !steps[2].body.contains('{'));
        let docked = transcript.tasks.unwrap();
        assert_eq!(docked.tasks.len(), 1);
        assert_eq!(docked.tasks[0].content, "Test");
        assert!(project(&snapshot(vec![], false)).tasks.is_none());
    }

    #[test]
    fn the_run_header_follows_the_work_and_its_tense() {
        let steps = |tools: Vec<NativeUiTool>, running| {
            let transcript = project(&snapshot(vec![assistant("a", tools)], running));
            run(&transcript, 0).0.to_string()
        };
        let mixed = || {
            vec![
                call("Read", "{}", None),
                call("Grep", r#"{"pattern":"x"}"#, None),
                call("Read", "{}", None),
                call("Bash", "ls", None),
                call("Bash", "pwd", None),
            ]
        };
        assert_eq!(
            steps(mixed(), false),
            "Read 2 files, searched 1 time, and ran 2 commands"
        );
        assert_eq!(
            steps(mixed(), true),
            "Reading 2 files, searching 1 time, and running 2 commands"
        );
        assert_eq!(
            steps(
                vec![call("Bash", r#"{"command":"cargo fmt --check"}"#, None)],
                false
            ),
            "cargo fmt --check"
        );
        assert_eq!(
            steps(vec![call("Bash", "ls", None)], true),
            "Running 1 command"
        );
    }

    #[test]
    fn an_agent_tool_call_is_a_subagent_never_just_an_agent() {
        let steps = |name: &str, running| {
            let tools = vec![call(name, r#"{"description":"audit","prompt":"p"}"#, None)];
            run(&project(&snapshot(vec![assistant("a", tools)], running)), 0)
                .0
                .to_string()
        };
        assert_eq!(steps("Agent", false), "Started 1 subagent");
        assert_eq!(steps("Task", true), "Starting 1 subagent");
    }

    #[test]
    fn the_live_line_names_what_runs_and_hides_while_a_person_is_needed() {
        let mut snap = snapshot(
            vec![assistant(
                "a",
                vec![call("Bash", r#"{"command":"npm test"}"#, Some("1"))],
            )],
            true,
        );
        assert_eq!(project(&snap).working.as_deref(), Some("Running npm test"));
        snap.messages[0].tools[0].name = "Read".into();
        snap.messages[0].tools[0].input = r#"{"file_path":"/a/b.rs"}"#.into();
        assert_eq!(
            project(&snap).working.as_deref(),
            Some("Running Read /a/b.rs")
        );
        snap.messages = vec![NativeUiMessage {
            thinking: "hm".into(),
            ..message("t", "assistant")
        }];
        assert_eq!(project(&snap).working.as_deref(), Some("Thinking"));
        snap.messages = vec![message("u", "user")];
        assert_eq!(project(&snap).working.as_deref(), Some("Working…"));
        snap.blocked = true;
        assert_eq!(project(&snap).working, None);
        snap.blocked = false;
        snap.running = false;
        assert_eq!(project(&snap).working, None);
    }

    #[test]
    fn text_the_agent_wrote_stays_visible_and_starts_a_new_run_after_it() {
        let mut first = assistant("a1", vec![call("Read", "{}", None)]);
        first.text = "Checking.".into();
        let mut second = assistant("a2", vec![call("Edit", "{}", None)]);
        second.text = "Now editing.".into();
        let errored = NativeUiMessage {
            error: Some("boom".into()),
            ..message("e", "assistant")
        };
        let transcript = project(&snapshot(vec![first, second, errored], true));
        let shape: Vec<_> = transcript
            .blocks
            .iter()
            .map(|b| matches!(b, NativeUiBlock::Run { .. }))
            .collect();
        assert_eq!(shape, [false, true, false, true, false]);
        // Only the trailing block is live.
        let live: Vec<_> = transcript
            .blocks
            .iter()
            .map(|b| match b {
                NativeUiBlock::Message { live, .. } | NativeUiBlock::Run { live, .. } => *live,
            })
            .collect();
        assert_eq!(live, [false, false, false, false, true]);
    }

    #[test]
    fn find_matches_messages_and_what_is_inside_runs() {
        let mut prompt = message("u", "user");
        prompt.text = "Fix the Parser".into();
        let mut answer = message("z", "assistant");
        answer.text = "done".into();
        let snap = snapshot(
            vec![
                prompt,
                assistant(
                    "a1",
                    vec![call("Bash", r#"{"command":"grep parser src"}"#, Some("1"))],
                ),
                result("r", Some("1"), "src/Parser.rs", false),
                answer,
            ],
            false,
        );
        let transcript = project(&snap);
        assert_eq!(find(&snap, &transcript, "PARSER"), ["u", "a1:tool:0"]);
        assert_eq!(find(&snap, &transcript, "  "), Vec::<String>::new());
        assert_eq!(find(&snap, &transcript, "nothing"), Vec::<String>::new());
    }

    #[test]
    fn login_shell_wrappers_come_off_only_around_one_quoted_word() {
        assert_eq!(
            unwrap_login_shell(r#"/bin/zsh -lc "echo \"hi\" && ls""#),
            r#"echo "hi" && ls"#
        );
        assert_eq!(unwrap_login_shell("bash -c 'a'\"'\"'b'"), "a'b");
        assert_eq!(unwrap_login_shell("bash -c 'a' | wc"), "bash -c 'a' | wc");
        assert_eq!(unwrap_login_shell("ls -la"), "ls -la");
    }
}
