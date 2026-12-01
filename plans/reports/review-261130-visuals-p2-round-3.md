# Review round 3: phase-visuals-phase-2-perch-show-pictures against main

pi stayed out of usage ("Codex error: The usage limit has been reached"), so the reviewer was again Claude Code's
`code-review` skill at high effort on `main...HEAD` (through db371c79).

## Findings

1. **Important. `server/native_ui.rs:1037`.** A visual shown before the chat has any snapshot is anchored to "" and stays
   at the end of the chat, below later turns.
2. **Important. `visuals.rs:62`.** The whole-file checks require the end marker to be the last bytes. A valid PNG, GIF or
   JPEG with trailing bytes after IEND, the GIF trailer or EOI is refused as "cut short".
3. **Pre-existing. `perch-native/src/mods/react_host.rs:172`.** Mod icon markup still goes through GPUI's default SVG
   renderer, which reads local files.
4. **Nits.** A refused show waits up to 1.5 s. A failed native visual stays blank with no retry. The decode lock needs a
   `ponytail:` note. An oversized SVG is parsed before the size check. The native enlarged view scales small pictures up.
   A failed copy write leaves a partial file. A `visuals_of` query runs per snapshot.

VERDICT: REQUEST_CHANGES

## Response

The review gate allows three rounds, and the session ran out of usage after this one, so none of these are fixed. Each
is listed as a concern in the report. Finding 2 is the most worth fixing next: check that the end marker is present
rather than that it comes last.
