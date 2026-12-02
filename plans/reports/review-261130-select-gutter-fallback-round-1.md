Warning: Code Mode (experimental) isn't available: claude -p and Agent SDK apps get it only when CLAUDE_CODE_EXPERIMENTAL_CODE_MODE is in the env block of --settings (the SDK's settings option). Starting with the ordinary tools.
No blockers: the fix holds up, and I found four nits, the first worth fixing before merge. I only read code and the stored web references. I did not run a browser, the tests or the parity gate, so "all 18 states pass" is your result, not mine.

## Findings

**1. nit: a list that overflows by exactly 1 px still gets the original bug.** `packages/web/src/stock-ui/select/main.tsx:83`
- `scrollHeight` and `clientHeight` are whole numbers in a browser, and WebKit, as I know it, shows the bar as soon as the first is larger. `> clientHeight + 1` therefore skips a 1 px overflow: the bar takes 6 px, no gutter is set, and the widest label is ellipsized.
- **Scenario:** take the 8-option `flip-above` list (248.09 px tall) under a field whose bottom is at 224.59, in a 484 px high window. The room is 247.41 px, so the check is `248 > 247 + 1`, which is false. At 483 px it works.
- **Reach:** about one window height per list. I found no current caller that hits it at the 320 px cap.
- **Fix:** drop the `+ 1` and rebuild the bundle. The native client ignores the property, so it needs no tolerance.

**2. nit: the fix does nothing on WebKit without `scrollbar-gutter`.** `main.tsx:188`
- Support arrived in Safari 18.2, from memory, while `crates/perch-desktop/tauri.conf.json:28` allows macOS 10.15. On an older system WebKit, the long list keeps its ellipsis, as before this commit.
- The native runtime also records `scrollbar-gutter: stable` as `unsupported` (`describe.mjs:506-508`). I found nothing that fails on that.
- **Possible alternative:** `overflowY: scrolls ? "scroll" : "auto"`. WebKit should include the bar when sizing a `scroll` box, and native already treats both values the same (`describe.mjs:335`). I have not tested it, so measure it before switching.

**3. nit: no committed unit test covers the new logic.** `main.tsx:81-84`
- jsdom reports 0 for both heights, so `select.test.tsx` never reaches `scrolls === true`. Only the parity gate would catch a removal, and its references are generated, not committed.
- A test that stubs the two heights could cover gutter on, gutter off after a filter, and the 1 px case.

**4. nit, already there before this commit: the Compare list probably differs by 6 px between web and native.** `crates/perch-native/mods-runtime/react/gpui.mjs:980`
- Native computes 320.51 px from the CSS heights, so it reserves the bar.
- The stored `described` reference gives 44.34 px per row, so seven rows plus padding come to 320.00 px on the web, with no bar.
- No select parity state covers this list.

## Checked and sound

- **Loops and flip-flop:** `scrolls` is not in the effect's dependencies, so it cannot re-trigger itself. Labels and descriptions are `truncate`, so the extra width cannot change the height. It runs only when `open`, `place` or `shown.length` changes.
- **Web first frame:** the measurement and its state update both happen in layout effects, before paint, so there is no flicker.
- **Native reads:** both heights exist on the native element. Reading them before layout throws an internal signal that `measured` catches, and the effect is retried after the next frame, up to 3 times.
- **Native scroll to the chosen row:** it is not delayed. The retries run in one pass, and the new effect marks the list for measurement earlier than before. The cost is one extra commit when a scrolling list opens.
- **`freeText` filter:** a changed match count re-measures and clears the gutter before paint. An unchanged count keeps the same height, because no `freeText` caller uses descriptions.
- **Non-scrolling lists:** `scrolls` stays false and the style is unchanged. The stored references still show 165.47 px for `open`, `flip-above` and `free-text-filter`.
- **Other callers:** they all use this one component. Only Compare uses `description`, and the custom labels I read are inline and do not wrap.
- **Bundle:** with short identifiers normalized, the `runtime.mjs` diff contains only this change and renames.

VERDICT: APPROVE
