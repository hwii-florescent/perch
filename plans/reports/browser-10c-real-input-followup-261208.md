# Real input, follow-up fixes (items 1, 4, 5, 6, 8)

Commits: a2636206 (CLI refusal), 2b4ac30d (the rest), then main merged clean.

1. Double click. The window sends click 1, then asks the page script again; the script waits (up to 1.5 s) for a trusted click event, i.e. until the page handled the first, then re-aims. Same plain element under the same point (±1 px): the second click is sent. Else `moved` (new refusal, mayHaveStarted) and nothing more. Probe first showed the race is real (asking at once saw the old button; the second click landed on a swapped-in select). Probe: a button that swaps itself for a select on click gets one click only. ponytail: a swap on a timer after the handler is not seen.
4. Keyboard. The 3 s timer is gone. A shown page stays suppressed after an agent action until the person's own mouse/key input goes to it (`keys::input_at`; a press on the page also switches the hold off at once). Probe checks for "focuses itself" and "focuses later" now assert the page gets no keyboard even 3.4 s later.
5. Dialogs. An answer lives only for DIALOG_WINDOW = SETTLE + 0.5 s. A later dialog (up to 10 min, until the person uses the page) is dismissed, kept in a small per-page list and handed over with the next `where` read, which the core merges into the next action's effects ("raised ... dialog after an earlier action had settled", marked late). Core test: Effects::between lists them. Native unit test: answer age vs window. Probe: a confirm raised 2.5 s after "click --dialog accept" is dismissed (false) and listed once.
6. CLI. `perch browser` asks `tabs --json` first when the request uses --double, --right, --mod, --dialog, drag or several upload files. The core's tabs answer now carries `input: true`; an older core lacks it, so the CLI refuses with "this Perch is older than ..." and sends nothing. Tests: needs_real_input / input_known in agent_cli, tabs input flag in perch-core.
8. Already covered: agent_consent::an_upload_of_several_files_names_each_on_its_one_card.

Checks (merged tree): perch-core browser_agent 103, agent_consent 19, perchd 106+, perch-native lib browser:: 64, probe exit 0; fmt clean; clippy shows only warnings in files I did not touch. No process of mine left. App not rebuilt/reinstalled.

Status: DONE
Summary: Items 1, 4, 5, 6 fixed with tests; 8 covered by an existing core test.
Concerns/Blockers: none new; timer-based swaps after a double click's first click remain unseen.
