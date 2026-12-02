# HTML visuals review, round 3

pi failed for usage again, so the fallback reviewer ran:

```
$ pi -p --no-session --model openai-codex/gpt-6.2-sol --thinking high --tools read,bash "<review prompt>"
Codex error: The usage limit has been reached
```

Reviewer: the `code-review` skill at high effort, target `main...HEAD` (commit 3090a658 and earlier).
It found that the earlier fixes held: each library is inlined once, the bootstrap comes first, the frame policy names
the page's own path, tags in HTML comments are skipped, and the native chat card is in place. It reported one
important finding and eight nits, so the verdict is REQUEST_CHANGES. This was the last round. The findings that held
were fixed in f3ba5207 and have not been reviewed again.

| # | Severity | Finding | Outcome |
|---|----------|---------|---------|
| 1 | important | `crates/perch-core/src/visuals.rs:79`: on the web, pressing `href="#"`, `href=""` or a relative link asked to open the page's own core address. | Fixed: the bootstrap asks only for another host's web link. A link to the page itself, or to its own host, opens nothing. The e2e now presses `#` and a relative link and expects no tab, then presses an external link and expects one browser tab. With the old rule restored, the e2e fails ("no tab was opened for the page's own links"). |
| 2 | nit | `crates/perch-core/src/server/visuals.rs:225`: `served_page` ran on the async runtime. | Fixed: it runs inside the existing `spawn_blocking`. |
| 3 | nit | `crates/perch-core/src/visuals.rs:212`: `"<!--"` in an inline script, or a tag in a JS string, was read as markup. | Fixed: the scans skip the text of `script`, `style`, `textarea` and `title` elements, ending them where a browser does. Covered by `tags_in_comments_are_not_the_pages`. |
| 4 | nit | `crates/perch-native/src/browser/visual.rs:180`: `visual.open` on a non-page visual (an SVG) ran its scripts in the native view. | Fixed: the view runs only bytes that start with the core's doctype and `BOOTSTRAP`; anything else gets the missing-page note. The native unit test opens an SVG with a script. This was no escalation, since that sandbox is the one every page gets. |
| 5 | nit | `packages/web/src/views/nativeChat/VisualFrame.tsx:101`: on the LAN a gone page showed the core's bare "no such visual", and a reused frame kept its state across ids. | Fixed: `visual/<id>` answers a gone page with `MISSING_PAGE` (the note the native view shows, now one constant in core) under the page policy. Frames are keyed by page id. Core server test added. |
| 6 | nit | `VisualFrame.tsx:88`: on Safari before 16.4 (no `navigator.userActivation`), a press more than 5 s after focus entered the frame opened nothing. | Not changed. `userActivation` has been in Safari since 16.4 (March 2023), Chrome since 72 and Firefox since 120. The only fix is to blur the frame when the pointer leaves, which would take keyboard focus away from someone typing in the page. |
| 7 | nit | `VisualFrame.tsx:130`: the phone sheet was `aria-modal` but did not move or keep focus. | Fixed: focus starts on Close, everything behind is `inert` while the sheet is open, and focus returns on close. Close is the visible exit. Escape inside the cross-origin frame cannot be heard. The sheet test checks all of this. |
| 8 | nit | `crates/perch-native/src/browser/visual.rs:400`: a view whose WebContent process dies stays blank. | Deferred. The native browser pane does not recover from this either (there is no `with_on_web_content_process_terminate_handler` in perch-native). An automatic reload needs a guard against a page that crashes its process on purpose. Closing and reopening the tab recovers. |
| 9 | nit | `crates/perch-native/src/test_mode.rs:461`: `open_visual` carried `open_browser`'s doc comment. | Fixed. |

VERDICT: REQUEST_CHANGES
