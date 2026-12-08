Request changes. Round 3 preserves a known foreground agent when its marker disappears, but marker repair can now break a legitimate replacement launch.

1. **Blocker — `crates/perch-core/src/agent_runtime.rs:698`: Marker repair can overwrite a new launch.** The process snapshot sees Claude; Claude exits; the next shim publishes its marker before the observer reads it. The observer treats the new marker as a nested launch and restores Claude’s. `verify_launch` then rejects the new agent, which starts without a token. Atomic rename prevents partial reads, not this race. The nested-marker test holds the foreground PID fixed, so it misses the interleaving.

2. **Important — `crates/perch-core/src/agent_runtime.rs:707`: Losing the foreground still revokes a live agent.** Ctrl-Z leaves Claude alive, but the observer revokes its token as soon as the shell takes the foreground. `bg` leaves the token unusable indefinitely. The test at `agent_runtime.rs:3849` explicitly expects that revocation, contrary to the confirmed-exit-or-replacement requirement.

3. **Important — `crates/perch-core/src/db/agent_identity.rs:427`: A clock rollback defeats the PID-reuse guard.** If the wall clock moves back far enough after issuance, a later same-provider process in the same tab can reuse the PID and appear to have started before the old token was issued. Reinstatement then clears the dead process’s revocation. This does not require PID wrap within two seconds of issuance. The rowid fix handles issuance order, but its regression test does not exercise this separate clock dependency.

4. **Important — `crates/perch-core/src/agent_runtime.rs:682`: A transient start-time failure still strands agents with intact markers.** After restart, the observer adopts the marker even if the start-time lookup returns `None`. The next tick sees the agent as already adopted and never retries, so its wrongly revoked token stays dead. The retry test only covers a missing marker.

5. **Important — `crates/perch-core/src/server/mod.rs:1205`: Boot checks the shell, not the typed agent.** If Claude exits while the core is down but its shell survives at the prompt, the boot check leaves Claude’s token valid. The new observer has no previously tracked agent to retire, so the old bearer still authorizes that tab.

6. **Important — `crates/perch-core/src/agent_runtime.rs:650`: Typed Codex cannot recover its token.** The identity names the launcher shell PID, while the observer uses a recognized Codex child PID (`crates/perch-core/src/native_ui/codex.rs:15`). A live typed Codex whose token was wrongly revoked still needs a restart. The architecture documents the limitation, but the recovery test only covers Claude.

7. **Important — `crates/perch-core/src/server/mod.rs:1711`: Private files are still exposed while `perchd` keeps a run alive without the core.** Quit Perch for several days and macOS can delete run notes and Claude hook state while the agent continues running. Reattach rewrites wrappers, but it cannot reconstruct those files.

8. **Nit — `crates/perch-core/src/agent_runtime.rs:647`: An unknown start time can spawn a blocking `ps` every tick.** A live markerless candidate whose start time remains unavailable repeats the subprocess call under the active-runtime mutex. The regular keepalive skips filesystem work between sweeps, but this retry path has neither a timeout nor backoff.

`git diff --check main...HEAD` passed. I did not run tests because they write files. The marker writer checks directory ownership and mode and replaces, rather than follows, a final `active` symlink. I also confirmed that the installed macOS cleaner checks atime, so the hook-event test protects the right timestamps without changing event order.

VERDICT: REQUEST_CHANGES
