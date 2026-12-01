# Browser phase 3 review fixes, review round 2 (fallback)

pi failed again: `Codex error: The usage limit has been reached` (2026-12-01 10:48 UTC; the lead saw the same at 10:41). Fallback: Claude's `code-review` skill, high effort, on main...HEAD at b80a4375.

1. **Important**: browser_agent.rs:398. Ending every pair at `?`/`#` lets part of a secret value through: `token=ab?cd` became `token=REDACTED?cd`.
2. **Important**: console_hook.js:72. A WebKit without `Error.isError` names every Error `[object]`; the guide still says "an error by its message".
3. Nit: view.rs:428. The exact box comparison refuses every picture of an element that animates or grows.
4. Nit: browser_agent.rs:403. Redacting a relative word eats the punctuation after it (`(see /cb?code=abc).` loses `).`).
5. Nit: server/browser_agent.rs:517. A picture from a window built before this branch has no second count, and the core cannot tell.
6. Pre-existing: a key after an HTML-escaped `&amp;` (`a=1&amp;token=x`) is read as `amp;token` and not redacted.

VERDICT: REQUEST_CHANGES

## Disposition (round 3 commit)

1. Fixed: a secret key's value is redacted up to the next `&`, whatever `?` or `#` it holds; other pairs still end at `?` and `#`. Test rows `token=ab?cd&x=1` and `sig=abc?x=part2` fail without it.
2. Kept, guide corrected: there is no trap-free way to tell an Error without `Error.isError` (`instanceof`, `Object.prototype.toString` and `structuredClone` each run a Proxy trap or a page getter), and the lead ruled out running a trap the original call would not. The guide now says such a WebKit names an Error `[object]`; uncaught errors keep their text through the recorder, and a DOMException is named on every version.
3. Fixed differently: a picture is counted again over the box it was taken of (`box` takes an `area`, one line in `browser_agent_page.js`), so a moving element is no longer refused, and a field that moves into the pictured area is still found. Unit test of the second count's script; the probe's element pictures pass through it.
4. Fixed: trailing `, . ; : ! ) ] }` after a relative word stays outside it. Test row added.
5. Not changed: only a window built before this branch lacks the second count, and native windows ship with their core; gating pictures on a capability would refuse every older window's pictures, which phase 2's window gate covers for actions.
6. Fixed: a key's `amp;` prefix is dropped before it is checked. Test row added.
