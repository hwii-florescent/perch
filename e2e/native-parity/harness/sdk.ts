//! The app's `@perch/sdk` for the reference page, with one change: the desktop app's host adds `savedBots` to the
//! navigation (the web client has no such list), so a state whose data says `savedBots` gets it here, as the native host
//! gives it. A fixture with no `savedBots` is the web client's.
import { useMemo } from "react";
import { useNavigation as webNavigation } from "../../../packages/web/src/sdk";
export * from "../../../packages/web/src/sdk";

export const useNavigation: typeof webNavigation = (options) => {
  const nav = webNavigation(options);
  const saved = (window as unknown as { __PARITY_SAVED_BOTS__?: never[] }).__PARITY_SAVED_BOTS__;
  return useMemo(() => (saved ? { ...nav, savedBots: saved } : nav), [nav, saved]);
};
