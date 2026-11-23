# Brief: measure, then plan the native Files, editor, Git and review work

Owner, 2026-11-15. Rules: `agent-rules.md` in this folder. Read first: `editor-research.md` (option C, its "First
steps" and the owner's answers) and the last section of `next-steps.md` ("Files, editor, Git and review: agreed
2026-11-15"). Code: `feat/native-mods` in `/Users/hwiii/Github/perch-wt/native-mods` (read only). Make your own
worktree `/Users/hwiii/Github/perch-wt/editor-measure`, branch `nm/editor-measure`, from `feat/native-mods`.

Agreed by the owner: Files, Git and review stay React stock screens on the native mod engine; a native GPUI editor
(vendored `gpui-base` editor, syntect) fills CodeMirror's host-owned slot; a web view (wry) only for browser panes,
loaded lazily; PDF/audio/video open in Quick Look or the default app for now; the editor engine stays host-owned.
Preview tabs (`tabs.keepOpen`, Cmd+Alt+Enter) belong in this work.

## 1. Measure (release builds, headless, isolated per TESTING.md; never focus a window)

- RSS of a minimal wry child WKWebView in a GPUI window loading the built web app's file screen, against native
  without it (decides whether a web view for browser panes is cheap enough to keep lazy, and confirms or refutes
  research reason 4).
- First-draw time and per-scroll cost of `stock:review` with a 5,000-line diff through the React runtime (decides
  when a native diff element is needed). Also the cost with 500 and 20,000 lines.
- Any other number the plan needs to decide a phase (for example editor open time on a 10,000-line file with the
  vendored `EditorState` + syntect).

Write the numbers, method and commands to `editor-plan/measurements.md` in this folder of the owner's checkout. Keep
prototype code on `nm/editor-measure` (local commits allowed), never merged.

## 2. Plan

Run `/ak-plan --deep` (the owner asked for it) with the measurements as input. Plan dir:
`plans/261115-2142-native-files-editor-git-review/` in the owner's checkout. Cover: the JS editor API in the host
module, `stock:files` on the mod engine with the editor slot, preview tabs, typing rules (`editorTyping.ts`), draft
and conflict contract, `stock:review` and the diff element decision, Git, browser panes with lazy wry, Quick Look,
parity gate states for each, and memory budgets. Each phase: files, tests, acceptance, risks. Respect DECISIONS and
the protocol/compatibility rules in AGENTS.md.

## Done means

`measurements.md` with numbers, the plan directory, no changes to `feat/native-mods` or `main`. Final `perch report`:
the numbers, the plan path, the phase list, and decisions the owner must make. Then stop.
