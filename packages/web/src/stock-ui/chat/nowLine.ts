//! The chat's "now" line (part of `stock:chat`): one 12 px line at the end of the transcript saying how the CLI stands,
//! in place of a toolbar status (DECISIONS 2026-11-21, chat redesign). Ready says nothing (the send button already
//! does); unknown is never shown as ready: connecting, reconnecting and exit each have their words, and losing the
//! connection or the CLI is an alert.

export interface NowLine {
  text: string;
  /** The live activity while a turn runs (the core's words). */
  detail?: string;
  /** `alert`: connection lost or the CLI exited; `needs`: the CLI waits on the person. */
  tone: "quiet" | "needs" | "alert";
}

/** Why a stopped bot's chat has no CLI to connect to, and how to start one (the Terminal's refusal gives the same two ways). */
export const BOT_STOPPED = "This bot is stopped. Start it from its menu in the sidebar or in Settings > Bots.";

export function nowLine(state: { connected: boolean; exited: boolean; ready: boolean; stopped?: boolean; checking?: boolean; waiting: boolean; asking: boolean; working: boolean; activity?: string }): NowLine | null {
  if (!state.connected) return { text: "Reconnecting…", tone: "alert" };
  if (state.exited) return { text: "CLI exited", tone: "alert" };
  if (!state.ready && state.stopped) return { text: BOT_STOPPED, tone: "quiet" };
  // A bot lead the core has not yet answered for may be stopped: neither words are true yet.
  if (!state.ready && state.checking) return null;
  if (!state.ready) return { text: "Connecting to CLI…", tone: "quiet" };
  if (state.waiting) return { text: state.asking ? "Waiting for you — answer below" : "Waiting for you — answer in Terminal", tone: "needs" };
  if (state.working) return { text: "Working", detail: state.activity || undefined, tone: "quiet" };
  return null;
}
