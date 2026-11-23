# Native terminal still renders wrongly: learn from libghostty embedders, then fix

Own worktree/branch nm/term-study from main. Read AGENTS.md, crates/perch-native/AGENTS.md, docs/NATIVE.md,
docs/ARCHITECTURE.md (terminal ownership, resize authority), task-3c-report.md in this folder (last round: reflow of
erased backgrounds patched in crates/ghostty-sys/patches). Never take focus, never touch the installed app, never push.
Commit messages carry no Co-Authored-By or Claude-Session lines.

Evidence: assets/term-render-2a.png and term-render-2b.png (owner's perch.app, a Claude Code session). Claude Code redraws
its live region in place (cursor-up, erase-line, synchronized output). In the screenshots: a highlighted report block is
drawn over the middle of earlier tool output, cutting those lines; lines from a later frame appear inside an earlier one;
one block is drawn narrower than the terminal (about 2/3 of the width), as if laid out for an older column count; a stale
"(ctrl+o to expand)" tail remains. The same session looks right in Ghostty/iTerm2.

1. Study (write task-12-study.md here, with file:line and URLs): how Ghostty's own macOS app (src/apprt, renderer,
   termio), and open-source apps that embed libghostty or libghostty-vt (find current ones: e.g. the apps named in
   task-6-ios-research.md, cmux, Ghostty-based iOS terminals) handle, and how perch-native (crates/perch-native/src/terminal/
   vt.rs, view.rs, attach.rs, layout.rs; perchd screen.rs replay) differs on:
   - synchronized output (DEC mode 2026): do we hold the frame until the end mark, with Ghostty's timeout?
   - resize: order of PTY resize vs grid resize, debouncing, who sends SIGWINCH, cell metrics rounding, and whether the
     PTY size, perchd's screen size and the view's grid ever disagree (two windows, phone, sidebar width changes);
   - dirty tracking and partial redraw: do we repaint rows Ghostty marks dirty, including after scroll-region moves and
     erase-in-display; viewport pinned vs following the bottom while output arrives;
   - replay/attach: is the replayed screen from perchd at the same size as the live grid before live bytes apply?
   - reflow on resize and the scrollback/active-area boundary.
2. Reproduce: a native window test (real core child, scratch dirs) that replays a recorded Claude Code-like byte stream
   (synchronized updates, cursor-up redraws of a live region, a resize in the middle, output while scrolled) and compares
   the grid text/colours against libghostty's own reference result for the same bytes and size (and xterm.js via
   e2e/native-parity if useful). Record a real stream from a haiku Claude session if needed (claude-haiku-4-5 only).
3. Fix each proven difference at its root, one commit each, with the test. Report via perch report: the study's list of
   differences, what was proven, commits, checks (cargo test -p perch-native, -p perchd, fmt, clippy), Status.
