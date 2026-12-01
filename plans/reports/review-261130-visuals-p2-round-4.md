# Review round 4: phase-visuals-phase-2-perch-show-pictures against main

The lead asked for this round after usage reset. pi was still out of usage at 05:42 UTC ("Codex error: The usage
limit has been reached"), so the reviewer was Claude Code's `code-review` skill at high effort on `main...HEAD`
(through 248b4afc).

## Findings

1. **Important. `perch-native/src/files/media.rs:186`.** `sealed_svg` decodes every inline picture at full size, with
   no pixel cap. A few hundred bytes of SVG holding a 16383×16383 one-colour WebP can make the native app use about
   1 GiB per drawing.
2. **Important. `visuals.rs:70`.** The JPEG check takes the last FF DA anywhere in the file. Data appended after EOI,
   such as a motion photo's MP4, can hold an FF DA with no FF D9 after it, so a valid photo is refused as cut short.
3. **Important. `server/native_ui.rs:1048`.** `visual_anchor` falls back to any of the session's bridges, and
   `with_transcript` pins an unplaced visual into whichever bridge's snapshot comes first. A visual can therefore land
   in another agent's conversation of the session and be missing from its own.
4. **Nit. `visuals.rs:75`.** A whole GIF with a non-zero byte after its `;` trailer is refused.
5. **Nit. `chat_visuals.rs:185`.** `SHOWN` is keyed only by the visual's id. Closing one window's view frees the
   picture in every window.
6. **Nit. `ChatVisual.tsx:12`.** The web never resets `failed`, so one failed load stays "no longer available".
7. **Nit. `chat_visuals.rs:96`.** The native chat draws only the first frame of an animated GIF.

VERDICT: REQUEST_CHANGES

## Response

All seven hold up against the code. Each one is fixed in 6570dace, 7c386b62, aca7bbac or 4051a82d.

1. **Fixed.** `sealed_svg` walks the parsed tree, including `<use>` copies and the roots of patterns, masks, clip
   paths and filters. It sums the decoded pixels of every inline picture and refuses the SVG past 16 MP. A picture
   whose size cannot be read counts as too large. The guard is in the shared renderer, so it covers the chat and the
   Files viewer. Test: a 64×64 inline PNG used 5000 times is refused, and used 4 times it draws. The core does not
   repeat the check, because it cannot see `<use>` copies without the renderer's tree.
2. **Fixed.** The check now walks the segments from the start to the main image's SOS, the way `jpeg_size` does,
   which skips an EXIF thumbnail. The file is whole if an EOI follows that point. Test: a JPEG followed by a video
   that holds FF DA and no EOI is accepted. The test JPEG's SOF segment was malformed (its length said 11 but it held
   8 bytes) and is now correct.
3. **Fixed, without a schema change.**
   - At show time, the anchor comes only from the showing agent's own bridge. Otherwise it is "".
   - An unplaced visual is pinned only to the run whose `perch show` command names its file or title. That run exists
     only in the conversation that ran it.
   - Any other chat in the session leaves the visual at the end and does not claim it.
   - Limit (`ponytail:`): a show run from a script, or one whose run is older than the loaded history, stays at the
     end. Storing the provider and turn at show time would make placement exact.
4. **Fixed.** `gif_whole` walks the GIF's blocks (extensions, then each image's descriptor, colour table and
   sub-blocks) to the trailer. Tests cover a trailer followed by text, and a GIF cut off inside its data at a `;` byte.
5. **Fixed.** Each window's engine records the keys it holds, and a shared count per key frees the picture only when
   the last window lets go. Test: `a_picture_is_freed_only_when_its_last_window_lets_it_go`.
6. **Fixed.** After a failed load, the web asks again 10 s later with a new `&attempt=` address, as the native chat
   does. Test in `ChatVisual.test.tsx`.
7. **Fixed.** A GIF keeps all its frames when they fit within the 16 MP cap together. Otherwise it is drawn still.
   GPUI's `img` animates a RenderImage with several frames. Test: `an_animated_gif_keeps_its_frames_within_the_pixel_cap`.

Checks after the fixes:
- `cargo test -p perch-core`: 1280 passed.
- perch-native lib: 360 passed. `chat_window`: all ok, including chat visuals.
- Web: everything passes except the 4 `chromeViews.test.tsx` failures, which also fail on main.
- `check:stock-ui`: matches.
- `cargo fmt --check`: clean.
- Clippy: no warnings in touched files.
- e2e `chat-visuals.spec.ts` (native-composer config): passed with a real claude-haiku-4-5 turn.

These fixes have not been reviewed again.
