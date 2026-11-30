import { useState } from "react";
import { buttonClass as button, cn, CopyButton, type NativeUiEnvelope } from "@perch/sdk";
import { ROW } from "./look";

const SOURCE_NAMES: Record<string, string> = { telegram: "Telegram", slack: "Slack", schedule: "Schedule", github: "GitHub", linear: "Linear", fake: "Test source" };

/** A bot's source as a person reads it (`telegram` is Telegram). */
export function sourceName(source: string): string {
  return SOURCE_NAMES[source] ?? (source ? source.charAt(0).toUpperCase() + source.slice(1) : "Outside Perch");
}

/** Who an envelope is from, in words. The core read it out of the delivered banner
 * (`crates/perch-core/src/agent_mail.rs::parse_envelope`); this only draws it. */
export function senderTitle(envelope: NativeUiEnvelope): string {
  if (envelope.sender === "person") return envelope.kind === "steer" ? "You steered this session" : "You, from the family strip";
  if (envelope.sender === "perch") return "Status from your sub-sessions";
  // Someone outside Perch who messaged this bot: "<source> · <name>" (docs/DECISIONS.md 2026-11-22, Perch bots).
  if (envelope.sender === "external") return [sourceName(envelope.provider ?? ""), envelope.label].filter(Boolean).join(" · ");
  const from = [envelope.provider, envelope.label && `“${envelope.label}”`].filter(Boolean).join(" ");
  return `${envelope.kind === "steer" ? "Steer" : envelope.kind === "note" ? "Report" : "Message"} from ${from || "another session"}`;
}

/** A report or Perch's status of the sub-sessions is what an agent says it did, not what Perch checked: labelled so. */
export function senderClaim(envelope: NativeUiEnvelope): string | undefined {
  return envelope.kind === "note" || envelope.sender === "perch" ? "its claim" : undefined;
}

/** A message another session (or Perch) delivered to this one, drawn as one quiet row in the transcript titled with its
 * sender, its first line faint beside it and a link back; a click opens the whole text, the file a long one went to and
 * Copy. Never the envelope's text, and never a bubble: it is information from a peer, not the person's words. */
export function SenderCard({ envelope, blockId, turn, onOpen }: { envelope: NativeUiEnvelope; blockId: string; turn: string; onOpen: (sessionId: string) => void }) {
  const [open, setOpen] = useState(false);
  const fromSession = envelope.sender === "session" ? envelope.session : undefined;
  const claim = senderClaim(envelope);
  const first = envelope.body.trim().split("\n")[0] ?? "";
  return <article className="group relative flex min-w-0 flex-col" data-native-role="user" data-native-turn={turn} data-block-id={blockId}
    data-testid="native-cli-sender-card" data-sender={envelope.sender} data-kind={envelope.kind} data-from-session={fromSession}>
    <div className={cn(ROW, "hover:bg-surface-0 hover:text-fg")}>
      <button type="button" aria-expanded={open} data-testid="native-cli-sender-toggle" onClick={() => setOpen(!open)}
        className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left text-inherit [background:none] [border:0] [font:inherit] p-0">
        <span aria-hidden className="w-3.5 shrink-0 text-center">↳</span>
        <strong className="shrink-0 font-semibold text-fg" data-testid="native-cli-sender-title">{senderTitle(envelope)}</strong>
        {claim && <span className="shrink-0 rounded-full bg-surface-0 px-1.5 text-[12px] leading-[18px] text-subtext-0" data-testid="native-cli-sender-claim">{claim}</span>}
        {!open && first && <span className="min-w-0 truncate text-subtext-0 opacity-75" data-testid="native-cli-sender-preview">{first}</span>}
      </button>
      <span className="shrink-0 text-[12px] text-subtext-0 tabular-nums">{envelope.at}</span>
      {fromSession && <button type="button" data-testid="native-cli-sender-open" onClick={() => onOpen(fromSession)} className={button({ size: "sm" })}>Open</button>}
    </div>
    {open && <div className="ml-[1.375rem] flex min-w-0 flex-col gap-1 py-1 text-[0.88rem]">
      <div className="whitespace-pre-wrap [overflow-wrap:anywhere]" data-testid="native-cli-sender-body">{envelope.body}</div>
      {envelope.fullTextPath && <div className="text-[12px] text-subtext-0" data-testid="native-cli-sender-file">Full text ({envelope.chars ?? "more"} characters): <code>{envelope.fullTextPath}</code></div>}
      <CopyButton text={envelope.body} label="Copy text" className="self-start" />
    </div>}
  </article>;
}
