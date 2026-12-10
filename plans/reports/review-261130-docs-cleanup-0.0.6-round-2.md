The branch is docs-only and preserves the owner’s decision record. It still needs changes before publication: the architecture overstates HTML isolation, the bot setup guide describes controls that no longer exist, and several round-one findings are only partly fixed.

### Findings

1. **Blocker — `docs/ARCHITECTURE.md:275`: The HTML isolation guarantee still applies “no network” to every client.** Round two correctly narrowed the roadmap and release notes to the native app, but the architecture still gives that guarantee before describing both native and web rendering. `crates/perch-core/src/visuals.rs:415–424` records the accepted WebKit web-client exception. A maintainer assessing whether to open an untrusted HTML card on a paired phone could rely on a guarantee that does not hold there.

2. **Important — `docs/CONNECTING-BOTS.md:12–18`: The refreshed setup guide still describes the old bot model.** A new bot has an optional **Default Project**, a separate home with `SOUL.md` and `MEMORY.md`, and **Connectors**, not the old project-relative Instructions field and Sources group. Someone following the guide could look for a field that no longer exists or put instructions in a project checkout the bot’s lead does not use. See `crates/perch-native/mods/settings/settings-bots/main.js:277–278,318–362`.

3. **Important — `plans/reports/release-notes-v0.0.6.md:45`: The worktree correction still omits the person’s opt-out.** The roadmap now says setup runs when the create form has it ticked. The release draft still says it runs in each new local worktree. A user who unticks setup, or whose checkout is created in a different folder than the form showed, will not get the advertised Run terminal.

4. **Important — `docs/BROWSER-INTEGRATION.md:5–8,252–268`: The browser plan still gives conflicting implementation directions.** The status note correctly records that everyday browsing shipped, but the opening still says all phases are unchecked and the closing instructions still put popup behavior, Find and downloads ahead of readers as future work. A contributor resuming passkeys could start in the retiring Tauri client or reopen features already built in native. Mark those instructions as the historical plan and distinguish them from the remaining passkey work.

5. **Important — `docs/archive/PRODUCT-STRATEGY-2026-10.md:11–109`: The archive repair added a second copy of the same research.** The competitor snapshot and source-risk follow-up appear twice. The first copy still strips source destinations; the second restores working links and preserves the dead path as text. A reader following the first set of source anchors still cannot reach the evidence. Keep the single, rebased copy.

6. **Important — `plans/reports/release-notes-v0.0.6.md:25,50,77–78`: The draft still overstates what was verified.** A fresh browser page does not just start signed out; it does not retain its login for the next fresh page. The measured improvement in a large review was the heap check, not end-to-end Tab latency. The 400 MB figure is a v0.0.5 observation, not a v0.0.6 measurement, and the verified OSC 8 failure is on terminal repaint during reattach or reopen, not ordinary redraws. A user could expect a retained login, a measured keyboard speedup, or links to disappear while simply scrolling.

7. **Important — `docs/PUBLIC-ALPHA.md:36`: The implementation table still lists only Claude for explicit Context Bridge delivery.** The architecture, roadmap and Orca table now correctly include Codex, Pi and OMP. A release tester following the alpha table could skip those shipped paths and miss a regression in draft protection.

8. **Nit — `docs/ROADMAP.md:68,79`, `docs/ORCA-PARITY.md:17,36`, `plans/reports/release-notes-v0.0.6.md:11,31,51`: Bot and link wording still has exceptions.** A stopped bot with pending work can open its session instead of Settings; a bot’s process can exit without anyone pressing Stop. Some Settings links explicitly open outside Perch, and the draft’s second terminal-link bullet drops the mouse-reporting exception stated in the first. A user can hit each of these cases in normal use.

9. **Nit — `docs/ROADMAP.md:284–285,302`, `docs/TESTING.md:409`, `docs/MOD-SDK.md:784`: Three cleanup details remain.** The old total and wake caps are gone, but 50 messages is a configurable default and depth 1 is not a setting. The long-document test now offers a useful stress input, but it is not the original fixture: `main:docs/ARCHITECTURE.md` is about 134 KB, not 72 KB. Finally, `git diff --check` flags the new blank line at the end of `MOD-SDK.md`.

### Verification

Ran the requested diff stat and branch log, reviewed `v0.0.5..main` at `2e9eb2fc`, and compared the draft with `gh release view v0.0.5`. The 23 changed files are all docs or the authorized release draft. The worktree is clean; no files were changed and no runtime tests were run.

All five archived decision entries match `main` line by line, and no retained entry text changed. The four split-out docs match their source sections. The roadmap and UI/UX archive moves preserve the historical material and paths; the strategy duplication is noted above. Relative Markdown links and anchors resolve. The named code-comment references remain findable through the split-doc pointers; `crates/perchd/src/lib.rs:1` already cited a nonexistent numbered section on `main`.

The core status updates and the three requested follow-ups check out, with the December 10 frame deferral supplied by the review brief. Round two also fixed the keyboard activation and Escape wording, the alpha checksum and evidence claims, the native parity HTML row, and the macOS first-launch instructions. The download names match the workflow patterns; actual v0.0.6 assets remain unverified, as expected for a draft.

VERDICT: REQUEST_CHANGES
