# Phase 5: perch:// links in the native bundle

Own worktree/branch nm/perch-links from main. Read plan.md (phase 5) and scout.md section 3 in this folder, AGENTS.md,
crates/perch-native/AGENTS.md, docs/NATIVE.md ("Not yet the same as the Tauri app": no perch:// link handling).
Today: the native "Open in Perch" calls `open perch://open?place=…` (crates/perch-native/src/handoff.rs), but the receiver
was the Tauri app (crates/perch-desktop/src/open_url.rs, packages/web/src/openRequest.ts) and the native bundle declares no
URL scheme (scripts/reinstall-desktop-native.sh Info.plist). Goal: perch.app (native) registers `perch` in its Info.plist and
handles perch:// URLs itself: open/focus the session, workspace, file, change/review, browser or settings place, using the same
URL grammar the Tauri receiver and openRequest.ts accept (reuse their parser if it lives in Rust; keep one grammar). A link
that arrives while the window is starting is kept and applied once the core answers. Unknown or malformed links are ignored
with a log line, never a crash. Tests: unit tests for parsing; a native window test (real core child, scratch dirs) that
feeds a URL to the window's handler and sees the right tab open. Do not open the installed app or take focus; ask via perch
report if a real `open perch://…` run is needed. Update docs/NATIVE.md and the ROADMAP line. Checks: cargo test -p perch-native,
fmt, clippy. Commit messages carry no Co-Authored-By or Claude-Session lines. Report via perch report with Status.
