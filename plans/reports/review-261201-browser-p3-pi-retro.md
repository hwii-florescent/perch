# Browser phase 3, pi review after merge (openai-codex/gpt-6.2-sol, high), run by the lead

The diff reviewed is merge 0f6d9d67. Earlier rounds used only the Claude fallback, because pi was out of usage.

1. **Blocker — PDF safety checks don’t cover the content that gets saved.** `crates/perch-native/src/browser/view.rs:675`, `crates/perch-native/src/browser/capture.rs:298`, `crates/perch-core/src/browser_agent_page.js:361`. The native client checks the page before calling `createPDF`, then returns the earlier counts with the PDF. If a checkout page reveals a populated one-time-code field between those calls, the core can stage it with `secrets: 0`. A visible secret field inside a closed shadow root is also missed, even without a race. The WebKit probe checks counts for a static fixture, not that the staged PDF excludes either case.

2. **Important — Relative URLs leak secrets through console output.** `crates/perch-core/src/browser_agent.rs:403`. A dev server that logs a request target such as `GET /callback?code=example#fragment` exposes both the query value and fragment in text and JSON. The redactor only recognizes absolute HTTP and WebSocket URLs, and the tests only exercise those forms.

3. **Important — `browser.capture.v1` is advertised but not enforced.** `crates/perch-core/src/server/browser_agent.rs:278`. A phase-1 window that reports `browser.pages` can still receive `console`, `network`, or `pdf` commands. If that older window is on screen and a newer window also has the page open, the core picks the older window and the command fails despite a capable peer being connected. The old-window test explicitly accepts sending the unsupported command.

4. **Important — The recorder exceeds the plan’s 64 KiB limit.** `crates/perch-core/src/browser_agent/capture.js:29`. The ring counts UTF-16 code units, not bytes. A read-only check with ordinary CJK log text retained 193,088 UTF-8 bytes while the recorder counted 65,088. The ASCII flood fixture passes despite the byte-limit violation.

5. **Important — Logging a proxy can run page code that the original log call wouldn’t.** `crates/perch-core/src/browser_agent/console_hook.js:43`. The `instanceof` check can invoke a proxy’s `getPrototypeOf` trap before the original console method runs. The probe’s proxy counts other traps, so it passes even when this lookup has side effects.

6. **Nit — Successful PDF staging has no end-to-end regression test.** `crates/perch-core/src/server/browser_agent.rs:556`. Changing the PDF branch back to a `.png` extension would still pass: the server test covers only refusals, the storage test supplies `"pdf"` itself, and the WebKit probe checks bytes before staging.

VERDICT: REQUEST_CHANGES
