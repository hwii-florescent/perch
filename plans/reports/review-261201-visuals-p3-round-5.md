# Review, round 5: HTML visuals (phase 3)

Reviewed: `a4a23d53` (the round-4 fixes, c6c8fc21, and their docs), 2026-12-01.

## Reviewer

pi, as the review gate asks, answered only:

```
Codex error: The usage limit has been reached
```

That is a usage-limit error, so the gate's first fallback ran: the code-review skill at high effort, over the whole
round-4 change. Verdict: request changes (3 important findings, 4 nits).

## Findings and what was done

1. **Important: a fresh window by a frame's `contentWindow`, before the frame watch removes it**
   (`crates/perch-core/src/visuals.rs`). The concern: `document.body.append(iframe)`, then at once
   `iframe.contentWindow.RTCPeerConnection` (or the original `attachShadow`), runs before the mutation observer.
   **Not reproduced.** The page is sandboxed (`sandbox allow-scripts` in the policy on both clients, and the frame's
   `sandbox` attribute on the web), and a sandboxed document's child gets an opaque origin of its own (HTML, the
   sandboxed origin browsing context flag), so its window is cross-origin to the page: both engines throw ("Blocked a
   frame with origin null..."). It is now a vector in both hostile pages (e2e bit 10, probe bit 9:
   `!!frame.contentWindow.document`), and neither reports it in Chromium, WebKit or the native view. Natively, peer
   connections are off for every frame anyway.
2. **Important: the relay's framing document admits any `blob:`** (`VisualFrame.tsx`). A page could make a
   `blob:` document without the bootstrap and go there; WebRTC would run before the frame is retired.
   **Fixed at the root:** the bootstrap deletes `URL.createObjectURL` (no library Perch ships calls it; checked in
   the three inlined libraries), so a page has no `blob:` address to go to; the only one it knows is its own, and a
   second load retires the frame. A policy source cannot name one `blob:` address, and a `srcdoc` copy would inherit
   the scriptless wrapper's policy, so the scheme stays. Proven by e2e bit 11 and probe bit 10
   (`URL.createObjectURL` and `webkitURL.createObjectURL` are not functions), and the core's bootstrap-words test.
3. **Important: a native view whose place is too small stays where it was** (`browser/visual.rs` `end_frame`).
   **Fixed:** a view drawn in a place too small to show is hidden, as one not drawn; it shows again once it has room.
   `browser::visual::tests::a_view_is_made_when_drawn_hidden_under_a_cover_and_released_when_closed` covers both.
4. Nit: links in a shadow root and an SVG link's `xlink:href` were not taken. **Fixed:** the click handler walks
   `composedPath()` and matches `a[*|href]` (reading `xlink:href` too). The e2e presses a link in the page's open
   shadow root and a browser tab opens for it (Chromium and WebKit). A link in a closed shadow root is still not seen
   (the path a document listener gets stops at the host); its click navigates the frame, which is refused and retired.
5. Nit: `unspelled` changes text and script text, not only markup. **Kept:** script text is where a hint is spelled
   (a script that writes `rel="preconnect"`), and only three rare words gain a hyphen. Limiting it to markup would need
   an HTML tokenizer in the core and leave the script case open.
6. Nit: the `<script src>` and `<link href>` patterns stopped at a `>` inside a quoted value. **Fixed:** a tag's
   characters are now a quoted value taken whole or any other character. `inlines_perch_libraries_and_refuses_other_scripts`
   adds a quoted `>` before `src` (still inlined) and before a CDN `src`/`href` (still refused).
7. Nit: a native tab kept from an earlier run showed "Page", not its title. **Fixed:** the window state keeps the titles
   of the visual tabs still in a strip (`visualTitles`); the card and the tab show it, and Open keeps it.
   `workspace_tabs_window` checks it before and after Open.

## Checks after the fixes

- `cargo test -p perch-core`: 1352 passed.
- `cargo test -p perch-native --lib`: 383 passed; `--test workspace_tabs_window`: ok.
- `PERCH_WEBKIT_PROBE=1 cargo test -p perch-native --test visual_view`: ok (hostile page 1128, no request, no STUN
  packet, opaque origin).
- `e2e/chat-visuals.spec.ts -g 'no paid turn'` (`native-composer.config.ts`): 2/2 in Chromium, 2/2 in WebKit.
- `cargo fmt --check`: clean. `cargo clippy -p perch-core -p perch-native --all-targets`: no warning in the files touched.

Open gaps are unchanged: the Mermaid memory figure (awaiting the lead's decision on the tiny build) and WebKit web
clients' script-built preconnect (the phase file).
