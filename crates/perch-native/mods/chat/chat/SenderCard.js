// SenderCard.tsx of Perch's stock screen "stock:chat", exported by scripts/export-stock-ui.mjs. A copy is yours to edit.
import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useState } from "react";
import { buttonClass as button, cn, CopyButton } from "@perch/sdk";
import { ROW } from "./look.js";
const SOURCE_NAMES = { telegram: "Telegram", slack: "Slack", schedule: "Schedule", github: "GitHub", linear: "Linear", fake: "Test source" };
/** A bot's source as a person reads it (`telegram` is Telegram). */
export function sourceName(source) {
    return SOURCE_NAMES[source] ?? (source ? source.charAt(0).toUpperCase() + source.slice(1) : "Outside Perch");
}
/** Who an envelope is from, in words. The core read it out of the delivered banner
 * (`crates/perch-core/src/agent_mail.rs::parse_envelope`); this only draws it. */
export function senderTitle(envelope) {
    if (envelope.sender === "person")
        return envelope.kind === "steer" ? "You steered this session" : "You, from the family strip";
    if (envelope.sender === "perch")
        return "Status from your sub-sessions";
    // Someone outside Perch who messaged this bot: "<source> · <name>" (docs/DECISIONS.md 2026-11-22, Perch bots).
    if (envelope.sender === "external")
        return [sourceName(envelope.provider ?? ""), envelope.label].filter(Boolean).join(" · ");
    const from = [envelope.provider, envelope.label && `“${envelope.label}”`].filter(Boolean).join(" ");
    return `${envelope.kind === "steer" ? "Steer" : envelope.kind === "note" ? "Report" : "Message"} from ${from || "another session"}`;
}
/** A report or Perch's status of the sub-sessions is what an agent says it did, not what Perch checked: labelled so. */
export function senderClaim(envelope) {
    return envelope.kind === "note" || envelope.sender === "perch" ? "its claim" : undefined;
}
/** A message another session (or Perch) delivered to this one, drawn as one quiet row in the transcript titled with its
 * sender, its first line faint beside it and a link back; a click opens the whole text, the file a long one went to and
 * Copy. Never the envelope's text, and never a bubble: it is information from a peer, not the person's words. */
export function SenderCard({ envelope, blockId, turn, onOpen }) {
    const [open, setOpen] = useState(false);
    const fromSession = envelope.sender === "session" ? envelope.session : undefined;
    const claim = senderClaim(envelope);
    const first = envelope.body.trim().split("\n")[0] ?? "";
    return _jsxs("article", {
        className: "group relative flex min-w-0 flex-col",
        "data-native-role": "user",
        "data-native-turn": turn,
        "data-block-id": blockId,
        "data-testid": "native-cli-sender-card",
        "data-sender": envelope.sender,
        "data-kind": envelope.kind,
        "data-from-session": fromSession,
        children: [
            _jsxs("div", {
                className: cn(ROW, "hover:bg-surface-0 hover:text-fg"),
                children: [
                    _jsxs("button", {
                        type: "button",
                        "aria-expanded": open,
                        "data-testid": "native-cli-sender-toggle",
                        onClick: () => setOpen(!open),
                        className: "flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left text-inherit [background:none] [border:0] [font:inherit] p-0",
                        children: [
                            _jsx("span", {
                                "aria-hidden": true,
                                className: "w-3.5 shrink-0 text-center",
                                children: "\u21B3"
                            }),
                            _jsx("strong", {
                                className: "shrink-0 font-semibold text-fg",
                                "data-testid": "native-cli-sender-title",
                                children: senderTitle(envelope)
                            }),
                            claim && _jsx("span", {
                                className: "shrink-0 rounded-full bg-surface-0 px-1.5 text-[12px] leading-[18px] text-subtext-0",
                                "data-testid": "native-cli-sender-claim",
                                children: claim
                            }),
                            !open && first && _jsx("span", {
                                className: "min-w-0 truncate text-subtext-0 opacity-75",
                                "data-testid": "native-cli-sender-preview",
                                children: first
                            })
                        ]
                    }),
                    _jsx("span", {
                        className: "shrink-0 text-[12px] text-subtext-0 tabular-nums",
                        children: envelope.at
                    }),
                    fromSession && _jsx("button", {
                        type: "button",
                        "data-testid": "native-cli-sender-open",
                        onClick: () => onOpen(fromSession),
                        className: button({ size: "sm" }),
                        children: "Open"
                    })
                ]
            }),
            open && _jsxs("div", {
                className: "ml-[1.375rem] flex min-w-0 flex-col gap-1 py-1 text-[0.88rem]",
                children: [
                    _jsx("div", {
                        className: "whitespace-pre-wrap [overflow-wrap:anywhere]",
                        "data-testid": "native-cli-sender-body",
                        children: envelope.body
                    }),
                    envelope.fullTextPath && _jsxs("div", {
                        className: "text-[12px] text-subtext-0",
                        "data-testid": "native-cli-sender-file",
                        children: [
                            "Full text (",
                            envelope.chars ?? "more",
                            " characters): ",
                            _jsx("code", { children: envelope.fullTextPath })
                        ]
                    }),
                    _jsx(CopyButton, {
                        text: envelope.body,
                        label: "Copy text",
                        className: "self-start"
                    })
                ]
            })
        ]
    });
}
