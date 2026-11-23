# Phase 2: pairing and phone access check (native era)

Worktree `/Users/hwiii/Github/perch-wt/nm-phone-probe`, branch `nm/phone-probe` (from feat/native-perch-app). Read
`/Users/hwiii/Github/perch/plans/261118-1141-native-tabs-workspaces-ux/implementer-rules.md` (same rules: isolation, no focus
stealing, no paid agent turns, commit verified slices, never push), `scout.md` and `plan.md` in this folder, `docs/TESTING.md`
(sections on device-pairing, paired-phone-flows, phone-access, relay.check.mjs) before running anything.

Context: perch.app is now the native client; it starts a bundled headless `perch-core` (LocalUi::standalone, port 47788).
The Tauri app is retired. Goal: prove the phone path works against a headless core and from the native Settings > Devices.

Do:
1. Run `e2e/device-pairing.spec.ts`, `e2e/phone-access.spec.ts`, `e2e/paired-phone-flows.spec.ts` (headless, isolated env per
   TESTING.md; NO real agent turns: skip or mock any step that would start a paid agent, and say which) and `e2e/relay.check.mjs`
   (local relay, never the owner's deployed Worker). Record results. Fix real failures that come from the core/web side
   (root cause, focused test); if a spec only assumed the Tauri app (desktop-only bits), adapt it to a headless core and say why.
2. Add one native check (a `crates/perch-native/tests/` harness on the terminal_session/workspace_session pattern: real core as a
   child process, scratch dirs) that opens Settings > Devices in the native window, starts pairing (`device.pair.start`), and
   completes it from a fake phone over HTTP/WS against that core (as device-pairing.spec does), then sees the device listed and
   revokes it. Must fail if the native client's request whitelist (client.rs ~990-1002) drops a pairing request.
3. Update `docs/ROADMAP.md` lines that still say pairing a phone is Tauri-only, if your runs prove otherwise.
Report with `perch report`: commits, exact commands and results, failures fixed or left (with output), Status line.
