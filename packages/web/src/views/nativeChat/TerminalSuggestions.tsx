import { useEffect, useState } from "react";
import { agentInputGeneration } from "../../agentTerminals";
import { button } from "../../components/ui/button";
import { glass } from "../../components/ui/glass";
import { actOnInbound, useInbound, type InboundAction } from "../../inbound";
import { cn } from "../../lib/cn";
import { isBotLead, usePerchStore } from "../../store";
import { actOnSuggestion, useSuggestions, waitingCount, type SuggestionAction, type SuggestionOutcome } from "../../suggestions";
// The suggestion cards are the chat screen's (`stock:chat`); the terminal view shows the same ones, compiled in.
import { waitingPosts } from "../../stock-ui/chat/BotPosts";
import { SuggestionCards } from "../../stock-ui/chat/SuggestionCards";
import DecisionsDialog from "../../stock-ui/terminal-decisions/main";

/** The suggested tasks a lead left for a person, for a lead shown as its terminal: the chat's cards are
 * not on screen there. Nothing when none waits; otherwise a small count over the terminal that opens
 * the same cards (Start, Start all, Dismiss, Options) the chat shows. A bot's session also counts the bot's posts that
 * wait, and opens the chat's Pending decisions dialog, which answers both. The core decides what each does. */
export function TerminalSuggestions({ sessionId, terminalId, controlling }: { sessionId: string; terminalId: string | null; controlling: boolean }) {
  const { cards } = useSuggestions(sessionId);
  const { state: inbound } = useInbound(sessionId);
  const connected = usePerchStore((state) => state.connected);
  const bot = usePerchStore((state) => isBotLead(state.sessions.find((session) => session.id === sessionId)));
  const [open, setOpen] = useState(false);
  const tasks = waitingCount(cards);
  const count = tasks + (bot ? waitingPosts(inbound.posts ?? []).length + inbound.held.length : 0);
  // Answered, it is closed: what comes next waits behind the count, and never opens over the terminal by itself.
  useEffect(() => { if (!count) setOpen(false); }, [count]);
  if (!count) return null;
  // Under this terminal's input lease, like typing in it; without it the core takes only what needs none (a stopped
  // bot's posts, and dismissing its tasks).
  const generation = () => (terminalId ? agentInputGeneration(terminalId) : undefined);
  const onAct = (cardId: string, click: Omit<SuggestionAction, "sessionId" | "generation" | "cardId">): Promise<SuggestionOutcome> => {
    const lease = generation();
    if (lease === undefined && !(inbound.stopped && click.action === "dismiss")) return Promise.resolve({ outcome: "refused", reason: "Take control of this terminal first" });
    return actOnSuggestion({ sessionId, cardId, ...(lease === undefined ? {} : { generation: lease }), ...click });
  };
  const openSession = (id: string) => usePerchStore.getState().switchSession(id);
  return <div className="absolute bottom-3 right-3 z-[3] flex max-h-[70%] max-w-[min(34rem,calc(100%-1.5rem))] flex-col items-end gap-1" data-testid="terminal-suggestions">
    {open && bot && <DecisionsDialog cards={cards} canAct={controlling && connected} onAct={onAct} onClose={() => setOpen(false)}
      inbound={{ state: inbound, act: (click) => actOnInbound({ sessionId, ...click, generation: generation() } as InboundAction), onOpen: openSession }} />}
    {open && !bot && <div className={cn(glass, "min-h-0 overflow-y-auto rounded-soft py-1")} data-testid="terminal-suggestions-panel">
      <SuggestionCards cards={cards} canAct={controlling && connected} onOpen={openSession} onAct={onAct} />
    </div>}
    <button type="button" aria-expanded={open} data-testid="terminal-suggestions-toggle" onClick={() => setOpen(!open)}
      className={cn(glass, button({ size: "md", variant: "soft" }))}>
      {bot ? `Pending decisions (${count})` : count === 1 ? "1 suggested task" : `${count} suggested tasks`}
    </button>
  </div>;
}
