# Measurements for the native Files, editor, Git and review plan

2026-11-15. Machine: Mac16,8, 24 GB, macOS 27.2. Release builds of `nm/editor-measure` at `9fa4bb13` (branched from
`feat/native-mods` at `5bfd0a47`; prototype only, never merged), worktree `/Users/hwiii/Github/perch-wt/editor-measure`.
Headless and isolated: offscreen GPUI windows for timings; for memory a private headless core (scratch `HOME`,
`PERCH_DB`, `PERCH_HOSTS`, `PERCH_SETTINGS`, `PERCHD_DIR`) and a native window that is created hidden, never ordered in,
never key. A watcher stopped any of our processes that became frontmost; none did. Every process was stopped and
checked gone. Single runs unless a median is stated; treat differences under about 10% as noise.

## Results at a glance

| Question | Number | Decision it drives |
| --- | --- | --- |
| Child wry WKWebView, app idle | native 115 MB alone; **201 MB** with the web view (+86 MB: WebContent 58, GPU 14, Networking 9, host +9) | A web view costs about as much as the whole native client. Keep it for browser panes only, created on first use and destroyed when the last one closes. Research reason 4 confirmed. |
| Same, 10,000-line file open in CodeMirror | **224 MB** (+109 MB over native alone) | A web-view editor would cost about twice the client. Native editor stays the plan. |
| Same, 5,100-line review open in the web | **509 MB** (WebContent 319 MB) | The web's own review is heavy too: a native diff element beats both. |
| `stock:review` on the React runtime, 500 lines | **1.9 s** to first draw, 41 ms per wheel step, RSS +146 MB; with shipped limits it **does not load** (render budget interrupt) | React rows do not work for diffs at any useful size. Native diff element is required before review ships, not later. |
| Same, 2,000 / 5,000 / 20,000 lines | 7.6 s / **19.9 s** / over 60 s (interrupted even with lifted limits); scroll 177 / **482** ms per step; RSS +311 / **+623 MB**; 5,000 lines exceeds the 256 MB script heap | Same. Cost is about 4 ms per diff line to open and 0.1 ms per line per scroll frame: every line is laid out every frame. |
| Vendored editor, no highlighter, 10,000 / 50,000 lines | open **26 / 76 ms**; scroll 1.8 ms per step; typing **1.8 ms** per key and frame; RSS +14 / +19 MB | The editor core is fast enough as is. |
| Vendored editor with syntect, 1,000 / 10,000 / 50,000 Rust lines | open 0.29 / **2.6** / 13 s; typing **131 ms / 1.28 s / 6.4 s per key**; scroll unaffected (3-4 ms) | syntect reparses the whole document on every edit, on the UI thread (`vendor/gpui-kit/crates/shell/src/syntax.rs`, `update`). An incremental, off-thread highlighter is the first editor task, with the web's 300,000-character highlight cap. |

## Method and commands

All prototype code is on `nm/editor-measure` (`git show 9fa4bb13 --stat`):

- `crates/perch-native/tests/review_measure.rs`: offscreen window (1280 x 800), no core. Opens the `review` screen
  (`crates/perch-native/mods/review/main.js`: the web's own `WorkspaceGitReview` export fed a synthetic diff of N
  lines over N/250 files, hunks of 40 lines with 8 deletions and 8 additions, every action a no-op), times open to
  the first frame that draws the diff (`git-diff` probe), then 20 wheel steps (3 lines each, each dispatched and
  drawn). Then the editor as a mod makes it (`EditorState.new({ language, value })` + `Editor.new`, written as a user
  mod in the `instructions` slot): open to first frame, wheel steps, a click into the text and typed keys (`a`, every
  tenth `enter`), each dispatched with `dispatch_keystroke` and drawn; the mod counts the `change` events it hears
  (all keys were heard). RSS is this test process's `ps` RSS before and after opening.
- `PERCH_MEASURE_UNBOUNDED_SCRIPTS=1` (prototype patch in vendored `gpui-shell` `sandbox.rs`) lifts the script time
  budgets (50 ms render, 500 ms event, 5 s load) to 60 s and the QuickJS heap from 256 MB to 8 GB, so the real cost
  can be timed. Without it the review fails as noted.
- `scripts/measure-webview/run.sh`: private headless core serving the built web app; the native client
  (`PERCH_NATIVE_TEST=1 PERCH_NATIVE_HIDDEN=1`) with `PERCH_NATIVE_WEBVIEW=<core url>` puts a wry 0.55 child
  WKWebView over the window (`build_as_child`, prototype code in `src/main.rs`), signed in by setting the
  `perch_local` cookie from an initialization script. `scripts/measure-webview/drive.js` drives the page from inside
  (adds the fixture repo as a project, opens Files and a 10,000-line `big.rs`, or the review of a 5,100-line working
  tree diff over 17 files) and reports when drawn. Memory is `footprint` (physical footprint), median of 3 samples
  after 8 s, of the native process plus the WebKit helpers that appeared with it. The same states in Playwright's
  headless WebKit give the page alone.

```sh
cd /Users/hwiii/Github/perch-wt/editor-measure
export ZIG=/opt/homebrew/opt/zig@0.16/bin/zig
cargo build --release -p perch-core -p perch-native --bin perch-core --bin perch-native
cargo build --release -p perch-native --test review_measure
npm run build:mods-runtime && (cd packages/web && npx vite build) && (cd e2e && npm ci)
scripts/measure-webview/native-timings.sh          # review and editor timings, shipped and lifted limits
PERCH_MEASURE_UNBOUNDED_SCRIPTS=1 PERCH_REVIEW_LINES=500,2000,5000,20000 PERCH_EDITOR_LINES=1 \
  target/release/deps/review_measure-<hash>         # review sizes with RSS
PERCH_REVIEW_LINES=1 PERCH_EDITOR_LINES=10000,50000 PERCH_EDITOR_LANGUAGE=text \
  target/release/deps/review_measure-<hash>         # editor without highlighter (rust for syntect)
env -u PERCH_SESSION -u PERCH_SHELL -u PERCH_TOKEN -u PERCH_USER_ZDOTDIR -u TERM_PROGRAM \
  PATH=<PATH without perch-native-*.shell/bin> scripts/measure-webview/run.sh both
```

## Raw results

Web view memory (`run.sh both`, physical footprint, MB):

| State | Native process | WebContent | GPU | Networking | Total |
| --- | --- | --- | --- | --- | --- |
| Native, no web view | 107.3 (median total 115.3) | - | - | - | 115.3 |
| + web view, app idle | 116.2 | 58.3 | 13.5 | 9.2 | 201.1 |
| + web view, 10,000-line file in CodeMirror (drawn in 302 ms) | 115.8 | 79.3 | 14.0 | 11.4 | 224.2 |
| + web view, 5,100-line review (drawn in 720 ms, 5,100 rows) | 158.5 | 319.3 | 14.7 | 11.4 | 508.7 |
| Headless WebKit page only: idle / file / review | - | 67.7 / 85.9 / 334.2 | 30.0 / 168.5 / 52.9 | 16.8 / 17.8 / 17.5 | 123.7 / 275.0 / 405.1 |

The headless page's GPU process grows with a file open (168 MB) where the hidden child view's does not; a shown
window would sit between the two. The 10,000-line file is over CodeMirror's 300,000-character cap, so it is drawn
without highlighting, as natively without syntect.

Review on the React runtime (lifted limits; RSS of the test process):

| Diff lines (files) | First draw | Script render | Materialize | Wheel step mean (worst) | RSS |
| --- | --- | --- | --- | --- | --- |
| 1 (1) | 0.12 s | 3 ms | 11 ms | 1.5 ms (2.2) | - |
| 500 (2) | 1.90 s | 147 ms | 60 ms | 41 ms (44) | 87 -> 233 MB |
| 2,000 (8) | 7.57 s | 608 ms | 179 ms | 177 ms (193) | 286 -> 597 MB |
| 5,000 (20) | 19.9 s | 2.14 s | 448 ms | 482 ms (489) | 700 -> 1,323 MB |
| 20,000 (80) | interrupted after 60 s | - | - | - | - |

Shipped limits: 500 lines "did not load: interrupted" (render budget); 5,000 lines "out of memory" (256 MB heap).
Wheel steps run no script (`script renders 0`); each re-materializes and lays out the whole tree. Most of first
draw is outside the measured script render, in React's mount during `init` and the description.

Vendored editor:

| File | Highlighter | `EditorState.new` | First draw | Wheel step | Typed key + frame (mean, worst) | RSS |
| --- | --- | --- | --- | --- | --- | --- |
| 10,000 lines (1.1 MB) | none | 6-7 ms | 22-26 ms | 1.8 ms | 1.9 ms, 3.2 ms | +14 MB |
| 50,000 lines (5.6 MB) | none | 29-31 ms | 70-76 ms | 1.8 ms | 1.8 ms, 2.9 ms | +19 MB |
| 1,000 lines | syntect Rust | 141 ms | 287 ms | 3.3 ms | 131 ms, 135 ms | - |
| 10,000 lines | syntect Rust | 1.28-1.36 s | 2.6-2.7 s | 3.3-3.9 ms | 1.28 s, 1.30 s | +33 MB |
| 50,000 lines | syntect Rust | 6.4-6.9 s | 12.9-13.8 s | 3.1-3.9 ms | 6.40 s, 6.46 s | +12 MB* |

\* measured after the 10,000-line run in the same process; allocator reuse hides part of it.

## Limits of these numbers

- Headless frames: timings include GPUI's layout and the offscreen Metal draw, not display vsync. A real frame budget
  is 8-16 ms; numbers above that are visible stutter.
- The synthetic diff has 60-character lines; long lines or wrap mode cost more. Comment threads were not drawn.
- The editor typing path is GPUI key dispatch to a focused editor; IME and a person's real keyboard are not covered.
- The web view was in a hidden window; a shown one adds compositor memory (the headless GPU process suggests up to
  about 150 MB with a large file). Wry's view received no focus, so key routing and overlay order are not measured.
- One machine, mostly single runs.

## After phase 1: Perch's incremental highlighter (2026-11-15, `nm/editor-p1`)

Same machine, release, headless (`crates/perch-native/tests/editor_engine.rs`, the editor opened from Rust and drawn
by a mod through `perch-editor`, keys `a` and every tenth `enter` dispatched to the focused editor and drawn).

| File | Open | First frame | Whole file coloured | Typed key + frame (mean, worst) |
| --- | --- | --- | --- | --- |
| 1,000 lines (20 kB) | 2.3 ms | 10 ms | 38 ms | 1.8 ms, 3.2 ms |
| 10,000 lines (209 kB) | 3.9 ms | 17 ms | 328 ms | 1.8 ms, 3.1 ms |
| 50,000 lines (5.1 MB, over the cap, plain) | 15 ms | 42 ms | - | 2.3 ms, 3.9 ms |
| 10,000 lines of 110 characters (1 MB), cap lifted | 4.9 ms | 23 ms | 1.5 s | 3.4 ms, 4.9 ms (syntect adapter: 1.28 s) |
| 50,000 lines of 110 characters, cap lifted | 17 ms | 51 ms | 8.0 s | 3.8 ms, 7.9 ms (syntect adapter: 6.4 s) |

Details and deviations: `plans/261115-2142-native-files-editor-git-review/phase-01-editor-engine-and-api.md`, "Result".

## Typing rules and shortcuts in front of the editor (2026-11-16, `editor_typing`, release, headless)

10,000 highlighted lines (about 200,000 characters), every line coloured first, 30 keys (`a`, and `(` every tenth,
so inserted closers are tracked): **1.72 ms** per key and frame, worst 2.31 ms, with the keystroke interceptor
(editor shortcuts resolved from the bindings on every key) and Perch's pairing rules in front. Phase 1's bare
editor measured 1.8 ms on the same file size; the budget was +0.5 ms.

## The review's diff (2026-11-16, `nm/editor-p4`, release)

Diff view (`diff_element`, headless, release): opening 500, 5,000 and 20,000 lines takes 6 to 10 ms; a wheel step
averages 2.3 to 2.7 ms; adding comment threads every 100 lines stays within timer noise. Phase 7 runs this test
strict with `PERCH_BUDGET_STRICT=1 cargo test --release -p perch-native --test diff_element`.

Memory (`scripts/measure-native-memory.sh --apps native --states a,f`, median of 3, physical footprint, scratch
everything, 08:46 EST). Idle (`a`, hidden window) is 108.6 MB. The review of 5,000 added lines (`f`, hidden) is
**+5.9 MB** against a budget of +80 MB; the shown window gives 115.2 MB. The frontmost app never changed.

Limit: the console was locked and the display asleep, so the client got no frames, hidden or shown. The `review`
step loads the status and the 5,000-line diff into the window's Git store (and the copy the mods read), but the
review screen never rendered, so the script screen and the native diff view's rows are not in this number. The
headless window tests draw them (`git_store_window`). Repeat the measurement on an awake, unlocked display to
include them.

## The files screen (2026-11-16, `nm/editor-p3`, `files_timing`, release, headless)

The stock files screen on the native mod engine, drawn offscreen through the window. Two runs, load average 12 to 19
on 14 cores (other phases building), so these numbers carry noise.

| Case | First draw | Wheel step mean / median / worst | Per key mean / median | RSS |
|---|---|---|---|---|
| Tree, 1,000 entries | 206 to 287 ms (budget 300) | 21.9 to 22.8 / 5.3 / 76 ms (budget 16) | | +33 MB |
| Tree, 5,000 entries | 249 to 297 ms (budget 300) | 31.9 / 6.8 / 177 ms (budget 16) | | +22 MB (budget +60) |
| Editor, 1,000 lines | open 79 ms | | 2.2 to 3.9 / 1.5 ms (budget 4) | +14 MB |
| Editor, 10,000 lines | open 91 ms | | 4.2 to 6.0 / 4.0 ms (budget 8) | +28 MB (budget +35) |

The wheel budget fails strictly: the median step is 5 to 7 ms, but steps that bring new rows into the window re-run
the screen's script and lay the rows out again (worst 76 to 177 ms), which pulls the mean over 16 ms. The first draw
is near the budget and went 5 ms over it once under load (`PERCH_BUDGET_STRICT=1`: "tree 1000: first draw 305 ms").
Without strict mode the test holds twice the budgets and passes. Phase 7 runs it as
`PERCH_BUDGET_STRICT=1 cargo test --release -p perch-native --test files_timing`.

### Files tree wheel after the spacer change (2026-11-16, `nm/editor-p3b`, release, load average 29 to 46)

The tree now draws the chunks in view between two spacers (it used to draw one box per 16-row chunk: 313 at 5,000
rows). 5,000 rows: the first draw went from 250 to 152 ms and the mean wheel step from 31 to 21 ms (median 5.4 ms,
worst 82 ms); 1,000 rows: mean 22 ms. The strict 16 ms mean still fails, and this is a known miss tied to the screen
engine's work. A step that brings a chunk of 16 rows into view costs 25 to 80 ms:
- React: about 5 ms;
- the runtime's `describe()`: about 28 ms, mostly computing styles for the ~67 new elements (about 0.25 ms each);
- the host taking the description (gpui-kit spec): about 13 ms.
A step that only drops a chunk now describes in about 7 ms. The next cut is caching an element's computed part across
sibling rows with the same matched rules and parent values. That is handed to the screen-engine session, which is
moving describe and CSS into Rust.

## Final phase-7 check (2026-11-16, release, load 5 to 12, feat/native-mods 43831f82)

Memory, offscreen, three runs: a 98.9 / 99.0 / 100.0 MB; t +22.7 / +23.4 / +21.4; e +57.8 / +61.6 / +56.0 (in the
repository with 5,000 uncommitted lines; +44.6 in a folder without Git, +48.6 in a clean repository); f +37.0 /
+35.9 / +35.2. Strict timings: editor 1,000 lines 3.46 ms mean per key and frame, 10,000 lines 3.40 ms, whole-file
colouring 333 ms; diff open 6.5 to 10.6 ms, wheel worst 3.24 ms; files tree first draw 107 to 126 ms, wheel step mean
17.2 to 20.5 ms (median 5 to 7).
