# Code review: `nm/ios-spike` (36e1b00b) against main 2da05408

Read-only review of the spike branch, plus a test merge with current main in a throwaway worktree
(`/private/tmp/perch-ios-review-merge`, branch `tmp/ios-review-merge`, both removed afterwards). The spike's own
worktree and the shared tree were not touched. Contract: `plans/261122-1708-release-finish-then-bots/phase-05-ios-branch-review.md`.

## Verdict

Mergeable at low cost once `spikes/` is dropped. Main merges in with **no conflicts**, and every check passes on
the merged tree. Nothing on the branch breaks a root AGENTS invariant. The desktop-facing changes are small and
gated: `client.rs` and `TerminalView` on iOS only, `ghostty-sys`'s target selection, and a `[patch]` that swaps
`portable-pty` for a vendored copy on every platform. I found no blocking defects. The findings below are
medium-severity or smaller and can be fixed before or after the merge.

## Test merge (merged tree = spike + main 2da05408)

| Check | Result |
|-------|--------|
| `git merge main` | Clean (ort). Three files auto-merged: `THIRD_PARTY_NOTICES.md`, `crates/perch-native/src/client.rs`, `crates/perch-native/src/terminal/view.rs` |
| `cargo test -p perch-native --lib` | 343 passed, 0 failed, 1 ignored |
| `cargo test -p perch-core` | 993 + 3 passed, 0 failed |
| `cargo clippy --workspace --all-targets` | Exit 0. 13 warnings, none in `perch-ios` or in any file the spike touches; all of them are in main-only files (`perch-native/tests/*`, `diff/element.rs`, `perch-core/agent_runtime.rs`, `db/mod.rs`, `perch-desktop/browser.rs`), so none are new |
| `cargo test -p perch-ios` (extra) | 6 link tests passed; `phone_remote` (pair, list, attach, type, core restart, revoke against a real isolated core) ok |
| `cargo fmt --check -p perch-ios -p perch-native` (extra) | Clean |

Environment notes, not caused by the branch: a fresh worktree needs `third_party/ghostty` populated (I cloned it
locally at the pinned 291fd050). Clippy on `perch-desktop` needs `packages/web/dist` to exist (I created a stub).

## Findings by severity

### Medium

1. **`spikes/ios-gpui/` should not land on main** (`spikes/ios-gpui/`, about 11.7k lines: a 9,367-line
   `Cargo.lock`, a 994-line `gpui-kit.patch`, a second `ghostty-sys` copy with its own patch, plus fixtures).
   `crates/perch-ios` supersedes it. The patch duplicates vendored code without `PERCH:` marks or notices
   entries. Its findings already live in `plans/261118-1429-mobile-route/task-6a-*`. Drop the directory before
   merging, for example by having the merge commit delete it, or keep it on a tag.
2. **A launch whose answer never arrives disables every "+ provider" button until the app restarts**
   (`crates/perch-ios/src/phone.rs:364`). `launching` is cleared only by `Update::Launched` or
   `Update::LaunchFailed`. If the connection drops between the command and the answer, the flag stays set. Clear
   it when `model.connected` goes false, or after a timeout.
3. **Unpairing on the phone leaves the token valid on the computer** (`phone.rs:230`). The Unpair button only
   deletes the Keychain entry, so the device stays listed and its bearer token still opens `/ws`. On a lost or
   handed-on phone that is a live credential nobody can see on the device. Either revoke the device first (does
   the core expose a route a device can use to revoke itself?) or say on the button that the computer must
   revoke it in Settings > Devices.

### Low

4. **The pairing request is built before the address is validated** (`link.rs:77`, `link.rs:148`).
   `invite()` checks only the authority for whitespace and `@`. The path, which can come from a scanned link,
   is written straight into the HTTP request line by `http()`, and the stricter `split_base_url` check runs only
   after the request has gone out (`paired.core()?` at :148). Effect: a crafted link can inject CR/LF headers into
   one unauthenticated `POST /pair` sent to an address the link itself chose, so there is no escalation. The fix
   is one line: call `Core::paired_device(&base_url, "x")` or reject control characters and spaces in `invite()`.
5. **The HTTP response is read without a size cap** (`link.rs:199`, `read_to_end`). Only the 10 s timeout
   bounds it. A hostile address could stream until the timeout and exhaust memory. Use `take(64 KiB)`.
6. **`still_paired` trusts whatever answers at the saved address** (`phone.rs:289`). If DHCP hands the
   address to another machine that runs Perch, its `{"paired": false}` makes the phone forget a valid pairing.
   This is recoverable by pairing again, so it is acceptable for now. It is worth a note next to decision 4.
7. **`Phone::new` panics if a tokio runtime cannot be built** (`phone.rs:128`, `expect`). That is practically
   unreachable, but it kills the app at launch. It can stay, with a `ponytail:` note.
8. **Notices are slightly incomplete.** The gpui-kit entry in `THIRD_PARTY_NOTICES.md` does not mention the new
   iOS target tables in `vendor/gpui-kit/crates/shell/Cargo.toml:99` (the `compiler` feature is off on iOS and
   `quickjs-jit-sys` is built with `bindgen`), although the file itself has a `PERCH:` mark. The portable-pty
   entry (`THIRD_PARTY_NOTICES.md:266`) says it was changed "only so it builds for iOS", but
   `vendor/portable-pty/Cargo.toml:93` also has a `PERCH:` change for the `cargo-clippy` lint.
   `vendor/portable-pty` also ships `Cargo.toml.orig` and `examples/`, which are dead weight.
9. **The `[patch]` swaps portable-pty for the vendored copy on desktop too** (root `Cargo.toml`). perch-core and
   perchd now build against the vendored copy everywhere. It matches 0.8.1 apart from the cfg gates, so nothing
   changes in behaviour, but future portable-pty bumps now go through `vendor/`. This should be stated where the
   patch is declared, or the patch could be gated to iOS builds, which Cargo cannot do per target. A
   `perch-protocol` split (decision 2) would remove the need for the patch.

### Nit

10. **A doc comment moved to the wrong item** (`crates/perch-native/src/terminal/view.rs:3104-3110`). The
    existing doc for `impl EntityInputHandler for TerminalView` ("Text from the system's input …") now sits above
    `const BEFORE` and merges with that constant's doc. Move `BEFORE` and `ime_document` above the old comment.
11. **The `text_length_utf16` comment in `view.rs` says desktop platforms do not ask for it.** That is true of
    gpui-pre's macOS backend today (`vendor/gpui-pre/src/input.rs:20`). The handler now returns a value on
    desktop too, so a future GPUI that queries it on macOS sees only the composition, which is correct anyway.

### Checked and fine

- **Invariants.** The phone forgets its pairing only when the computer explicitly answers `paired:false`, never on
  an error or timeout (`phone.rs:289`). `TerminalEvent::Finished` is emitted only on the core's own word
  (`view.rs:963`). A dropped core means "Reconnecting…" followed by a reattach, never a relaunch. All facts come
  from the core's model.
- **Token handling.** The token is kept only in the Keychain. `Paired`'s `Debug` leaves it out, and a test
  proves that. The Keychain needs real entitlements: they are linked for the simulator, and a device build must be
  signed with the team prefix.
- **What the phone can reach.** The phone gets exactly the existing `/ws?viewer=phone` device scope
  (`ClientKind::Mobile`), the same as the web phone. The spike adds no core route. Traffic is plain `http://` on
  Wi-Fi or Tailscale, the same exposure as today's web phone.
- **Desktop changes.** In `client.rs`, `split_base_url` keeps loopback-only for the local token, and only
  `Core::paired_device` drops that check. The spike also adds `agent_ui_get`/`answer` frames, which are covered
  by the frame test. In `TerminalView`, the placeholder, backspace-as-DEL and LF→CR changes apply on iOS only.
  The JIT `compiler` feature still applies on desktop: the merged desktop build and tests passed.

## Merge cost

- **Code:** about 2,200 reviewable lines (`crates/perch-ios` ~1,900; perch-native +135/−28; build and config ~60).
  Another ~2,600 lines are vendored portable-pty. Dropping `spikes/` removes ~11.7k lines.
- **Conflicts:** none today. The risk grows with drift: `client.rs` and `view.rs` are hot files on main, and
  `perch-ios` compiles against perch-native's public API (`follow`, `Model`, `TerminalView::request`/`can_stop`/
  `reattach`), so a main refactor can break it silently. This happens because `perch-ios` is not in
  `default-members` and none of the AGENTS checks list it. Once merged, add `cargo test -p perch-ios` to the
  check list, or to clippy's `--workspace` run, which already compiles it.
- **Build cost:** `cargo clippy --workspace` now also compiles `perch-ios`, which is cheap because it shares
  perch-native. An iOS build needs nightly `-Zbuild-std`, `RUSTC_BOOTSTRAP` and zig 0.16; that is documented
  in `sim.sh`.
- **Fixes I suggest before merging:** finding 1 (drop `spikes/`) and finding 10 (the doc comment). Findings 2–5
  are each a few lines and can come before or right after the merge.

## The five owner decisions, with recommendations

1. **Rust GPUI phone view (built) vs the web's `mobile-*` stock screens on native later.** *Recommend: keep the
   Rust view as the iOS shell now, and treat the stock-screen route as the target once the `perch` host module
   is decoupled from `Workspace`.* The Rust view is a single ~1k-line file over shared client, model and terminal
   code, and it is cheap to delete later. Waiting for the decoupling would block any phone app on unrelated
   refactoring. Record that the phone view stays minimal (pair, list, terminal, question card) and grows no
   features of its own that duplicate the stock screens.
2. **Link `perch-core` whole on iOS vs a `perch-protocol` crate.** *Recommend: link it whole for now, and
   schedule the split for when a device or TestFlight build is planned.* The phone uses only `protocol` types
   and one constant. The split would shrink the binary, remove the portable-pty patch (finding 9) and keep server
   code such as SQLite and PTY off the phone. It touches a crate many sessions edit, so it should not gate this
   merge.
3. **The relay's phone role in Rust (a phone outside the LAN or Tailscale).** *Recommend: defer it.* Tailscale
   already covers off-LAN use, and the app refuses relay links with a clear message (`link.rs`). Porting the
   sealed tunnel is security-sensitive work that deserves its own plan and review. Revisit when a real user needs
   the phone off Tailscale.
4. **The unpair edge case (the computer turns phone access off, and a LAN phone keeps its pairing).**
   *Recommend: accept the current behaviour and document it.* When phone access is off, the phone cannot reach
   the computer, so keeping the pairing is correct under "unknown is not exit". Revocation (Settings > Devices >
   remove) is the explicit path and works, as `phone_remote` proves. Pair this decision with finding 3, so that
   the phone's own Unpair either revokes the device or tells the person to revoke it on the computer.
5. **`TerminalView`'s one-character IME placeholder on iOS.** *Recommend: accept it.* It is `cfg`-gated to iOS,
   and the smallest fix for a gpui iOS limitation (backspace in an empty document is dropped). Desktop input
   methods see exactly what they saw before. Add a unit test for the backspace and LF→CR mapping if it can run
   on macOS through the `range.start < BEFORE` path, and track an upstream gpui fix so the placeholder can be
   removed later.

## Unresolved questions

- Does the core have, or should it have, a route a paired device can use to revoke itself (finding 3)?
- Should `spikes/ios-gpui/` be kept anywhere, such as a tag, or simply deleted?
