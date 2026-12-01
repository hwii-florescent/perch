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

The session ran out of usage after this round. Once usage reset, the lead asked for the open findings to be fixed and for
a fourth round, so everything below is fixed in 248b4afc unless marked otherwise.

1. **Fixed.** A visual anchored to "" gets an anchor at the chat's first snapshot: the run whose `perch show` command
   names its file or title, otherwise the last block. The core saves that anchor (`pin_visual`, which updates only an
   empty anchor), so later turns draw below it. Tested in
   `transcript::tests::visuals::places_a_visual_after_the_live_run_block` and in `deleting_the_session_deletes_its_visuals`
   (the saved anchor survives reopening the database). The run is found by its command text, so a show whose run is
   older than the loaded history lands at the last block. This is marked with `ponytail:`. Round 4 narrowed this: a
   visual is pinned only to the run that showed it, and with no such run it stays at the end.
2. **Fixed.** A PNG is whole if it contains the IEND chunk anywhere. A JPEG is whole if an EOI follows its last SOS
   marker. A GIF is whole if it ends with `;` once trailing zero bytes are ignored. Tests cover a PNG, a JPEG and a GIF
   with bytes after the end marker. Truncated files are still refused.
3. **Not changed.** GPUI's renderer lives in `vendor/gpui-pre`, and the lead said the patch waits for the owner.
4. **Nits, all fixed:**
   - A refused show now checks the file while the anchor is still being awaited (`try_join!`), so a refusal returns at once.
   - A native visual that fails shows the web's text, "This picture is no longer available.", and is fetched again on a
     draw 10 s later.
   - The decode lock has a `ponytail:` note.
   - The SVG size cap is checked before parsing.
   - The native view draws a picture no larger than its own size, which also covers the enlarged view.
   - `write_copy` deletes a file it could not write in full.
   - `visuals_of` skips the query for sessions with no visuals. The set of those sessions is loaded at open and updated
     by `add_visual`.
