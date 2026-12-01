# Review of browser phase 1, round 4 (lead), headless claude -p --model opus adversarial reviewer

pi was unavailable: "Codex error: The usage limit has been reached" (04:27 UTC).

Warning: Code Mode (experimental) isn't available: claude -p and Agent SDK apps get it only when CLAUDE_CODE_EXPERIMENTAL_CODE_MODE is in the env block of --settings (the SDK's settings option). Starting with the ordinary tools.
**REQUEST_CHANGES.** Most round-3 fixes hold, but `--within` gives agents a way around the secret-field rules, and the fix for hyphenated roles only covers hyphens.

These held up when I tried to break them:
- **Envelope:** page content cannot close or forge it. The fence covers the title and URL lines, and control characters are stripped in all output.
- **Workspace scope:** both `target` and `listed` filter by workspace.
- **Loopback:** the core checks `location.href` again after the script runs, so a redirect is caught. Names like `nip.io` are refused. `*.localhost` really does resolve to loopback on this Mac (`dscacheutil`).
- **No view for an unshown page:** nothing creates one.
- **Protocol:** `protocol.rs` and `protocol.ts` match field for field, and messages only go to peers with the capability.
- **Isolated world:** the page cannot see or call Perch's script.
- **Reconnect:** queued page reports really are carried over (`changes_state` is false).

I did not run Cargo or the WebKit probe, since that would write build files; everything below comes from reading the code.

### Findings

1. **Blocker — `crates/perch-core/src/browser_agent_page.js:54` (with `browser_agent.rs:172`): `--within` accepts any CSS selector, so it reaches inside secret fields.**
   - **Direct leak:** on the probe's own fixture, `perch browser text --within 'select[autocomplete=cc-exp-month] option:checked'` returns `07`, and `snapshot --within` returns `option "07" [selected]`. The skip at line 288 and the core's `inside_secret` only apply when the walk goes down from the field. A starting point inside the field is never checked.
   - **Guessing attack:** `text --within 'input[type=hidden][value^="a"]'` answers `ok` or `not_found`, so an agent can recover a hidden field's value one character at a time. React-controlled inputs copy what the person types into the `value` attribute, so `input[type=password][value^="h"]` recovers a typed password the same way. `a[href*="token=abc"]` recovers query values that redaction removed.
   - **Tests:** none run `--within` against a secret field.
   - **Fix:** take only refs for `--within`, or reject attribute and pseudo-class selectors. Also refuse a starting element that is a secret field or sits inside one.

2. **Important — `crates/perch-core/src/browser_agent.rs:593` (with `browser_agent_page.js:109`): one odd role still fails the whole snapshot.**
   - The script passes the raw `role` token through, and the core refuses the entire snapshot if any role has characters outside `a-z` and `-`.
   - A page with a single `<div role="Dialog">`, `role="tab1"` or `role="menu_item"` makes every full snapshot answer `engine_error`.
   - **Fix:** lowercase the role in the script and fall back to the element's implicit role, or have the core drop just that node.

3. **Important — `crates/perch-core/src/server/browser_agent.rs:490`: the loopback check on pictures is untested.**
   - Every case in `a_picture_that_would_show_another_sites_frame_is_refused` uses a localhost URL and is refused earlier on the frame or secret counts.
   - Deleting `loopback_only(url)?` passes all tests. A loopback page that redirected to `https://bank.example` before the capture would then be pictured and saved.
   - The same gap applies to the `browser.activity` filter at `server/mod.rs:2802`: removing it breaks no test, even though acceptance criterion 9 depends on it.

4. **Nit — `crates/perch-core/src/browser_agent_page.js:331`: secret fields inside a closed shadow root are not counted.**
   - A card number typed into a web component with a closed shadow root gets pictured.
   - The `ponytail` comment at line 308 and the phase report only mention frames in closed shadow roots, not secret fields.
   - **Fix:** record it as the same known limit, or treat a custom element with no open shadow root inside the picture area as possibly hiding one.

5. **Nit — `crates/perch-core/src/browser_agent_page.js:18`: a page can break snapshots by element ids and names.**
   - A `<div id="__perchAgent">` makes `globalThis.__perchAgent` return that element, even in the isolated world (WebKit's named-property lookup does not check the world). The script then takes the element as its state, `state.refs.get` throws, and every snapshot of that document answers `engine_error`.
   - `<img name="body">` likewise replaces `document.body`, so the snapshot shows only that image.
   - This blocks reads but leaks nothing. Checking `Object.hasOwn(globalThis, "__perchAgent")` before reusing the state avoids the first case.

6. **Nit — `crates/perch-core/src/server/browser_agent.rs:479`: activity is announced before the checks.**
   - `browser.activity` goes out before the post-answer checks, so the person's windows can show "read the page's text" or "took a picture" for a command the core then refused (`needs_consent`, `secret_field` or `too_large`).

7. **Nit — `crates/perch-core/src/protocol.rs:521`: a doc comment ended up on the wrong struct.**
   - `BrowserPageReport` was inserted between `BotAllowEntry`'s doc comment and the struct. Its docs now begin "Who may message a bot…", and `BotAllowEntry` has no docs.

Two limits the implementer already accepted still apply: a field revealed between the count and the capture is pictured, and so is a frame inside a closed shadow root.

VERDICT: REQUEST_CHANGES
[stderr]

Shell cwd was reset to /Users/hwiii/Github/perch
