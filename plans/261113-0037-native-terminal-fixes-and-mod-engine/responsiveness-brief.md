# Brief: the native client is laggier than the Tauri app; updates draw late

Owner, 2026-11-15, using `feat/native-mods` (release build) beside the Tauri app on one shared core: "it doesn't make
sense for the Tauri app to run smoother than the native one". This is the top priority: every screen ported to the
mod engine inherits it. Rules: `agent-rules.md` in this folder. Worktree `/Users/hwiii/Github/perch-wt/responsive`,
branch `nm/responsive`, made from `feat/native-mods`. Other sessions are merging sidebar and Settings work into
`feat/native-mods`; merge on top of whatever is there, no rebase.

## Symptoms

1. **Hover lag.** Moving the mouse fast up and down the sidebar: the Tauri app's row hover follows instantly; the
   native one visibly trails. The sidebar is the `sidebar` stock mod (React on QuickJS via
   `crates/perch-native/mods/react-runtime/`, `src/mods/react_host.rs`, the vendored gpui-kit shell). Known: a
   40-session sidebar takes about 550 ms to draw first and 330 ms to fold (release). The owner has many sessions.
2. **Stale after a stop.** When sessions are stopped (`perch stop`), both the sidebar rows and the tab strip keep
   showing them until the person clicks in the window; each click removes one more. So a core update reaches the
   model but the window (or the mod screens) is not redrawn, or each redraw consumes only one queued update.
3. Native uses about 246 MB RSS in this state (44 MB was measured early with one terminal and no mods).

## What to do

- Measure first, in a release build: per mouse-move cost on the sidebar (JS time, layout, paint), frame times, and
  what a core push does (how many updates are queued, when the window is notified). Use the vendored `fps` crate or
  timing logs; a hidden, unfocused test-mode window (`PERCH_NATIVE_TEST=1`) or headless render is fine. Capture the
  numbers before and after.
- Find the causes. Likely suspects to confirm or rule out: hover (`hover:` classes) handled by re-running React or
  re-translating styles per pointer event instead of as a cheap style state on the element; the whole mod tree
  re-laid-out per change; updates from the core applied one per frame or only on input (missing `cx.notify()`, a
  channel drained one item per wake); per-render allocations; the CSS cascade recomputed per element per frame.
- Fix them so hover and core updates are at least as quick as the Tauri app's: hover should not run JavaScript; a
  burst of core updates should draw at once on the next frame without input. Keep mods hot-swappable and the stock
  source unchanged.
- Find where the 246 MB goes (per mod runtime, per terminal, caches) and cut what is waste.

## Done means

- Before/after numbers in `plans/261113-0037-native-terminal-fixes-and-mod-engine/responsive/report.md` in the
  owner's checkout (that folder only), with the causes found.
- Tests: one that fails if hover runs JavaScript or relayouts the tree (or a timing bound that would catch the old
  cost), one that a batch of core updates (sessions removed) redraws the sidebar and strip with no input.
- `cargo test -p perch-native` (alone), `npm run test:mods-runtime`, `npm test` if web code changes, fmt, clippy with
  no new warnings, gate not worse.
- Local conventional commits on `nm/responsive`, merged into `feat/native-mods` in
  `/Users/hwiii/Github/perch-wt/native-mods`. Final `perch report` with the causes, the numbers and the checks.
