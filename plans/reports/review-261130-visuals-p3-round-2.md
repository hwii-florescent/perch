# HTML visuals review, round 2

pi failed for usage, so the fallback reviewer ran:

```
$ pi -p --no-session --model openai-codex/gpt-6.2-sol --thinking high --tools read,bash "<review prompt>"
Codex error: The usage limit has been reached
```

Reviewer: the `code-review` skill at high effort, target `main...HEAD` (commit 4b801466 and earlier).
It found that round 1's fixes held (each library once, the bootstrap first, the native card, the page's own address)
and reported nine findings. With three of them important, the verdict is REQUEST_CHANGES.

| # | Severity | Finding | Outcome |
|---|----------|---------|---------|
| 1 | important | `packages/web/src/relay/transport.ts:86`: through the relay, `visual/<id>` is not a route the relay carries (`routeOf`, `relay/host.rs` `allowed`), so Open on the phone always said "no longer available". | Fixed: through the relay the page is fetched by `visual?id=` and framed as its `blob:` copy (`frame-src blob:`). Test: "asks the relay for a page by the route it carries". |
| 2 | important | `crates/perch-core/src/visuals.rs:322`: a library tag in a comment took the one inlining, leaving the real tag empty. | Fixed: the scans skip HTML comments, ending them where a browser does (`<!-->`, `<!--->`, `--!>`). Test: `tags_in_comments_are_not_the_pages`. |
| 3 | important | `packages/web/src/components/MobileTabRow.tsx:36`: a page tab kept from a wider window opened Files on the phone. | Fixed: it opens the phone's sheet. Test: "shows a page tab kept from a wider window in the phone's sheet". |
| 4 | nit | `crates/perch-native/src/workspace/visual_tabs.rs:155`: open native views kept their old colour scheme. | Fixed: `Visuals::set_light` updates every view (`VisualView::set_light`). Unit test extended. |
| 5 | nit | `packages/web/src/views/nativeChat/VisualFrame.tsx:103`: `srcDoc` was rebuilt every render, so a re-render after a theme change reloaded the page. | Fixed: the frame's document is made once for its life (it takes the scheme it opens with). Test: "keeps the frame's document for its life". |
| 6 | nit | `crates/perch-core/src/visuals.rs:184`: a comment longer than 4 KiB before the doctype got the generic picture error. | Fixed: the start is read up to the page cap. Covered by `tags_in_comments_are_not_the_pages`. |
| 7 | nit | `crates/perch-core/src/visuals.rs:215`: `<script/src=...>` slipped past the check, and a commented-out CDN tag was refused. | Fixed: `[\s/]src`, and comments are skipped. Same test. |
| 8 | nit | `crates/perch-core/src/visuals.rs:76`: `area[href]`, and links whose handler stops propagation, navigated the frame. | Fixed: the bootstrap takes `a[href],area[href]` clicks in the capture phase. The bootstrap test checks for both. |
| 9 | nit | `packages/web/src/stock-ui/tabs/main.tsx:388`: a page tab's tooltip and close test id used its id. | Fixed: the title is the tab's label, and the close test id is `visual-tab-close-<id>`. |

VERDICT: REQUEST_CHANGES
