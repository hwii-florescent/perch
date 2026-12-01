# Review, browser phase 4, round 3

Reviewer: pi, `openai-codex/gpt-6.2-sol`, thinking high (it answered this round). Its reply follows verbatim; after it,
what each finding came to.

Request changes. Design mode can save the entire viewport instead of the selected element, and Context Bridge can send pictures the person did not review.

### Blockers

- **BLOCKER — `crates/perch-native/src/browser/design.rs:330`** — The picker crops using `element["ref"]`, but the real `details` reply omits `ref` (`crates/perch-core/src/browser_agent_page.js:516`). The resulting `null` makes the `box` verb select the whole viewport. Picking a small Save button can therefore save unrelated private content elsewhere on the page. The fake engine supplies the missing ref, and the WebKit probe only checks that the PNG is nonempty, not that it is cropped.
- **BLOCKER — `crates/perch-core/src/browser_notes.rs:269`** — HTML snippets can retain credentials that the separate attribute map correctly redacts. The page script escapes query separators as `&amp;`; the Rust sanitizer checks the escaped attribute without decoding it. A link with an ordinary query parameter followed by a token parameter can therefore send the token in the HTML snippet even though the same `href` is redacted elsewhere. Page titles also bypass URL redaction (`crates/perch-core/src/server/browser_notes.rs:235`).

### Important

- **IMPORTANT — `packages/web/src/stock-ui/context-bridge/main.tsx:126`** — Send is enabled while pictures are still loading. It also shows only the drawing *or* original for each note, but the packet exposes both paths. Those paths are stable and the digest hashes only the Markdown (`crates/perch-core/src/context_bridge.rs:213`), so a drawing changed in another window can pass the digest check and reach the agent without being shown. Picture references also appear under “Your notes” (`crates/perch-core/src/browser_notes.rs:714`), without saying that the pixels and any text in them are untrusted page content.
- **IMPORTANT — `crates/perch-core/src/server/context_bridge.rs:254`** — Acknowledgement marks the current rows sent by ID, not the revisions actually dispatched. If someone edits a private note while the send is awaiting acknowledgement, agents can pull the new comment after the old version is acknowledged, without a Send or Share for that edit.
- **IMPORTANT — `crates/perch-core/src/server/browser_notes.rs:220`** — The core accepts a valid PNG even when its own element check identifies a secret field. In the native path, the screenshot scan also excludes password inputs regardless of how they are rendered (`crates/perch-core/src/browser_agent_page.js:360`). A password input rendered without masking can be captured by picking its enclosing form. The existing tests cover picking the field itself, not these cases.
- **IMPORTANT — `crates/perch-core/src/server/browser_notes.rs:44`** — `0700`/`0600` protects against other OS users, not an unsandboxed agent running as the same user. Such an agent can read unsent PNGs directly from the notes directory and unsent comments from SQLite; the CLI’s workspace/share filter never runs. Either storage needs an actual isolation boundary, or the “unshared notes never reach an agent” guarantee needs to be scoped explicitly to Perch’s interfaces.
- **IMPORTANT — `crates/perch-native/src/browser/design.rs:114`** — Round 1’s key-routing fix still uses cached rectangles for hidden pages. Start picking on tab A, then switch to browser tab B in the same pane: A retains its last frame, and the monitor can swallow B’s clicks and typing on A’s behalf. Separately, turning Design mode off and back on resets the request counter, so a delayed answer from the old picker can match a new request with the same number.
- **IMPORTANT — `crates/perch-core/src/db/browser_notes.rs:53`** — Round 2’s project cleanup can still race a new pick. A save resolves the workspace, awaits the source search, then inserts without rechecking workspace existence in the transaction. Delete the project during that search and the save can recreate an orphan note and PNG after cleanup has finished.
- **IMPORTANT — `packages/web/src/stock-ui/browser-notes/main.tsx:98`** — Round 2’s save-on-leave fix marks the draft kept before the core accepts it. If the socket drops or the core refuses the save, Save still closes the editor and discards the only copy of the new comment and strokes. Reopening shows the old version. The regression test asserts that the callback runs, not that a failed save preserves the draft.
- **IMPORTANT — `crates/perch-core/src/server/context_bridge.rs:213`** — The Claude path still lacks the documented two-second quiet check. A person can clear a draft and immediately receive the bridge prompt; Codex, Pi and OMP would refuse the equivalent send. The new provider probes wait out the quiet window, so they do not exercise this boundary.
- **IMPORTANT — `crates/perch-core/src/server/context_bridge.rs:436`** — The browser-source idempotency validation is missing. This test compares two preview digests, and the browser e2e sends once with a fresh operation ID. Neither would catch a browser-specific retry dispatching twice after a lost acknowledgement. The existing replay test uses a non-browser source.

### Minor

- **MINOR — `crates/perch-core/src/server/browser_notes.rs:172`** — `resolve_workspace` does not require a local host. A caller can save and list notes against a known remote workspace ID despite the documented local-only rule; Context Bridge then refuses to preview them.
- **MINOR — `crates/perch-core/src/browser_notes.rs:578`** — Inspector attributes are retained but never used to generate source hints. An icon-only button with a valid `data-inspector-relative-path` and line, but no searchable text, ID or class, produces no hint despite the documented fallback.
- **MINOR — `packages/web/src/stock-ui/browser-notes/main.tsx:156`** — The native runtime dispatches `onPointerMove` to script on every move over the drawing surface, even though it draws only on release. A pen drag still incurs the per-move script work that the phase deviation and native rules say to avoid.

I checked both prior fix commits and found no field-name or optionality mismatch in the new Rust and TypeScript wire messages. This was a static review: I did not modify files, launch an app, run probes, or start agent turns.

VERDICT: REQUEST_CHANGES

## Findings verified and what was done

This is the last round. Every finding was checked against the code, and those that held were fixed with a check.
There was no re-review.

1. BLOCKER, the crop has no `ref`. Holds: `details` answered without one, so `box` pictured the whole viewport.
   Fixed: the page script's `details` answer carries the element's `ref`. The WebKit probe now checks that the pick's
   picture is the element's box (312×42 pixels for a 156×21 box at 2× scale).
2. BLOCKER, escaped HTML hides tokens; titles skip URL redaction. Holds. Fixed: `sanitize_html` checks attribute
   values and text after undoing the page script's escapes, then escapes them again. Titles get `redact_urls_in`.
   Unit test added.
3. IMPORTANT, Send before the pictures load; both paths in the packet; the digest misses pictures; the pictures are
   not marked as page content. Holds. Fixed: Send waits until every note's pictures have loaded, on web and native.
   The packet names only the picture the dialog shows (the drawing, else the element's), marked as the page's pixels.
   The digest covers each note's revision, so a drawing saved after the preview needs a new preview. Core test and
   vitest added.
4. IMPORTANT, acknowledgement marks later edits sent. Holds. Fixed: `mark_sent` marks only notes unchanged since the
   send began. Test added.
5. IMPORTANT, the core keeps a picture of a secret element; an unmasked password field is not counted. Holds. Fixed:
   the core drops the picture of an element marked secret, and the page script counts a password field unless it
   shows dots (`-webkit-text-security`).
6. IMPORTANT, same-user agents can read the database and pictures. Holds as stated. It needs an isolation boundary,
   which is outside this phase. CONTEXT-BRIDGE.md now says the guarantee covers Perch's routes, and that an
   unsandboxed agent running as the same user can read these files as it can read any of the person's files.
7. IMPORTANT, a hidden page's frame takes keys; request numbers restart. Holds. Fixed: only a shown page takes picking
   keys, and request numbers count per window, so turning Design mode off and on reuses none. Unit test added.
8. IMPORTANT, a save racing a project removal recreates a note. Holds. Fixed: the insert checks that the workspace
   still exists, inside its transaction, and the save removes its pictures when refused. Test added.
9. IMPORTANT, a failed save loses the writing. Holds. Fixed: the tray keeps the writing until a note holds it, so a
   refused or lost save reopens the note with that writing. Vitest added.
10. IMPORTANT, Claude has no two-second quiet check. Holds, but it predates this branch: Claude's send path is from
    main (1598a920) and this branch did not change it. The doc read as if the check applied to Claude, so
    CONTEXT-BRIDGE.md now scopes it to Codex, Pi and OMP. Not fixed here.
11. IMPORTANT, no browser-source replay test. Not added. A replay is stopped by `reserve_prompt_operation` on the
    operation id, before any step that depends on the source, and a send-path test needs a live agent runtime.
    Deferred.
12. MINOR, remote workspaces can save notes. Fixed: saving needs a local workspace.
13. MINOR, inspector attributes give no hint. Fixed: `data-inspector-relative-path` with its line, or
    `data-v-inspector`, becomes the first hint when that file is in the workspace. Unit test added.
14. MINOR, pointer moves reach script for every tool. Partly fixed: moves reach script only for the pen, which needs
    its points. Box and arrow get none.

Checks on the final tree:

- Pass: `cargo test -p perch-core`, `cargo test -p perchd`, and clippy (no new warnings in this branch's code).
- Pass: `npm run build`, the mods-runtime `--check`, the WebKit probe, and the e2e case "browser notes reach a ready
  Claude".
- `npm test`: the 4 chromeViews failures that also fail on main.
- `cargo test -p perch-native`: the 8 test binaries that also fail on main (f8d2afae) and no others.

VERDICT: REQUEST_CHANGES (round 3 of 3; fixed and not re-reviewed)
