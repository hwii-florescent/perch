Phase 4 is not ready to merge. The converter, authenticated route, relay allowlists, and capability gate are wired in, but valid diagrams can disappear or render differently across clients.

1. **Blocker — `crates/perch-native/mods-runtime/react/sdk.mjs:469`.** A diagram can go blank when it moves within a message. I reproduced this by updating a message from `$$x^2$$` to the same formula preceded by `Intro.`. The new slot registers the source, then the old slot’s cleanup releases that same source. The new slot remains mounted with nothing to draw. The lifecycle test removes a duplicate without remounting the survivor, so it misses this case.

2. **Important — `packages/web/src/views/nativeChat/displayMath.ts:89`.** A large closed display-math block can throw during client rendering instead of falling back to code. A read-only Node probe with 130,000 short formula lines hit `RangeError` when the parser spread the lines into `Math.max`. This runs before the core can enforce its 16 KiB limit. The existing performance tests don’t cover a large, closed multiline block.

3. **Important — `packages/web/src/views/nativeChat/ChatMarkdown.tsx:100`.** Web and phone check closure against the original message but send source from the repaired streaming message. In a closed tilde-fenced Mermaid block containing a label like `Some__label`, streaming repair appends `__` to the closing fence. The client then includes that line in the source it sends, while native sends the original diagram. The streaming tests cover backtick fences, not this case.

4. **Important — `packages/web/src/views/nativeChat/displayMath.ts:61`.** If a list item starts with a fenced example on the same line as its bullet, the math scanner misses the opening fence and mistakes the indented closing fence for an opener. A valid `$$x$$` paragraph immediately after the list stays literal text on both clients.

5. **Important — `crates/perch-native/src/mods/chat_visuals.rs:744`.** The native slot test checks cached state and layout height, not painted pixels. Removing the image child while retaining the aspect-ratio box would still pass, as would the 20-block timing test, which runs without a core. The phase’s diagram parity state is also explicitly omitted, leaving that regression undetected.

6. **Nit — `crates/perch-native/src/mods/chat_visuals.rs:287`.** The decoder applies the 2 MP cap before rounding. A 3,002 × 3,000 SVG rounds to 1,449 × 1,448 pixels, exceeding the cap by 1,000 pixels. The test’s 1% tolerance lets this pass.

`protocol.rs` and `protocol.ts` are unchanged; the feature uses the existing capabilities field and adds no WebSocket messages. Static review confirmed the token checks, sandbox response headers, SVG rewrite, and relay routing. All 18 focused runtime tests passed. I did not run the Rust, browser, parity, or release checks that write files.

VERDICT: REQUEST_CHANGES
