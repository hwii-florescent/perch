Warning: Code Mode (experimental) isn't available: claude -p and Agent SDK apps get it only when CLAUDE_CODE_EXPERIMENTAL_CODE_MODE is in the env block of --settings (the SDK's settings option). Starting with the ordinary tools.
I'm requesting changes. A PDF from `perch browser pdf` is saved with a `.png` file name, and no test runs the path that saves it. Everything the round-2 review flagged as important is fixed, and all checks pass.

**What holds up**
- **Other sites' failed loads:** `network` now shows them only as "(not a local page)", and a unit test covers it.
- **Cut emoji:** a message cut inside an emoji now reads, with the broken half replaced; the WebKit probe checks this.
- **Web socket addresses** in console text are redacted.
- **PDF links:** the PDF holds no link addresses, and the probe confirms it.
- **Console hook:** it reads nothing of a logged object (the probe's trap counter stays at 0). Messages its rate limit drops are counted, and the hook runs only on local pages.
- **Protocol:** `browserWebInspector` is optional on both sides; `protocol_parity` passes (2 tests). An older window answers `no_capture` or `no_pdf`, and the command line tells the agent when its Perch is older.
- **Checks run, all passing:**
  - `perch-core` `browser_agent` (29 tests) and `settings` (23).
  - The `perchd` console/network/pdf test (1).
  - `perch-native --lib browser` (30).
  - vitest for settings-general (2).
  - `cargo fmt --check`.
  - The WebKit probe with `PERCH_WEBKIT_PROBE=1`, which ended `browser_webkit: ok`. It checked the flood limits (100 a second, 201 dropped; ring of 455 entries and 65,520 characters) and the PDF (no links, 1 other-site frame, 4 secret fields counted).
- **Not run:** the clippy pass (`cargo clippy --workspace --all-targets`).

## Findings

**1. Important: the PDF is saved as `<uuid>.png`.**
- **Where:** `crates/perch-core/src/server/browser_agent.rs:556` calls `stage_in("browser-pdfs", &data, "pdf")`. That reaches `sanitize_extension` (`crates/perch-core/src/clipboard_image.rs:68-81`), which only knows image extensions and turns anything else into `"png"` (its own test checks that `"sh"` becomes `"png"`).
- **Scenario:** `perch browser pdf` without a file argument prints "The PDF is at ~/.perch/browser-pdfs/<uuid>.png", and `--json` gives the same path.
  - An agent opening that path treats it as a picture by its extension. The image fails to decode, or an image upload to the model's API gets PDF bytes.
  - With a file argument, `perch browser pdf page.pdf`, it works, because the CLI copies the file.
- **Why no test catches it:**
  - The core test only tries refusals (`server/browser_agent.rs`, the `for (data, foreign, secrets, code)` loop).
  - The probe decodes the window's base64 itself and never goes through `finish`.
  - So nothing runs the saving step, the `.pdf` name or the "The PDF is at" wording.
- **Fix:** let the staging step keep a `pdf` extension. Add one core test where a `%PDF-` answer passes the checks, and assert the path ends in `.pdf` and the text says "The PDF is at".

**2. Nit: the hook's per-second limit uses the wall clock.**
- **Where:** `console_hook.js:25` takes `Date.now`, and `:60` checks `time - second >= 1000`.
- **Scenario:** after the clock steps backwards (an NTP correction, or the person changing the time), `time - second` is negative.
  - The counter never resets, so every message is dropped, though each is counted.
  - The timer that reports the dropped count is set for `1000 - (negative)` ms, which can be hours away.
- **Fix:** use `performance.now`, which never goes backwards.

**3. Nit: a failed load with no address is called "not a local page".**
- **Where:** native `capture.rs:169-187` returns an empty address when WebKit's error carries no failing-URL key. The core (`capture.rs:250-258`) then treats `""` as not local.
- **Scenario:** a local page's failed load is listed as "document failed (not a local page: its address is not shown)". That is wrong, though harmless.

**4. Nit: the PDF's safety counts and the PDF itself are made at different moments.**
- **Where:** native `view.rs` `pdf()` counts other-site frames and secret fields with one script call. `make_pdf` calls `createPDF` afterwards, and the core checks no document id for a PDF.
- **Scenario:** a local page adds a frame from another site, or the person types into a card field, in the gap between the two. The PDF then includes it. The gap is milliseconds, and `shot` has the same pattern from phase 1.

**5. Nit: PDFKit runs on the main thread.**
- **Where:** native `capture.rs:324-369` parses the PDF, removes its links and writes it out again on GPUI's thread.
- **Effect:** a PDF near 10 MiB may freeze the window briefly. I did not measure it.

**6. Nit: gaps in what the tests would notice.**
- No live check confirms that wry still refuses `file:` pages now that the delegate wrapper sits in front of it, or that downloads still work.
- `set_inspectable` is only checked against the fake view.
- The recorder now runs on every page and makes the isolated world eagerly, but the memory probe (`scripts/measure-native-memory.sh`) has not been run on this branch.

**7. Nit: carried over from rounds 1 and 2.**
- `plan.md:161` and `phase-03-console-network-pdf.md:4` still say the phase is pending.
- The spike notes only macOS 27, not which versions give what.
- The Web Inspector setting shows in Tauri and the web, where it does nothing yet.
- Inferred, not run: with Web Inspector on, logged messages probably point at Perch's hook instead of the page's own code.
- Relative addresses in console text, like `/api?token=…`, are not redacted.
- Frames inside closed shadow DOM are missed.
- The hook's `instanceof` check can still run a Proxy's `getPrototypeOf` trap.

VERDICT: REQUEST_CHANGES
