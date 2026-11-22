# Chat: a sent picture shows in the person's bubble

Owner 2026-11-22: a message sent with a picture must show the picture in the Chat transcript, not `[attachment in CLI]`.

## How it works

- **Core** (`native_ui/claude.rs`): Claude 2.1.330 takes a pasted or dropped picture's path out of the prompt, keeps an
  `[Image #n]` chip in the text and names the path in the companion row that follows
  (`isMeta`, `turnCompanion`: `[Image: source: <path>]`). The core pairs each image of a prompt with its source, in
  order, only when the prompt has as many sources as images, and only when the file is one it staged
  (`uploads::staged_picture`: under `~/.perch/uploads` or `~/.perch/clipboard-images` after symlinks and `..`
  resolve, a picture type, never SVG, at most 10 MiB). Such an image becomes `NativeUiMessage.attachments` and loses
  its chip; any other image keeps today's text.
- **Route**: `GET {base}upload?path=` (same gate as the upload) serves a staged picture; anything else is 404.
- **Screen** (`stock-ui/chat`): `MessagePictures` draws the thumbnail and opens the composer's own lightbox.
  `useAttachmentPreview(path)` (SDK 1.16) is the `<img>` source: the web fetches the route; the native window fetches
  it into the chat's data folder once per path (`perch.chatPicture`) and draws that copy.
- **Budgets**: the picture arrives as a state change of its own component. Reopening the chat draws from the kept copy
  (no fetch, no extra script render: `chat_window` compares a reopen with and without a picture).

## Evidence

- `cargo test -p perch-core` (fixture: a real Claude 2.1.330 transcript, redacted, `native_ui/fixtures/`), `cargo test -p perch-native
  --lib`, `--test chat_window`; `npm test` (jsdom: `chat.pictures.test.tsx`).
- `PERCH_LIVE_AGENT=1 cargo test -p perch-native --test chat_live_window` on claude-haiku-4-5.
- Shots in `chat-pictures-shots/`: `before-chat-picture-text` (what the old core sent), `after-chat-picture-bubble`,
  `after-chat-picture-lightbox`, `after-live-picture-bubble` (real turn, after the answer), `after-live-picture-reopened`.
