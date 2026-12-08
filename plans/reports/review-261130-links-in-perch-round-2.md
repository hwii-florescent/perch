Round 2: Bare HTTPS anchors now register for clicks, and the phone falls back to the system browser instead of creating a hidden Perch tab. I found one new runtime regression and one test gap.

1. **Important — `crates/perch-native/mods-runtime/react/describe.mjs:588`: A non-string `href` can prevent an entire mod screen from rendering.** I reproduced this in the shipped bundle with `<a href={Symbol("pending")}>Docs</a>`. The new regex throws while building the screen description. Check that `href` is a string before testing it, as the click handler already does.
2. **Important — `crates/perch-native/mods-runtime/react/test/dom.test.mjs:427`: The tests can miss a broken native modifier bridge.** If `host.js:656` stops sending `meta`, `ctrl`, and `shift`, Cmd-clicking a native Project Home PR link would open it in Perch, but the DOM test would still pass because it replaces `openLink`. The Rust test would also pass because it supplies the flags directly. Add a native click test that exercises the real bridge and asserts the destination.

Rust and TypeScript agree on the `perch` default, and the command flags are optional. `link.open` retains its user-gesture and HTTPS-only gates. Native terminal activation is unchanged: Cmd activates the link and Shift-Cmd reverses the configured destination. The web terminal forwards click modifiers without requiring Cmd.

`git diff --check` and all 14 runtime DOM tests passed. I did not run the Rust or web suites under the read-only constraint.

VERDICT: REQUEST_CHANGES
