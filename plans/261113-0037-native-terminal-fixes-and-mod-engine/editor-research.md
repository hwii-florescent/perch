# Files, editor, Git and review in the native client: research

2026-11-15, research only (no code changed, nothing committed, no prototype run). Code read: `feat/native-mods` at
`cb0d5e14` in `/Users/hwiii/Github/perch-wt/native-mods`, the web app in the owner's checkout, and the crates in the
local cargo registry. **Verified** = read in source or registry this session. **Belief** = inference, not run.

## Recommendation: option C, with the native editor (no web view for Files, the editor, Git or review)

Keep Files, Git and review as the React stock screens they already are, run by the native client's existing mod
engine (the `react-runtime` that already draws the sidebar, tabs, dialogs and 14 more screens). Put a native GPUI
editor where the web puts CodeMirror, and later a native diff view where review shows long diffs. Do not embed a web
view for these screens. A web view is still needed for browser panes, because those are real web pages; build it
for that, load it only when a browser pane is open, and keep it out of the editor path.

Reasons, strongest first:

1. **The mods bar is already met without a web view.** The native client runs the web's own React stock screens
   through a DOM shim, a CSS cascade and a React renderer onto gpui-kit elements (Verified:
   `crates/perch-native/mods/react-runtime/`, `src/mods/react_host.rs`; gate 310 of 332 states pass,
   `next-steps.md`). `stock:files` (811 lines) and `stock:review` (982 lines) are ordinary screens of the same kind
   (Verified: `packages/web/src/stock-ui/files`, `review`), so a person's copy replaces them the same way.
2. **CodeMirror was never a cloneable screen.** DECISIONS (2026-11-09, "Engines") lists "xterm and CodeMirror" as
   host-owned engines; the files screen receives the editor from the host (`editorRef`, `CodeEditor` props). A native
   editor element in that slot keeps exactly today's contract: the screen around it stays a mod, the engine stays
   Perch's, as xterm already became Ghostty (Verified: DECISIONS; `stock-ui/files/files.tsx` lines 590-641).
3. **The editor engine is already in the build.** The vendored `gpui-base` contains the full editor
   (`input/editor/`: display map, folding, search, indent, decorations, undo; about 30,700 lines with the shared
   input engine), and the vendored `gpui-shell` already exposes it to JavaScript mods as `EditorState` / `Editor`
   with a syntect highlighter (Verified: `vendor/gpui-kit/crates/shell/src/materialize/components/editor.rs`,
   `syntax.rs`, `typings.rs:3179`; `syntect 5.3.0` and `ropey 2.0.0-beta.1` already in `Cargo.lock`). No new crate,
   no GPUI pin move, no `gpui-pre` change.
4. **A web view brings back the cost the client exists to cut.** Native with one terminal: 44 MB (58 MB with its
   core); Tauri idle 146 MB measured, 231 MB estimated (Verified: ROADMAP, native section). A WKWebView pane running
   the React app plus CodeMirror starts its own WebContent process; I expect most of the difference to come back the
   moment any file is open, which is most of the time (Belief, not measured).
5. **A child web view fights the GPUI window.** wry's `build_as_child` puts an `NSView` over GPUI's Metal view
   (Verified: `wry-0.55.1/src/lib.rs:1471`; GPUI's `Window` implements `HasWindowHandle`, `gpui-pre-0.3.8/src/
   window.rs:7434`). Nothing GPUI draws (menus, the palette, toasts, dialogs, tab drag) can appear over it, keys go to
   the web view's first responder and bypass GPUI's keymap, and focus, drag and drop and theme tokens need a bridge
   both ways (Belief from how native child views compose; the Tauri app already works around the same overlay
   problem for browser panes). On Linux `build_as_child` is X11 only, not Wayland (Verified: wry docs in source).

What C costs: the JavaScript editor API is thin today (`value`, `set_value`, `on change/submit/focus/blur`), and
today's editor has parity work the spike listed (typing helpers, matching brackets, go to line, Ask agent menu,
external change without an undo entry, EOL handling, theme mapping). Large diffs through the React runtime may be
slow (a 40-session sidebar takes about 550 ms to draw first, `next-steps.md`), which is why a native diff element is
the second engine to add.

## Comparison

| | A. Web view pane (stock screens + CodeMirror) | B. All native (GPUI editor and panels in Rust) | **C. React screens on the mod engine + native editor (recommended)** |
|---|---|---|---|
| Work | Embed wry child view, key/focus/z-order bridge, sign-in for the page, theme and drag bridges; screens free | Editor M + parity M-L (spike); Files tree, Git, review rewritten in Rust (L); stock-screen copies lost unless re-exposed | Editor element exists; extend its JS API and parity (M-L); Files/review run as React screens (S-M each, if the runtime covers them); native diff element later (M) |
| New crates / licence | `wry` 0.55 (MIT/Apache, already in lock for Tauri) | none needed (`gpui-base` vendored; optional `gpui-component =0.7.2` Apache-2.0 for its virtualized `diff` and `tree`) | none to start; optional `gpui-component` `diff` module later |
| Memory / start-up | Adds a WebContent process and a React+CodeMirror page per window (Belief: back toward Tauri's 146-231 MB) | Lowest | Near B: QuickJS screens plus native editor state per open file (Belief) |
| Typing latency, large files | CodeMirror: good; skips highlight above 300k chars | gpui-base editor: 50k lines open 93 ms, edit+render 97 ms release (spike, single run, headless) | Same as B for the editor; review diffs in React may be slow until native diff |
| IME, accessibility | Browser's: best today | IME through GPUI `InputHandler` (exists, not verified by a person); accessibility weak (`macos_accessibility.rs` only partial) | Same as B |
| Mods and stock screens | Survive unchanged (they are the web code) | Lost unless each panel gets a JS face | Survive: Files/review/menus stay cloneable screens; the editor stays a host engine, as today |
| Keyboard, focus, drag and drop | Split between two responders; GPUI overlays cannot cover the web view | One owner (GPUI) | One owner (GPUI) |
| Theme tokens | Need pushing into the page (CSS vars) | Native | Native; `syntax` colours map from Perch tokens |
| Phone | Unchanged (keeps web UI) | Unchanged | Unchanged; same screen sources as the phone's desktop screens |
| Linux / Windows | Wayland unsupported by child web views; WebKitGTK quirks | GPUI's own port status | Same as B |
| Dead-end risk | High: two UI stacks in one window forever, the 270 MB problem returns | Medium: much Rust UI that mods cannot replace | Low-medium: depends on React runtime coverage and the vendored editor's quality |

## Evidence

Verified:

- Vendored engine exposes `EditorState.new({ language, value, line_numbers, folding, readonly, soft_wrap, syntax,
  font_family, font_size })` and `Editor.new(state)` to mods (`vendor/gpui-kit/crates/shell/src/typings.rs`,
  `src/entities.rs:187-215`, `create_editor` at line 463). Highlighting is syntect, through `gpui-base`'s
  parser-independent `InputHighlighter` (`shell/src/syntax.rs`); tree-sitter is not in the build.
- No native stock mod uses `Editor` yet (only the React runtime's sources were searched as noise).
- `gpui-component 0.7.2` (pinned to `gpui-pre =0.3.8`, per the spike) ships a read-only virtualized `diff` module
  "inspired by Diffs from Pierre", with conflict parts and selection (8,118 lines with tests), and a `tree`
  wrapper over `gpui_base::TreeState` (registry source).
- Web editor today: `CodeEditor.tsx` 270 lines plus `editorKeymap`, `editorDiff`, `editorSearchPanel`,
  `editorSyntax`, `editorTyping` (about 450 lines together); review diffs are React rows over the `diff` package,
  not CodeMirror (`package.json`, `stock-ui/review/review.tsx`).
- PDF uses `pdfjs-dist`; images, audio and video are browser elements (`WorkspacePdf`, `WorkspaceImage`,
  `WorkspaceFileAsset`). These have no native counterpart in the build.
- ROADMAP: the end goal is at least VS Code's files and Git in the native window; native and Tauri memory figures
  as quoted above.

Belief (not run):

- The web view's added memory; the React runtime's speed on a long diff or a large file tree; whether
  `files.tsx`/`review.tsx` use any CSS or DOM the runtime refuses (`@container` queries appear in `files.tsx`; the
  runtime source mentions them, coverage not checked).
- That Zed and longbridge avoid web views inside GPUI windows for the overlay and focus reasons above.
- The spike's gaps still stand: real typed input, IME and frame time of the editor were not verified.

## First steps

1. **Measure two numbers in a scratch prototype** (headless, isolated): RSS of a minimal wry child WKWebView loading
   the built web app's file screen, and first-draw time of `stock:review` with a 5,000-line diff through the React
   runtime. The first confirms or refutes reason 4; the second decides when the native diff element is needed.
2. **Extend the JS editor API** in `perch-native`'s host module (not in `gpui-pre`): cursor and selection, range
   replace without an undo entry (for store echoes, `editorDiff.ts`), search, go to line, readonly toggle, a
   context-menu hook for Ask agent, and the theme's syntax colours from Perch tokens.
3. **Run `stock:files` on the native mod engine** with the editor slot filled by `Editor`, against the existing
   draft/conflict contract, and add its states to the parity gate (this also unblocks the six file-tab gate states).
4. **Drive real typing headlessly** by dispatching actions on the `EditorState` entity (auto-close, Enter indent,
   undo) against `editorTyping.ts` rules, then a person's pass for IME on a lit screen.
5. **Then `stock:review`**, switching long diffs to a native diff element (vendor `gpui-component`'s `diff` module,
   Apache-2.0, or write a smaller one on `gpui-base`'s list) if step 1 shows the React path is too slow.
6. **Browser panes** get the wry child view as their own task, loaded lazily; PDF and media viewers either use it
   too or open in Quick Look / the default app until a native viewer exists.

## Questions for the owner

1. Is a web view acceptable for browser panes only (loaded when one is open), with Files, the editor, Git and review
   kept web-view-free?
2. Accept syntect (already in the build) for highlighting instead of tree-sitter, at least until a language needs
   more (it lacks tree-sitter's incremental parse and structural folding)?
3. Until native viewers exist, may PDF, audio and video open in Quick Look or the default app instead of in a pane?
4. Should a person's copy be able to replace the editor engine itself (a new capability), or does the editor stay
   host-owned as on the web today?
