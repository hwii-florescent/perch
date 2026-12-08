Phase 1 is not ready to merge. Screenshots can still disclose credentials or non-loopback content, and text redaction misses secrets displayed as page content.

1. **Blocker — `crates/perch-core/src/browser_agent_page.js:330`: Screenshot checks miss content WebKit renders.** A loopback checkout with a filled card field inside a same-origin iframe can produce a PNG with `secrets: 0`: the secret scan never enters frames. The foreign-frame scan also misses a payment iframe inside a closed shadow root (`browser_agent_page.js:309`). The WebKit probe covers only top-level secret fields and an ordinary cross-origin iframe.

2. **Blocker — `crates/perch-native/src/browser/view.rs:628`: Screenshot checks and capture use different page states.** If a checkout reveals a one-time-code field after the script counts fields but before WebKit captures the image, the PNG is returned with the earlier zero count. Reading the URL in the completion callback does not catch changes within the same document. The static fixture and mocked core replies cannot catch this race.

3. **Blocker — `crates/perch-core/src/browser_agent_page.js:206`: Snapshots expose credential fields implemented as selects.** A checkout using a select marked `autocomplete="cc-exp-month"` returns the selected month as both a value and a selected option. The secret classifier and the metadata sent to the core cover only inputs and textareas, so the core cannot strip it. The fixtures do not cover credential selects.

4. **Blocker — `crates/perch-core/src/browser_agent.rs:600`: Displayed URLs bypass redaction.** If a local sign-in page displays a callback URL as its link label, the snapshot redacts the link destination but returns the token and fragment in the accessible name. `text` also returns the displayed URL unchanged (`browser_agent.rs:679`). The current fixture labels its link “Next,” so the test passes despite the leak.

5. **Important — `crates/perch-core/src/protocol.rs:527`: Rust and TypeScript agree on a wire format that differs from the plan.** Both require `key` in `browser.pages` (`packages/shared/src/protocol.ts:3646`), where the phase specifies `pageId`. A peer implementing the documented message has its report rejected before registration. The parity test compares the implementations, not the planned wire format.

6. **Important — `crates/perchd/src/agent_cli.rs:246`: The CLI sends the browser request before checking compatibility.** Against an older core, it still posts the authenticated request and only then infers that the core is older from the response. Phase 1 requires that no browser request be sent. The parser test only checks response classification.

7. **Important — `crates/perch-native/src/browser/mod.rs:598`: Hiding a page discards its most recent focus timestamp.** If window B showed a shared page after window A, then the user returns to A and hides both panes, the core routes the next read to B even though A was focused last. The test at `browser/mod.rs:1066` explicitly expects the timestamp to revert.

8. **Important — `crates/perch-core/src/browser_agent.rs:568`: One valid ARIA role can make an entire snapshot fail.** A page with a `doc-noteref` footnote link returns `engine_error` because the core rejects hyphens in roles. The malformed-role test covers invalid input but no valid hyphenated roles.

9. **Important — `crates/perch-native/tests/browser_webkit.rs:328`: Required end-to-end validation is incomplete.** The probe calls `Browsers::command` directly, so it would still pass if the native client stopped forwarding commands or returning results. I found no recorded banner-checked Haiku CLI run. The phase report also confirms that the dialog and virtual-scroller accessibility comparisons were not run.

`git diff --check main...HEAD` and the JavaScript syntax check passed. I did not run Cargo, WebKit, or live-agent tests under the read-only constraint.

VERDICT: REQUEST_CHANGES
