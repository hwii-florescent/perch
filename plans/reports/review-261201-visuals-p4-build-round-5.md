# Build review, round 5

pi (openai-codex/gpt-6.2-sol), 17:46 UTC: `Codex error: The usage limit has been reached`. The fallback ran instead:
Claude's `code-review` skill at high effort, on the branch against main (commits through d0bb2e4d). Its findings
follow, most severe first. Each is followed by my reading of it. Per the lead's instruction, the report ends with this
round, so none of the findings is fixed on the branch.

The reviewer also ran two probes. usvg 0.46 with only Inter draws Chinese and emoji labels as filled boxes. latex-rust
2.1.1 refuses anything nested deeper than 32 levels, so 16 KiB of nested input neither hangs nor crashes. The branch's
focused tests pass, and web and native picked the same blocks in 17 tricky Markdown cases.

1. **Important. `crates/perch-core/src/diagrams.rs:301`: a label with characters Inter lacks is drawn as boxes,
   and served as a success.** Examples are CJK, emoji and other scripts. The rewrite loads only Inter, so each missing
   character becomes Inter's `.notdef` box. Either fix is a decision for the owner, so it stays open:
   - check each label's characters against Inter and refuse with 422, so the client shows the code; or
   - bundle a fallback font, which costs size.

   My reading: valid. The reviewer reproduced it with a probe.

2. **Important. `packages/web/src/views/nativeChat/ChatDiagram.tsx:13`: the theme comes from `<html>` only.** A layout
   node with its own look sets `color-scheme` on itself (`LayoutRoot.tsx:193`, `lookVars(node, true)`). A diagram there
   is drawn for the app's side, and a dark formula on a light node is nearly invisible.

   My reading: valid. I confirmed `lookVars` sets `color-scheme` on non-root nodes.

3. **Important. `crates/perch-native/src/mods/chat_visuals.rs:342`: slow blocks deep in a long reply can stay as
   code.** Native sends every slot's fetch at once, and the core converts one block at a time. A request still queued
   after `REPLY_TIMEOUT` (15 s) becomes `Failed` and shows code. Nothing redraws the window when `RETRY_AFTER` ends, so
   it stays code until something else repaints.

   My reading: valid. No timer redraws a `Failed` slot. Caching refusals in round 4 makes a reopened chat fast, but not
   its first open.

4. **Nit. `crates/perch-core/src/diagrams.rs:114`: a diagram that missed the 2 s deadline only because the machine was
   busy is cached as a 422 and stays code.** It lasts until it leaves the cache.

   My reading: this is the trade-off of the lead's round-4 instruction to cache refusals, deadline ones above all. It is
   for the lead to decide. The options are a short time-to-live for deadline refusals, or a retryable status.

5. **Nit. `packages/web/src/views/nativeChat/ChatDiagram.tsx:26`: web and phone never retry a failed load.** A 5xx or
   a relay drop leaves the block as code while the message stays mounted. Native retries after `RETRY_AFTER`.

   My reading: valid.

6. **Nit. `crates/perch-native/src/mods/chat_visuals.rs:371`: 401, 403 and 404 are also treated as final.**

   My reading: this follows the lead's round-4 instruction ("treat any 4xx as final"), with 408 and 429 excepted. It is
   for the lead to decide whether it should be 422 and 414 only.

7. **Nit. `crates/perch-core/src/native_ui/transcript.rs:1806`: `preserve_order` reaches every `serde_json::Value` map.**

   My reading: already known and recorded in the phase file. Round 4 found nothing that hashes serialized JSON. Not
   re-audited.

8. **Nit. `packages/web/src/views/nativeChat/ChatMarkdown.tsx:40`: `/mermaid|math/` matches any message that mentions
   "mathematics".** Such a message is lexed a second time on every streaming update, and native's `uiSegments` has the
   same loose check.

   My reading: valid, and cheap to fix by testing for a fence opener instead.

VERDICT (fallback, by its findings): REQUEST_CHANGES
