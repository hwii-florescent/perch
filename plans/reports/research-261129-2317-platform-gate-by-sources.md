# Platform gate by open-source evidence

Date: 2026-11-29 (America/New_York). Branch `platform-gate-by-open-sources`, from main `a3ad383d`.

The owner asked that each check from `docs/evidence/security-gates-2026-11.md` that was never run on the real platform be
settled by how established open-source projects that use the same platform pieces handle it. Computer use was not
available, so no window was opened, focused or shown, and no agent turn ran.

## Outcome

| Item | Verdict | Change |
|---|---|---|
| 1. A focused webview hands AppKit's first responder back when the Run question covers it | Matches | None |
| 2. Native GPUI draws a mixed right-to-left field in stored order | Differed (proven) | Fixed, with a test |
| Long fields in the confirmation | Matches | None |
| 3. Finder reveal of bundles and symlinks | Matches Electron, VS Code and Zed on what is revealed; the mechanism differs | Deferred, reason below |
| 4. Navigation callbacks for `file:` and non-web loads | Callbacks match. The native popup policy differed | Fixed, with a test |

Commits: `e3a5ee2e fix(native): draw a Run question's fields in the order they are stored, as the web does`,
`ff84c88e fix(native): open a popup in the page only where the page may go`, and `docs:` for the evidence doc and this report.

## 1. First responder handed back

Sources:
- wry 0.55.1 (the version both Perch apps lock). `WebView::focus` is `window.makeFirstResponder(webview)` and
  `focus_parent` is `window.makeFirstResponder(ns_view)`, where `ns_view` is the parent view taken from the window
  handle: [src/wkwebview/mod.rs:1036-1056](https://github.com/tauri-apps/wry/blob/wry-v0.55.1/src/wkwebview/mod.rs#L1036-L1056) and
  [:167-191](https://github.com/tauri-apps/wry/blob/wry-v0.55.1/src/wkwebview/mod.rs#L167-L191).
- tauri-runtime-wry 2.11.4. `Webview::set_focus` sends `WebviewMessage::SetFocus`, which runs `webview.focus()`:
  [crates/tauri-runtime-wry/src/lib.rs:3967-3971](https://github.com/tauri-apps/tauri/blob/tauri-runtime-wry-v2.11.4/crates/tauri-runtime-wry/src/lib.rs#L3967-L3971).
- VS Code's integrated browser (an Electron `WebContentsView` over the workbench, the closest analogue). When it hides
  a focused view, it first gives the keyboard to the window's own web contents ("If the view is focused, pass focus
  back to the window when hiding"):
  [src/vs/platform/browserView/electron-main/browserView.ts:893-900](https://github.com/microsoft/vscode/blob/9f04a0193e2883b3cb6e8091b6eeb7ee9d519c5b/src/vs/platform/browserView/electron-main/browserView.ts#L893-L900).
- GPUI 0.3.13 makes its own view first responder the same way, and its `GPUIView` takes `keyDown:` without overriding
  `acceptsFirstResponder`: `vendor/gpui-pre-macos/src/window.rs:107-118, 1300`. AppKit's `makeFirstResponder:` sends
  `resignFirstResponder`/`becomeFirstResponder` and does not ask `acceptsFirstResponder` (that is for clicks and the
  key-view loop), so the parent view really does take the keys.

Perch:
- Native: `Page::hide` calls `release_focus` and then `set_visible(false)` (`crates/perch-native/src/browser/mod.rs:206-213`).
  `WryPage::release_focus` makes the same call as wry's `focus_parent`, to the same view
  (`crates/perch-native/src/browser/view.rs:296-307`). A waiting Run question counts as a cover (`page_cover`,
  `crates/perch-native/src/workspace/browsing.rs:247-252`).
- Desktop: a `[role="dialog"]` cover hides the page (`packages/web/src/components/WorkspaceBrowser.tsx:108`), and
  `browser_hide` runs `release_focus`. That checks the responder is inside the page, then calls `main.set_focus()`, which
  is wry's `focus` on the main webview (`crates/perch-desktop/src/browser.rs:428-466`, `browser_hide` at 523).

Verdict: matches, in both the call and its order (hand back first, then hide, as VS Code does). What still needs a real
machine is watching it run: nothing has observed `firstResponder` after a real hide. An offscreen `NSWindow` with a real
child `WKWebView` could check this without taking focus, because each window has its own first responder even when it is
not key. That would be a new test window and was not built here.

## 2. Mixed right-to-left fields

Sources:
- GPUI's macOS text system builds a `CFAttributedString` with only font attributes and lays it out with
  `CTLineCreateWithAttributedString`. It sets no paragraph style and no writing direction, so CoreText runs the Unicode
  bidi algorithm with the natural direction, which is the first strong letter's. Perch's copy is gpui-pre-apple 0.3.13
  `src/text_system.rs:540-643` (CTLine at 590). Zed is the same today:
  [crates/gpui_apple/src/text_system.rs:590](https://github.com/zed-industries/zed/blob/a36d4850f3c087bfef8a3552e2e15d72d97efdf4/crates/gpui_apple/src/text_system.rs#L590).
  GPUI's own line cursor notes that "Bidirectional shaping can put glyphs out of byte order"
  (`vendor/gpui-pre/src/text_system/line.rs:270`). Zed's RTL issue is still open
  ([zed#31102](https://github.com/zed-industries/zed/issues/31102)).
- The web's Run question already asks for stored order: `direction: ltr; unicode-bidi: isolate-override` on a `<bdi dir="ltr">`
  (`packages/web/src/components/RunConfirm.tsx:28-32`). CSS Writing Modes defines `isolate-override` as the text wrapped
  in LRI/RLI plus LRO/RLO … PDF PDI. Chromium likewise forces direction on paths and URLs it shows
  (`base::i18n::WrapPathWithLTRFormatting`, `WrapStringWithLTRFormatting`).
- VS Code and Trojan Source: VS Code renders bidi control characters visibly instead of applying them, and highlights
  invisible and ambiguous characters (`editor.unicodeHighlight`). Perch's `visible()` already does the first part.

Proof (before the fix), from `workspace::run_ask::tests::a_right_to_left_field_is_drawn_in_stored_order` with the real
`AppleTextSystem`: `שלום && rm -rf ~` was laid out right to left. Byte 19 (`~`) was at x=0, `rm -rf` sat in the middle and
the Hebrew was at the right edge: `[(0, 85.97), (2, 79.46), … (12, 10.93), … (18, 7.56), (19, 0.0)]`. A person reading
left to right sees `~ rm -rf && <Hebrew>`.

Perch (before): `run_ask_view`'s `field` drew `visible(value)` with no direction (`crates/perch-native/src/workspace/run_ask.rs`).
Verdict: differed from the web and from the approved decision (DECISIONS: "bidi-isolated").

Fix: `stored_order(value)` = LRI LRO + `visible(value)` + PDF PDI, which is the CSS definition the web uses. The value cannot
close the override, because `visible()` writes out any control character it holds. CoreText lays the controls out as one
null glyph (id 65535) at x=0 and draws nothing for it. After the fix, the test's three fields (Hebrew first, Hebrew
path segments, Arabic with digits) put every glyph at or right of the glyph stored before it. The test needs
`gpui-pre-apple` as a macOS dev-dependency (already in the lock), because `MacPlatform` may only be made on the main thread.

## Long fields

Sources: VS Code's dialog never cuts a long word. Its message and detail use `word-wrap: break-word` ("never overflow
long words, but break to next line") and its message container scrolls:
[src/vs/base/browser/ui/dialog/dialog.css:98-108, 132-147](https://github.com/microsoft/vscode/blob/9f04a0193e2883b3cb6e8091b6eeb7ee9d519c5b/src/vs/base/browser/ui/dialog/dialog.css#L98-L147).
Zed's and Electron's native prompts are `NSAlert`, which wraps.

Perch: the web wraps anywhere and scrolls each field (`RunConfirm.tsx:27`, `overflow-wrap:anywhere`, `max-h-40 overflow-auto`).
Native text wraps at a word and otherwise at a grapheme (`vendor/gpui-pre/src/text_system/line_wrapper.rs:166-176`), and the
fields scroll at 320px (`run-ask-fields`). Nothing is ellipsized. Verdict: matches.

## 3. Finder reveal

Sources:
- Electron `shell.showItemInFolder` (and through it VS Code's Reveal in Finder) uses
  `[[NSWorkspace sharedWorkspace] selectFile:path inFileViewerRootedAtPath:@""]` on the path as given, without resolving it:
  [shell/common/platform_util_mac.mm:88-99](https://github.com/electron/electron/blob/b5e057bafe526dea89ee79d024da6bce638dbe18/shell/common/platform_util_mac.mm#L88-L99).
- Zed's `reveal_path` makes the same call on the path as given:
  [crates/gpui_macos/src/platform.rs:1009-1018](https://github.com/zed-industries/zed/blob/a36d4850f3c087bfef8a3552e2e15d72d97efdf4/crates/gpui_macos/src/platform.rs#L1009-L1018)
  (the same in Perch's `vendor/gpui-pre-macos/src/platform.rs:1011-1023`).
- tauri-plugin-opener `reveal_item_in_dir` runs `std::fs::canonicalize` first (so it shows a symlink's target), then
  `activateFileViewerSelectingURLs`:
  [plugins/opener/src/reveal_item_in_dir.rs:12-13, 78-84, 294-321](https://github.com/tauri-apps/plugins-workspace/blob/54c2fa238cc6f8fbe3b5e1f9f92096a05801df75/plugins/opener/src/reveal_item_in_dir.rs#L78-L84).
- `man open`: "-R Reveals the file(s) in the Finder instead of opening them." It says nothing about symlinks.

Perch: desktop `reveal_in_finder` (`crates/perch-desktop/src/main.rs:135-148`), native `handoff::open_path`
(`crates/perch-native/src/handoff.rs:106-133`) and `terminal::links::open_in_system` (`crates/perch-native/src/terminal/links.rs:241-256`)
all run `open -R <absolute path>` on the unresolved path (the desktop accepts a dangling link through `symlink_metadata`).

Verdict: matches Electron, VS Code and Zed on what is revealed (the path as given, never a canonical one). A bundle is
revealed, not launched (`-R`). The mechanism differs: open(1) instead of the NSWorkspace call. Deferred: switching to
`selectFile:inFileViewerRootedAtPath:` would make Perch inherit Electron's behaviour exactly, but no test can tell the
two apart without opening Finder (which takes focus), and no root cause is proven. Still for a real machine: whether
`open -R` selects a symlink itself or its target.

## 4. Navigation callbacks

Sources:
- wry 0.55.1's navigation handler is `webView:decidePolicyForNavigationAction:decisionHandler:`. It is given only the URL,
  never `targetFrame`, so it runs for main-frame and subframe navigations alike, and for the app's own loads:
  [src/wkwebview/navigation.rs:50-83](https://github.com/tauri-apps/wry/blob/wry-v0.55.1/src/wkwebview/navigation.rs#L50-L83) and
  [class/wry_navigation_delegate.rs:51-59](https://github.com/tauri-apps/wry/blob/wry-v0.55.1/src/wkwebview/class/wry_navigation_delegate.rs#L51-L59).
  `on_page_load` fires on `didCommitNavigation` (Started) and `didFinishNavigation` (Finished), main frame only.
- WebKit asks navigation policy again on every server redirect, and itself cancels a redirect to `about:` or `data:`:
  [Source/WebCore/loader/DocumentLoader.cpp:696-723, 818-858](https://github.com/WebKit/WebKit/blob/f573bdfedee46130dfb09f2521d4a49c4321662d/Source/WebCore/loader/DocumentLoader.cpp#L818-L858).
  WebKit also refuses a page's own top-level navigation to a `data:` URL by default (`allowTopNavigationToDataURLs`,
  [bug 207917](https://bugs.webkit.org/show_bug.cgi?id=207917)). That refusal covers content-initiated loads, not the app's
  `loadRequest`.
- A popup (`target=_blank`, `window.open`) goes to `createWebViewWithConfiguration`, which is wry's new-window handler. It
  gets the request URL:
  [class/wry_web_view_ui_delegate.rs:139-160](https://github.com/tauri-apps/wry/blob/wry-v0.55.1/src/wkwebview/class/wry_web_view_ui_delegate.rs#L139-L160).
- Electron separates these hooks: `will-navigate` (main frame, page-initiated), `will-frame-navigate`, `will-redirect` and
  `setWindowOpenHandler`. VS Code's workbench prevents every in-page navigation and opens only `about:blank` auxiliary
  windows ([src/vs/code/electron-main/app.ts:589-621](https://github.com/microsoft/vscode/blob/9f04a0193e2883b3cb6e8091b6eeb7ee9d519c5b/src/vs/code/electron-main/app.ts#L589-L621)).
  Its integrated browser checks both `will-navigate` and `will-redirect` (`browserView.ts:386-396`), and an unlisted view's
  popup only ever opens http(s), externally, after a user gesture
  ([src/vs/platform/browserView/common/browserView.ts:334-345](https://github.com/microsoft/vscode/blob/9f04a0193e2883b3cb6e8091b6eeb7ee9d519c5b/src/vs/platform/browserView/common/browserView.ts#L334-L345)).

Perch:
- Desktop: `on_navigation` is `may_navigate` (http(s), `about:`, the one asked file), so frames, redirects and the app's own
  loads all pass it. `on_new_window` loads only `page_may_open` (http(s), `about:`) in the tab and denies the window
  (`crates/perch-desktop/src/browser.rs:36-72, 371-386`). This matches the sources.
- Native: `with_navigation_handler` is `frame_navigation_allowed` (http(s), `about:`, `data:`, `blob:`). The frame policy has
  to admit inline frames because wry does not say which frame it is asking about. Typed and kept loads go through
  `navigable`. But the popup handler used the frame policy too and loaded the URL with `load_url`
  (`crates/perch-native/src/browser/view.rs:103-110`), so `window.open("data:text/html,…")` became the whole page through an
  app request. WebKit's own refusal of page-initiated top-level `data:` does not apply to app requests, and the desktop,
  VS Code and `navigable`'s own doc ("a … popup … is refused like every other scheme") all refuse it.

Fix: the popup handler uses `popup_opens` = `navigable`. Test: `browser::view::tests::a_popup_takes_the_page_only_where_the_page_may_go`
(it fails with the frame policy, which was revert-checked, and passes with the fix).

Not covered by any navigation callback, here or in Electron: a page's subresources. When the desktop shows a local
file, its images and styles inside the read-access folder load without asking.

## Checks run

- `cargo test -p perch-native --lib`: 344 passed, 1 ignored.
- Both new tests fail before their fix: the bidi test with the glyph positions above, the popup test on `data:`.
- `cargo fmt --check`: clean after `cargo fmt`.
- `cargo clippy --workspace --all-targets`: no warning in the touched files. The warnings listed are in untouched files
  that were not changed.
- `npm ci && npm run build`: ok. The desktop build script needs `packages/web/dist`.
- No web, core or desktop code changed, so `npm test`, `check:stock-ui`, `cargo test -p perch-core` and `-p perch-desktop` were
  not rerun.

## Unresolved questions

- Should Finder reveal move from `open -R` to NSWorkspace `selectFile:inFileViewerRootedAtPath:`, to inherit Electron's
  behaviour on symlinks? That needs one look at Finder on a real machine first.
- A real-WKWebView first-responder test in an offscreen window is possible without taking focus. Is it wanted?
