Warning: Code Mode (experimental) isn't available: claude -p and Agent SDK apps get it only when CLAUDE_CODE_EXPERIMENTAL_CODE_MODE is in the env block of --settings (the SDK's settings option). Starting with the ordinary tools.
Round 2 passes. I found no blocker or major issue; three minor findings and one nit remain. All 189 tests in `node --test crates/perch-native/mods-runtime/react/test/` pass and `build.mjs --check` says the bundle is current. I checked by reading the code and running Node probes in `/tmp`, which I deleted afterwards; no repository files were changed.

## Findings

**1. Minor: the ring's insets ignore snapped borders** (`gpui.mjs:291`, `gpui.mjs:310`). Round 1 asked for this fix ("including snapped overrides") and it is still missing.
- **Evidence:** `snapColumns` and `snapRows` rewrite `border_t`, `border_b` and `border_l` (`gpui.mjs:793`, `:1155`, `:1184-1185`, `:1224`, `:1241`). `buildGpui` draws the node with `{...node.style, ...snapped.get(node)}`, but `withRing` is not passed `snapped` and reads only `node.style`.
- **Probe:** a node with `border_t: 1` and a snapped `border_t: 1.5, border_l: 0.5` draws borders of 1.5/0.5, while its ring keeps `top:-1 left:-1`. The ring is off the border box by up to one device pixel.
- **Stock case:** the settings switch (`components/ui/switch.tsx`) is a checkbox with `border border-overlay-1` and the UA checkbox focus ring (2px, offset 1px).
- **Fix:** pass `snapped` into `withRing` and read `border_*` from `{ ...node.style, ...snapped.get(node) }`. Add a snapped case to the bordered assertion in `gpui.test.mjs:588-590`.

**2. Minor: no test covers the new transparent and unreadable colour branches** (`describe.mjs:463-467`).
- **Evidence:** the probes behave as the commit says. `transparent` and `rgb(255 0 0 / 0)` give no outline, and `rebeccapurple` gives no outline plus an `unsupported outline-color` report. But nothing in `outline.test.mjs` or `gpui.test.mjs` mentions transparent, unreadable or `outline-color`, so a regression would pass.
- **Fix:** add two cases to `outline.test.mjs` using the existing `mountButton`: `outline: "2px solid transparent"` expects no outline and no report; `"2px solid rebeccapurple"` expects no outline and one `outline-color` unsupported entry.

**3. Minor: two test assertions are weaker than their names** (carried over from round 1, item 6).
- **Dashed-outline test** (`outline.test.mjs:40`): it says "said so" and mentions the sidebar, but asserts neither. The probe shows the report exists in `description.unsupported` as `{kind:"approximated", property:"outline-style", value:"dashed", note:"drawn solid"}`. Fix: assert that entry. Then either mount the sidebar (`mountSidebar`) and assert it has no `outline` entry, or drop "sidebar" from the name.
- **Listener test** (`gpui.test.mjs:587`): handlers are recorded under the id the element had when the handler was attached, and `withRing` calls `.id()` last. A listener added to the ring before it is named would be recorded as `null:on_…` and the assertion would still pass. Fix: `assert.equal(handlers.size, 0)`, which holds because the node has no events.

**4. Nit: any outline is named `~focus-ring:<testid>`, not only focus rings** (`gpui.mjs:317`).
- **Evidence:** some stock screens draw outlines that have nothing to do with focus. Every suggestion card has a permanent `outline-1 outline-solid outline-accent` and they all share `data-testid="native-cli-suggestion-card"` (`chat/SuggestionCards.tsx:118`). The chat's current find match has `outline outline-2 outline-accent` (`chat/RunRow.tsx:7`).
- **Effect:** while tests probe, several identical `~focus-ring:` ids can exist, none of them the focused element. String ids don't have to be unique, so nothing crashes, but phase 4's "which element has the ring" check could be misled.
- **Fix:** in phase 4, match the ring to `document.activeElement`. Or name rings `~outline:<host id>:<testid>`, which would need the plan's naming changed.

## Documented gaps, rechecked against stock screens

No stock screen gives new evidence for any of them:
- **Clipped by its own overflow:** the only tabbable `overflow-hidden` controls are the tab strip's tabs (`tabs/main.tsx:49`) and the attachment thumbnails (`chat/Attachments.tsx:38`, `:52`). Both are borderless with the -2px inset ring. GPUI clips to the border box when there is no visible border (`vendor/gpui-pre/src/style.rs:649-660`), so these rings are fully drawn. The one tabbable scroll area (`chat/DiffCard.tsx:24`) has no outline, and the file tree uses `outline-none`.
- **Images:** no `<img>` is tabbable. The thumbnails sit inside buttons, which carry the ring.
- **Inline elements merged into text:** the stock `<a href>` links have http(s) addresses, so they get a click event and are never merged. The `settings-agents` link is also `flex`.
- **Hover restyling:** nothing in `packages/web/src` changes an outline or radius on `hover:`, `active:` or `group-hover:`. Every stock outline sets its colour explicitly, so `currentcolor` never follows a hover.

## Checked and correct

- **Geometry:** text fields with `focus:[outline:1px…]` (ring at -1 with radius r+1), the checkbox UA ring (-3, r+3), `select` (the base rule's -2px offset kept, as on the web), bordered buttons (-1, r), `rounded-full` (9999), negative offsets clamp the radius at 0, and per-corner radii.
- **Colours and widths:** Tailwind's `var(--tw-outline-style)` resolves to solid. `currentcolor` and the `accent` token work. `thin`, `medium` and `thick` give 1, 3 and 5px.
- **Focus-within:** the ring appears and clears as focus moves in and out.
- **Part cache:** the shared-part key includes `pointerFocus`, so a press-focused element can't pick up a keyboard ring. Rings are placed from the parent's padding box, the same model as CSS's. The ring takes no clicks, and no extra script runs on hover.

Verdict: PASS
