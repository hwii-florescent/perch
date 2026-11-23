# iOS spike: the native client's GPUI on the iOS simulator

Throwaway spike. Own worktree/branch `nm/ios-spike` from `main`. Read `task-6-ios-research.md` (this folder) first, then
`AGENTS.md`, `crates/perch-native/AGENTS.md`, `docs/NATIVE.md`, and
`/Users/hwiii/Github/perch/plans/261118-1141-native-tabs-workspaces-ux/implementer-rules.md` (no focus stealing: run the
simulator headless or without activating it where possible; never touch the installed perch.app or its core; never push).
Owner decision E in plan.md: route (a), spike first; the desktop's GPUI pin and crates stay untouched by this spike.

Goal, on the iOS simulator (aarch64-apple-ios-sim), in a separate spike crate/xcode target (e.g. `spikes/ios-gpui/`):
1. `gpui-pre-ios` (newest, 0.3.13 on crates.io) opens a window and draws text, takes a tap and a keyboard input.
2. The mod engine (QuickJS interpreter path, Cranelift off) runs one real stock screen (mobile header or the sidebar) from
   crates/perch-native/mods, with gpui-kit as far as it builds; record what does not port.
3. ghostty-sys built for the iOS simulator renders a Vt with a few lines of SGR text.
4. Optional, if 1-3 pass quickly: connect to an isolated local core on the Mac (scratch PERCH_DB etc., a free port) with a
   desktop sign-in code and list projects.
Take simulator screenshots (xcrun simctl io booted screenshot) into this folder's assets/ as evidence.
Write `task-6a-ios-spike.md`'s result as `task-6a-spike-report.md` here: what worked, what broke (exact errors), size of the
GPUI 0.3.8 -> pre-ios bump on the desktop (diff of APIs perch-native and our PERCH: patches use), and a go/no-go.
Commit on nm/ios-spike. Report via perch report with go/no-go and Status.
