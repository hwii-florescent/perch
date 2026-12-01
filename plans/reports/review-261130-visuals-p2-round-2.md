# Review round 2: phase-visuals-phase-2-perch-show-pictures against main

pi (openai-codex/gpt-6.2-sol) failed before reviewing: "Codex error: The usage limit has been reached".
The fallback reviewer was Claude Code's `code-review` skill at high effort on `main...HEAD` (commits through 98b0c8dc),
with the review-gate prompt plus the lead's request to check that native SVG drawing reads no local file an SVG names.

## Findings (as reported, most severe first)

1. **Important. `crates/perch-core/src/server/visuals.rs:77`.** A remote host's `perch show` succeeds on that host, and the
   hub forwards its snapshot unchanged (`hub.rs`). The browser then asks the hub's own `visual?id=`, gets a 404, and the
   row says "This picture is no longer available."
2. **Important. `packages/web/src/markdown.ts:37`.** In `/url\s*\(\s*["']?\s*(?!#)/i`, the optional quote matches nothing
   and the lookahead then sees the quote. So `url("#g")`, `url('#g')` and `url( #g)` are treated as fetching, and a
   reply's SVG gradients, clips and masks disappear.
3. **Important. `crates/perch-core/src/visuals.rs:55`.** A picture cut short, or one whose size cannot be read, is accepted,
   kept and counted toward the caps, then shows as "no longer available". The 16-megapixel check is skipped when the
   size cannot be read.
4. **Nit. `crates/perch-native/src/mods/chat_visuals.rs:104`.** When no core is attached yet, a visual is stored as Failed
   and stays blank while its row is mounted.
5. **Nit. `crates/perch-core/src/server/visuals.rs:84`.** A show that fails validation still waits up to 1.5 s for the
   anchor.
6. **Nit. `crates/perch-core/src/server/native_ui.rs:1056`.** `republish` sends the latest snapshot without the observer
   callback's owner, current-agent and session checks.
7. **Nit. `crates/perch-core/src/server/native_ui.rs:1042`.** A visual shown before the observer has any snapshot is
   anchored to "" and stays at the end of the conversation.
8. **Nit. `crates/perch-core/src/visuals.rs:253`.** The 120-character title check runs before control characters are
   written out, so a kept title can be about ten times longer.
9. **Nit. `crates/perch-core/src/server/native_ui.rs:301`.** Each snapshot sent to viewers runs a `visuals_of` query.
10. **Nit. `packages/web/src/stock-ui/chat/Attachments.tsx:92`.** `VisualRow` has two JSDoc blocks.

The reviewer confirmed finding 2 by running the regex. The other findings come from reading the code.

VERDICT: REQUEST_CHANGES

## Response

- **Fixed: 1, 2, 3, 4, 8 and 10.**
  - Finding 1: the hub now clears `transcript.visuals` from a remote core's snapshots. Test:
    `hub::runtime::tests::a_remote_snapshot_reaches_viewers_without_its_visuals`.
  - Finding 2: the regex is now `/url\s*\((?!\s*["']?\s*#)/i`. Quoted and spaced `url(#id)` forms are tested.
  - Finding 3: a picture must be whole (PNG ends with IEND, JPEG with EOI, GIF with its trailer, WebP's RIFF size fits)
    and its size must be readable. Otherwise it is refused as "cut short or damaged".
  - Finding 4: with no core attached, no state is kept, so the next draw retries.
  - Finding 8: the title is counted in its written-out form.
  - Finding 10: the two JSDoc blocks are merged.
- **Not changed: 5, 6, 7 and 9**, with these reasons:
  - Finding 5: while `perch show` runs, the step is live, so the wait ends at once once the observer sees it. The full
    1.5 s applies only to a refused show between turns.
  - Finding 6: the stale window is one snapshot that a bridge already published. The next hook replaces it.
  - Finding 7: "after nothing: drawn at the end" is the documented placement when no snapshot exists. A first-poll race
    needs a hook signal (see the `ponytail:` note in `visual_anchor`).
  - Finding 9: `chat_visuals_session` indexes `session_id`, so the query is an index lookup that returns no rows for most
    sessions.
