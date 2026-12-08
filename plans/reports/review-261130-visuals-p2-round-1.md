Phase 2 needs changes. The branch wires `perch show` through the CLI, core, and shared chat UI, but it does not yet enforce source confinement or the no-fetch rule. The required live and memory validation is also incomplete.

1. **Blocker — `crates/perch-core/src/server/visuals.rs:92`, `crates/perch-core/src/visuals.rs:300`.** The core checks the canonical path, then opens it separately. If an intermediate directory is replaced with a symlink between those operations, the open can follow it and copy an image from outside both allowed roots. `O_NOFOLLOW` protects only the final component. The symlink tests cover links already present at validation time, not this race.

2. **Blocker — `packages/web/src/markdown.ts:49`.** The filter looks for literal CSS function names, but browsers interpret CSS escapes. A reply with an escaped URL function in an inline background style can survive sanitization and make an external request when displayed. The jsdom test checks the resulting markup for literal examples; it does not observe browser requests.

3. **Important — `crates/perch-core/src/db/visuals.rs:115`.** An authorized `show` can outlive session deletion. If deletion finishes before the blocking worker writes its copy, `add_visual` can insert a row for the deleted session and the copy remains retrievable by ID. The deletion test only deletes after `show` completes. Check session existence in the insertion transaction and test both operations overlapping.

4. **Important — `crates/perch-core/src/server/native_ui.rs:1032`.** Placement uses the last cached snapshot. Claude polls every 100 ms, so a fast `perch show` can finish before the observer sees its tool call. The visual then stays attached to the preceding message or turn. The unit test starts with the live block already present; the live test only checks that the previous sibling is *a* run, not the run that executed the command.

5. **Important — `crates/perch-core/src/visuals.rs:100`.** A file truncated immediately after `<svg>` is accepted, stored, and reported as shown, but neither client can draw it. The size test even requires an unclosed document to be accepted at 2 MiB. Validate that the bytes form an XML document with an SVG root, and use valid SVG for the size-boundary fixture.

6. **Important — `crates/perch-native/src/mods/chat_visuals.rs:84`, `scripts/measure-native-memory.sh:15`.** Native fully decodes rasters before shrinking them. A compressible 4096×4096 RGBA PNG can pass the upload cap and still allocate 64 MiB before resizing; several rows can decode concurrently. The test checks only final dimensions, and the required ten-visual memory state and budget are missing.

7. **Important — `e2e/chat-visuals.spec.ts:44`.** The live test has Claude display a prebuilt SVG in desktop Chromium. It would still pass if Codex PNG display, paired-phone LAN display, or relay image delivery were broken. It also never serves a hostile SVG or checks for its outbound requests, so it does not close the web security gate.

8. **Important — `packages/web/src/stock-ui/chat/Attachments.tsx:104`.** The source path is only a tooltip. A person can enlarge the stored copy but cannot open the original workspace file from the row, as the phase requires.

**Protocol:** The Rust and TypeScript fields match, and `visuals` is optional. The branch documents its deliberate deviation from client capability gating in `docs/DECISIONS.md:30`. Neither the shared parity test nor the native frame fixture covers the new nested payload, so an accidental wire-field rename could pass those checks.

`git diff --check main...HEAD` passed. I did not run suites or live checks that write files, per the read-only constraint.

VERDICT: REQUEST_CHANGES
