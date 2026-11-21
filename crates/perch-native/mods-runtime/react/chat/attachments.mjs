//! The native `attachments.ts`: staging a file is an upload to the core's HTTP endpoint, which the window's script
//! cannot make.
// ponytail: the composer's attach (paste, drop, the + menu) fails with this reason; staging through the window
// (`perch.chatStage` posting to `/api/attachments`) is the upgrade.
export async function uploadAttachment(_sessionId, file) {
  throw new Error(`${file?.name ?? "This file"} cannot be attached in this window yet. Attach it from the CLI view.`);
}
