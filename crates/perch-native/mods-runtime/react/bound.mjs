//! The host this copy of the runtime serves (`bindHost`, from the screen's `screen.js`). Each screen's folder has its
//! own runtime, and each copy of the screen (each pane's header, each time a floating screen opens) its own host, but
//! the mods share one script context: `globalThis.perch` is not this folder's. `@perch/sdk` and the web modules the
//! native chat runs on (`chat/`) read it here.
let bound = null;
/** Binds this runtime's `@perch/sdk` to `perch`, its screen's own host, or a function that returns the host of the
 * copy of the screen running now. */
export const bindHost = (perch) => { bound = perch; };

/** The host object; a clear error when a screen runs without one. */
export function host() {
  const perch = (typeof bound === "function" ? bound() : bound) ?? globalThis.perch;
  if (!perch) throw new Error("@perch/sdk: no perch host (globalThis.perch) is set");
  return perch;
}
