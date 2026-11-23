# Task 2 report: pairing and phone access check (native era)

Worktree `/Users/hwiii/Github/perch-wt/nm-phone-probe`, branch `nm/phone-probe`. Four commits, nothing pushed.

## Commits

- `3f8ae43b` fix(web): a relay phone's socket opens after the relay transport is installed
- `fc231294` test(e2e): the pairing spec's fixture agent is a node script the core can name
- `4514c07c` fix(native): the Devices page runs in the window, lists a phone as it pairs, and a check pairs and revokes one (also the ROADMAP pairing line)
- `84cf02f1` docs(testing): where the pairing spec stands

## Runs (isolated cores, chromium, headless; `npm ci` in root, `e2e/` and `relay/`)

| Command | Result |
|---|---|
| `npx playwright test --project=chromium phone-access.spec.ts` | PASS |
| `... device-pairing.spec.ts` | FAIL at the resize check (left, below) |
| `... paired-phone-flows.spec.ts` | NOT RUN: two real paid Claude turns |
| `node --experimental-strip-types relay/check.mjs` | PASS |
| `node --experimental-strip-types e2e/relay.check.mjs` (local wrangler dev) | PASS after the fixes below |
| `cargo test -p perch-native --test phone_pairing_window` | ok |
| `cargo test -p perch-native --lib` | 321 pass |
| `--test context_bridge_window`, `--test mods_chrome_screens_window` | ok |
| `cargo fmt -p perch-native --check`, clippy on the new test | clean |
| `npm run test:mods-runtime` | 1 failure, `committed bundle is current`: `review/review/review.js` was already stale; unrelated, left |

## device-pairing.spec.ts

- The old "working" failure was the fixture: the core never takes `sh` for an agent (`agent_runtime.rs`, `process_snapshot`), so a `/bin/sh -c` provider read "agent returned to shell" at the first process snapshot. The fixture is now a `node` script named `phonebot`; that check passes.
- Now fails at line ~272: after the phone reloads, its new connection acquires both leases from the laptop (input generation 5, resize generation 6, device = phone; laptop held 3/4) and sends `terminal.resize` 80x76, which the core accepts (the resize owner's last activity moves). Matches the base failure in TESTING.md. The cause is in the core's lease grant on `agent.terminal.open`; not diagnosed further.
- Steps after it (files/git, host restart, revoke) were not reached; a soft-assert rerun timed out at 120 s later on. Restart and revoke are covered by the native check, not by this spec.

## Relay check fixes

- Real web bug: `main.tsx` statically imported `openRequest` (added with perch:// links), which imports the store, which opens the socket as it loads, before `installRelayTransport()`. A relay phone's first socket went to `ws://<relay>/ws` directly, three times per run. `openRequest` now loads with the App graph. The relay check's "data routes must not be fetched from the relay directly" assertion is the regression test.
- Stale selectors updated: the "Files" text became `mobile-pane-shell`, the "New session" row became `mobile-switch` plus `mobile-switcher` rows.

## Native check `crates/perch-native/tests/phone_pairing_window.rs`

Real core as a child (scratch dirs, `PERCH_PHONE_PORT=0`). The window opens Cmd+, then Devices, phone access is turned on, "Pair a device" is clicked (`device.pair.start`), the code is read from the core's answer through a tap on the window's requests, and a fake phone then claims it: wrong code gets 403, the right code `POST /pair`, `GET /pair` paired true, and a WS opens with the device cookie. The window lists the device, "Revoke" is clicked (`device.revoke`), `GET /pair` says paired false and the phone's socket closes.

The page's buttons have no probe names (adding parity names would break the settings `devices` parity state), so each is found by clicking across the Devices card, bottom right to top left, until the core has been asked.

Negative check: commenting `device.pair.start` out of `ASKS` in `client.rs` makes the test fail ("no button of the Devices page asked the core for device.pair.start"); restored.

Native bugs it found and fixed:

1. The Devices page crashed ("`setInterval` is not available in the shell") once phone access was on and Tailscale was not running, and would on the pairing countdown. `host.js` now provides `setInterval`/`clearInterval` on `cx.timer.every`.
2. The window never listed a phone that paired while the code showed (it hears only answers to its own questions; the core's unsolicited `device.list.result` is dropped). `settings-props.js` re-asks `device.list` every 2 s while a code shows.

## Not done

- device-pairing resize check; paired-phone-flows (paid turns); iOS app, Tailscale and a real LAN phone.
- The scout's top gap stays open: who hosts the core once the Tauri app is gone. The headless core here is only what the tests start.
- ROADMAP still lists other items as Tauri-only that this branch may have built; only the pairing line was touched.

Status: DONE_WITH_CONCERNS
