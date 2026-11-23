# Phase 1 (tabs model) report

Status: DONE_WITH_CONCERNS. Branch `nm/tabs-model`, commit `5ac4e49f` fix(native): a workspace's strip lists every session the core has for it and comes back after a relaunch.

## What changed
1. **Session tabs come from the core.** `Tabs::sync_sessions` (`tabs.rs`) and `Workspace::sync_strips` run on entering a workspace, on every store change and in `on_open`. They replace `follow_order` and `open_sub_sessions`.
   - Every session of the workspace gets a tab, in the core's order (`navigation::sessions_of_workspace`, `workspace_key`). Files and splits keep their slots.
   - Sessions put away or ended stay out.
   - A tab leaves only once the core's list has been read and the session is listed elsewhere, or it has no terminal here. A just-launched session is opened before the core lists it.
   - New tabs get a parked pane with no terminal. `keep_in_bounds` attaches it when the tab is shown, so no extra PTYs are opened.
2. **No nesting in the strip.** Sub-sessions are no longer moved next to their lead, so a dropped tab stays put. `shown_strip_of_workspace` is deleted.
3. **Persistence.** `.window.json` gains a `tabs` record: `{strips: {ws: Tabs}, putAway}`.
   - It holds every non-session tab (file, review, browser), where each sits among the sessions, the split sets, previews and the active tab.
   - `Tabs` is serde-serialised. `restored()` sanitises what is read back, so a broken file gives defaults.
   - The old `.window.json files` key and `native-last-tabs.json` are read once, when there are no strips. The `last_tabs` and `remember_shown` code is removed.
4. **The drawer follows the terminal.**
   - New in `navigation`: `terminal_scope_id` (matches the web's test vectors), `scope_workspace`, and `workspace_record` (a port of `workspaceRecord`).
   - `drawer_scope` feeds Files and Git.
   - File tabs opened from a scoped drawer are keyed `<scope>\n<path>` and filed in the owning workspace's strip (`tab_workspace`, `open_file`).
   - Visibility follows the web's rule through `Workspace::drawn_strip`.

## Files outside the phase's list (kept minimal)
- `mods/perch.rs`: the strip comes from `drawn_strip`. `workspace_files`, `git_review` and `media_file` use `workspace_record`, so `term:` scopes get a root folder.
- `sidebar.rs`: adds `Store.listed`.
- `workspace/review.rs`: uses `drawer_scope`.
- `Cargo.toml`: adds `base64 = "0.22"`, already in the lockfile through the core.

## Behaviour changes beyond the spec
- A tab whose session ended (`TerminalEvent::Ended`) stays out while the core still lists it. This uses an in-memory `ended` set.
- `terminal.peek` now refuses only a session that is on screen. A session whose tab is out of sight peeks through its own pane, and park lets that terminal go.
- Preview tabs are kept across a relaunch, as the web keeps them.

## Tests
- **New unit tests:**
  - `tabs.rs`: `sync_sessions`; a round trip with review, browser, file, split and preview; a broken record.
  - `navigation.rs`: `terminal_scope_id` against the web's vectors; `workspace_record` and `scope_workspace`; strip order without nesting.
- **New in `workspace_tabs_window`:**
  - The owner's relaunch repro: click bravo, and the strip shows alpha and bravo plus the kept file, browser, review and split. An ended session is dropped.
  - A check of the record the window writes.
- **Updated expectations** that encoded the old one-tab-per-opened-session or nesting behaviour: `files_window`, `mods_chrome_window`, `mods_responsive`, `mods_sidebar_actions`, `tab_order_window`, `workspace_keys_window`, `workspace_lifecycle`, `workspace_render`.

## Commands and results
- `cargo test -p perch-native --no-fail-fast`: every target passes, 0 failures. This includes the real-core harnesses `workspace_session` and `workspace_lifecycle`.
- `cargo fmt -p perch-native`: clean. I reverted a format-only change it made to `diff/element.rs`, which belongs to phase 4.
- `cargo clippy -p perch-native --all-targets`: no warnings in my code. The remaining warnings are in test files I did not touch: `mods_chrome_screens_window`, `mods_window_commands`, `workspace_window_size`.
- No stock-ui or JS changes, so no npm runs.

## Concerns
- `Tabs::step` and `Tabs::jump` still visit a scoped file tab that `drawn_strip` hides. That only happens while its terminal is open and another session is focused.
- `sync_strips` runs on every store change, and `keep_tabs` serialises every strip on each render. Both are small (one `strip_of_workspace` per strip, a few hundred bytes per strip). The render cost is marked with a `ponytail:` comment.
- While a scoped file tab is active, the drawer stays on that tab's scope. The web keeps the terminal's scope through `nav.sessionId`; native has no "last session shown" notion.
- Not verified in the real app: the files mod drawing a `term:` root, and the drawer following a live `cd`.

## Unresolved question
Should next/previous tab and the Nth-tab chord skip hidden scoped tabs, as the web's do?
