---
title: "Review, Files and sidebar after Rune landed on main"
date: 2026-11-30
summary: "Native review rail, arrows, gap rows, emphasis and syntax colour; Files header; sidebar peek and multi-select; review fixes and the load-limited verification"
---

# Review, Files and sidebar after Rune landed on main

Native review rail, arrows, gap rows, emphasis and syntax colour; Files header; sidebar peek and multi-select; review fixes and the load-limited verification

> Historical work record — not durable authority. Prefer docs/specs/ADRs for current decisions.

## What happened
The native review, Files and sidebar now follow OpenCode's Rune layout (plan `261130-0140-opencode-rune-changes-sidebar-port`). The sidebar was done in a sub-session and merged. The review and Files work was done in this session.

The parts that took effort:
- **Syntax colour.** The first version made opening a large diff 25–36 ms slower. A parse thread with utility QoS, cancelled through a dropped oneshot receiver, and `DiffSnapshot` moving from `Rc` to `Arc` brought it back to about 11 ms for 20,000 lines.
- **Sorting the tree.** `naturalSort` split each name once for every comparison, so `git_many_files_window` took 58 ms. Splitting each name once per sort brought it to 12–16 ms.
- **Code review.** The reviewer found the file arrows did nothing in one-file mode and followed the last reveal, not the file on screen. The arrows now step the picker in one-file mode. The native diff reports the file at the top through `onTopFile`, from the list's scroll handler (wheel and trackpad only), so a reveal never feeds back into the position.

## Decision
- Native-only differences are accepted in `accepted-failures.json`: 14 review states (the taller file header and the gap rows) and 4 sidebar states (title width).
- Two review findings were left with `ponytail:` notes: the drawer and a review tab each parse the same diff, and the "auto" layout segment guesses the layout from a polled width.

## Problems outside this work
- Load averages of 60–150 from other sessions' builds made the full `cargo test --release -p perch-native` impractical (over an hour, still compiling), so I ran the targeted tests.
- Another session broke the debug build directory, so every run used release.
- `screen_engine_measure` finds 0 of 44 sidebar rows on base as well, so the sidebar budget is not being measured.
- Memory state f was already +147.6 MB against its +80 MB budget before this work.

## Next steps
- Fix `screen_engine_measure`'s row counter.
- Decide on state f's memory budget.
- Run the full native suite on a quiet machine.
