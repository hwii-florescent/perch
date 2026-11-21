// HeldMessages.tsx of Perch's stock screen "stock:chat", exported by scripts/export-stock-ui.mjs. A copy is yours to edit.
import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useState } from "react";
import { buttonClass as button, cn } from "@perch/sdk";
import { CHAT_COLUMN } from "./look.js";
/** What each mode does, in the words the person chooses between. */
export const MODE_LABEL = {
    accept: "Accept messages from other sessions",
    hold: "Hold messages for my approval",
    refuse: "Refuse messages from other sessions",
};
/** Who a held message is from. */
export function senderLine(message) {
    return [message.fromProvider, message.fromLabel && `“${message.fromLabel}”`].filter(Boolean).join(" ") || "another session";
}
/** The messages other sessions sent that wait for this session's person: each with Deliver and Discard, and the
 * session's mode. Shown only while the session holds or refuses, or something is held; accepting with nothing held
 * is quiet (the mode is in the session's menu). The core decides and says why it refused; this starts nothing. */
export function HeldMessages({ state, canAct, onAct, onOpen }) {
    const [busy, setBusy] = useState(false);
    const [note, setNote] = useState("");
    if (state.mode === "accept" && !state.held.length)
        return null;
    const act = async (click) => {
        setBusy(true);
        setNote("");
        try {
            const result = await onAct(click);
            if (result.outcome === "refused")
                setNote(result.reason || "Perch refused");
            return result;
        }
        finally {
            setBusy(false);
        }
    };
    return _jsxs("section", {
        "aria-label": "Messages from other sessions",
        "data-testid": "native-cli-inbound",
        "data-mode": state.mode,
        className: cn(CHAT_COLUMN, "mx-4 mb-1 gap-2 rounded-soft bg-surface-0 px-3 py-2 text-[0.85rem] outline-1 outline-solid outline-accent"),
        children: [
            _jsxs("div", {
                className: "flex flex-wrap items-center gap-2",
                children: [
                    _jsx("strong", {
                        className: "font-semibold",
                        children: state.held.length ? `${state.held.length} message${state.held.length === 1 ? "" : "s"} from other sessions wait for you` : state.mode === "hold" ? "Holding messages from other sessions" : "Refusing messages from other sessions"
                    }),
                    _jsx("select", {
                        value: state.mode,
                        "aria-label": "What this session does with messages from other sessions",
                        "data-testid": "native-cli-inbound-mode",
                        disabled: !canAct || busy,
                        onChange: (event) => void act({ action: "set_mode", mode: event.target.value }),
                        className: "ml-auto rounded-ui bg-surface-1 px-2 py-1 text-inherit [border:0] [font:inherit]",
                        children: Object.keys(MODE_LABEL).map((mode) => _jsx("option", {
                            value: mode,
                            children: MODE_LABEL[mode]
                        }, mode))
                    })
                ]
            }),
            _jsx("ul", {
                className: "m-0 flex list-none flex-col gap-3 p-0",
                children: state.held.map((message) => _jsxs("li", {
                    className: "flex min-w-0 flex-col gap-1",
                    "data-testid": "native-cli-held",
                    "data-held": message.id,
                    children: [
                        _jsxs("div", {
                            className: "flex flex-wrap items-center gap-2 text-[0.8rem] text-subtext-0",
                            children: [
                                _jsx("span", {
                                    "data-testid": "native-cli-held-from",
                                    children: senderLine(message)
                                }),
                                _jsx("button", {
                                    type: "button",
                                    "data-testid": "native-cli-held-open",
                                    onClick: () => onOpen(message.fromSessionId),
                                    className: button({ size: "sm" }),
                                    children: "Open"
                                })
                            ]
                        }),
                        _jsxs("p", {
                            className: "m-0 whitespace-pre-wrap [overflow-wrap:anywhere]",
                            "data-testid": "native-cli-held-text",
                            children: [
                                message.text,
                                message.truncated ? " …" : ""
                            ]
                        }),
                        _jsxs("div", {
                            className: "flex flex-wrap items-center gap-1",
                            children: [
                                _jsx("button", {
                                    type: "button",
                                    disabled: !canAct || busy,
                                    "data-testid": "native-cli-held-deliver",
                                    onClick: () => void act({ action: "deliver", messageId: message.id }),
                                    className: button({ size: "sm", variant: "soft" }),
                                    children: "Deliver"
                                }),
                                _jsx("button", {
                                    type: "button",
                                    disabled: !canAct || busy,
                                    "data-testid": "native-cli-held-discard",
                                    onClick: () => void act({ action: "discard", messageId: message.id }),
                                    className: button({ size: "sm" }),
                                    children: "Discard"
                                })
                            ]
                        })
                    ]
                }, message.id))
            }),
            state.held.length > 1 && _jsxs("div", {
                className: "flex items-center gap-1",
                children: [
                    _jsxs("button", {
                        type: "button",
                        disabled: !canAct || busy,
                        "data-testid": "native-cli-held-deliver-all",
                        onClick: () => void act({ action: "deliver_all" }),
                        className: button({ size: "sm", variant: "soft" }),
                        children: [
                            "Deliver all (",
                            state.held.length,
                            ")"
                        ]
                    }),
                    _jsx("button", {
                        type: "button",
                        disabled: !canAct || busy,
                        "data-testid": "native-cli-held-discard-all",
                        onClick: () => void act({ action: "discard_all" }),
                        className: button({ size: "sm" }),
                        children: "Discard all"
                    })
                ]
            }),
            note && _jsx("p", {
                className: "m-0 text-[0.8rem] text-yellow",
                role: "status",
                "data-testid": "native-cli-inbound-note",
                children: note
            }),
            !canAct && _jsx("span", {
                className: "text-[12px] text-subtext-0",
                children: "Take control of this chat to answer."
            })
        ]
    });
}
