# Browser agent phase 1: report (2026-11-30, updated 2026-12-01)

Phase 1 of the browser agent plan (page registry and read verbs) is built and committed on phase-browser-phase-1-page-registry-and-read-ver. The review ran 5 rounds. pi reviewed rounds 1 to 3 and the lead reviewed round 4. pi was out of usage for round 5, so it used Claude's code-review skill at high effort. Every finding from rounds 4 and 5 was fixed or rejected with evidence. The fixes after round 5 were checked by tests and the WebKit probe but not reviewed again, so this is DONE_WITH_CONCERNS.

What was built:
- perch-core untrusted.rs: the shared untrusted envelope. It has a Perch header line naming the source (a page origin, or an app name and bundle id for computer use), a fence longer than any backtick run in the content, and a JSON form {untrusted, notice, origin|app, content}.
- perch-core browser_agent.rs and browser_agent_page.js: the pure rules (verbs, options, page ids, URL redaction including encoded keys and addresses shown as text, caps, snapshot checks, rendering, --changes) and the one page script.
- perch-core server/browser_agent.rs: the per-connection page registry; routing to the page on screen, else the most recently focused; oneshot answers; a 10 s timeout that answers unconfirmed and never resends; workspace scoping; loopback-only reads until consent; pictures staged in ~/.perch/browser-shots with the 24 h sweep; browser.activity broadcast. Route /agent/browser; capability browser.agent.v1.
- Protocol: browser.pages, browser.result, browser.command and browser.activity, matching in protocol.rs and protocol.ts.
- perchd: perch browser tabs|snapshot|text|shot and the guide topic browser.
- perch-native: the window reports its strips' browser tabs and drawer pages (again on reconnect), runs commands in the WKContentWorld perch-agent, held for the page's life so refs stay stable, and answers page_not_shown with no view made. Pictures use WebKit's own snapshot of the page or one element. A picture is refused (needs_consent or secret_field) when it would show a frame the page cannot read or a typed card, one-time-code or shown password field.
- docs/ARCHITECTURE.md: one paragraph. The phase file has the spike result and the status line.

Other files touched (small wiring): crates/perch-core/src/hub.rs, crates/perch-core/src/lib.rs, crates/perch-core/src/server/dispatch.rs, crates/perch-core/tests/protocol_parity.rs, crates/perch-native/src/main.rs, crates/perch-native/src/sidebar.rs, crates/perch-native/src/ui.rs, crates/perch-native/src/workspace.rs, crates/perch-native/tests/terminal_session.rs, plans/reports/review-261130-browser-p1-round-1.md, plans/reports/review-261130-browser-p1-round-2.md.

Commits: 22354800 feat(core), f7cf2d14 feat(cli), c9f4b4cd feat(native), b3d99947 docs, 885e26af fix, 02c751ae fix, 9ca33831 fix, 742f348b and d9aaf6de docs(plans), e454f70a and 420ee2ee fix (round 4), then the round-5 fix and docs commits.

Checks, all on the final commit:
- cargo test -p perch-core: 1294 passed, including protocol_parity.
- cargo test -p perchd: all passed (99 lib).
- cargo test -p perch-native --lib: 357 passed, including frames_match_the_core_protocol and an_agent_command_never_makes_a_view.
- cargo test -p perch-native --test terminal_session: ok.
- PERCH_WEBKIT_PROBE=1 cargo test -p perch-native --test browser_webkit: ok. It uses a hidden window, the app is never activated, and nothing is posted to the screen. It checks that two snapshots give the same refs, that no password, one-time code, card select or secret textarea value appears (including in hidden text), and that the page world sees only its own element named __perchAgent, never Perch's state. It also checks the other-origin frame and secret-field counts, pictures of the page, of an element and of a text ref, that a stale ref answers stale_ref, that odd roles read in lower case or as the element's own, that text under visibility:hidden is not read, and that --within on a secret field answers secret_field.
- cargo fmt --check: clean.
- cargo clippy --workspace --all-targets: no new warnings; the same 13 pre-existing ones, none in touched code.
- npm run build: ok.
- tsc on packages/shared: ok.
- npm test: 1590 passed and 4 failed in chromeViews.test.tsx. Those 4 fail identically with main's protocol.ts, so they predate this branch. These web checks ran before round 4; no web or shared file has changed since.

Review: pi openai-codex/gpt-6.2-sol for rounds 1 to 3 (all REQUEST_CHANGES), the lead for round 4 (REQUEST_CHANGES), and Claude's code-review skill at high effort for round 5 (10 findings). The reports are plans/reports/review-261130-browser-p1-round-{1,2,3}.md, review-261130-browser-p1-round-4-lead.md and review-261130-browser-p1-round-5.md.
- Fixed after rounds 1 and 2, and verified by tests or the probe: secret textarea text through labels and hidden text; encoded secret query keys; frames from other sites and typed secret fields in pictures; the --changes baseline after a refused snapshot; the 256 KiB JSON cap; stale tab lists; window-activation focus; one frame of report lag; an older core answering 200 with HTML.
- Fixed after round 3 and confirmed in round 4: card selects; secrets in same-origin frames; addresses shown as names, values, titles or text; hyphenated roles such as doc-noteref; focus time kept after hiding.
- Fixed after round 4, with tests and the probe: --within takes only refs, never CSS, and refuses to start on or inside a secret field; an odd role such as "Dialog" or "menu_item" is read in lower case or as the element's own role instead of refusing the whole snapshot; browser.activity goes out only after every check passed; the page script keeps its state only in its world's own property; tests now fail if pictures skip the loopback check or if browser.activity reaches a connection that reports no pages.
- Fixed after round 5, with tests and the probe but not re-reviewed: pictures are capped at 10 MiB so their base64 fits under the core's 16 MiB WebSocket frame, and the window refuses a bigger one as picture_too_large; a text ref can be pictured; a snapshot is bounded by the nodes it returns (20,000) and separately by the nodes it walks (400,000), so --interactive can work on a big page; gone refs are pruned once per command instead of on every new ref; a command's waiting entry is removed even when the agent's request goes away first; text under visibility:hidden and hidden parts of a label are not read; only exact states and level=<digits> pass; tabs refuses --page; comments no longer name plan phases.
- Rejected in round 5: drawer pages in two windows sharing an id. The native client opens one window per process, so ids built from the process id are unique.

Open findings:
- Two picture limits, marked with ponytail comments. A frame or a secret field inside a closed shadow root cannot be seen by any script, so it is not counted. A secret field revealed between the count and WebKit's capture is pictured.
- The reviewer flagged that browser.pages carries key where the phase's step 1 says pageId. I rejected this. Step 2 says the core derives the id from the tab key, so the client sends the key and agents only ever see pageId. browser.command also carries key and script, which the steps need.
- The reviewer flagged that the CLI posts once before learning a core is older. I rejected this. An older core has no route, so nothing reaches any window, and the CLI prints "this Perch is older".
- An earlier finding about reports queued while disconnected did not hold. They are carried into the next connection (client.rs:1801) and the latest one is sent.
- No automated test covers the hop from the native client loop to the window. Each hop is covered on its own: the core handler is tested against a fake window, and Browsers::command plus the real WebKit probe cover the window side.

Blocked, needs the owner:
- The live claude-haiku-4-5 run needs a visible Perch window showing a loopback page, which takes the screen, so I did not run it. To run it:
  1. Start a loopback page: python3 -m http.server 8765 --bind 127.0.0.1
  2. Open the native client built from this worktree with PERCH_DB, PERCH_HOSTS, PERCHD_DIR and PERCH_SETTINGS pointed at a scratch folder. Build with ZIG=/opt/homebrew/opt/zig@0.16/bin/zig.
  3. Open http://127.0.0.1:8765/ in a browser tab.
  4. Start a claude-haiku-4-5 session in that workspace and check the banner.
  5. Ask it to run "perch browser snapshot" twice. The refs should match between the two runs, and the output should sit inside the untrusted block.
- The spike measured only the form fixture in the hidden-window probe. The view's accessibility tree stops at one NSAccessibilityRemoteUIElement, and reading through it needs the cross-process AX API and the Accessibility permission. Decision: keep JavaScript. The dialog and virtual-list pages were assessed on paper only.

Status: DONE_WITH_CONCERNS
Summary: Agents can list, read and picture their own workspace's live loopback pages through perch browser. A native window runs the core's script in an isolated WebKit world, and every output is wrapped in the shared untrusted envelope. All checks pass except 4 web tests that also fail on main. Every round-4 and round-5 finding was fixed or rejected with evidence.
Concerns/Blockers: The round-5 fixes were not reviewed again. Picture limits remain for frames and secret fields in closed shadow roots and for a field revealed mid-capture. browser.pages carries key, not pageId. The live Haiku run is blocked on the owner because it needs a visible window.
