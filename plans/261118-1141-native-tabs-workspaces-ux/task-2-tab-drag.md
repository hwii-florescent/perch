# Phase 2: tab drag smoothness, stuck ghost, stuck hover

Worktree `/Users/hwiii/Github/perch-wt/nm-tab-drag`, branch `nm/tab-drag`. Scout: `scout/tab-drag.md` (read fully).
Phase 1 (another session) owns strip derivation and `follow_order`; do not change those.

Do:
1. Lag: give the drag geometry (slide/pointer) its own perch part so only the tab strip / tab-drag screens re-read it,
   and stop the double flush / `cx.notify` per pointer move (`perch.rs:359`, `workspace.rs:1524-1561`). Target: zero
   script renders in screens other than tabs/tab-drag during a drag; measure render counts in a test.
2. Wrong slot: the drop must land in the slot the strip showed (verify `tab_drag.rs` slot math against the web's
   `tabDrag.ts`/`slideDrag.ts` with spans that changed mid-drag; spans are captured at press time).
3. Stuck ghost / leftover slide styles after a cut or late refresh: ensure drag end (drop, Escape, focus loss, tab
   closed) always clears the strip's slide state, even if a tabs-mod render was cut (`host.js:350-378`).
4. Stuck hover: the `PERCH:`-marked one-line fix in `vendor/gpui-pre/src/window.rs` (~5501) so MouseExited clears the
   last pointer position and group-hover row actions/popovers hide when the pointer or window focus leaves. This is an
   allowed PERCH: patch; keep it minimal and marked.
5. Sidebar row reorder (the "vertical tabs") must work in project organize now that attention sort defaults off; add a
   check in `tests/tab_order_window.rs` if not covered.
