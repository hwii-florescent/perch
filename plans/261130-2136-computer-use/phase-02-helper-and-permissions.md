---
phase: 2
title: "Helper and permissions"
status: pending
priority: P2
effort: "22h"
dependencies: [1]
---

# Phase 2: Helper and permissions

A small helper with its own macOS identity starts when an agent first needs it, answers only Perch's core, refuses
the refused apps itself, and exits when idle. The person sees and grants its permissions in Settings.

## Files to touch

- Create `crates/perchd/src/computer/mod.rs`: the shared refusal lists (bundle ids, the secure-field rule, system
  chords) used by both the core and the helper, and the request and answer types of the helper protocol.
- Create `crates/perchd/src/computer/{ax.rs,apps.rs,capture.rs,lock.rs}` (macOS only): the plain C accessibility
  calls with `AXUIElementSetMessagingTimeout` of 2 s, running apps and windows (`NSWorkspace`,
  `CGWindowListCopyWindowInfo`), window pictures by the path phase 1 chose, and the lock probe.
- Create `crates/perchd/src/bin/perch-computer.rs`: the helper's entry point: a Unix socket in a 0700 folder, a token
  read from a 0600 file and then deleted, a peer check that the caller is Perch's core (`getsockopt` peer pid and its
  code signature), one request at a time, the idle exit, and `--permission-status` and `--request <id>` modes.
- Modify `crates/perchd/Cargo.toml`: the new bin, and the `objc2` crates already in the workspace, macOS only.
- Create `crates/perch-core/src/computer_helper.rs`: spawn on demand by the launch phase 1 proved, connect, send,
  time out each request at 10 s as `unconfirmed`, close the socket on core exit, restart only on the next request,
  never resend a request.
- Modify `crates/perchd/src/permissions.rs` and `crates/perch-core/src/permissions.rs`: two checks,
  `computerUseAccessibility` and `computerUseScreenRecording`, measured by running the helper in
  `--permission-status` mode (a process can only measure its own grants), and `allow` for both, which runs the
  helper with `--request` so the entry is created for the helper's identity, then opens the pane. Change the copy of
  Perch's own Accessibility and Screen Recording rows to say that terminal programs share them.
- Modify `scripts/reinstall-desktop-native.sh`: build `perch-computer`, assemble
  `Contents/Helpers/Perch Computer Use.app` (`Info.plist` with `LSUIElement`, bundle id `dev.hwii.perch.computer-use`,
  the usage strings), and sign it before the outer bundle.
- Modify `packages/web/src/components/MacPermissions.tsx` and `packages/web/src/stock-ui/settings-permissions/main.tsx`
  to show the two new rows where the web already lists permissions. The native window's Settings > Permissions is
  not the web's page yet (`docs/NATIVE.md`, "Not yet the same as the Tauri app"), so natively the rows first appear in
  Settings > Computer use (phase 3); until then `perch computer status` reports them.

## Steps

1. Move nothing yet into `perch-core` that only the helper needs; the core links no AppKit for this.
2. Write the helper protocol as line-delimited JSON: `{ id, token, op, args }` and `{ id, ok, value?, error? }`, with
   ops `apps`, `windows`, `tree`, `picture`, `act` (phase 4) and `status`. Every op names the app by pid and
   bundle id; the helper re-reads the bundle id from the pid and refuses on mismatch or a refused id.
3. The helper never reads the value of a secure field (phase 3 renders `[hidden]`), and never runs a verb while the
   session is locked (`screen_locked`).
4. **Idle.** The helper exits 60 s after its last request and when its socket closes. It registers no accessibility
   observer and starts no timer except the idle deadline.
5. **Permissions.** Nothing prompts at an agent's request. A verb without the helper's Accessibility answers
   `permission_needed: accessibility` and the core shows a card in Perch's window with Open System Settings; `shot`
   without Screen Recording answers `permission_needed: screen_recording`, and the tree verbs keep working.
6. `perch computer status` reports the switch, the helper's grants, whether the helper runs, and this run's grants.
   It never starts the helper except to read the grants, and that read exits at once.

## Validation

- `cargo test -p perchd computer`: the refusal lists, the protocol round trip, a token mismatch and a peer that is
  not Perch's core both refused, a bundle id that no longer matches its pid refused.
- `cargo test -p perch-core computer_helper`: with a fake helper process, a request that never answers becomes
  `unconfirmed` after 10 s and is not resent; a closed helper restarts only on the next request; `status` with the
  switch off starts nothing.
- `PERCH_AX_PROBE=1 cargo test -p perchd --test computer_helper` (owner's yes per run): the helper lists the hidden
  fixture app, reads its tree, and has exited 60 s after the last request (`pgrep` finds nothing).
- `cargo test -p perch-core permissions` and `cargo test -p perchd permissions`: the new checks never turn an unknown
  into a grant.
- After a reinstall, `codesign -dv` on the helper shows its own identifier and the app's team; System Settings lists
  "Perch Computer Use" after the person clicks Allow.

## Risks

- An app update re-signs the helper; a changed designated requirement loses the grant. The reinstall script already
  checks requirements for `perch-core` (`requirement()`); extend it to the helper.
- A helper killed mid-request leaves the action's effect unknown: `unconfirmed`, never retried.
