// SenderCard.tsx of Perch's stock screen "stock:chat", exported by scripts/export-stock-ui.mjs. A copy is yours to edit.
import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { buttonClass as button, cn, CopyButton } from "@perch/sdk";
/** Who an envelope is from, in words. The core read it out of the delivered banner
 * (`crates/perch-core/src/agent_mail.rs::parse_envelope`); this only draws it. */
export function senderTitle(envelope) {
    if (envelope.sender === "person")
        return envelope.kind === "steer" ? "You steered this session" : "You, from the family strip";
    if (envelope.sender === "perch")
        return "Status from your sub-sessions";
    const from = [envelope.provider, envelope.label && `“${envelope.label}”`].filter(Boolean).join(" ");
    return `${envelope.kind === "steer" ? "Steer" : "Message"} from ${from || "another session"}`;
}
/** A message another session (or Perch) delivered to this one, drawn as a card titled with its sender and a link
 * back, never as the envelope's text. It is information from a peer, not the person's words. */
export function SenderCard({ envelope, blockId, turn, onOpen }) {
    const fromSession = envelope.sender === "session" ? envelope.session : undefined;
    return _jsxs("article", {
        className: cn("group relative flex min-w-0 flex-col gap-1 rounded-soft bg-surface-0 px-3 py-2 text-[0.88rem] outline-1 outline-solid outline-surface-2"),
        "data-native-role": "user",
        "data-native-turn": turn,
        "data-block-id": blockId,
        "data-testid": "native-cli-sender-card",
        "data-sender": envelope.sender,
        "data-kind": envelope.kind,
        "data-from-session": fromSession,
        children: [
            _jsxs("div", {
                className: "flex flex-wrap items-center gap-2 text-[0.8rem] text-subtext-0",
                children: [
                    _jsx("strong", {
                        className: "font-semibold text-fg",
                        "data-testid": "native-cli-sender-title",
                        children: senderTitle(envelope)
                    }),
                    _jsx("span", { children: envelope.at }),
                    fromSession && _jsx("button", {
                        type: "button",
                        "data-testid": "native-cli-sender-open",
                        onClick: () => onOpen(fromSession),
                        className: button({ size: "sm" }),
                        children: "Open"
                    })
                ]
            }),
            _jsx("div", {
                className: "whitespace-pre-wrap [overflow-wrap:anywhere]",
                "data-testid": "native-cli-sender-body",
                children: envelope.body
            }),
            envelope.fullTextPath && _jsxs("div", {
                className: "text-[0.78rem] text-subtext-0",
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
                className: "absolute top-1 right-1 opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
            })
        ]
    });
}
