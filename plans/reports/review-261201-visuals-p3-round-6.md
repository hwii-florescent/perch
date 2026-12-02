# Review, final round: HTML visuals (phase 3)

Reviewed: the branch against `main` after main was merged in and Mermaid's tiny build shipped (`9621fb11`),
2026-12-01.

## Reviewer

pi answered only:

```
Codex error: The usage limit has been reached
```

That is a usage-limit error, so the gate's first fallback ran: the code-review skill at high effort, over
`main...HEAD`. Verdict: request changes (2 important, 5 nits). It did not raise the round-5 `contentWindow` concern
again, which round 5 disproved.

## Findings and what was done

1. **Important: a native view WebKit could not make left a blank pane, and counted as live**
   (`crates/perch-native/src/browser/visual.rs`). **Fixed.** `VisualView::made` is false for `Gone`; `live_views`
   leaves such a view out (so the memory harness and test mode no longer pass without WebKit), `failed` reports it,
   and the tab says "This page could not be shown." (also where no views can be made). Closing the tab forgets it, so
   opening the page again tries again. Test: `a_view_webkit_could_not_make_is_not_live_and_is_tried_again_once_closed`.
2. **Important: the hyphen that keeps `shadowrootmode`, `preconnect` and `dns-prefetch` out of markup broke a
   script's names** (`const shadowRootMode` became a syntax error). **Fixed:** the mark is now U+200C (zero-width
   non-joiner), which a JavaScript name may hold and text does not show, so the page's scripts still run and the
   markup still attaches no declarative shadow root. Limiting the scan to markup was rejected: an SVG `<script>`'s
   content is parsed as markup, and a `<div>` in it breaks back out to HTML, so a scan that skipped scripts could be
   walked around. Tests: the core test now checks a script's names; the e2e libraries page (both engines), the relayed
   page (both engines) and the native probe's libraries page all use such names and still run.
3. Nit: `<link>` tags were refused when any attribute held the word "stylesheet". **Fixed:** only a `rel` value with
   the `stylesheet` token counts; core test with `rel=icon` links.
4. Nit: an SVG `<script href>`/`xlink:href` passed `perch show`. **Fixed:** refused with the same reason as `src`; core
   tests. Module `import` from the network is still only stopped by the page policy at run time (no reason for the
   agent); left as is.
5. Nit: the web page kept the colour scheme it opened with. **Fixed** for WebKit (the phone's engine): the frame takes
   the app's scheme when the theme changes, without a reload. Measured while fixing: Chromium gives a frame the
   browser's own `prefers-color-scheme`, whatever the frame element's `color-scheme` (at open as well), so on Chromium
   clients the page follows the browser, not the app. The e2e checks the frame in both engines and the page in WebKit,
   and records the Chromium gap.
6. Nit: `ponytail:` markers. **Added** on the text scanners and on `unspelled`, naming the ceiling and the upgrade.
7. Nit: one line of the agent guide ran to 150 columns. **Rewrapped.**

## Found by the new checks

- **Through the relay, a page's scripts never ran in Chromium.** Chromium gives a `blob:` copy that the framing
  document loads that document's policy (`default-src 'none'`), so inline scripts were refused; WebKit ran them, and
  no earlier test ran a script through the relay. **Fixed:** the relayed frame starts empty and the app itself takes
  it to the checked copy (the framing document's `frame-src` still refuses anything else; measured in both engines).
  The relay e2e now requires the page's script to run, in both engines.

## Checks after the fixes

- `cargo test -p perch-core` (visuals) 20 passed; full suite 1418 passed after the merge. `cargo test -p perchd`: 104 and
  the rest passed.
- `cargo test -p perch-native --lib browser::visual`: 7 passed; full lib 417 after the merge; `chat_window`,
  `workspace_tabs_window`: ok.
- `PERCH_WEBKIT_PROBE=1 cargo test -p perch-native --test visual_view`: ok (hostile page 1128, libraries 1135).
- Web: `npm run build` ok; vitest 1678 passed.
- `e2e/chat-visuals.spec.ts -g 'no paid turn'`: 2/2 in Chromium, 2/2 in WebKit.
- `cargo fmt --check` clean; clippy: no warning in the files this phase touched (two in main's tests).
