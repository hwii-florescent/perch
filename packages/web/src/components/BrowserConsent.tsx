/**
 * BrowserConsent.tsx: the host's own consent card (`agent.consent.v1`), drawn by the app, never by a page, a mod or a
 * stock screen, so no page can draw or answer it. It shows the oldest card still waiting with a count of the others,
 * sits in the window's flow and never takes focus: a person typing in a terminal keeps the keyboard, and reaches the
 * card with Tab like any other button. Its answer goes to the core, where the first answer from any window wins.
 */
import type { AgentConsentRequestMessage } from "@perch/shared";
import { button } from "./ui/button";

export type ConsentAnswer = "allow" | "not_now";

export function BrowserConsent({ cards, now, onAnswer }: {
  cards: AgentConsentRequestMessage[];
  /** Milliseconds since the epoch: a card past its `expiresAt` is no longer shown. */
  now: number;
  onAnswer: (requestId: string, answer: ConsentAnswer) => void;
}) {
  const waiting = cards.filter((card) => card.expiresAt > now);
  const card = waiting[0];
  if (!card) return null;
  const more = waiting.length - 1;
  return (
    <section role="alert" aria-label={card.title} data-testid="consent-card" className="mx-2 mb-2 flex items-center gap-3 rounded-ui bg-surface-0 p-3">
      <div className="min-w-0 flex-1">
        <p className="m-0 text-[0.82rem] font-semibold text-fg">{card.title}</p>
        <p className="m-0 text-[0.75rem] text-subtext">{card.detail}</p>
        {more > 0 && <p className="m-0 text-[0.7rem] text-subtext">{more} more waiting</p>}
      </div>
      <button type="button" data-testid="consent-not-now" className={button({ size: "sm" })} onClick={() => onAnswer(card.requestId, "not_now")}>Not now</button>
      <button type="button" data-testid="consent-allow" className={button({ size: "sm", variant: "primary" })} onClick={() => onAnswer(card.requestId, "allow")}>{card.allowLabel}</button>
    </section>
  );
}
