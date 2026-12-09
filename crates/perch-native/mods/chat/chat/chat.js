// chat.tsx of Perch's stock screen "stock:chat", exported by scripts/export-stock-ui.mjs. A copy is yours to edit.
import { jsx as _jsx, Fragment as _Fragment, jsxs as _jsxs } from "react/jsx-runtime";
//! The native chat's presentation (`stock:chat`): find, the message list (messages, run rows, sender rows, subagent
//! rosters, turn diffs, the changed files, receipt rows, the "now" line, request cards, the pending send), the chip row
//! (the agent's tasks; Pending decisions, which opens the decisions dialog with suggested tasks and held messages), the
//! control bar without the input lease and the composer (autocomplete, attachments, recall,
//! the add menu, folder, mode/model/effort pickers, context ring, send/stop). The chat itself is Perch's
//! (`useNativeChat`): the transcript, the CLI's input lease, the draft and its operation id, the send in flight,
//! answers, option changes and stop all have one owner there, so a reload or a clone of this screen never drops a
//! draft, sends twice or loses an approval. Agent text is drawn only through `Markdown` (Perch's fixed sanitizer).
//! What is this view's own (the caret, recall, find, the scroll position, the full-access confirmation) starts
//! over when it is remounted.
import { Fragment, memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { buttonClass, cn, ConfirmDialog, CopyButton, DecisionsDialog, Markdown, openFileTab, runCommand, SlashPopover, useNativeChat } from "@perch/sdk";
import { ROW, CHAT_COLUMN, CHAT_INPUT, CHAT_LIST, CHAT_LIST_CONTAINER, MESSAGE_COPY_ASSISTANT, MESSAGE_COPY_USER, MESSAGE_ERROR, NATIVE_TEXTAREA, SCROLL_PILL, SEND_BUTTON_GO, SEND_BUTTON_STOP, messageClass } from "./look.js";
import { sentPrompts, stepRecall } from "./recall.js";
import { sendState } from "./sendState.js";
import { AddMenu } from "./AddMenu.js";
import { Attachments, MessagePictures, VisualRow } from "./Attachments.js";
import { ChangedFiles } from "./ChangedFiles.js";
import { FIND_MARK, RunRow } from "./RunRow.js";
import { FindBar, MessageRail } from "./FindBar.js";
import { ChipRow } from "./ChipRow.js";
import { nowLine } from "./nowLine.js";
import { SenderCard, senderTitle } from "./SenderCard.js";
import { TurnDiffRollup } from "./TurnDiffRollup.js";
import { OlderHistoryRow } from "./OlderHistoryRow.js";
import { ModelPicker, OptionLabels } from "./OptionLabels.js";
import { SubagentRoster } from "./SubagentRoster.js";
import { blocksOf, slid, windowAround, windowOf } from "./transcript.js";
import { Receipts, RequestCard, WaitingNotice } from "./RequestCard.js";
import { BotPostRow, placePosts, waitingPosts } from "./BotPosts.js";
import { ContextRing } from "./ContextRing.js";
import { FolderIcon } from "./icons.js";
const HINT = "text-[12px] text-subtext-0";
/** The autocomplete row the composer names as its active descendant (`SlashPopover` gives each row this id). */
const menuOptionId = (index) => `native-menu-option-${index}`;
/** One message: the person's text as text, an agent's through Perch's `Markdown` (sanitized; links never navigate
 * the app; file links open the file). */
export const NativeMessage = memo(function NativeMessage({ message, streaming, turn, find, fileLinkScope }) {
    // A stopped turn: a quiet line between the turns, not a bubble (the core words it; `system` rows carry no prompt or answer).
    if (message.role === "system")
        return _jsx("div", {
            className: cn(HINT, "text-center py-1"),
            "data-native-role": "system",
            "data-testid": "native-cli-status-row",
            "data-native-turn": turn,
            "data-block-id": message.id,
            children: message.text
        });
    return _jsxs("article", {
        className: messageClass(message.role === "user" ? "user" : "assistant", FIND_MARK[find ?? "none"]),
        "data-native-role": message.role,
        "data-native-turn": turn,
        "data-block-id": message.id,
        children: [
            message.role === "assistant" ? _jsx(Markdown, {
                text: message.text,
                streaming: streaming,
                fileLinks: fileLinkScope
            })
                : _jsxs(_Fragment, { children: [message.attachments?.length ? _jsx(MessagePictures, { pictures: message.attachments }) : null, (message.text || !message.attachments?.length) && _jsx("div", {
                            className: "message__text",
                            children: message.text
                        })] }),
            message.error && _jsx("div", {
                className: cn("message__error", MESSAGE_ERROR),
                role: "alert",
                children: message.error
            }),
            message.text && !streaming && _jsx(CopyButton, {
                text: message.text,
                className: message.role === "user" ? MESSAGE_COPY_USER : MESSAGE_COPY_ASSISTANT
            })
        ]
    });
}, (before, after) => before.streaming === after.streaming && before.turn === after.turn && before.find === after.find && before.fileLinkScope?.workspaceId === after.fileLinkScope?.workspaceId && before.fileLinkScope?.hostId === after.fileLinkScope?.hostId && (before.message === after.message || JSON.stringify(before.message) === JSON.stringify(after.message)));
const PROVIDER_NAME = { omp: "OMP", claude: "Claude Code", codex: "Codex", opencode: "OpenCode" };
/** Who asks, in a request card's heading. */
const ASKER = { omp: "OMP", claude: "Claude", codex: "Codex", opencode: "OpenCode", pi: "Pi" };
/** `providerId` is the agent being shown; `terminalProviderId` is what owns the PTY and leases when
 * that differs: an agent typed into a Terminal tab runs under the tab's own `terminal` runtime. */
export function NativeCliChat({ sessionId, providerId, terminalProviderId = providerId }) {
    const [caret, setCaret] = useState(0);
    const [find, setFind] = useState(null);
    const [findIndex, setFindIndex] = useState(0);
    const list = useRef(null);
    const chat = useNativeChat({ sessionId, providerId, terminalProviderId, caret, listRef: list, find });
    const { connected, controlling, exited, snapshot, error, outbox, receipts, menu } = chat;
    const { text, images } = chat.draft;
    const nextCaret = useRef(null);
    const recall = useRef(null);
    const picker = useRef(null);
    const field = useRef(null);
    const atBottom = useRef(true);
    const [showBottom, setShowBottom] = useState(false);
    const [confirmFull, setConfirmFull] = useState(false);
    const [decisions, setDecisions] = useState(false);
    useEffect(() => { if (atBottom.current && list.current)
        list.current.scrollTop = list.current.scrollHeight; }, [snapshot, outbox]);
    // A click that opens or folds something (a run, a roster) moves the end with no scroll event. Once it is drawn, the
    // place is read again: the reader is followed exactly when the end is where they are, so output after opening the
    // last run does not pull it away, and folding it at the end follows again. A click never scrolls.
    const drawsNewest = useRef(true);
    useEffect(() => {
        let pressed = -1;
        const press = (event) => { pressed = list.current?.contains(event.target) ? list.current.scrollHeight : -1; };
        const reread = () => {
            const height = pressed;
            pressed = -1;
            if (height < 0)
                return;
            requestAnimationFrame(() => {
                const el = list.current;
                if (!el || el.scrollHeight === height)
                    return;
                atBottom.current = drawsNewest.current && el.scrollHeight - el.scrollTop - el.clientHeight <= 1;
                setShowBottom(!atBottom.current);
            });
        };
        document.addEventListener("pointerdown", press, true);
        document.addEventListener("click", reread);
        return () => { document.removeEventListener("pointerdown", press, true); document.removeEventListener("click", reread); };
    }, []);
    useEffect(() => {
        const el = field.current;
        if (!el)
            return;
        el.style.height = "auto";
        el.style.height = `${el.scrollHeight}px`;
        if (nextCaret.current !== null) {
            el.setSelectionRange(nextCaret.current, nextCaret.current);
            nextCaret.current = null;
        }
    }, [text]);
    function pickMenu(index) {
        const picked = menu.pick(index);
        if (!picked)
            return;
        nextCaret.current = picked.caret;
        chat.edit(picked.text);
        setCaret(picked.caret);
    }
    // Delivery was unknown, so the text comes back as a new message for the person to judge against the transcript.
    function restoreUnconfirmed() {
        if (chat.restoreUnconfirmed())
            field.current?.focus();
    }
    const sendable = sendState({ draft: text, attachments: images.length, uploading: chat.uploading, connected, ready: !!snapshot && chat.inbound.state.stopped !== true, stopped: chat.inbound.state.stopped === true, checking: chat.inbound.checking === true, controlling, exited, working: !!snapshot?.running, sending: outbox?.phase === "sending", stopping: chat.stopping, whileWorking: chat.whileWorking });
    // The snapshot is what this view renders; the lifecycle's blocked state (from title evidence) can lag it.
    const waiting = snapshot?.blocked === true;
    const lastTurn = chat.lastTurn;
    const blocks = useMemo(() => blocksOf(snapshot), [snapshot]);
    const messages = useMemo(() => new Map((snapshot?.messages ?? []).map((message) => [message.id, message])), [snapshot?.messages]);
    // Each rollup is drawn after its turn's last block; a turn's cards are the run steps' own.
    const rollups = useMemo(() => {
        const steps = new Map(blocks.flatMap((block) => block.kind === "run" ? block.steps.map((step) => [step.id, step]) : []));
        const after = new Map();
        for (const diff of snapshot?.transcript?.turnDiffs ?? [])
            after.set(diff.after, [...(after.get(diff.after) ?? []), diff]);
        return { after, card: (step, fileIndex) => steps.get(step)?.tool?.edit?.[fileIndex] };
    }, [blocks, snapshot]);
    // A roster of subagents is drawn after the block holding its spawn call.
    const rosters = useMemo(() => {
        const after = new Map();
        for (const group of snapshot?.transcript?.subagents ?? [])
            after.set(group.after, [...(after.get(group.after) ?? []), group]);
        return after;
    }, [snapshot]);
    // A picture an agent showed is drawn after the block that was live when it showed it; none yet: at the end.
    const visuals = useMemo(() => {
        const after = new Map();
        for (const visual of snapshot?.transcript?.visuals ?? [])
            after.set(visual.after, [...(after.get(visual.after) ?? []), visual]);
        return after;
    }, [snapshot]);
    const workspaceId = chat.fileLinks?.workspaceId;
    const openSource = useMemo(() => (workspaceId ? (path) => openFileTab(workspaceId, path) : undefined), [workspaceId]);
    // A page opens beside this chat (`visual.open`); on a phone, over the screen.
    const pageWorkspace = chat.workspaceId;
    const openPage = useMemo(() => (pageWorkspace ? (visual) => void runCommand("visual.open", { workspaceId: pageWorkspace, id: visual.id, title: visual.title, sessionId }) : undefined), [pageWorkspace, sessionId]);
    const hits = chat.findHits;
    const current = hits.length ? hits[((findIndex % hits.length) + hits.length) % hits.length] : undefined;
    const mark = (id) => (id === current ? "current" : hits.includes(id) ? "hit" : undefined);
    const prompts = useMemo(() => blocks.flatMap((block) => {
        const message = block.kind === "message" ? messages.get(block.id) : undefined;
        return message?.role === "user" ? [{ id: message.id, text: block.kind === "message" && block.sender ? senderTitle(block.sender) : message.text }] : [];
    }), [blocks, messages]);
    // Only a window of the blocks is drawn (`transcript.ts`): the newest at first; "Show earlier" or scrolling near the top
    // draws a page more above and, past `WINDOW`, lets go of the far end. The reader's line stays where it was (the web
    // by the list's height, the native host by `data-keep-place`).
    const [win, setWin] = useState(null);
    const { from, to } = windowOf(blocks, win);
    const atEnd = to >= blocks.length;
    drawsNewest.current = atEnd;
    const keepPlace = useRef(null);
    const pendingJump = useRef(null);
    const moveWindow = (next) => {
        const el = list.current;
        keepPlace.current = el ? { height: el.scrollHeight, top: el.scrollTop } : null;
        setWin(next);
    };
    const showEarlier = () => { const next = slid(blocks, { from, to }, { nearTop: true, nearEnd: false, upper: true }); if (next !== undefined)
        moveWindow(next); };
    const jump = (id) => {
        atBottom.current = false;
        // A row outside the drawn window (an older prompt, a find hit) is drawn first, then scrolled to.
        const at = blocks.findIndex((block) => block.id === id);
        if (at >= 0 && (at < from || at >= to)) {
            pendingJump.current = id;
            setWin(windowAround(blocks, at));
            return;
        }
        list.current?.querySelector(`[data-block-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: "center" });
    };
    useLayoutEffect(() => {
        const before = keepPlace.current;
        const el = list.current;
        keepPlace.current = null;
        if (before && el)
            el.scrollTop = before.top + el.scrollHeight - before.height;
        const id = pendingJump.current;
        pendingJump.current = null;
        // "↓ Bottom" from a window that does not reach the newest messages: the newest are drawn now, scroll to them.
        if (atBottom.current && !before && !id && el)
            el.scrollTop = el.scrollHeight;
        if (id)
            list.current?.querySelector(`[data-block-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: "center" });
    }, [from, to]);
    useEffect(() => { if (current)
        jump(current); }, [current, findIndex]);
    const optionChange = chat.options ? { enabled: controlling && connected && !exited, busy: chat.options.changing, apply: (option, value) => { if (option === "mode" && value === "full-access")
            setConfirmFull(true);
        else
            void chat.options?.change(option, value); } } : undefined;
    const canCompose = connected && controlling && snapshot !== null;
    const addEntries = [
        { id: "attach", label: "Add files or photos", run: () => picker.current?.click() },
        // `/name` only means a command at the start of a message, so the shortcut needs an empty draft.
        ...(menu.slashCommands ? [{ id: "slash", label: "Slash commands", detail: text ? "Clear the message to start with /" : "Commands and skills", disabled: text !== "", run: () => { nextCaret.current = 1; chat.edit("/"); setCaret(1); field.current?.focus(); } }] : []),
    ];
    // How the CLI stands, for tests and clones to read off the root: what the toolbar status said before the now line.
    const state = !connected ? "reconnecting" : exited ? "exited" : chat.inbound.state.stopped ? "stopped" : !snapshot ? (chat.inbound.checking ? "checking" : "connecting") : waiting ? "waiting" : snapshot.running ? "working" : "ready";
    const now = nowLine({ connected, exited, ready: !!snapshot && chat.inbound.state.stopped !== true, stopped: chat.inbound.state.stopped === true, checking: chat.inbound.checking === true, waiting, asking: !!snapshot?.request, working: !!snapshot?.running, activity: snapshot?.transcript?.working });
    // Pending decisions: the tasks this lead suggested that wait, and the messages other sessions sent that it holds.
    const waitingTasks = chat.suggestions.cards.reduce((sum, card) => sum + card.items.filter((item) => item.state === "pending").length, 0);
    // A bot's lead: its posts that wait for the person are Pending decisions too. All but the held replies are also rows in
    // the transcript. While the bot is stopped no view can hold its input, and they are answered without it.
    const posts = chat.inbound.state.posts ?? [];
    const decisionCount = waitingTasks + chat.inbound.state.held.length + waitingPosts(posts).length;
    const placed = placePosts(posts, blocks);
    const postRow = (post) => _jsx(BotPostRow, {
        post: post,
        canAct: (controlling && connected) || chat.inbound.state.stopped === true,
        act: chat.inbound.act
    }, `post:${post.id}`);
    return _jsxs("div", {
        className: "native-cli-chat outline-none flex min-h-0 min-w-0 flex-1 flex-col [&_pre]:whitespace-pre-wrap [&_pre]:[overflow-wrap:anywhere]",
        "data-testid": "native-cli-chat",
        "data-state": state,
        "data-provider": providerId,
        "data-native-pid": snapshot?.pid,
        "data-native-session": snapshot?.providerSessionId,
        tabIndex: -1,
        onKeyDown: (event) => { if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === "f") {
            event.preventDefault();
            setFind((value) => value ?? "");
        } },
        // Files dropped anywhere on the chat, transcript or composer, are attached to the draft.
        onDragOver: (event) => { if (event.dataTransfer.types.includes("Files"))
            event.preventDefault(); },
        onDrop: (event) => { if (event.dataTransfer.files.length) {
            event.preventDefault();
            void chat.attach(Array.from(event.dataTransfer.files));
        } },
        children: [
            find !== null && _jsx(FindBar, {
                query: find,
                onQuery: (value) => { setFind(value); setFindIndex(0); },
                count: hits.length,
                index: hits.length ? ((findIndex % hits.length) + hits.length) % hits.length : 0,
                onStep: (delta) => setFindIndex((value) => value + delta),
                onClose: () => { setFind(null); field.current?.focus(); }
            }),
            _jsxs("div", {
                className: cn("chat__list-container", CHAT_LIST_CONTAINER),
                children: [
                    _jsx(MessageRail, {
                        prompts: prompts,
                        onJump: jump
                    }),
                    _jsx("div", {
                        className: cn("chat__list", CHAT_LIST),
                        ref: list,
                        "data-scroll-edges": "",
                        "data-keep-place": win?.first ?? "end",
                        // The native host calls this only when the reader came near an edge or the window moved, not for each wheel step.
                        onScroll: () => {
                            const el = list.current;
                            if (!el)
                                return;
                            const nearEnd = el.scrollHeight - el.scrollTop - el.clientHeight < 64;
                            atBottom.current = nearEnd && atEnd;
                            setShowBottom(!atBottom.current);
                            const next = slid(blocks, { from, to }, { nearTop: el.scrollTop < 200, nearEnd, upper: el.scrollTop < (el.scrollHeight - el.clientHeight) / 2 });
                            if (next !== undefined && !keepPlace.current)
                                moveWindow(next);
                        },
                        children: _jsxs("div", {
                            className: cn(CHAT_COLUMN, "gap-3"),
                            children: [
                                from > 0 ? _jsx("div", {
                                    className: "flex min-h-6 items-center justify-center text-[12px] text-subtext-0",
                                    children: _jsx("button", {
                                        type: "button",
                                        onClick: showEarlier,
                                        "data-testid": "native-cli-earlier",
                                        className: "cursor-pointer rounded-ui bg-transparent px-2 py-0.5 text-subtext-0 [border:0] hover:bg-surface-1 hover:text-fg",
                                        children: "Show earlier messages"
                                    })
                                })
                                    : snapshot?.canLoadOlder ? _jsx(OlderHistoryRow, { older: chat.older })
                                        : snapshot?.truncated && _jsx("p", {
                                            className: HINT,
                                            children: "Showing recent messages. The complete conversation remains in the CLI."
                                        }),
                                snapshot && !snapshot.messages.length && _jsxs("p", {
                                    className: HINT,
                                    children: [
                                        "Start a conversation with ",
                                        PROVIDER_NAME[providerId] ?? "Pi",
                                        "."
                                    ]
                                }),
                                blocks.slice(from, to).map((block) => {
                                    const row = block.kind === "run" ? _jsx(RunRow, {
                                        run: block,
                                        find: mark(block.id)
                                    }, block.id)
                                        : block.sender && messages.get(block.id) ? _jsx(SenderCard, {
                                            envelope: block.sender,
                                            blockId: block.id,
                                            turn: block.turn,
                                            onOpen: chat.openSession
                                        }, block.id)
                                            : messages.get(block.id) && _jsx(NativeMessage, {
                                                message: messages.get(block.id),
                                                streaming: !!block.live,
                                                turn: block.turn,
                                                find: mark(block.id),
                                                fileLinkScope: chat.fileLinks
                                            }, block.id);
                                    // Git's changed-files card speaks for the newest turn once it has settled; the rollup is for the others and for no Git.
                                    const diffs = rollups.after.get(block.id)?.filter((diff) => !(lastTurn && diff.turn === blocks[blocks.length - 1]?.turn));
                                    const groups = rosters.get(block.id);
                                    const posted = placed.after.get(block.id);
                                    const shown = visuals.get(block.id);
                                    return diffs?.length || groups?.length || posted?.length || shown?.length ? _jsxs(Fragment, { children: [row, shown?.map((visual) => _jsx(VisualRow, {
                                                visual: visual,
                                                openSource: openSource,
                                                openPage: openPage
                                            }, visual.id)), groups?.map((group) => _jsx(SubagentRoster, { group: group }, `${group.turn}:subagents`)), diffs?.map((diff) => _jsx(TurnDiffRollup, {
                                                diff: diff,
                                                cards: rollups.card
                                            }, `${diff.turn}:rollup`)), posted?.map(postRow)] }, block.id) : row;
                                }),
                                !atEnd && _jsx("div", {
                                    className: "flex min-h-6 items-center justify-center text-[12px] text-subtext-0",
                                    children: _jsx("button", {
                                        type: "button",
                                        onClick: () => moveWindow(slid(blocks, { from, to }, { nearTop: false, nearEnd: true, upper: false }) ?? null),
                                        "data-testid": "native-cli-later",
                                        className: "cursor-pointer rounded-ui bg-transparent px-2 py-0.5 text-subtext-0 [border:0] hover:bg-surface-1 hover:text-fg",
                                        children: "Show later messages"
                                    })
                                }),
                                atEnd && lastTurn && chat.workspaceId && _jsx(ChangedFiles, {
                                    turn: lastTurn,
                                    load: chat.loadTurnDiff
                                }),
                                atEnd && visuals.get("")?.map((visual) => _jsx(VisualRow, {
                                    visual: visual,
                                    openSource: openSource,
                                    openPage: openPage
                                }, visual.id)),
                                atEnd && placed.end.map(postRow),
                                _jsx(Receipts, { items: receipts }),
                                chat.ranCommand && !error && _jsxs("div", {
                                    className: ROW,
                                    role: "status",
                                    "data-testid": "native-cli-command-ran",
                                    children: [
                                        _jsxs("span", {
                                            className: "min-w-0 truncate",
                                            children: [
                                                "Ran ",
                                                _jsx("code", { children: chat.ranCommand }),
                                                " in the CLI. Its output is in Terminal."
                                            ]
                                        }),
                                        _jsx("button", {
                                            type: "button",
                                            className: cn(buttonClass({ size: "sm" }), "ml-auto"),
                                            onClick: chat.dismissRanCommand,
                                            children: "Dismiss"
                                        })
                                    ]
                                }),
                                now && now.tone !== "alert" && _jsxs("div", {
                                    className: cn("flex min-w-0 items-center gap-1.5 px-1.5 text-[12px]", now.tone === "needs" ? "text-yellow" : "text-subtext-0"),
                                    role: "status",
                                    "aria-live": "polite",
                                    "data-testid": "native-cli-now",
                                    "data-tone": now.tone,
                                    children: [
                                        _jsx("span", {
                                            "aria-hidden": true,
                                            className: cn("size-1.5 shrink-0 rounded-full", now.tone === "needs" ? "bg-yellow" : "bg-accent")
                                        }),
                                        _jsx("span", {
                                            className: "shrink-0",
                                            children: now.text
                                        }),
                                        now.detail && _jsxs(_Fragment, { children: [_jsx("span", {
                                                    "aria-hidden": true,
                                                    className: "opacity-60",
                                                    children: "\u00B7"
                                                }), _jsx("span", {
                                                    className: "min-w-0 truncate",
                                                    "data-testid": "native-cli-working",
                                                    children: now.detail
                                                })] })
                                    ]
                                }),
                                snapshot?.request ? _jsx(RequestCard, {
                                    request: snapshot.request,
                                    canAnswer: controlling && connected,
                                    answering: chat.answering,
                                    onAnswer: (key) => void chat.answer(key),
                                    keepFocus: text.length > 0,
                                    asker: ASKER[providerId] ?? "The CLI"
                                })
                                    : waiting && _jsx(WaitingNotice, {}),
                                outbox && !(outbox.phase === "sending" && outbox.text.trimStart().startsWith("/")) && _jsxs("article", {
                                    className: messageClass("user", outbox.phase === "unconfirmed" ? "opacity-70" : undefined),
                                    "data-native-outbox": outbox.phase,
                                    children: [
                                        _jsx("div", {
                                            className: "message__text",
                                            children: outbox.text
                                        }),
                                        outbox.phase === "sending" && _jsx("div", {
                                            className: HINT,
                                            role: "status",
                                            children: "Sending\u2026"
                                        }),
                                        outbox.phase === "unconfirmed" && _jsxs("div", {
                                            className: cn(HINT, "mt-1 flex flex-wrap items-center gap-2"),
                                            role: "alert",
                                            children: [
                                                "Not confirmed \u2014 check the transcript before sending again.",
                                                _jsx("button", {
                                                    type: "button",
                                                    onClick: restoreUnconfirmed,
                                                    children: "Edit and resend"
                                                }),
                                                _jsx("button", {
                                                    type: "button",
                                                    onClick: () => chat.dismissOutbox(outbox.operationId),
                                                    children: "Dismiss"
                                                })
                                            ]
                                        })
                                    ]
                                })
                            ]
                        })
                    }),
                    showBottom && _jsx("button", {
                        className: cn("scroll-bottom-pill", SCROLL_PILL),
                        type: "button",
                        onClick: () => { atBottom.current = true; setShowBottom(false); if (!atEnd)
                            setWin(null); if (list.current)
                            list.current.scrollTop = list.current.scrollHeight; },
                        children: "\u2193 Bottom"
                    })
                ]
            }),
            error && _jsxs("div", {
                className: "terminal__cli-error",
                role: "alert",
                children: [
                    error,
                    " ",
                    !snapshot && !exited && _jsx("button", {
                        type: "button",
                        onClick: chat.reconnect,
                        children: "Reconnect UI"
                    })
                ]
            }),
            _jsxs("div", {
                className: "shrink-0 px-4 pt-1 pb-3",
                children: [
                    now?.tone === "alert" && _jsxs("div", {
                        className: cn(CHAT_COLUMN, "mb-1.5 flex-row items-center gap-1.5 px-1.5 text-[12px] text-red"),
                        role: "alert",
                        "data-testid": "native-cli-now",
                        "data-tone": "alert",
                        children: [
                            _jsx("span", {
                                "aria-hidden": true,
                                className: "size-1.5 shrink-0 rounded-full bg-red"
                            }),
                            _jsx("span", { children: now.text })
                        ]
                    }),
                    _jsx(ChipRow, {
                        tasks: snapshot?.transcript?.tasks,
                        decisions: decisionCount,
                        onDecisions: () => setDecisions(true)
                    }),
                    _jsxs("form", {
                        className: cn("chat__input relative", CHAT_COLUMN, CHAT_INPUT),
                        onSubmit: (event) => { event.preventDefault(); if (sendable.action === "stop")
                            void chat.stop();
                        else
                            void chat.send(); },
                        children: [
                            menu.open && _jsx(SlashPopover, {
                                items: menu.items,
                                active: menu.active,
                                label: menu.label,
                                optionId: menuOptionId,
                                onPick: pickMenu,
                                onHover: menu.setActive
                            }),
                            _jsx(Attachments, {
                                items: images,
                                onRemove: (id) => chat.edit(text, images.filter((image) => image.id !== id))
                            }),
                            _jsx("textarea", {
                                ref: field,
                                className: NATIVE_TEXTAREA,
                                "aria-label": "Message CLI",
                                "data-testid": "native-cli-composer",
                                value: text,
                                disabled: !connected || !controlling || !snapshot,
                                placeholder: controlling ? "Message this CLI…" : "Take control to send a message",
                                rows: 1,
                                role: "combobox",
                                "aria-autocomplete": "list",
                                "aria-haspopup": "listbox",
                                "aria-expanded": menu.open,
                                "aria-activedescendant": menu.open ? menuOptionId(menu.active) : undefined,
                                onChange: (event) => { chat.edit(event.target.value); setCaret(event.target.selectionStart); },
                                onSelect: (event) => setCaret(event.currentTarget.selectionStart),
                                onPaste: (event) => { if (event.clipboardData.files.length) {
                                    event.preventDefault();
                                    void chat.attach(Array.from(event.clipboardData.files));
                                } },
                                onKeyDown: (event) => {
                                    if (event.nativeEvent.isComposing)
                                        return;
                                    if (menu.open) {
                                        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                                            event.preventDefault();
                                            menu.move(event.key === "ArrowDown" ? 1 : -1);
                                            return;
                                        }
                                        if (event.key === "Enter" || event.key === "Tab") {
                                            event.preventDefault();
                                            pickMenu(menu.active);
                                            return;
                                        }
                                        if (event.key === "Escape") {
                                            event.preventDefault();
                                            menu.dismiss();
                                            return;
                                        }
                                    }
                                    if ((event.key === "ArrowUp" || event.key === "ArrowDown") && !event.shiftKey && !event.altKey && !event.metaKey && !event.ctrlKey) {
                                        const back = event.key === "ArrowUp";
                                        const { selectionStart, selectionEnd } = event.currentTarget;
                                        // A recalled multi-line prompt keeps its arrows for the caret until the caret is on the edge.
                                        const onEdge = selectionStart === selectionEnd && (back ? selectionStart === 0 : selectionStart === text.length);
                                        const step = (!text || onEdge) && stepRecall({ direction: back ? "back" : "forward", prompts: sentPrompts(snapshot?.messages ?? []), position: recall.current, draft: text });
                                        if (step) {
                                            event.preventDefault();
                                            recall.current = step.position;
                                            nextCaret.current = step.draft.length;
                                            chat.edit(step.draft);
                                            setCaret(step.draft.length);
                                            return;
                                        }
                                    }
                                    if (event.key === "Enter" && !event.shiftKey) {
                                        event.preventDefault();
                                        if (!sendable.disabled && sendable.action !== "stop")
                                            void chat.send(event.altKey);
                                    }
                                    else if (event.key === "Escape" && snapshot?.running && controlling) {
                                        event.preventDefault();
                                        void chat.stop();
                                    }
                                }
                            }),
                            !controlling ? _jsxs("div", {
                                className: "flex min-h-10 items-center gap-2 px-4 pt-1 pb-2 text-[12px] text-subtext-0",
                                "data-testid": "native-cli-control-bar",
                                children: [
                                    _jsx("span", {
                                        className: "min-w-0 flex-1 truncate",
                                        children: chat.inputElsewhere ? "Viewing · another view is typing in this agent" : "Viewing"
                                    }),
                                    _jsx("button", {
                                        type: "button",
                                        className: buttonClass({ size: "sm", variant: "soft" }),
                                        disabled: !chat.canTakeControl,
                                        onClick: () => void chat.takeControl(),
                                        children: "Take control"
                                    })
                                ]
                            })
                                : _jsxs("div", {
                                    className: "flex items-center gap-2 px-2 pt-1 pb-2",
                                    children: [
                                        _jsx("input", {
                                            ref: picker,
                                            type: "file",
                                            multiple: true,
                                            hidden: true,
                                            "data-testid": "native-cli-file-input",
                                            onChange: (event) => { void chat.attach(Array.from(event.target.files ?? [])); event.target.value = ""; }
                                        }),
                                        _jsx(AddMenu, {
                                            entries: addEntries,
                                            disabled: !canCompose
                                        }),
                                        chat.folder && _jsxs("span", {
                                            className: "flex min-w-0 max-w-[9rem] items-center gap-1 px-1 text-[12px] text-subtext-0",
                                            title: chat.folder.path,
                                            "data-testid": "native-cli-folder",
                                            children: [
                                                _jsx(FolderIcon, {
                                                    size: 13,
                                                    className: "shrink-0"
                                                }),
                                                _jsx("span", {
                                                    className: "truncate",
                                                    children: chat.folder.name
                                                })
                                            ]
                                        }),
                                        _jsx(OptionLabels, {
                                            options: snapshot?.options,
                                            change: optionChange,
                                            only: "mode"
                                        }),
                                        _jsx("span", {
                                            className: cn(HINT, "min-w-0 flex-1 truncate"),
                                            children: chat.uploading ? "Uploading…" : ""
                                        }),
                                        snapshot?.model && (optionChange && snapshot.options?.pickers?.some((option) => option.id === "model")
                                            ? _jsx("span", {
                                                className: "native-cli-chat__model",
                                                "data-model": snapshot.model,
                                                children: _jsx(ModelPicker, {
                                                    options: snapshot.options,
                                                    change: optionChange
                                                })
                                            })
                                            : _jsx("span", {
                                                className: "native-cli-chat__model max-w-[14rem] truncate text-[12px] text-subtext-0",
                                                title: snapshot.model,
                                                "data-model": snapshot.model,
                                                children: snapshot.options?.model ?? snapshot.model
                                            })),
                                        _jsx(OptionLabels, {
                                            options: snapshot?.options,
                                            change: optionChange,
                                            only: "effort"
                                        }),
                                        snapshot?.context && _jsx(ContextRing, { context: snapshot.context }),
                                        _jsx("button", {
                                            type: "submit",
                                            className: sendable.action === "stop" || sendable.action === "stopping" ? SEND_BUTTON_STOP : SEND_BUTTON_GO,
                                            "aria-label": sendable.label,
                                            title: sendable.reason ?? sendable.label,
                                            disabled: sendable.disabled,
                                            onMouseDown: (event) => event.preventDefault(),
                                            children: sendable.action === "stop" || sendable.action === "stopping"
                                                ? _jsx("svg", {
                                                    width: "12",
                                                    height: "12",
                                                    viewBox: "0 0 12 12",
                                                    fill: "currentColor",
                                                    "aria-hidden": "true",
                                                    children: _jsx("rect", {
                                                        x: "2",
                                                        y: "2",
                                                        width: "8",
                                                        height: "8",
                                                        rx: "1.5"
                                                    })
                                                })
                                                : _jsx("svg", {
                                                    width: "14",
                                                    height: "14",
                                                    viewBox: "0 0 16 16",
                                                    fill: "none",
                                                    stroke: "currentColor",
                                                    strokeWidth: "1.8",
                                                    strokeLinecap: "round",
                                                    strokeLinejoin: "round",
                                                    "aria-hidden": "true",
                                                    children: _jsx("path", { d: "M8 13V3M3.5 7.5 8 3l4.5 4.5" })
                                                })
                                        })
                                    ]
                                })
                        ]
                    })
                ]
            }),
            decisions && _jsx(DecisionsDialog, {
                cards: chat.suggestions.cards,
                canAct: controlling && connected,
                onAct: chat.suggestions.act,
                onClose: () => { setDecisions(false); field.current?.focus(); },
                inbound: { state: chat.inbound.state, act: chat.inbound.act, onOpen: chat.openSession },
                onSendHere: chat.suggestions.sendHere
            }),
            confirmFull && _jsx(ConfirmDialog, {
                message: "Full access lets the agent edit any file and run commands, with network access, without asking you. It applies to this session only.",
                confirmLabel: "Allow full access",
                onCancel: () => setConfirmFull(false),
                onConfirm: () => { setConfirmFull(false); void chat.options?.change("mode", "full-access"); }
            })
        ]
    });
}
