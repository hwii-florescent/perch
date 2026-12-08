# Report: keyboard navigation plan for native stock screens

Plan written and committed on branch plan-keyboard-navigation-for-native-screens (worktree /Users/hwiii/.perch/worktrees/perch/plan-keyboard-navigation-for-native-screens), not pushed: plans/261202-1818-native-tab-navigation/plan.md, five phase files, reports/scout-report.md, and common.md (a copy of the wave-1 build rules, so builders have them in their worktree). Commits: 123de2c2, 0fa28a96, 962bc63d, ea4bb827.

Design: focus stays in each screen's script DOM, with one GPUI handle per screen, as today. The shared runtime (renderer.mjs handle.key) gains the browser's default actions: Tab and Shift-Tab follow the web's order, and Return and Space press. The engine learns to draw CSS outline, so the web's own focus-visible ring shows from the same stylesheet. The window gets F6 regions and a single pending-transfer state for moving the keyboard between screens. Terminals, the editor and browser pages keep Tab. No GPUI focus handle per element, no new dependency, no pin move, no protocol change.

Phases (6-8 days in total):
1. Tab order and key presses in the runtime, 1.5-2d. Also covers modal entry (Settings focuses nothing today, so it hears no key), a focus report for tests, and the confirm dialog's Enter fix in stock-ui: today Return on Cancel or on "Don't ask again" would stop the session.
2. The focus ring: outline drawn as an overlay box, 0.5-1d.
3. The keyboard reaches and leaves each screen, 2-2.5d: F6/Shift-F6, Tab past an edge, Escape back to the pane, modal restore, and pane header, status bar, agent control, Start, Project Home and Browser joining.
4. Parity, window and budget tests, 1.5-2d. A tabOrder parity gate against WebKit Option-Tab that cannot be waived. A new keyboard_nav_window test covers bots-sidebar acceptance 6 by keyboard. A tab_press budget of 16 ms or less per press.
5. Docs and the owner's check, 0.5d. The owner's lit-screen pass gates "done".

Owner decisions, with my recommendations:
1. Always on, or follow macOS Keyboard navigation? Always on. Tauri's WKWebView likely follows the setting, which is off by default on macOS.
2. Ring look: the web's own CSS, a 2px accent ring inset, drawn from the same stylesheet.
3. Tab at a screen's end: in-flow screens continue to the next part in the web's DOM order. Modal screens wrap.
4. Entry key: F6 and Shift-F6, rebindable. Cost: F6 no longer reaches terminal programs such as Midnight Commander. A click still never moves the keyboard.
5. Escape in an in-flow screen with nothing to cancel returns the keyboard to the pane. Yes; this is native-only.
6. Include the pane header, status bar, agent control, Start and Project Home. Yes; the toast stays out.
7. VoiceOver: a separate plan later. This plan gives keyboard users reach and a visible ring, but VoiceOver still reads nothing. gpui.mjs sends no roles or labels to AccessKit, and the script focus is not GPUI focus.

Review gate: pi openai-codex/gpt-6.2-sol ran all three rounds (plans/reports/review-261202-native-tab-navigation-round-{1,2,3}.md), and each said REQUEST_CHANGES. I checked every finding against the code and all of them held. All are fixed in the plan, but round 3's fixes were not reviewed again, because 3 rounds is the cap. Main fixes: modal entry and opening identity, the confirm/close-guard Enter bug, the runtime bundle rebuild step, one pending focus transfer that resists the terminal hand-off and stale requests, a parity walk with real keys that cannot be waived, browser first-responder handling, and a single describe per press.

Status: DONE_WITH_CONCERNS
Summary: The plan is committed with 5 phases and 7 owner decisions, each with a recommendation. The pi review ended REQUEST_CHANGES at round 3; its findings are fixed in the plan but were not re-reviewed.
Concerns/Blockers: The owner must answer decisions 1-7 before building. I could not read vendor/gpui-kit citations through the reviewer's harness, though I read them myself. Whether the pinned GPUI can label AccessKit nodes was not checked; this only matters for the VoiceOver follow-up.
