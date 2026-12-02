// BotPosts.tsx of Perch's stock screen "stock:chat", exported by scripts/export-stock-ui.mjs. A copy is yours to edit.
import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useState } from "react";
import { buttonClass as button, cn, CopyButton } from "@perch/sdk";
import { ROW } from "./look.js";
import { sourceName } from "./SenderCard.js";
/** Where a post went, in words: "<source> · <name>". */
export function postPlace(post) {
    return [sourceName(post.source), post.senderName].filter(Boolean).join(" · ");
}
/** What became of a post, as its row says it. The core decided; this only words it. */
export function postLine(post) {
    let place = postPlace(post);
    const what = post.kind === "report" ? "Report" : "Reply";
    if (post.kind === "delivery") {
        if (post.state === "redelivered")
            return `Message from ${place} delivered again`;
        if (post.state === "dismissed")
            return `Message from ${place} not confirmed: dismissed`;
        return `Message from ${place} not confirmed: the bot may not have read it`;
    }
    if (post.kind === "refusal") {
        // The id is what the owner adds to the bot's list to let this person in.
        if (post.senderId)
            place = `${place} (id ${post.senderId})`;
        if (post.state === "posted")
            return `Refused ${place}: not on this bot's list; told to ask you`;
        if (post.state === "failed" || post.state === "unconfirmed")
            return `Refused ${place}: not on this bot's list; the note was not confirmed`;
        return `Refused ${place}: not on this bot's list`;
    }
    switch (post.state) {
        case "posted": return `${what} posted to ${place}`;
        case "queued":
        case "posting": return `${what} posting to ${place}…`;
        case "failed": return `${what} not posted to ${place}`;
        case "unconfirmed": return `${what} to ${place} not confirmed: it may have been posted`;
        case "discarded": return `${what} to ${place} discarded`;
        case "empty": return `No reply to ${place}: the turn ended without one`;
        case "held": return `${what} to ${place} waits for you`;
        case "dismissed": return `${what} to ${place} not sent: dismissed`;
        default: return `${what} to ${place}: ${post.state}`;
    }
}
/** Whether a post's row offers Retry: a failed or unconfirmed one, which Perch never sends again by itself. */
export function canRetry(post) {
    return post.kind !== "delivery" && (post.state === "failed" || post.state === "unconfirmed");
}
/** Whether a row is a message Perch cannot show reached the bot: the person delivers it again or dismisses it. */
export function isUnresolved(post) {
    return post.kind === "delivery" && post.state === "unresolved";
}
/** The posts that wait for the person, as the core counts them: not the note to a refused sender. */
export function waitingPosts(posts) {
    return posts.filter((post) => post.kind !== "refusal" && ["held", "failed", "unconfirmed", "unresolved"].includes(post.state));
}
/** One of a bot's posts as a quiet row in its chat: what became of it, and Retry or Dismiss when it failed or is
 * unconfirmed. A click opens the text that was (or was to be) posted. */
export function BotPostRow({ post, canAct, act }) {
    const [open, setOpen] = useState(false);
    const [busy, setBusy] = useState(false);
    const [note, setNote] = useState("");
    const alert = canRetry(post) || isUnresolved(post) || (post.kind === "refusal" && post.state !== "posted");
    const answer = async (action) => {
        setBusy(true);
        setNote("");
        try {
            const result = await act({ action, postId: post.id });
            if (result.outcome === "refused")
                setNote(result.reason || "Perch refused");
        }
        finally {
            setBusy(false);
        }
    };
    return _jsxs("article", {
        className: "flex min-w-0 flex-col",
        "data-testid": "native-cli-bot-post",
        "data-post": post.id,
        "data-state": post.state,
        "data-kind": post.kind,
        children: [
            _jsxs("div", {
                className: cn(ROW, "hover:bg-surface-0 hover:text-fg"),
                role: alert ? "alert" : undefined,
                children: [
                    _jsxs("button", {
                        type: "button",
                        "aria-expanded": open,
                        "data-testid": "native-cli-bot-post-toggle",
                        onClick: () => setOpen(!open),
                        disabled: !post.text,
                        className: "flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left text-inherit [background:none] [border:0] [font:inherit] p-0",
                        children: [
                            _jsx("span", {
                                "aria-hidden": true,
                                className: "w-3.5 shrink-0 text-center",
                                children: "\u21B1"
                            }),
                            _jsx("span", {
                                className: cn("min-w-0 truncate", alert && "text-yellow"),
                                "data-testid": "native-cli-bot-post-line",
                                children: postLine(post)
                            }),
                            post.reason && _jsx("span", {
                                className: "min-w-0 truncate text-subtext-0 opacity-75",
                                "data-testid": "native-cli-bot-post-reason",
                                children: post.reason
                            })
                        ]
                    }),
                    canRetry(post) && post.kind !== "refusal" && _jsx("button", {
                        type: "button",
                        disabled: !canAct || busy,
                        "data-testid": "native-cli-bot-post-dismiss",
                        onClick: () => void answer("dismiss_post"),
                        className: button({ size: "sm" }),
                        children: "Dismiss"
                    }),
                    canRetry(post) && _jsx("button", {
                        type: "button",
                        disabled: !canAct || busy,
                        "data-testid": "native-cli-bot-post-retry",
                        onClick: () => void answer("retry_post"),
                        className: button({ size: "sm" }),
                        children: "Retry"
                    }),
                    isUnresolved(post) && _jsxs(_Fragment, { children: [_jsx("button", {
                                type: "button",
                                disabled: !canAct || busy,
                                "data-testid": "native-cli-bot-post-dismiss",
                                onClick: () => void answer("dismiss_post"),
                                className: button({ size: "sm" }),
                                children: "Dismiss"
                            }), _jsx("button", {
                                type: "button",
                                disabled: !canAct || busy,
                                "data-testid": "native-cli-bot-post-deliver-again",
                                onClick: () => void answer("deliver_again"),
                                className: button({ size: "sm" }),
                                children: "Deliver again"
                            })] })
                ]
            }),
            note && _jsx("div", {
                className: "ml-[1.375rem] text-[12px] text-yellow",
                role: "status",
                children: note
            }),
            open && post.text && _jsxs("div", {
                className: "ml-[1.375rem] flex min-w-0 flex-col gap-1 py-1 text-[0.88rem]",
                children: [
                    _jsx("div", {
                        className: "whitespace-pre-wrap [overflow-wrap:anywhere]",
                        "data-testid": "native-cli-bot-post-text",
                        children: post.text
                    }),
                    post.file && _jsxs("div", {
                        className: "text-[12px] text-subtext-0",
                        children: [
                            "File: ",
                            _jsx("code", { children: post.file })
                        ]
                    }),
                    _jsx(CopyButton, {
                        text: post.text,
                        label: "Copy text",
                        className: "self-start"
                    })
                ]
            })
        ]
    });
}
/** A bot's posts placed in its transcript: each after the turn of the message it answers (the block whose banner
 * carries that message's id, through the turn's last block), and the rest (refusals, posts whose turn is not drawn) at
 * the end. Held posts are not rows: they are Pending decisions. */
export function placePosts(posts, blocks) {
    const turnOf = new Map();
    for (const block of blocks)
        if (block.sender?.messageId)
            turnOf.set(block.sender.messageId, block.turn);
    const lastOfTurn = new Map();
    for (const block of blocks)
        lastOfTurn.set(block.turn, block.id);
    const after = new Map();
    const end = [];
    for (const post of posts) {
        if (post.state === "held")
            continue;
        const turn = post.mailId ? turnOf.get(post.mailId) : undefined;
        const block = turn !== undefined ? lastOfTurn.get(turn) : undefined;
        if (block)
            after.set(block, [...(after.get(block) ?? []), post]);
        else
            end.push(post);
    }
    return { after, end };
}
