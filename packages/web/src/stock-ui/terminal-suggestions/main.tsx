//! Terminal suggestions, the stock screen `stock:terminal-suggestions`: the suggested tasks a lead left for a person
//! (`perch suggest`), in a bar over the top of the lead's terminal, where a lead shown as its terminal has no chat to carry them.
//! Each task has Start, Options (agent, model, reasoning effort and a worktree) and Dismiss, and Start all and Dismiss all
//! for several, exactly as the chat's cards. The core decides what each does and says why it refused; this screen only
//! draws the cards it is given and reports the click. The window answers under the terminal's own input lease, so
//! without it the buttons are disabled and the bar says to take control.
//!
//! `cards.tsx` is the chat's `SuggestionCards.tsx` unchanged (a screen may import only its own files); a test keeps the
//! two equal.
//!
//! This file is the source of a package: `scripts/export-stock-ui.mjs` turns it into the plain JS the app runs and
//! `perch mod clone stock:terminal-suggestions` copies. It may import only `react`, `react-dom`, `@perch/sdk` and files
//! beside it (docs/MOD-SDK.md).
import { SuggestionCards, type OnSuggestionAct } from "./cards";

/** What the window gives the bar: the cards still waiting on the person, and what a click does. */
export interface TerminalSuggestionsProps {
  cards: Parameters<typeof SuggestionCards>[0]["cards"];
  /** This window holds the terminal's input lease, so the core takes the answer. */
  canAct: boolean;
  onAct: OnSuggestionAct;
  /** Goes to a started task's sub-session. */
  onOpen: (sessionId: string) => void;
}

export default function TerminalSuggestions({ cards, canAct, onAct, onOpen }: TerminalSuggestionsProps) {
  return <div className="max-h-[40%] overflow-y-auto border-b border-solid border-surface-1 bg-panel-bg pt-1" data-testid="terminal-suggestions">
    <SuggestionCards cards={cards} canAct={canAct} onAct={onAct} onOpen={onOpen} />
  </div>;
}
