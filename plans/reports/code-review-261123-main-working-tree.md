# Review: uncommitted working tree on main (HEAD c510a52b)

Read-only review of `git diff` (85 tracked files). No builds or tests were run.

## What the diff is

The diff holds three behaviour changes plus a lot of formatting. Comparing each file's HEAD and working copy token by token shows:

- **59 files are formatting only** (rustfmt reflow, import/`mod` order, blank lines). That covers every perch-core file, every `crates/perch-native/tests/chat_*` file, `screen_engine_measure.rs`, `terminal_render.rs`, `workspace_lifecycle.rs`, `files/markdown.rs`, `workspace/chat.rs`, `mods/chat_files.rs`, and **48 of the 51 vendored gpui-kit files**. The root files use rustfmt edition-2021 style (`{json, Value}`), so that is `cargo fmt` run at the root. The vendor files use 2024 style (`{TestAppContext, div, ..}`), so that is `cargo fmt` run inside `vendor/gpui-kit`, which is its own workspace. That run also explains the untracked `vendor/gpui-kit/Cargo.lock`.
- **Behaviour changes:**
  1. Holding the jump keys' modifiers shows the jump keys: Control+Shift numbers the sidebar's workspaces and Command numbers the strip's tabs. This is in web and native.
  2. The panel toggles' tooltips name their keys, and the sidebar's Settings, New chat and Add project tooltips use `tip()`. This is in web and native, and includes the vendored `text_tooltip`.
  3. The workspace keys (`nests.next/prev/jumpN`) land where a click on the row would, through `workspace.open`, instead of on `stop.sessions.first()`.

I found no protocol change: `protocol.rs` and `protocol.ts` are untouched. I also found nothing that turns unknown into exit or relaunches.

## Findings

### Medium

1. **THIRD_PARTY_NOTICES.md has no line for the new gpui-kit patch.**
   - Where: `vendor/gpui-kit/crates/shell/src/lib.rs:132`, `vendor/gpui-kit/crates/shell/src/materialize.rs:141`, `vendor/gpui-kit/crates/shell/src/materialize/components/tooltip.rs:95`.
   - What is wrong: all three have `PERCH:` marks, but the notices list (THIRD_PARTY_NOTICES.md, around lines 290 and 343) does not name `text_tooltip`/`label_view`, the shell's tooltip label for a host's own Rust controls. AGENTS.md asks for both the mark and a notices line, and earlier commits did the same (8b19c81a, 1e9fc182).
   - Failure: the vendored tree differs from upstream in a way the notices don't disclose.
   - Fix: add a bullet such as `vendor/gpui-kit/crates/shell/src/materialize/components/tooltip.rs`, `.../materialize.rs` and `.../lib.rs`: `text_tooltip`, the same tooltip label for a host's own controls. Commit it with the tooltip change.

2. **48 vendored gpui-kit files carry formatting-only churn, plus an untracked `vendor/gpui-kit/Cargo.lock`.**
   - What is wrong: none of these files have `PERCH:` marks or notices lines. Reformatting vendored upstream code makes every later upstream compare or re-vendor noisy, and it hides the real `PERCH:` patches. The root `cargo fmt --check` never covers `vendor/` (the workspace's `exclude`), so nothing needs this change.
   - Fix (lead/owner): discard these files, for example `git checkout -- <the vendor fmt-only list below>` and delete `vendor/gpui-kit/Cargo.lock`. Keep only the three tooltip files. If the owner wants gpui-kit formatted, give it its own `chore(gpui-kit)` commit with the owner's approval.

### Low

3. **Every modifier change re-renders the whole Workspace and re-runs `Perch::sync`, even when no hint can change.**
   - Where: `crates/perch-native/src/workspace.rs:5878`.
   - What is wrong: `on_modifiers_changed` sets `held` and calls `cx.notify()` on any change.
   - Failure: typing a capital letter in a terminal (Shift down, then up) costs two full window renders and two syncs. A sync builds `WindowState`, which includes `terminal_states` and `browser_drawer_state`. No script re-renders, because `set_hints` only bumps on a real change, so this is host-side cost, not a budget breach.
   - Fix: compute `shortcut_hints` in the listener, and `notify` only when it differs from the last value. Alternatively, notify only when the old or new modifiers match some `nests.jump`/`tabs.jump` chord's modifiers.

4. **Stale comments after the `go_to` change.**
   - `crates/perch-native/src/actions.rs:368`: `pick_workspace` still says "its first session opens". It now hands the window a workspace, which shows what it showed last, else its newest session, else its start page.
   - `crates/perch-native/src/workspace.rs:3995-4001`: the binding is still named `empty`, and the comment still says "A workspace with no session: its start page". This path now handles every workspace key, and `workspace.open` decides what it shows.
   - Fix: reword both. Rename `empty` to `place` or `landing`.

5. **The native typings don't list the new `shortcut` field.**
   - Where: `crates/perch-native/mods/perch.d.ts:301`.
   - What is wrong: `WorkspaceTab` lacks `shortcut?: string`, though `packages/web/src/perch-sdk.d.ts` and MOD-SDK.md have it. This file was already behind (no `parentId`, and `kind` is `"session"` only), so this is a nit for a mod author who reads the native typings.

6. **Missing tests (small).**
   - The tooltip text with a key (`withKey` in `StockWindow.tsx`, and `shell::with_key` plus the toggles) has no assertion in web or native. One web test reading `title` of `sidebar-collapse-toggle` with a bound `global.sidebar` would cover the web side.
   - The native "window deactivation clears held hints" branch (`workspace.rs:5358`) is untested.

### Checked and fine

- **Nav `go_to`:** the `Outcome::Workspace` path reaches `run_command("workspace.open")` (`workspace.rs:3995-4016`, via `Sidebar::take_workspace`). A project stop maps through `landing_workspace`. The new unit test covers the hidden-worktree chat case. This matches the web's `navigateToWorkspace`.
- **Tab hints:** they use `drawn_strip`, the list `tabs.jumpN`/`tabs.last` jump through (`workspace.rs:4072`). The web's `tabShortcutHints` uses the same `currentTabs` order as `jumpToNthWorkspaceTab`, and the WorkspaceNavigation test asserts it. Hints for 1-8, then `tabs.last` on the last tab of a longer strip, match on both sides.
- **`Keymap::held_label`:** it requires exactly the chord's modifiers and honours a person's binding (unit test). The web's `heldLabel` refactor keeps `nestShortcutHints` behaviour.
- **Split readers:** `hints.workspaces` and `hints.tabs` are separate parts. A Command press does not re-render the sidebar (`workspace_keys_window.rs` `held_hints`).
- **Exported mods:** `mods/tabs/tabs/main.js` and `mods/new-session/tabs/main.js` are the same export. The sidebar exports match their `stock-ui` sources. `tip` is exported by `sdk.ts` and was already imported in `overview.js`.
- **Test mock:** `chromeViews.test.tsx` adds `shortcutLabel` to the `../keybinds` mock, as `tip()` in the overview now needs.

## Proposed commit split

Order matters: the web stock screens before the native code that reads `tab.shortcut`. Hunk splits are marked; use `git add -p` for those files.

1. **`style: cargo fmt the Perch crates`** (formatting only, matches the earlier commit of that name)
   - crates/perch-core/src/native_ui/claude.rs
   - crates/perch-core/src/uploads.rs
   - crates/perch-native/src/files/markdown.rs
   - crates/perch-native/src/workspace/chat.rs
   - crates/perch-native/src/mods/chat_files.rs
   - crates/perch-native/tests/chat_live_window.rs
   - crates/perch-native/tests/chat_scroll_window.rs
   - crates/perch-native/tests/chat_window.rs
   - crates/perch-native/tests/screen_engine_measure.rs
   - crates/perch-native/tests/terminal_render.rs
   - crates/perch-native/tests/workspace_lifecycle.rs

2. **`fix(native): a workspace key lands where a click on its row does, never on a hidden worktree's chat`**
   - crates/perch-native/src/actions.rs (whole file, except `stop_ids`, which goes with commit 5; or keep `stop_ids` here, since it is a harmless addition)
   - Fold in the comment fixes from finding 4: actions.rs:368, and the `empty` comment at workspace.rs:3995-4001.

3. **`feat(native): the panel toggles' tooltips name their keys, as the web's`** (tooltips with keys, web and native)
   - vendor/gpui-kit/crates/shell/src/lib.rs
   - vendor/gpui-kit/crates/shell/src/materialize.rs
   - vendor/gpui-kit/crates/shell/src/materialize/components/tooltip.rs
   - THIRD_PARTY_NOTICES.md (the new line from finding 1)
   - crates/perch-native/src/shell.rs
   - crates/perch-native/src/workspace.rs, these hunks only: `let (sidebar_key, drawer_key)` (around 5460) and the three `sidebar_toggle`/`drawer_toggle` call sites (around 5512, 5565, 5660, 5677)
   - packages/web/src/components/StockWindow.tsx
   - packages/web/src/stock-ui/sidebar/main.tsx
   - packages/web/src/stock-ui/sidebar/overview.tsx
   - crates/perch-native/mods/sidebar/sidebar/main.js
   - crates/perch-native/mods/sidebar/sidebar/overview.js
   - packages/web/src/components/chromeViews.test.tsx
   - It could be split into a `feat(web)` commit and a `feat(native)` commit if preferred. The vendor files and notices go with the native one.

4. **`feat(web): holding the tab keys' modifiers numbers the strip's tabs in place of their icons`**
   - packages/web/src/keybinds.ts
   - packages/web/src/keybinds.test.ts
   - packages/web/src/sdk.ts
   - packages/web/src/perch-sdk.d.ts
   - packages/web/src/stock-ui/tabs/main.tsx
   - packages/web/src/components/WorkspaceNavigation.test.tsx
   - crates/perch-native/mods/tabs/tabs/main.js
   - crates/perch-native/mods/new-session/tabs/main.js
   - docs/MOD-SDK.md
   - crates/perch-native/mods/perch.d.ts (if finding 5 is fixed)

5. **`feat(native): holding the jump keys' modifiers numbers the sidebar's workspaces and the strip's tabs, as the web's`**
   - crates/perch-native/src/keymap.rs
   - crates/perch-native/src/mods/perch.rs
   - crates/perch-native/src/sidebar/navigation.rs
   - crates/perch-native/src/ui.rs
   - crates/perch-native/tests/workspace_keys_window.rs
   - crates/perch-native/src/actions.rs `stop_ids` hunk, if it was not taken in commit 2
   - crates/perch-native/src/workspace.rs, the remaining hunks: the `held` field and its init, `shortcut_hints`, the deactivation reset (around 5358), and `on_modifiers_changed` (around 5878)

**Not to commit (finding 2):** discard the formatting-only vendor files and delete the untracked `vendor/gpui-kit/Cargo.lock`, unless the owner wants a separate `chore(gpui-kit): cargo fmt`:

- vendor/gpui-kit/crates/base/src/combobox.rs
- vendor/gpui-kit/crates/base/src/focus_trap.rs
- vendor/gpui-kit/crates/base/src/input/base/element.rs
- vendor/gpui-kit/crates/base/src/input/base/state.rs
- vendor/gpui-kit/crates/base/src/input/base/undo_manager.rs
- vendor/gpui-kit/crates/base/src/motion/reveal.rs
- vendor/gpui-kit/crates/base/src/plot/appear.rs
- vendor/gpui-kit/crates/base/src/plot/element.rs
- vendor/gpui-kit/crates/base/src/plot/path_cache.rs
- vendor/gpui-kit/crates/base/src/plot/shape/area.rs
- vendor/gpui-kit/crates/base/src/plot/shape/radial_line.rs
- vendor/gpui-kit/crates/base/src/positioner.rs
- vendor/gpui-kit/crates/base/src/questionnaire/keyboard.rs
- vendor/gpui-kit/crates/base/src/resizable/panel.rs
- vendor/gpui-kit/crates/base/src/resizable/resize_handle.rs
- vendor/gpui-kit/crates/base/src/scroll_bounce.rs
- vendor/gpui-kit/crates/base/src/scrollable_mask.rs
- vendor/gpui-kit/crates/base/src/scrollbar.rs
- vendor/gpui-kit/crates/base/src/select.rs
- vendor/gpui-kit/crates/base/src/selectable_text.rs
- vendor/gpui-kit/crates/base/src/text/inline.rs
- vendor/gpui-kit/crates/base/src/text/inline_flow.rs
- vendor/gpui-kit/crates/base/src/text/inline_object.rs
- vendor/gpui-kit/crates/base/src/text/node.rs
- vendor/gpui-kit/crates/base/src/text/text_view.rs
- vendor/gpui-kit/crates/base/src/text_selection.rs
- vendor/gpui-kit/crates/base/src/virtual_list.rs
- vendor/gpui-kit/crates/shell/src/assets.rs
- vendor/gpui-kit/crates/shell/src/engine/quickjs/code_cache.rs
- vendor/gpui-kit/crates/shell/src/engine/quickjs/entity_api.rs
- vendor/gpui-kit/crates/shell/src/engine/quickjs/host_modules.rs
- vendor/gpui-kit/crates/shell/src/engine/quickjs/lifecycle.rs
- vendor/gpui-kit/crates/shell/src/engine/quickjs/mod.rs
- vendor/gpui-kit/crates/shell/src/engine/quickjs/scheduler.rs
- vendor/gpui-kit/crates/shell/src/engine/quickjs/template.rs
- vendor/gpui-kit/crates/shell/src/entities.rs
- vendor/gpui-kit/crates/shell/src/materialize/components/scrollbar.rs
- vendor/gpui-kit/crates/shell/src/materialize/text_view.rs
- vendor/gpui-kit/crates/shell/src/measure.rs
- vendor/gpui-kit/crates/shell/src/path.rs
- vendor/gpui-kit/crates/shell/src/plugin.rs
- vendor/gpui-kit/crates/shell/src/probe.rs
- vendor/gpui-kit/crates/shell/src/root.rs
- vendor/gpui-kit/crates/shell/src/runtime.rs
- vendor/gpui-kit/crates/shell/src/scroll.rs
- vendor/gpui-kit/crates/shell/src/tests/reload_tasks.rs
- vendor/gpui-kit/crates/shell/src/view.rs
- vendor/gpui-kit/crates/shell/src/watch.rs

## Unresolved questions

- Should gpui-kit's formatting churn be dropped (recommended) or kept as an owner-approved chore commit?
