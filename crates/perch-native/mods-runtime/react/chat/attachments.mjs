//! The native `attachments.ts`: a file the window handed the screen (a paste, a drop or a pick, `chat_files.rs`), named
//! by the opaque `handle` the window gave it for that gesture, is staged by the window, which posts it to the core's
//! `upload` endpoint as the web does (`perch.chatUpload`), and comes back as the absolute path `chat.send`'s prompt carries.
import { useEffect, useState } from "react";
import { host } from "../bound.mjs";

/** The copies the window has made (`perch.chatPicture`): path -> the file the screen's `<img>` reads, or null when the
 * core has no such picture. A picture drawn again (the chat reopened, a row scrolled back in) starts from its copy, so
 * only the first draw of it costs a state change, and that in its own component, never in the transcript. */
const pictures = new Map();

/** The native `useAttachmentPreview`: the window fetches the picture from the core into the chat's data folder. */
export function useAttachmentPreview(path) {
  const [src, setSrc] = useState(() => pictures.get(path));
  useEffect(() => {
    if (pictures.has(path)) { setSrc(pictures.get(path)); return undefined; }
    setSrc(undefined);
    let live = true;
    host().chatPicture(path).then((file) => { pictures.set(path, file); if (live) setSrc(file); }, () => { pictures.set(path, null); if (live) setSrc(null); });
    return () => { live = false; };
  }, [path]);
  return src;
}

export async function uploadAttachment(sessionId, file) {
  if (typeof file?.handle !== "string") throw new Error(`${file?.name ?? "This file"} cannot be attached: the window has no copy of it.`);
  const staged = await host().chatUpload(sessionId, file.handle);
  return { path: staged.path, name: staged.name || file.name, id: `${Date.now()}-${Math.random().toString(36).slice(2)}` };
}
