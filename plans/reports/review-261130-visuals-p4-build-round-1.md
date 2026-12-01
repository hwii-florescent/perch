Phase 4 is not ready to merge: the phone bypasses the encrypted relay for diagrams and sends their source to the relay origin.

1. **Blocker — `packages/web/src/relay/transport.ts:21`.** The browser allowlist omits `diagram`, even though the core allowlist includes it. When a paired phone opens a reply containing a formula, `useRelayUrl` sends the full source in a normal request to the relay origin rather than through the sealed tunnel. The picture falls back to code, and the relay can see the source. The direct-mode web tests and the Rust allowlist test both miss this path.

2. **Important — `packages/web/src/views/nativeChat/displayMath.ts:69`.** Every unmatched math opener rescans the remaining nonblank lines. A roughly 20 KB transcript with 4,000 opener-like lines took 135 ms in a read-only Node probe, before any rendering or fetch. This scan runs inside native QuickJS’s 50 ms render budget, and the core’s source limit cannot protect it. The budget test covers only well-formed blocks.

3. **Important — `crates/perch-core/src/server/diagrams.rs:38`.** Each request takes a blocking-pool worker before waiting on the converter mutex. Opening a diagram-heavy transcript can queue many conversions; closing the chat does not cancel jobs already submitted to `spawn_blocking`. A large enough backlog can delay unrelated work on the same pool, including workspace-file reads. The two-second Mermaid deadline starts after acquiring the mutex, so it does not bound request latency.

4. **Important — `crates/perch-native/src/mods/chat_visuals.rs:375`.** Native counts holders by window and source key, but each component releases that key independently. If two replies in a window show the same formula and paging evicts one, its cleanup removes the source and image for both. The surviving slot goes blank and does not register its source again. The lifecycle test uses two different sources, so it cannot catch this.

5. **Important — `crates/perch-native/mods-runtime/react/markdown.mjs:204` and `packages/web/src/views/nativeChat/ChatMarkdown.tsx:38`.** Fence handling violates the phase contract. A completed reply missing its closing Mermaid fence still requests a picture on both clients; the native test explicitly expects that behavior. A closed top-level fence indented by two spaces draws on the web but stays code on native. The shared math pre-pass also rejects a closed `$$` block with an internal blank line, which the phase’s delimiter rule allows.

6. **Important — `crates/perch-native/src/mods/chat_visuals.rs:641`.** The refusal test checks only the generated fence string, and the 20-block measure runs without a core. Both would pass if a native slot stayed blank after a successful fetch or a 422. The requested ten-diagram display-size check is also missing: the decoder tests check individual images, not their rendered size in chat.

`protocol.rs` and `protocol.ts` are unchanged; the feature uses the existing capabilities list and adds no WebSocket messages. All 18 focused runtime tests passed. I did not run build, screenshot, or native integration checks that write files.

VERDICT: REQUEST_CHANGES
