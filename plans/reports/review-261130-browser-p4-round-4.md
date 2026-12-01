# Review, browser phase 4, round 4

Reviewer: pi, `openai-codex/gpt-6.2-sol`, thinking high, on `main...HEAD` after merging main 36542ef4 (0b816277). Its reply
follows verbatim; after it, what each finding came to.

Request changes. The merge retains the console, network, PDF, Web Inspector, and Design mode entry points. I found no field-name or optionality mismatch in the new Rust and TypeScript messages. The remaining issues are in what the picker captures, what the person reviews, and what Perch delivers or exposes afterward.

- **BLOCKER — `crates/perch-core/src/browser_agent_page.js:359` — The picture check misses visible credentials in closed shadow roots.** If a sign-in component uses a closed shadow root and shows a password in a field marked `autocomplete="current-password"`, picking the component captures its visible pixels. The scan cannot see the field, reports zero secrets, and the PNG can reach an agent through Send or Share. This is a limitation of the shared capture code that Design mode inherits.
- **BLOCKER — `crates/perch-core/src/browser_notes.rs:398` — A recognized secret field can still disclose its value through an allowed attribute.** For example, a card field that mirrors its value in `aria-valuetext` loses its name, text, HTML, and picture when picked, but retains that attribute. A formatted card number does not match `secret_value`, so both the packet and the CLI listing can disclose it.
- **IMPORTANT — `crates/perch-core/src/browser_notes.rs:775` — Page-controlled source hints escape the untrusted block.** A page can set `data-inspector-relative-path` and `data-inspector-line` to an existing workspace file and an arbitrary line. Context Bridge prints those values under “Your notes,” and the CLI’s JSON returns them as top-level `hints` outside the untrusted `element`. The `is_file` check also follows symlinks, so it does not establish that the hinted file lives inside the workspace.
- **IMPORTANT — `packages/web/src/components/ContextBridge.tsx:36` — The preview digest and the displayed image can describe different revisions.** If window A has cached a drawing and window B replaces it, A can open Ask Agent and get a fresh digest for B’s revision while still displaying A’s cached pixels. Native has the same note-ID-only cache (`crates/perch-native/src/workspace/browser_notes.rs:244`). Send succeeds and points to B’s drawing; an edit after the digest check can also replace the file at that same path before the agent opens it.
- **IMPORTANT — `crates/perch-core/src/browser_notes.rs:594` — A send makes future edits visible without another Send or Share.** Send a private note once, then add a private follow-up comment. `perch browser notes` returns the new comment because the edit leaves `sent` set. The round-three acknowledgement fix protects an edit made during the first send, but the test at `crates/perch-core/src/server/context_bridge.rs:526` explicitly preserves visibility after a later edit.
- **IMPORTANT — `crates/perch-core/src/server/context_bridge.rs:198` — A browser send cannot acknowledge an exact replay after a lost reply.** Successful delivery calls `mark_sent`, which changes `updated_at`, which is part of the preview digest. An identical retry then fails as stale before reaching the operation-ID check. The phase’s browser-source replay validation is still missing: the browser e2e sends once, and the replay test uses a different source.
- **IMPORTANT — `crates/perch-core/src/server/context_bridge.rs:324` — D3’s draft check can send while a draft is still present.** Type a draft, move the cursor to the start of the input line, and wait out the quiet window. `input_is_empty` only examines characters before the cursor (`crates/perch-core/src/native_ui/typed.rs:55`), so Send can start a turn while the draft remains to the right. The provider probes only cover a draft with the cursor at the end.
- **IMPORTANT — `crates/perch-native/src/workspace/browser_notes.rs:177` — A pick can be attributed to the wrong origin.** The window saves the last polled URL and title rather than the metadata returned with `details`. Pick just after a redirect and the destination page’s content can be quoted under the previous site’s origin. The picker also omits the document ID on its details and crop requests, so a ref reused after navigation can be resolved in a different document.
- **IMPORTANT — `crates/perch-native/src/workspace/browser_notes.rs:42` — Native preview copies do not enforce a private directory.** With a shared temporary directory, the predictable PID-based directory can already exist under another user’s control. Recursive creation accepts it without checking ownership or permissions. Even a `0600` file can be replaced by the directory owner, so the dialog can show substituted pixels. The copies also survive ordinary window closure and deletion from another client.

This was a static review. I did not modify files, run tests or probes, launch an app, or start an agent turn.

VERDICT: REQUEST_CHANGES

## Findings verified and what was done

1. BLOCKER, closed shadow roots hide a visible password from the picture check. Holds. It is a limit of the capture
   code that agents' `perch browser shot` and `pdf` share (phases 1 and 3): WebKit gives no script, isolated world
   included, a way into a closed shadow root. Design mode differs from an agent's shot in that the person sees each
   picture before an agent can (the tray opens every pick, and Ask agent shows the pictures before Send).
   CONTEXT-BRIDGE.md now names the limit. No code change; the shared check belongs to the capture owner.
2. BLOCKER, a secret field keeps an attribute that mirrors its value. Holds. Fixed: `check_element` keeps only the
   attributes that name a secret field (`id`, `name`, `type`, `autocomplete` and the test ids). Unit test added.
3. IMPORTANT, inspector hints are page-controlled but printed as the person's. Holds. Fixed by removing round 3's
   inspector hint: the `data-inspector-*` attributes stay with the element, inside the untrusted block. Hints come
   only from `git grep` of the workspace.
4. IMPORTANT, the dialog can show a cached picture of an older revision. Holds. Fixed: Ask agent drops its cached
   copies and fetches the pictures again (web and native), and Send waits for them. An edit made after the preview
   still changes the digest and is refused.
5. IMPORTANT, a send keeps later edits visible to agents. Holds. Fixed: an edit clears `sent`. A shared note stays
   shared. The test now expects an edit after a send to be unlisted.
6. IMPORTANT, an exact replay fails the digest. Holds. Fixed: marking a note sent is no new revision, so a replay
   matches its preview and reaches the operation id's check. A test asserts the digest is unchanged by a send.
7. IMPORTANT, a draft to the right of the cursor reads as empty. Holds. It comes from main's
   `typed::input_is_empty` (2e1d6f01), whose ponytail comment names this limit, and it applies to every UI send
   to Codex, Pi and OMP, not only Context Bridge. A real fix sends a key to each CLI (end of line) and needs new
   probes. Documented in CONTEXT-BRIDGE.md and left as an open concern.
8. IMPORTANT, a pick takes the tab's polled address, and the picker sends no document id. Holds. Fixed: a pick keeps
   the address and title its details came with, and details and the picture ask in the element's document, so a ref
   of an earlier document answers `navigated`. Unit test added.
9. IMPORTANT, native preview copies sit in a predictable folder. Holds. Fixed as the lead asked: one folder per run,
   made new (0700, not reused if already present) with a random name. Copies of notes removed by another client are
   removed too.

Native failures on the merged tree: all ten also fail on main. `browser_pane` and `chat_click_place` were checked on
a clean worktree of 36542ef4 and fail there (`browser_pane` at the same line; `chat_click_place` on the chat's 50 ms
render budget). The other eight fail on f8d2afae.

VERDICT: REQUEST_CHANGES (round 4; seven findings fixed, two left as documented concerns)
