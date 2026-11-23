# Brief: how the native client gets Files, the editor, Git and review (research, read-only)

Asked by the owner 2026-11-15. **Research only**: change no code, commit nothing; prototypes only in a scratch
directory if a claim needs a run. Rules otherwise as `agent-rules.md` here. Code to read:
`/Users/hwiii/Github/perch-wt/native-mods` (`feat/native-mods`).

## The owner's constraints

- The Tauri app and its code will be removed; only the native app stays. So "hand off to Tauri" can only mean
  **running the web code inside the native app** (for example a web view pane in the GPUI window hosting the stock
  Files/editor/Git screens), never opening the Tauri app.
- The native client must keep hot-swappable stock mods and match the Tauri app (`docs/DECISIONS.md`, the mods and
  stock-screen entries; memory: the native client bar).
- End goal for files and Git: at least what VS Code does, in the native window (`docs/ROADMAP.md`, native section).

## Options to compare (add any better one you find)

A. **Web view pane in the native window** (e.g. `wry`/WKWebView embedded in the GPUI window) running the existing
   stock screens: Files, CodeMirror editor, Git and review, browser, chat.
B. **Native Rust editor and panels**: GPUI-based (`gpui-component` editor, Zed's editor/rope/tree-sitter crates as
   libraries, or another), with Files/Git as native or JavaScript mods through the existing QuickJS mod engine.
C. **Hybrid**: native file tree, Git and review as mods (engine already runs React screens); only the editor (or
   only CodeMirror) in a web view, or the reverse.

For each: what it takes (work, crates, licence), memory and start-up cost (the native client exists to cut the web
engine's ~270 MB; measured figures are in `docs/ROADMAP.md`), typing latency and large-file behaviour, IME and
accessibility, how mods and stock screens survive (can a person's clone of the editor screen still replace it?),
keyboard ownership between GPUI and a web view, focus, drag and drop, theme tokens, the phone (which keeps the
web UI), Linux/Windows later, and the risk of a dead end. Use evidence: read the code, check crate docs and issues,
measure in a scratch prototype when a number decides it. The earlier editor spike is in git history:
`git show 745868fe^:plans/261112-0025-native-gpui-ghostty-terminal/editor-spike-findings.md`.

## Output

`plans/261113-0037-native-terminal-fixes-and-mod-engine/editor-research.md` in the owner's checkout (that file
only): the recommendation first with its reasons, then the comparison table, evidence (marked verified or belief),
the first steps, and the questions for the owner. Then `perch report` with the path and the recommendation in two
sentences.
