# Drag and drop parity: native vs the web (2026-11-22)

Owner ask: drop works in both modes of the native app; CLI mode follows the web's
`packages/web/src/agentFileDrop.ts`; UI mode shows real image previews wherever the web does.

## Root fix: a drop right after typing

GPUI counts a box as hovered only when the last input was the pointer, and a Finder drag
(`PlatformInput::FileDrop`) did not count, so a drop right after typing reached no `on_drop`.
`vendor/gpui-pre/src/window.rs` (`dispatch_event`'s input-modality match) now counts
`FileDrop(_)` as `Mouse` (a `PERCH:` patch, approved by the owner). The workaround from fd0652fb
(`on_drag_move::<ExternalPaths>` re-dispatching a `MouseMove` in `workspace.rs`) is deleted.
`tests/terminal_drop_window.rs` fails without the patch (checked: "timed out waiting for both
copies pasted") and passes with it; `tests/chat_window.rs` drops right after Cmd+V.

## CLI mode (terminal) vs `agentFileDrop.ts`

| # | Web contract | Native before (707f720e) | Native now |
|---|---|---|---|
| 1 | Each file is uploaded through the core's `POST upload` into Perch's staging folder; the copy's path is pasted, never the original | Local drop pasted the original Finder path | Every file is uploaded (`ToCore::Upload`, no host) and the staged path is pasted |
| 2 | Single quotes by default, double quotes with `droppedPathDoubleQuotes` (`\\ " $ \`` escaped, `!` as `"'!'"`) | Same | Same; the setting is read at drop time, as the web does |
| 3 | A copy path with a control character is refused: `<name>: Upload returned an unsafe path`, the other files still pasted | The whole drop refused: "A dropped path has a control character in it" | Per file, web wording (native also refuses C1 controls, slightly stricter) |
| 4 | One paste, in drop order, through normal input (bracketed paste when asked), trailing space, no Enter | Same | Same, once every file has answered |
| 5 | Files upload one at a time, in order; the loop stops when the terminal input changes | Remote: one request for all files, could not stop midway; local: no upload | One file per request; the next goes only while the view can still type |
| 6 | Folders refused: "Drop files or images, not folders." | Folder path pasted | Refused when every dropped item is a folder; a folder among files gets the core's per-file error |
| 7 | Remote session needs Option/Alt: "Hold Option (Mac) or Alt while dropping to upload via SCP to this terminal's remote host." | Different wording | Web wording |
| 8 | Remote needs `upload.scp.v1` and an enabled host with an SSH host and no direct URL; otherwise "File drops require a connected, writable terminal. Remote drops also require a configured SSH host and an updated Perch server." | Only the capability was checked; "needs a newer Perch core" | Capability plus the window's host list (`Workspace::scp_hosts`, pushed to each view); web wording |
| 9 | Not writable: the same message as 8 | "File drops need a connected terminal this view may type in" | Web wording |
| 10 | Input changed during upload: nothing pasted, "Terminal input changed during upload. No paths were inserted; drop again when the terminal is writable." | Different wording; a dropped connection said nothing | Web wording, also when the connection drops mid-upload |
| 11 | One upload at a time; a drop meanwhile is ignored | Remote: refused with "Still sending the earlier files"; local: no limit | Ignored, local and remote |
| 12 | Progress: "Uploading file…" / "Uploading N files…", plus " via SCP" | Remote only: "Sending to this terminal's computer…" | Web wording, local and remote |
| 13 | Failures: `<name>: <reason>` joined by "; ", error style; success clears the notice | Joined; drawn like a status | Joined; errors drawn red (the web's `terminal__cli-error`) |
| 14 | The notice stays until the next drop reports | Cleared by the next key | Stays until the next drop reports |
| 15 | `dragover` shows a copy or no-drop cursor | None | None: GPUI has no drop-effect feedback for external drags. Remaining difference |

Cmd+V of files copied in Finder (native only; the web has no equivalent) goes through the same
upload path. Clipboard image paste (`clipboardImagePaste.ts` on the web) is unchanged.

## UI mode (chat) vs `Attachments.tsx` and the message rendering

| Where | Web | Native |
|---|---|---|
| Composer, picture (pasted or dropped) | 56 px thumbnail of the picture, remove button | Same stock screen; verified by pixel for a pasted and a dropped picture |
| Composer, other file | Name chip with remove | Same; verified |
| Enlarged view | Click the thumbnail: lightbox over the page, Escape or click closes | Same; verified by pixel, Escape closes |
| Sent message in the transcript | Text only. The core turns Claude's image block into "[attachment in CLI]"; the web draws no picture there | Same as the web (same stock screen, same core). No picture is drawn; adding one needs a protocol field and a web change |

## Checks

- `cargo test -p perch-native --test terminal_render`: upload order, both quotings, unsafe path,
  folder, busy, remote SCP gating, input changed, disconnect.
- `cargo test -p perch-native --test terminal_drop_window`: real core and shell; typed then dropped,
  two files in order, single and double quotes, folder refused.
- `cargo test -p perch-native --test chat_window`: paste and drop (right after a key), thumbnails,
  lightbox, prompt order.
- `PERCH_LIVE_AGENT=1 cargo test -p perch-native --test chat_live_window`: claude-haiku-4-5 reads a
  pasted picture and a dropped file in the chat, and a file dropped on the CLI-mode terminal.

Shots: `drag-drop-shots/before-*.jpg` (HEAD 707f720e) and `drag-drop-shots/after-*.jpg`.
