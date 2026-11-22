//! The native `attachments.ts`: a file the window handed the screen (a paste or a drop, `chat_files.rs`) is staged
//! by the window, which posts it to the core's `upload` endpoint as the web does (`perch.chatUpload`), and comes back
//! as the absolute path `chat.send`'s prompt carries.
import { host } from "../bound.mjs";

export async function uploadAttachment(sessionId, file) {
  if (typeof file?.path !== "string") throw new Error(`${file?.name ?? "This file"} cannot be attached: the window has no copy of it.`);
  const staged = await host().chatUpload(sessionId, file.path);
  return { path: staged.path, name: staged.name || file.name, id: `${Date.now()}-${Math.random().toString(36).slice(2)}` };
}
