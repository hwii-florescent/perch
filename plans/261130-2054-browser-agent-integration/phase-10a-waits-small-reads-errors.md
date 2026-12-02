---
phase: 10A
title: "Waits, small reads and one error shape"
status: in-progress
priority: P2
effort: "5 to 7 days"
dependencies: [2, 3]
---

# Phase 10A: Waits, small reads and one error shape

Status: in progress, not reviewed, 2026-12-02. Steps 1 to 8 are built in the core, the page script and the window's
capability, with tests in `perch-core` (a stand-in window, not WebKit). Left to do:

- `crates/perchd/src/agent_cli.rs`: the flags (bodies: `until`, `expect`, `timeout`, `find`, `full`, `errors`), the failure
  printed in text, exit 1 on `not_met` and on an older core. Until then no agent can reach the new options.
- `crates/perchd/src/guide.rs`, `docs/ARCHITECTURE.md`, and the pointer in the computer-use plan's `research-ai-use.md`.
- The WebKit probe checks: the changed `browser_agent_page.js` has not run in a real page yet.
- The wider checks (`perchd`, `perch-native`, clippy) and the review gate.

An agent can wait for a result instead of looping, act and wait in one call, read a big page without a refusal, learn
from every failure whether anything happened and what to run next, and never act on a control that changed under its
ref. Approved in DECISIONS 2026-12-02; the reasons and the comparison are in
[research-replace-playwright.md](research-replace-playwright.md) ("Fit for an AI", jobs 4 to 6). `perch browser do`
is not in this phase: it is built with `perch computer do`.

## The shape shared with computer use

Browser and computer use answer in one shape, so an agent learns it once. It lives in
`crates/perch-core/src/agent_answer.rs`, beside `untrusted.rs`: pure, with no browser or app words in it. Computer use
(`plans/261130-2136-computer-use/`, phases 2 to 4) uses it as it is and adds its own codes.

| Part | Fields and words |
|---|---|
| A failure | `code`, `error` (one sentence), `sent` (`no`, `yes`, `unknown`), `retry` (`safe`, `look_first`), `next` (one read-only command), and `shows` when the page or app has something to say, inside the untrusted envelope |
| A wait after an action | `--expect <text>` or `--expect-gone <ref>`, `--timeout <ms>` (10 s by default, 120 s at most); the answer's `expect` is `met`, `already_true` or `not_met` |
| A wait alone | `wait --text <text>` or `--gone <ref>`, `--timeout <ms>`; past it the failure `wait_timeout` |
| A cut read | about 20,000 characters (`FIRST_READ`), `complete: false`, `leftOut` by kind (`controls`, `headings`, `text`, `other`), `next` |

- `sent` says whether anything was delivered that could change the page or app. A read is always `no`. `yes`: the
  window said the action ran, and something after it failed. `unknown`: no answer came back. `retry` follows from it:
  `safe` only for `no`.
- `next` is only ever a read. It never repeats an action, asks for a new grant or goes round a refusal. It holds only a
  page id and a ref that Perch checked, never page text.
- The browser adds conditions that only pages have: `--ref`, `--url` and `--load` on `wait`, and `--expect-ref`,
  `--expect-new-url` and `--expect-load` on actions. `--expect-url` already exists and means where the page must be
  *before* the action, so the address to wait for has another name.
- `mayHaveStarted` stays in the JSON of action failures for callers that read it today.

## Files to touch

- Create `crates/perch-core/src/agent_answer.rs` (above), with the picker of a first read (step 2) over plain items, so
  an app's tree can use it.
- Modify `crates/perch-core/src/browser_agent.rs` and `browser_agent/capture.rs`: the conditions, the options, the cut
  reads, `--find`, the console filter, the next command of each code, the role and name an action sends along.
- Modify `crates/perch-core/src/browser_agent_page.js`: `text` with `until`, the role and name check in `act`, and cut
  answers in place of `too_large`.
- Modify `crates/perch-core/src/server/browser_agent.rs`: the wait loop, act and wait, what each run was shown, the
  failure fields, `--full` files.
- Modify `crates/perch-native/src/client.rs` (the window says `browser.checks.v1`); `own_script` needs no new verb.
- Modify `crates/perchd/src/agent_cli.rs` (flags, the failure in text, the exit code) and `crates/perchd/src/guide.rs`.
- Modify `docs/ARCHITECTURE.md` and the computer-use plan (where the shape lives).

## Steps

1. **One failure shape.** `Refusal` carries `sent`, an optional `next` and an optional `shows`. `/agent/browser` adds the
   fields to every refusal, and the CLI prints them in text as well as in `--json`:
   `code`, `sent`, `retry`, `next`. One table gives each code its next command, and a test walks every code.
2. **A small first read.** `snapshot` prints the whole tree while it fits `FIRST_READ`. Past that it prints, in order,
   the focused control, an open dialog, then the controls and headings, until it is full. Controls that share a role and
   name say what tells them apart: their row's text, or the text just before them. It says `complete: false`, what it left
   out and the next command: `--within` the largest part that holds the first thing left out and still fits, else
   `--full`. `--interactive`, `--within` and `--depth` narrow as today and are cut the same way. `--changes` and `text` are
   cut at the same size. Nothing is refused for size.
3. **`snapshot --find <text>`** keeps the lines whose name or value holds the text in any case, with their ancestors and
   the rest of their row. **`--full`** (`snapshot`, `text`) writes everything to a file under `~/.perch/browser-reads/`,
   inside the envelope, readable by this user only, swept after 24 h like the pictures, and prints its path.
4. **`console --errors` and `console --find <text>`** keep only errors, or entries holding the text.
5. **Waiting.** `wait` takes exactly one of `--text`, `--gone`, `--ref`, `--url`, `--load` (or `--shown`, unchanged). All
   but `--shown` read the page, so they need the same grant as `text`, ask for it first, and check it, the run and Stop
   again at every look. The core looks every 250 ms, then every second, through the window's `text` read.
   - `--text`: the text `perch browser text` shows holds it, in any case, with white space as one space. The page
     answers with the words around each place it found, and the core looks again in the redacted words. So a wait can
     never test a secret query value one letter at a time. Field values are never searched.
   - `--gone`: the element left the page, is hidden, or reads something else than the run was shown.
   - `--ref`: the element is shown and not disabled.
   - `--url`: the page is at that address (as `--expect-url` compares) or, for one that starts with `/`, at that path.
   - `--load`: the document has loaded.
   A page that is on a site without a grant, or does not answer, is looked at again until the time is up.
6. **Act and wait.** Every action takes one `--expect…`. The condition is checked just before the action: if it holds,
   the answer is `already_true`, which proves nothing. The wait starts when the action answered, with its own time. A verb
   that goes somewhere (`open`, `goto`, `back`, `forward`, `reload`) is not checked before: its condition counts only once
   the page moved. `not_met` is an answer, with what changed, `sent: yes` and the next command; the CLI prints it and
   exits 1, so an `&&` chain stops. The action is never repeated.
7. **The ref still names the same control.** The core remembers the role and name each ref was last printed with, per run
   and document, across narrower reads. An action sends them, and the page compares them in the same step that acts. If
   they differ, nothing happens, and `stale_ref` says what the ref reads now and names the one control that reads as
   before, if there is exactly one. Perch never acts on that match by itself.
8. **Older windows.** A window without `browser.checks.v1` would drop the check and the conditions silently. An action on
   a ref and a wait that reads the page are refused there (`window_too_old`). An older core that answers an action
   without `expect` makes the CLI say that it did not wait.
9. **Guide and docs.** `perch guide browser` teaches the wait, `--expect`, the cut read and the failure fields.
   ARCHITECTURE says "cut and marked" where it said "refused rather than cut".

## Validation

- `cargo test -p perch-core agent_answer`: the words, `retry`, the picker's order, its size, its counts and its next.
- `cargo test -p perch-core browser_agent`: conditions and which verbs take them; text matched only in redacted words;
  every code's `next` is a read; a cut read, `--find`, `--full`, the console filter; `met`, `already_true`, `not_met`;
  no second action on a timeout; Stop and a lost grant end a wait; refs of two reads both work; a changed label sends
  nothing more; an older window is refused.
- `cargo test -p perchd agent_cli guide`: flags, the printed failure, exit 1 on `not_met` and on an older core.
- `PERCH_WEBKIT_PROBE=1 cargo test -p perch-native --test browser_webkit`: in a real WebKit view, text that comes later,
  an element that goes, a button that becomes enabled, a relabelled row (nothing clicked, the match named), and a page
  past the old limits read in part.
- `cargo test -p perch-native --lib browser`, `frames_match_the_core_protocol`, `cargo fmt --check`, `cargo clippy
  --workspace --all-targets`.

## Risks

- The cut read can hide the control the agent needs. It says so and names the next command.
- A label with a live count ("Inbox (3)") answers `stale_ref` when the count moves. It costs one more turn and shows the
  new label, after which the ref works again.
- `--expect` proves what it names and nothing else. The guide says to choose something that only the result shows.
