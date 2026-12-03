# Empty Bots heading: report

The desktop app's sidebar now always draws the Bots group above Projects. With no saved bots it is just the "Bots" heading and its + (opens Settings > Bots at New bot), with no rows or empty-state text, and folding still works. Not run: screen_engine_measure render budget (acceptance 7's second half), and the Tauri desktop app and the installed /Applications/perch.app are not touched.

How it works: packages/web/src/stock-ui/sidebar/overview.tsx draws the empty group when the host gives savedBots (the desktop app) and the view is By project. The web client, remote hosts and a core without bots.v1 give no savedBots, so they keep today's rule (only bots' sessions). The Projects header stays a row of the scrolling list whenever the group is drawn; compare spacing matches the existing bots state. By status and In one list never draw an empty group, even with key hints showing.

Tests and fixtures:
- bots.test.tsx: the old "no group" test is now the web-client case. A new test covers the desktop case: heading and + only, header order, + runs app.settings {page: bots, bot: new}, fold and unfold, and no group in the other views. It fails if the By project guard is removed.
- Parity: new sidebar.json state "no-bots" (patch savedBots: [] plus bots.v1). The harness gets a small @perch/sdk override (e2e/native-parity/harness/sdk.ts, aliased in vite.config.ts) that adds savedBots to the web reference's navigation. Native parity.rs state_from answers an empty bots.list for the same key. mods_navigation_parity now expects 11 states. Web references regenerated headless (parity:web for the sidebar), and fixtures/sdk/sidebar.no-bots.json added; the other 10 sdk fixtures are unchanged. named-elements.json needed no change.
- plan.md acceptance 5 and decision-table row 5, phase-04 steps 5 and 7, and docs/ARCHITECTURE.md now say the desktop app draws the empty group.
- I regenerated crates/perch-native/mods with npm run build:mods-runtime; only sidebar/overview.js changed. I did not edit crates/perch-native/mods-runtime.

Checks:
- vitest, stock-ui sidebar: 16 pass. Full npm test: 1719 pass.
- npm run check:stock-ui, after npm run build: matches sources.
- mods_navigation_parity: ok.
- mods_sidebar (SHOT capture): ok, 11 states.
- compare.mjs --screens sidebar: exit 0. no-bots passes in both themes; the only FAILs are the three already-accepted ones.
- mods_perch, mods_sidebar_actions, bot_session_window: ok.
- test:mods-runtime and parity:selftest: pass.
- cargo fmt --check: ok.
- cargo clippy --workspace --all-targets: no warnings from my files. Warnings from other files exist; I did not count them against a baseline.
- target/ is 20 GB.

Review gate: pi with openai-codex/gpt-6.2-sol, 2 rounds, final VERDICT: APPROVE (round 2, nit only). Reports are in plans/reports/review-261130-empty-bots-heading-round-{1,2}.md.
- Round 1 REQUEST_CHANGES had two findings. The "+ is invisible at rest" finding is rejected: header + buttons are hover or focus-revealed by design (docs/DECISIONS.md, "headings carry a hover +"), and the decision says the + works "as the + does today". The By status / In one list test nit is fixed.
- Round 2's nit (fold preference not persisted for the empty group) is not addressed. Folding uses the same collapsed-list key and path as the populated group, which already has a remount test.

Commits on bots-heading-shows-with-no-bots (nothing pushed or merged):
- cfd27a57 feat(sidebar): the desktop app always draws the Bots heading and its +, even with no bots
- 0a5be20b test(parity): a sidebar state with no saved bots, with the desktop host's savedBots on both sides
- e7aecad2 docs(bots-sidebar): acceptance 5 and the architecture note say the desktop app draws an empty Bots group
- 8f504fe8 test(sidebar): no empty Bots group in By status or In one list while the workspace key hints show
- 8cc0885c docs(reports): review of the empty Bots heading, rounds 1 and 2

Notes for the lead:
- The branch was 525 commits behind main, so I fast-forwarded it to main (5d31ebff) first; it had neither the 2026-12-03 decision nor the plan. The decision itself was already on main.
- The heading appears only once the saved-bot list has loaded (savedBots is undefined until then), so the Projects header can shift down by one row on connect.
- The other session building keyboard navigation will probably regenerate crates/perch-native/mods/react-runtime/runtime.mjs. Whoever merges second should rerun npm run build:mods-runtime. My commit changes only mods/sidebar/sidebar/overview.js, so this should be a trivial merge.
- Per the AGENTS.md rule I did not rebuild or relaunch /Applications/perch.app; that is for the lead after review.

Status: DONE
Summary: The desktop sidebar now draws an empty Bots group (heading and +) above Projects, and the web keeps its rule. Tests, parity fixture, plan and docs are updated, and the review approved on round 2.
