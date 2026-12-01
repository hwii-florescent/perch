/**
 * BrowserAgentBar.tsx: the host's strip above a browser page an agent may use, opened or used: who, what it did last,
 * and Stop, which ends that run's grants at once (`agent.consent.revoke`). Host-owned like the consent card, and like
 * it never takes focus. Nothing is drawn for a page no agent touches.
 */
import type { BrowserActivityMessage, ConsentGrant } from "@perch/shared";
import { button } from "./ui/button";

const NAMES: Record<string, string> = { claude: "Claude", codex: "Codex", pi: "Pi", omp: "OMP", opencode: "OpenCode" };
const named = (agent: string) => NAMES[agent] ?? (agent || "An agent");

export function BrowserAgentBar({ grant, latest, opened, onStop }: {
  /** The grant that covers this page's address, if any. */
  grant?: ConsentGrant;
  /** The latest `browser.activity` on this page. */
  latest?: BrowserActivityMessage;
  /** An agent opened this page, in a data store of its own. */
  opened?: boolean;
  onStop: (sessionId: string) => void;
}) {
  if (!grant && !latest && !opened) return null;
  const agent = named(latest?.agent ?? grant?.agent ?? "");
  const said = opened ? `Opened by ${agent}, without your logins` : grant ? `${agent} may use this page` : `${agent} used this page`;
  const text = latest ? `${said}: ${latest.summary}` : said;
  return (
    <div role="status" aria-label={text} data-testid="agent-bar" className="flex h-6 flex-none items-center gap-2 bg-surface-0 px-2 text-[0.7rem] text-subtext">
      <span className="min-w-0 flex-1 truncate">{text}</span>
      {grant && (
        <button type="button" data-testid="agent-bar-stop" aria-label="Stop: end this agent's access to pages" className={button({ size: "xs" })} onClick={() => onStop(grant.sessionId)}>Stop</button>
      )}
    </div>
  );
}
