# Brief: make the native screen engine light and fast (JavaScriptCore, native CSS, incremental updates)

Owner, 2026-11-16: "Our app should be light, fast, low RAM, less CPU." The native client's React stock screens (the
sidebar first) run on QuickJS, an interpreter without a JIT, with the DOM shim, the CSS cascade and React's
reconciliation in our own JavaScript, and the whole described tree handed to Rust on each render. A 40-session sidebar
takes ~550 ms to draw first; with the owner's sessions, task calls now pass the 500 ms budget ("The script was
stopped"). Each React screen keeps its own runtime copy (6-8 MB). The owner's bar still holds: stock screens stay
hot-swappable and AI-customisable mods that look and behave like the Tauri app (React + Tailwind on `@perch/sdk`,
shared with the web and the phone). Rules: `agent-rules.md` in this folder. Model: Opus.

Code: `crates/perch-native/mods/react-runtime/`, `crates/perch-native/mods-runtime/react/` (`describe.mjs`,
`css.mjs`, `dom`), `src/mods/react_host.rs`, vendored `gpui-kit` shell (QuickJS host), measurements in
`responsive/report.md` and `editor-plan/measurements.md`.

## Step 1: measure (release, headless, isolated, no focus)

On the owner's real shape (about 10 projects, 40+ sessions, 10 sub-sessions; build a fixture), measure per sidebar
render: JS time split into React, DOM shim, CSS cascade, describe; Rust translate and layout; RSS per screen and total.
Then the same with:

1. **JavaScriptCore** (macOS system framework, JIT, the engine WebKit/Tauri uses; one `JSVirtualMachine` shared by
   all screens with a context per screen, so no per-screen runtime copy). Keep QuickJS as the Linux fallback behind
   one host trait. Check: startup, memory per context, JIT warm-up, hot reload, the 50/500 ms budgets.
2. **Native CSS**: move the cascade and computed styles from `css.mjs` into Rust (Tailwind classes and the stock
   sheets parsed once; `lightningcss` or a small matcher), so JS hands Rust classes, not computed styles.
3. **Incremental updates**: describe and send only changed subtrees (keyed diff in the runtime), and stock sidebar
   rows memoised (React.memo on row data, which also helps the web).

Not a full web view: a WKWebView costs about +86 MB per view (measured), which defeats the goal.

## Step 2: decide, then build

Write the numbers and a recommendation to `screen-engine/report.md` in this folder (owner's checkout), `perch report`
it, and wait for the lead's go. Targets: sidebar first draw under 50 ms and an update under 8 ms at the owner's
shape; total native RSS with sidebar, tabs, Settings and one terminal under the Tauri app's (146 MB idle); hover and
scroll with no script run. Then implement in `/Users/hwiii/Github/perch-wt/screen-engine` on `nm/screen-engine` from
`feat/native-mods` (`git submodule update --init third_party/ghostty`, `CARGO_BUILD_JOBS=4`), with tests that fail
over budget, the parity gate clean, merged into `feat/native-mods`, `cargo clean`, worktree removed.
