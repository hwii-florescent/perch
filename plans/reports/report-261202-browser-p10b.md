# Background pages and local pages for a Project: result

Phase 10B is built, committed on branch browser-phase-10b-background-pages-local-allow, and reviewed for three rounds. The last verdict is still REQUEST_CHANGES, and the live Haiku run has not been done. I did not push, merge or reinstall anything.

## WHAT WAS BUILT
- A page an agent opens is now a normal background tab with the agent's mark. It is live at once, whether or not anyone looks at it, and it can be read, clicked, pictured and made into a PDF. It never takes the front tab, the keyboard or the app's focus.
- The consent card has a third answer: "Allow local pages in this Project until Perch quits". It ends with Stop, with the window that gave it, or with "Ask again" in Settings > General > Browser. It never covers uploads, other sites or another Project.
- "perch browser open --fresh" gives a page its own data store that keeps nothing. "perch browser close" closes a page the run opened, and no other.
- A run may have four pages, up from two. The agent guide teaches the new verbs.
- The shape to share with computer use lives in crates/perch-core/src/agent_answer.rs (errors, --expect, cut reads), crates/perch-core/src/agent_consent.rs (grants, cards, Stop, the Project answer) and crates/perch-native/src/workspace/browser_consent.rs. The computer-use plan now points there.

## MEASUREMENTS (macOS 27.2, display awake)
- WebKit slows a hidden page's timers to about one a second and gives it no animation frames. Perch therefore parks the view outside the window's edge instead of hiding it. Parked, it runs at full speed while the window is on screen, even when covered. With the window hidden or minimised, timers run about 7 times a second and there are no animation frames.
- One simple page costs 45 MB, two cost 66 MB and four cost 110 MB. The memory script measured one browser pane at +67.4 MB against the +100 MB budget. That budget is per pane in DECISIONS, so I set the cap to four. If you read it as one limit for all of an agent's pages together, the cap should be three.

COMMITS: 131f814f, 307f7fcf, c3aca0d9, cdfa16cc, af730055.

## CHECKS
- On the final code: cargo test -p perch-core passes (1468 unit tests and the protocol parity test), and so does cargo test -p perchd. The perch-native library tests pass (425), as do browser_consent_window, browser_tabs_window, browser_notes_window, tab_order_window and workspace_shared_tabs. The real WebKit probe passes. cargo fmt --check is clean, clippy gives no new warnings, and the mods bundle is current.
- Before the review fixes, which changed no web code: npm test passed (1689) and the mods-runtime tests passed (105).
- mods_chrome_screens_window FAILS at "Escape stopped the recording only". It fails the same way on main at 9d2bcbe1, so this branch did not cause it. It also stops the rest of that file, including part of what I added there.

REVIEW: pi (gpt-6.2-sol), three rounds, REQUEST_CHANGES each time. Reports are in plans/reports/review-261130-browser-p10b-round-1.md to round-3.md.
- Round 1 had seven findings. I fixed six with tests. The seventh was about the keyboard check and the live run: counting every keyboard move showed that a background page could take the keyboard for a moment, and that is now fixed. The live run stays open.
- Round 2: I fixed the cap with several opens at once, close with two windows, and the parity test.
- Round 3: I fixed and tested two findings after the round, so no reviewer has seen those fixes. Stop for all runs now ends a Project answer when no run is left, and a page with a very long title or address still counts toward the cap.

ROUND 3 FINDINGS I LEFT AS THEY ARE, for you to judge
1. The reviewer calls this one a blocker. If Stop is pressed in one window just after the core added the tab, another window may already send the page's first request. Perch then takes the tab out and answers "stopped, sent: unknown". I kept it because any command already sent when Stop comes behaves the same way; closing it needs another round trip between core and window.
2. A page that only a second window has asks once more there, even after the Project answer. The plan's step 4 says each window checks its own answer.
3. close ends a page whose window does not answer in time. Otherwise a hung page could never be closed.
Also, pages of a run that has ended stay live until someone closes them. The code and ARCHITECTURE say so.

NEEDS YOU: the live claude-haiku-4-5 run. Only the signed, installed app may show and answer a consent card, and the run needs its window on the owner's screen, so ask the owner first. The exact commands, prompt and expected results are under "Validation" in plans/261130-2054-browser-agent-integration/phase-10b-background-pages.md. Do it after the merge and reinstall.

Status: DONE_WITH_CONCERNS
Summary: Agents' pages work as background tabs, one Allow can cover a Project's local pages, and open --fresh, close and four pages per run are in, with tests and a real WebKit probe.
Concerns/Blockers: The reviewer's last verdict is REQUEST_CHANGES with three findings kept on purpose, the two fixes after round 3 were not reviewed again, and the live Haiku run is still to do.
