# Screen engine: measurements and recommendation

2026-11-16. Mac16,8, macOS 27.2, release builds, headless, isolated. No window was shown or focused, no core ran,
and no paid agent turns were made. The worktree is `/Users/hwiii/Github/perch-wt/screen-engine` on `nm/screen-engine`
from `feat/native-mods` (`4243bb87`). Nothing is committed yet. Most numbers come from single runs, with a second run
where noted. Treat differences under about 15% as noise.

## The short answer

At the owner's shape, the sidebar is slow because of the work our own runtime does, not because of QuickJS alone.
Each status change re-styles and re-describes the whole tree, and every frame rebuilds about 14,000 builder calls
in JavaScript. QuickJS makes all of it 10 to 18 times slower than a JIT would, which is what turns this into budget
failures.

I recommend this order:

1. Fix the runtime. Move the cascade and the description's translation to Rust, keep a retained description that
   JavaScript patches by key, and memoise the sidebar rows. This helps every engine, including the Linux fallback.
2. Decide about JavaScriptCore after step 1, using the measured remainder, which will be mostly React. JSC's JIT is
   fast, but it costs 60 to 85 MB on the first context and about 30 MB on each one after. That works against the RAM
   goal. JSC without its JIT is only about 1.5 times faster than QuickJS on React. Porting the shell's QuickJS host
   (about 23,000 lines of `rquickjs` bindings) behind a trait is the largest item on the list.

## 1. The current engine at the owner's shape

The fixture has 10 projects (three with two checkouts), 44 sessions, and 10 sub-sessions of one lead. Window size
is 1100 x 1400. The probe is `crates/perch-native/tests/screen_engine_measure.rs` (new, uncommitted).

| What | Result |
| --- | --- |
| Shipped budgets, 10 projects | 20 sessions load: first draw 822 ms, update median 67 ms, worst 528 ms. From about 30 sessions, **the sidebar does not load** ("mod sidebar did not load: interrupted": React's mount and the description pass the 500 ms budget). This is the owner's banner. |
| Budgets lifted, 44 sessions, first draw | 803 ms and 1013 ms over two runs. Almost all of it is the mount in the first frame. The mount describes 1,018 elements. |
| Budgets lifted, 44 sessions, one status change | **Median 497 to 513 ms, worst 670 ms.** The catch-up timer takes 390 to 420 ms of it: describe 250 to 300 ms and CSS 100 to 130 ms (1,018 elements restyled), React plus the DOM shim about 25 ms, and the snapshot refresh 6 ms. Two `render()` calls follow, each with about 4.5 ms of snapshot look-up and **21 ms of `describeToGpui`** (one was 44 ms, close to the 50 ms render budget). |
| Refresh frame with no script (resize or theme) | 8 to 12 ms. Materialize takes 2.5 to 3.3 ms; the rest is GPUI layout and paint. |
| Hover | 0 script renders. This is already asserted in `mods_responsive`. |
| RSS (headless test process) | Window alone 36 MB. With the sidebar 112 MB (+76 MB). With Settings 178 MB (+66 MB). |

Why every update re-styles everything: `describeElement` keys its cache on the chain of every ancestor's
`id.version` (`describe.mjs:609`). When an element is inserted or moved (a session re-sorted by its new status), its
list container is touched, and so is every `:has()` watcher above it. That invalidates every descendant. React
itself is clean here: 779 `commitUpdate` calls changed no prop that matters. In the two updates that moved nothing,
84 elements were restyled and describe still took 150 ms, because it walks and copies the whole tree on every pass.

This also identifies item 2 in `native-polish-brief.md`. The profile's `Of` is `describeElement`, the description
pass, and its slow render is this update path.

## 2. The same JavaScript on each engine

This is a pure-JS benchmark: the shipped `runtime.mjs` and the stock sidebar on the same fixture, with phase probes
patched into a scratch copy. The gpui-kit builder is replaced by a JavaScript proxy, so `toGpui` here does not
include the real crossings into Rust. The JSC framework host is a Swift program using one `JSVirtualMachine` and a
`JSContext` per screen.

| Engine | First mount | React / shim / describe / CSS | `toGpui` (first, update) | Update median |
| --- | --- | --- | --- | --- |
| QuickJS interpreter (shipped) | 1187 ms | 39 / 3 / 502 / 644 | 128, 92 ms | 77 ms |
| QuickJS fork's JIT tier | 5770 ms | compile cost dominates | 7588, 99 ms | 145 ms |
| JSC framework, no JIT entitlement | 282 ms | 31 / 3 / 120 / 128 | 26, 19 ms | 15 ms |
| JSC framework, `allow-jit`, all tiers | 114 ms | 17 / 2 / 42 / 53 | 13, 4 ms | 4.6 ms |
| JSC, `allow-jit`, Baseline only (no DFG/FTL) | 135 ms | 18 / 4 / 56 / 57 | 14, 7 ms | 6.8 ms |
| V8 (Node 26), for reference | 66 ms | 14 / 1 / 25 / 26 | 8, 4 ms | 2.3 ms |

Memory per context, with a mounted sidebar in each context:

| Engine | First context | Each further context |
| --- | --- | --- |
| QuickJS interpreter | +29 MB RSS (heap 11.8 MB) | +20 MB |
| JSC, no JIT | +20 MB footprint | +6 to 10 MB |
| JSC, all JIT tiers | +105 MB | +30 MB |
| JSC, Baseline JIT only | +60 MB | +27 MB |

Findings:

- JavaScriptCore runs **without its JIT for an app not signed with `com.apple.security.cs.allow-jit`** under the
  hardened runtime. `JSC_useJIT=1` does not change that. Our numbers without the entitlement match `jsc
  --useJIT=false`.
- Startup: evaluating the bundle and mounting the sidebar takes 1.7 s per context in QuickJS, 0.45 to 0.55 s in JSC
  without JIT, and 0.18 to 0.28 s in JSC with JIT. Each screen's own copy of the runtime bundle is what makes every
  context cost this much, whichever engine runs it. Sharing one runtime evaluation between screens would help any
  engine, and needs the engine design the responsiveness report described.
- Hot reload: a JSC context is discarded and rebuilt the way a QuickJS one is today, with nothing special needed.
  This was not built.
- The 50 ms and 500 ms budgets map to JSC's `JSContextGroupSetExecutionTimeLimit` (a watchdog per context group).
  This was not built.

## 3. Native CSS (estimate, no prototype yet)

CSS accounts for 54% of first mount in QuickJS (644 of 1187 ms) and 100 to 130 ms of each re-sorting update. Most
of the "describe" share (502 ms) also turns computed styles into engine keys, which would move to Rust as well.
Matching about 1,000 elements against the Tailwind table, indexed by class, in Rust should take a few milliseconds.
I estimate 2 to 5 µs per element. This is the step to prototype first and measure. The JavaScript side would then
send tag, classes, attributes, inline style, text and events, which is a much thinner pass.

## 4. Incremental updates (estimate, no prototype yet)

- **Cache key.** Key each element's computed style on its parent's computed-style identity, not on the ancestor
  version chain. This alone takes the re-sort update from about 400 ms to about 150 ms of describe. It is a small
  fix and should land first.
- **Retained description, keyed patches.** Describe only touched subtrees and hand Rust a patch. Rust keeps the tree
  and builds the GPUI elements from it. This removes `describeToGpui` from every `render()` (21 ms each, two per
  update, plus about 14,000 crossings into Rust) and the full tree walk (150 ms).
- **Snapshot refresh.** `host.js refresh()` reads and stringifies every snapshot on every `render()` (4.5 ms). A
  revision number from Rust would replace it.
- **Memoised rows.** The sidebar's rows are inline functions of one 884-line component (`overview.tsx`
  `sessionRow`), and the Rust snapshot returns all-new objects on every read. Memoising needs a `SessionRow`
  component and snapshots that reuse unchanged session objects (structural sharing by id in `host.js`). This would
  cut React's update (about 20 ms in QuickJS) to the changed row, and it helps the web too.

## Projection against the targets (estimates)

| Target | Today (QuickJS) | After sections 3 and 4 on QuickJS | After 3 and 4 on JSC without JIT |
| --- | --- | --- | --- |
| First draw under 50 ms | 800 to 1000 ms (fails from about 30 sessions) | about 70 to 100 ms (React mount 39 ms plus a thin pass and Rust) | about 45 to 60 ms |
| Update under 8 ms | about 500 ms | about 6 to 12 ms with memoised rows | about 4 to 8 ms |
| Hover and scroll with no script | hover yes, scroll not measured | yes | yes |
| Native RSS under Tauri's 146 MB | not met on this path: the headless sidebar plus Settings is already 178 MB | lower: smaller heaps, no per-frame garbage; still one runtime copy per screen | lower again per context, but JIT would add 60 to 100 MB |

The 50 ms first draw probably needs either JSC or a shared runtime that is already warm when the sidebar mounts.
With QuickJS, React's own mount (39 ms) uses most of the budget.

## Proposed build order (for the lead's go)

1. The cache-key fix, the snapshot revision and the recovering banner, with a test that fails over budget at the
   owner's shape. Small change, immediate relief.
2. Native CSS plus a retained description with keyed patches (runtime, `describe.mjs`, `gpui.mjs`, gpui-shell
   materialize, `react_host.rs`), with the parity gate kept clean.
3. A `SessionRow` component with structural sharing (web plus `host.js`).
4. Measure again. Then decide on JSC: no JIT, Baseline only, or not at all, behind a host trait, with the
   `allow-jit` entitlement if a JIT is chosen.

## Reproduce

- `cargo test --release -p perch-native --test screen_engine_measure` (`PERCH_MEASURE_SESSIONS=n` for another
  size, `PERCH_MEASURE_NAMES=1` to time with parity names). The measurement-only shell patches (budgets lifted,
  `console.log` to stderr) were dropped before the commits.
- Cross-engine bench, Swift JSC host and QuickJS runner: in this session's scratchpad. They are rebuilt in a few
  minutes from the description above.

## Unresolved questions

- Should the first-draw target of 50 ms hold for a cold start, or only once the runtime is warm?
- Is a JIT acceptable at +60 to 100 MB, or is "low RAM" a hard limit that rules it out?

## After the runtime fixes (2026-11-16, M4 Pro, release, shipped budgets)

The budget test is now `crates/perch-native/tests/screen_engine_measure.rs`
(`cargo test --release -p perch-native --test screen_engine_measure`). It asserts that the sidebar loads within the
shipped budgets and that a frame changing nothing runs no script, and it holds regression ceilings: first draw
1300 ms, update 110 ms, refresh 25 ms. It prints the owner's targets as met or missed.

| What, 44 sessions | Before | After |
| --- | --- | --- |
| Loads with shipped budgets | No ("interrupted" from about 30 sessions) | Yes |
| First draw | 0.8 to 1.0 s (budgets lifted) | 575 to 615 ms |
| Status update that re-sorts a row, median | 497 to 513 ms (budgets lifted) | 50 to 52 ms (worst 63 to 64) |
| Script time per update | about 430 ms | about 28 ms |
| Refresh frame with no script | 8 to 12 ms | 7 to 8 ms |
| RSS: window, + sidebar, + Settings | 36, 112, 178 MB | 36, 114, 172 MB |

What changed:

- The description cache keys on the parent's computed style, the element's position, and the attribute stamps of
  the ancestors it reads. A re-sort or an insert no longer restyles the whole subtree. An unchanged subtree returns
  the same node, and its findings are replayed.
- Selector matching caches the rules that read only the element's own tag, classes and assumed state, once per
  class list. Candidates and media results are cached too. A browser-style ancestor-class filter rejects
  descendant rules without walking the ancestors.
- `perch.revision()`: `refresh()` reads nothing when nothing was published, and the catch-up reuses what the look
  already read. Snapshots share every unchanged part with the last read, matched by `id`.
- `SessionRow` is a memoised component in the stock sidebar (web and native), so a status change re-renders only
  the changed row.
- Parity names are worked out only while tests read them (`gpui_shell::probing`).
- The vendored shell gained `unchanged()`. A `render()` that would rebuild the same elements returns it, and the
  view keeps its snapshot and that snapshot's handlers. This removes the element rebuild from the frame that only
  notices new data.

What remains per update (about 28 ms of script): building the elements once (`toGpui`, about 22 ms for some 13,700
builder calls), reading the snapshots (about 8 ms), and React plus describe (about 6 ms). The rest of the 51 ms is
GPUI layout and paint over two frames. The cold first draw is still mostly JavaScript: the mount describes about
1,000 elements (about 250 ms, about 90 ms of it selector matching) and React takes about 50 ms.

Not done, and needed for the targets:

1. **Retained subtrees in the shell**, for the update target. Reuse the spec nodes of the last render for
   description nodes whose identity and context are unchanged (the description already shares them). Handlers must
   then be stable per node rather than per render generation, so that reuse never pins an old callback generation.
   `toGpui` would then cost only what changed.
2. **CSS and describe in Rust**, for the cold-draw target. This means a DOM mirror, selector matching and the
   cascade, taking the place of `css.mjs`, `selector.mjs` and the own part of `describe.mjs`.
3. A JSC decision only after 1 and 2, as agreed. React's own mount (about 50 ms in QuickJS) is below the cold
   target, so a JIT should not be needed for it.

The vendored shell's own test target does not compile against Perch's patched `gpui` (`image_resource`,
`with_activation_policy`, `ActivationPolicy::Prohibited`), and that was already the case before this change. So
`unchanged()` is covered by the `perch-native` suite, where every stock screen renders through it, and not by a
shell test.

## Merge

Merged into `feat/native-mods` as `22ab19e0`. In the merge, the screen's `refresh()` keeps polling editor events
(added on `feat/native-mods` meanwhile) before the revision check, as those events are not covered by the
revision. Merged-tree gates: `cargo test -p perch-native` 305 passed; `npm test` 1,416 passed; mods runtime 97
passed; clippy shows only the existing `workspace_window_size` warning; fmt is clean, after formatting one line in
`mods_sidebar_actions.rs` that came from `feat/native-mods`. The parity gate passes (316 of 338, 22 accepted, 0 not
accepted). The local web references for the sidebar, session menu and tab menu were from Nov 13 and predated the
native polish changes. I regenerated them headless before the gate passed. Four states that pass again were taken
off the accepted list, the same change `feat/native-mods` had made.
