// main.tsx of Perch's stock screen "stock:context-bridge", exported by scripts/export-stock-ui.mjs. A copy is yours to edit.
import { jsx as _jsx, Fragment as _Fragment, jsxs as _jsxs } from "react/jsx-runtime";
//! Ask agent, the stock screen `stock:context-bridge`: Context Bridge's UI. The terminal selection's small menu ("Ask
//! agent about selection…") and the dialog that prepares context (a file, an editor selection, a terminal selection,
//! a review comment, Design mode's notes on a browser page with their pictures) and sends it to an agent of the workspace only when the person clicks Send
//! (docs/CONTEXT-BRIDGE.md). Perch opens them; or the person's package chosen for it
//! (`perch mod use stock:context-bridge <id>`) with the same props.
//!
//! The contract is Perch's and a copy cannot change it: `actions.preview` asks the core to prepare the packet (the
//! captured context never changes), `actions.send` is the one explicit send of this capture (Perch keeps one
//! operation id, never retries an uncertain delivery, refuses a second send, and the core also deduplicates and
//! rejects a changed digest), and `sendState` says how far it got, so a copy shown mid-send shows the same. The
//! wording, layout and focus handling are this screen's. The shell is `Dialog` and the agent choice `Select` from
//! `@perch/sdk`.
//!
//! This file is the source of a package: `scripts/export-stock-ui.mjs` turns it into the plain JS the app runs and
//! `perch mod clone stock:context-bridge` copies. It may import only `react`, `react-dom`, `@perch/sdk` and files
//! beside it (docs/MOD-SDK.md).
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Dialog, ghostButton as GHOST_BUTTON, menuItemClass as menuItem, menuPanel, Select, Slot } from "@perch/sdk";
const CONTROL = "min-h-11 w-full rounded-ui bg-surface-0 px-2 py-2 text-[0.8rem] text-fg [font-family:inherit] focus-visible:outline focus-visible:outline-1 focus-visible:outline-fg";
const BUTTON = `${GHOST_BUTTON} min-h-11 px-3 text-[0.8rem] disabled:cursor-not-allowed disabled:opacity-40`;
export default function ContextBridge({ menu, capture, connected, sendState, pictures, actions }) {
    return _jsxs(_Fragment, { children: [menu && _jsx(TerminalMenu, {
                menu: menu,
                actions: actions
            }, `${menu.x}:${menu.y}`), capture && _jsx(ContextDialog, {
                capture: capture,
                connected: connected,
                sendState: sendState,
                pictures: pictures,
                actions: actions
            }, capture.id)] });
}
function TerminalMenu({ menu, actions }) {
    const ref = useRef(null);
    useEffect(() => {
        const close = actions.closeMenu;
        const outside = (event) => { if (!ref.current?.contains(event.target))
            close(); };
        const key = (event) => { if (event.key === "Escape" || event.key === "Tab")
            close(); };
        document.addEventListener("mousedown", outside);
        document.addEventListener("keydown", key);
        window.addEventListener("blur", close);
        ref.current?.querySelector("button")?.focus();
        return () => { document.removeEventListener("mousedown", outside); document.removeEventListener("keydown", key); window.removeEventListener("blur", close); };
    }, [actions]);
    return createPortal(_jsx("div", {
        ref: ref,
        className: menuPanel,
        style: { position: "fixed", zIndex: 2200, left: Math.max(8, Math.min(menu.x, window.innerWidth - 260)), top: Math.max(8, Math.min(menu.y, window.innerHeight - 72)) },
        children: _jsx(Slot, {
            name: "terminal-menu",
            data: { x: menu.x, y: menu.y, workspaceId: menu.workspaceId, sessionId: menu.sessionId, selection: menu.selection },
            actions: { ask: actions.ask, close: actions.closeMenu },
            children: _jsx("button", {
                type: "button",
                className: menuItem(),
                onClick: actions.ask,
                children: "Ask agent about selection\u2026"
            })
        })
    }), document.body);
}
function ContextDialog({ capture, connected, sendState, pictures, actions }) {
    const { source } = capture;
    // A send already made for this capture (this or an earlier copy of the screen) is shown as it was made.
    const sent = sendState.sent;
    const [instruction, setInstruction] = useState(sent?.instruction ?? "");
    const [preview, setPreview] = useState(sent ? { ...sent.preview, instruction: sent.instruction } : null);
    const [targetId, setTargetId] = useState(sent?.targetSessionId ?? "");
    const [error, setError] = useState(sendState.error ?? null);
    const [notice, setNotice] = useState(null);
    const [refresh, setRefresh] = useState(0);
    const form = useRef(null);
    const { attempted, sending, delivered } = sendState;
    const target = preview?.agents.find((agent) => agent.sessionId === targetId);
    const current = preview && preview.instruction === instruction;
    const ready = current && connected;
    const close = actions.close;
    // This dialog protects a deliberate send, so keep keyboard focus here and
    // return to the source without teaching the global Dialog a new lifecycle.
    useEffect(() => {
        const previous = document.activeElement;
        const dialog = form.current?.closest('[role="dialog"]');
        form.current?.querySelector("textarea")?.focus();
        const trap = (event) => {
            if (event.key !== "Tab" || !dialog)
                return;
            const controls = [...dialog.querySelectorAll('button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), [tabindex="0"]')];
            const first = controls[0], last = controls.at(-1);
            if (event.shiftKey && document.activeElement === first) {
                event.preventDefault();
                last?.focus();
            }
            else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault();
                first?.focus();
            }
        };
        document.addEventListener("keydown", trap);
        return () => { document.removeEventListener("keydown", trap); if (previous?.isConnected)
            previous.focus(); };
    }, []);
    useEffect(() => {
        if (attempted || !connected)
            return;
        let active = true;
        setPreview(null);
        setError(null);
        setNotice(null);
        const timer = setTimeout(() => {
            void actions.preview(instruction).then((reply) => {
                if (active)
                    setPreview({ ...reply, instruction });
            }).catch((reason) => { if (active)
                setError(reason.message); });
        }, 200);
        return () => { active = false; clearTimeout(timer); };
    }, [actions, instruction, refresh, connected, attempted]);
    async function copy() {
        if (!current)
            return;
        try {
            await navigator.clipboard.writeText(preview.packet.markdown);
            setNotice("Context copied. Paste it when you are ready.");
        }
        catch {
            setError("Clipboard access was denied. Select and copy the prepared context below.");
        }
    }
    async function send() {
        if (attempted || !ready || !target?.canSend)
            return;
        setError(null);
        setNotice(null);
        // Perch sends once for this capture (one operation id, never retried); a second call is refused.
        try {
            await actions.send({ instruction, preview, targetSessionId: target.sessionId });
            setNotice("Context delivered. The agent has started a turn in its existing CLI.");
        }
        catch (reason) {
            setError(reason.message);
        }
    }
    const path = "path" in source ? source.path : null;
    const sensitive = path && /(^|\/)(\.env(?:\..*)?|id_(rsa|ed25519)|.*\.(pem|key))$/i.test(path);
    return _jsx(Dialog, {
        title: "Ask agent about this",
        onClose: close,
        testId: "context-bridge",
        children: _jsxs("div", {
            ref: form,
            className: "grid min-w-0 gap-3",
            children: [
                _jsxs("p", {
                    className: "m-0 break-words text-[0.78rem] text-subtext-0",
                    children: [
                        path ?? (source.kind === "browser" ? `Notes on a browser page (${source.noteIds.length})` : "Terminal selection"),
                        source.kind === "editor" ? ` · lines ${source.startLine}–${source.endLine}${source.dirty ? " · unsaved draft" : ""}` : "",
                        ". Captured context stays unchanged; no files are saved."
                    ]
                }),
                _jsxs("label", {
                    className: "grid gap-1 text-[0.78rem] text-fg",
                    children: [
                        "Question ",
                        _jsx("span", {
                            className: "text-subtext-0",
                            children: "Optional \u2014 defaults to explaining and suggesting next steps."
                        }),
                        _jsx("textarea", {
                            className: `${CONTROL} min-h-20 resize-y`,
                            "aria-label": "Question for agent",
                            value: instruction,
                            maxLength: 4096,
                            disabled: attempted,
                            onChange: (event) => setInstruction(event.target.value)
                        })
                    ]
                }),
                sensitive && _jsx("p", {
                    className: "m-0 text-[0.78rem] text-yellow",
                    role: "note",
                    children: "This file may contain secrets. Review every byte below before sharing."
                }),
                _jsxs("label", {
                    className: "grid gap-1 text-[0.78rem] text-fg",
                    children: [
                        "Prepared context",
                        _jsx("textarea", {
                            className: `${CONTROL} min-h-40 resize-y whitespace-pre [tab-size:2]`,
                            "aria-label": "Prepared context",
                            readOnly: true,
                            value: current ? preview.packet.markdown : "",
                            placeholder: error ? "Context unavailable" : "Preparing context…"
                        })
                    ]
                }),
                source.kind === "browser" && (pictures?.length ? _jsxs("div", {
                    className: "grid gap-1 text-[0.78rem] text-fg",
                    children: [
                        "Pictures the agent can open",
                        _jsx("div", {
                            className: "flex gap-2 overflow-x-auto",
                            "aria-label": "Pictures of the notes",
                            children: pictures.map((src, i) => _jsx("img", {
                                src: src,
                                alt: `Note picture ${i + 1}`,
                                className: "h-20 shrink-0 rounded-ui object-contain"
                            }, i))
                        })
                    ]
                }) : _jsx("p", {
                    className: "m-0 text-[0.75rem] text-subtext-0",
                    role: "status",
                    children: pictures ? "The notes have no pictures." : "Loading the notes' pictures. Send waits until you can see them."
                })),
                _jsxs("label", {
                    className: "grid gap-1 text-[0.78rem] text-fg",
                    children: [
                        "Agent in this workspace",
                        _jsx(Select, {
                            className: CONTROL,
                            ariaLabel: "Agent in this workspace",
                            value: targetId,
                            disabled: attempted || !ready,
                            onChange: setTargetId,
                            options: [
                                { value: "", label: "Choose an agent…" }, ...(preview?.agents.map((agent) => ({ value: agent.sessionId, label: `${agent.title} · ${agent.providerId}${agent.canSend ? "" : " · copy only"}` })) ?? [])
                            ]
                        })
                    ]
                }),
                _jsx("p", {
                    className: "m-0 text-[0.75rem] text-subtext-0",
                    children: target?.reason || (ready && !preview.agents.length ? "No agents in this nest. Close this dialog and start one from +, then try again. Nothing is started here." : "Send gives the context to an existing Claude, Codex, Pi or OMP CLI and starts its turn; a draft typed there is kept. Other agents support Copy context. Nothing is sent until you click Send.")
                }),
                !connected && _jsx("p", {
                    className: "m-0 text-[0.78rem] text-subtext-0",
                    role: "status",
                    children: "Disconnected. Prepared context can still be copied; reconnect before sending."
                }),
                notice && _jsx("p", {
                    className: "m-0 text-[0.78rem] text-fg",
                    role: "status",
                    children: notice
                }),
                error && _jsx("p", {
                    className: "m-0 break-words text-[0.78rem] text-red",
                    role: "alert",
                    children: error
                }),
                _jsxs("div", {
                    className: "flex flex-wrap justify-end gap-1",
                    children: [
                        _jsx("button", {
                            type: "button",
                            className: BUTTON,
                            disabled: sending,
                            onClick: close,
                            children: delivered ? "Done" : "Cancel"
                        }),
                        !attempted && _jsx("button", {
                            type: "button",
                            className: BUTTON,
                            onClick: () => setRefresh((value) => value + 1),
                            disabled: sending,
                            children: "Refresh preview"
                        }),
                        _jsx("button", {
                            type: "button",
                            className: BUTTON,
                            disabled: !current || sending,
                            onClick: () => void copy(),
                            children: "Copy context"
                        }),
                        delivered && target ? _jsx("button", {
                            type: "button",
                            className: BUTTON,
                            onClick: () => { if (actions.openAgent(target.sessionId))
                                close();
                            else
                                setError("This agent was closed. Your prepared context is still available to copy."); },
                            children: "Open agent"
                        })
                            : _jsx("button", {
                                type: "button",
                                className: `${BUTTON} bg-surface-1 text-fg`,
                                disabled: !ready || !target?.canSend || attempted || (source.kind === "browser" && !pictures),
                                onClick: () => void send(),
                                children: sending ? "Sending…" : "Send to agent"
                            })
                    ]
                })
            ]
        })
    });
}
