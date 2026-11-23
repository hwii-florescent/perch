# Terminal resize fix (phone reload takes the laptop's resize lease)

Base: branch `feat/native-perch-app`. Own worktree/branch `nm/phone-resize`. Read `task-2-report.md` (section device-pairing.spec.ts)
in this folder, `AGENTS.md`, `docs/TESTING.md` (device-pairing section, isolation rules) and
`/Users/hwiii/Github/perch/plans/261118-1141-native-tabs-workspaces-ux/implementer-rules.md` (no paid agent turns, no focus
stealing, commit verified slices, never push).

Symptom: `e2e/device-pairing.spec.ts` step 5 (~line 265-275). After the phone reloads, its new connection acquires BOTH leases from
the laptop (input gen 5, resize gen 6, device = phone; laptop held 3/4) and sends `terminal.resize` 80x76, which the core accepts.
Expected: a reload while the laptop holds the leases stays writable (shared input) but never takes the resize lease and never
resizes the laptop's PTY; the phone takes the resize lease only once the sizing view is gone (the spec's next block).
Suspected owner: the core's lease grant on `agent.terminal.open` (`crates/perch-core/src/server/terminal.rs`,
`server/agents.rs` `control_lease_to_wire`, `agent_runtime.rs`, `agent_fleet.rs`), possibly the web's reconnect path asking for
control. Prove the cause before fixing (which side asks, which rule grants). Fix the shared function once; check every caller,
including the native client's own open/resize path (`crates/perch-native`), so a native window and a phone behave the same.
Also check the phone's terminal is sized to its own viewport (no 80x76 stale geometry) when it does own the resize lease.

Done: a focused core regression test for the grant rule; `device-pairing.spec.ts` passes headless in an isolated env (fixture is
the `phonebot` node script, no paid turns); `cargo test -p perch-core`, `cargo test -p perch-native --lib`, `npm test` pass.
Report with `perch report`: cause (file:line), commits, commands and results, Status line.
