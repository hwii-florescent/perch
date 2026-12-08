# Browser phase 3 report: console, network, PDF and Web Inspector

Status: DONE_WITH_CONCERNS. The phase is built and its validation passes. The review ended at round 3 with
REQUEST_CHANGES. I fixed its one important finding afterwards and covered it with tests; no fourth round was allowed.

## What was built

- `perch browser console`, `network` and `pdf [file]` ride `browser.command`, gated by `browser.capture.v1`.
  Output goes in the untrusted envelope, redacted. Anything over the bounds is refused, never cut.
- **Recorder** (`browser_agent/capture.js`, isolated world `perch-agent`, document start, main frame):
  - two rings of 500 entries and 64 Ki characters each;
  - holds exceptions, rejections, the hook's console text, Resource Timing entries and failed elements;
  - empty on a new document, gone with the view.
- **Console hook** (`console_hook.js`, page world, local pages only):
  - hands text over as a DOM event, so no script message handler exists;
  - reads no page object, only an object's kind or an Error's message;
  - keeps 100 messages a second and counts the rest.
- **Navigation-delegate wrapper** in front of wry's (native `browser/capture.rs`): adds the main document's status and
  its failed loads. Another site's failed load is listed without its address.
- **PDF**: `createPDF`, with link annotations removed through PDFKit. It is refused when it would show another site's
  frame or a typed secret field, and staged as `~/.perch/browser-pdfs/<uuid>.pdf`.
- **Setting** `browserWebInspector` (Settings > General > Browser, off by default, macOS 13.3 and later), applied to
  every live native page.
- Changes to shared files are small and additive:
  - page-script verbs, plus every reply string made well formed;
  - CLI verbs, plus naming an older core;
  - guide verbs and one bullet;
  - capability advertisement;
  - optional protocol field.

## Checks (on the tree merged with main 3fbd2338)

- `cargo test -p perch-core`: 1319 passed. This includes `browser_agent::capture` (8), `browser_agent` (30),
  `settings` (23) and `clipboard_image` (2).
- `cargo test -p perchd`: 102 + 31 passed.
- `cargo test -p perch-native --lib`: 367 passed.
- `PERCH_WEBKIT_PROBE=1 cargo test -p perch-native --test browser_webkit`: ok, with a hidden window and no focus.
  - The console lists the error and the exception.
  - The fetch of `/missing?token=abc` is listed with the token redacted, and no header or cookie appears.
  - The document shows its own status: `document 404` with the token redacted.
  - A failed load is listed.
  - The PDF starts with `%PDF` and has no `/URI`.
  - A console flood keeps 100 messages a second, 201 are counted as dropped, and the ring is bounded.
  - Logging an object runs none of the page's getters or traps.
  - A message cut inside an emoji still reads.
  - I confirmed that the PDF-link and emoji checks fail without their fixes.
- `npm test -- settings`: 46 passed.
- `npm test`: 1605 passed, 4 failed in `src/components/chromeViews.test.tsx` (status, project, list and scratchpad
  session rows). This branch changes no file those tests use. The failures came in with main's sidebar commits
  (`08ca7077`, `65a97885`).
- `npm run build` and `npm run build:mods-runtime` passed, and `build.mjs --check` reports the bundle current.
- `cargo fmt --check`: clean.
- `cargo clippy --workspace --all-targets`: no warnings in touched files. I fixed one new warning, so none were added.

## Review

pi answered `Codex error: The usage limit has been reached` in all three rounds, so each round used the fallback,
`claude -p --model opus` (adversarial).

| Round | Verdict | Important findings | Fixes |
| --- | --- | --- | --- |
| 1 | REQUEST_CHANGES | A PDF's link annotations held unredacted addresses. The hook walked page objects. Drops at the end of a burst went uncounted. No test exercised the page-side bounds. | All fixed, plus the size check before copying, counting of oversized messages, and the stale status after a download. |
| 2 | REQUEST_CHANGES | `network` showed other sites' failed-load addresses. A cut surrogate garbled or broke console reads. | Both fixed, plus `ws://` redaction, the hook limited to local pages, and the guide's note on PDF text. |
| 3 | REQUEST_CHANGES | PDFs were staged as `.png`. | Fixed after the round: `stage_in` takes Perch's own extension, with tests. Also fixed: the monotonic rate clock and the wording for an unknown address. |

Not fixed and reported:

- Relative console addresses (`/api?token=`) are not redacted.
- Frames in closed shadow roots are missed (phase 1).
- A short gap separates the safety counts from `createPDF` (`shot` has the same gap).
- PDFKit runs on the main thread.
- With Web Inspector on, logged messages show the hook as their source.
- The Tauri client ignores the setting until phase 5.
- The memory probe was not run: it opens real windows. The command is
  `scripts/measure-native-memory.sh --build --apps native --states a,g,h`.
- Nit 6 claimed no live check of wry's `file:` refusal; the probe already makes one at `browser_webkit.rs:754`.

Unresolved questions: none.
