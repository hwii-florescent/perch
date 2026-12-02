/**
 * BrowserAgentBar.tsx: the host's strip above a browser page an agent may use, opened or used: who, what it did last
 * (its earlier actions a press away), and Stop, which ends at once the grants of every run that may use the page
 * (`agent.consent.revoke`), whichever agent the bar names. Host-owned like the consent card, and like
 * it never takes focus. Nothing is drawn for a page no agent touches.
 */
import type { BrowserActivityMessage, ConsentGrant } from "@perch/shared";
import { button } from "./ui/button";

const NAMES: Record<string, string> = { claude: "Claude", codex: "Codex", pi: "Pi", omp: "OMP", opencode: "OpenCode" };
const named = (agent: string) => NAMES[agent] ?? (agent || "An agent");

export function BrowserAgentBar({ grants = [], latest, earlier = [], opened, onStop }: {
  /** Every grant that covers this page's address. */
  grants?: ConsentGrant[];
  /** The latest `browser.activity` on this page. */
  latest?: BrowserActivityMessage;
  /** What the agent did before `latest` on this page, newest first. */
  earlier?: string[];
  /** An agent opened this page, in a data store of its own. */
  opened?: boolean;
  onStop: (sessionIds: string[]) => void;
}) {
  const grant = grants[0];
  const sessions = [...new Set(grants.map((g) => g.sessionId))];
  if (!grant && !latest && !opened) return null;
  const agent = named(latest?.agent ?? grant?.agent ?? "");
  const said = opened ? `Opened by ${agent}, without your logins` : grant ? `${agent} may use this page` : `${agent} used this page`;
  const text = latest ? `${said}: ${latest.summary}` : said;
  return (
    <div className="flex-none bg-surface-0 text-[0.7rem] text-subtext">
      <div role="status" aria-label={text} data-testid="agent-bar" className="flex h-6 items-center gap-2 px-2">
        <span className="min-w-0 flex-1 truncate">{text}</span>
        {grant && (
          <button type="button" data-testid="agent-bar-stop" aria-label={sessions.length > 1 ? "Stop: end the access to pages of every agent using this page" : "Stop: end this agent's access to pages"} className={button({ size: "xs" })} onClick={() => onStop(sessions)}>Stop</button>
        )}
      </div>
      {earlier.length > 0 && (
        <details data-testid="agent-bar-earlier" className="px-2 pb-1">
          <summary className="cursor-pointer">{earlier.length} earlier</summary>
          <ul className="m-0 list-none p-0">{earlier.map((summary, i) => <li key={i}>{summary}</li>)}</ul>
        </details>
      )}
    </div>
  );
}
