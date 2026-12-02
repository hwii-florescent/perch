Phase 10B is not ready to merge. An in-flight `open` can outlast revocation, and a mixed-version install can silently ignore `--fresh`.

1. **Blocker — `crates/perch-core/src/server/browser_agent.rs:2156`: An approved `open` can create a live page after Stop or “Ask again.”** The last grant check is before the window acknowledgments and any wait to close the least-recently-used page. If the person revokes access during either wait, the core still adds the tab. The native window starts it from the cached approval without checking again (`crates/perch-native/src/workspace/browsing.rs:269`). The revocation tests do not hold an `open` in flight across a revoke.

2. **Blocker — `crates/perchd/src/agent_cli.rs:2249`: A new CLI silently opens a non-fresh page against an older core.** The CLI sends `fresh: true` on the existing route, but `main` ignores that field. On macOS 14+, an older core and window can open the URL in the persistent Agent profile, sending its existing cookies on the first request. The new compatibility test covers a new core with an older window, not a new CLI with an older core. This needs a capability check before the request is sent.

3. **Important — `crates/perch-native/src/workspace/browsing.rs:343`: The window checks the page’s Project, not the agent’s Project.** With Project A allowed, a command targeting A’s local page can cause the window to grant local access to a session from Project B or an unknown session. The legitimate core filters cross-workspace requests, but the native check is explicitly meant to enforce consent independently. The native test uses an unlisted session as its stand-in for a sub-session, so it does not catch this gap.

4. **Important — `crates/perch-core/src/agent_consent.rs:552`: Project consent can dismiss a card in a window that still cannot honor it.** If A and B have pending local-page cards for the same Project, allowing the Project in A settles B’s card too. B has no locally recorded grant, so it rejects the action and the next attempt asks again. The current tests cover inheritance in one window or exercise the core and window separately.

5. **Important — `crates/perch-core/src/server/browser_agent.rs:623`: Concurrent fresh opens can exceed the four-page cap.** With four pages already open, two overlapping `open --fresh` calls can both select the same oldest page before either removes it. Both then add a replacement, leaving five pages live. The cap tests only open pages sequentially.

6. **Important — `crates/perch-native/src/browser/mod.rs:896`: `open` can report success when WebKit failed to create a view.** The factory returns a `Gone` placeholder on build failure (`crates/perch-native/src/browser/view.rs:147`), but the report counts any `Some(view)` as live. The agent gets a successful `open` followed by `engine_unavailable` on its first read. The factory test only exercises successful creation.

7. **Important — `crates/perch-native/tests/browser_webkit.rs:1348`: The probe does not prove the first responder never changes.** It compares the responder only before and after the sequence. A background page can take focus during load and give it back before the final assertion without failing the test. I also found no recorded result for the required banner-checked Haiku run (`plans/261130-2054-browser-agent-integration/phase-10b-background-pages.md:92`).

I ran `git diff main...HEAD` and `git diff --check main...HEAD`. The Rust and TypeScript wire fields match by inspection, and the older-window path strips the Project fields. I did not run builds, test suites, or live probes under the read-only constraint.

VERDICT: REQUEST_CHANGES
