// main.tsx of Perch's stock screen "stock:confirm", exported by scripts/export-stock-ui.mjs. A copy is yours to edit.
import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
//! Confirmation, the stock screen `stock:confirm`: the small dialog Perch asks before a destructive or disruptive
//! action (closing an agent, deleting a session, discarding changes). Every caller in Perch, and a package's
//! `ConfirmDialog` from `@perch/sdk`, opens this screen, or the person's package chosen for it
//! (`perch mod use stock:confirm <id>`), with the same props.
//!
//! The caller owns the decision: `onConfirm`/`onCancel` run its action, and `busy` says a confirmed action is in
//! flight, so neither button nor key may start or cancel it again. Enter confirms and Escape cancels (not while an
//! input method is composing, not on key repeat), and only in the confirmation opened last while several are up, so
//! one key answers one question; a click outside cancels; the confirm button takes focus.
//!
//! This file is the source of a package: `scripts/export-stock-ui.mjs` turns it into the plain JS the app runs and
//! `perch mod clone stock:confirm` copies. It may import only `react`, `react-dom`, `@perch/sdk` and files beside it
//! (docs/MOD-SDK.md).
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { buttonClass, Slot } from "@perch/sdk";
/** The confirmations up now, oldest first: only the last one answers a key. */
const open = [];
export default function Confirm({ message, confirmLabel = "Delete", cancelLabel = "Cancel", onConfirm, onCancel, children, busy = false, }) {
    const confirmRef = useRef(null);
    const self = useRef({});
    useEffect(() => {
        const me = self.current;
        open.push(me);
        return () => { open.splice(open.indexOf(me), 1); };
    }, []);
    // Once, on mount: ticking a box in the dialog's children changes `onConfirm`, which must not take the focus back.
    useEffect(() => { confirmRef.current?.focus(); }, []);
    useEffect(() => {
        function handleKeyDown(e) {
            if (e.isComposing || e.repeat || busy || open.at(-1) !== self.current)
                return;
            if (e.key === "Enter") {
                // Enter on another control (Cancel, a check box) is that control's own: only the accept button or nothing in
                // particular confirms.
                const at = document.activeElement;
                if (e.defaultPrevented || (at && at !== document.body && at !== confirmRef.current))
                    return;
                e.preventDefault();
                onConfirm();
            }
            else if (e.key === "Escape") {
                e.preventDefault();
                onCancel();
            }
        }
        document.addEventListener("keydown", handleKeyDown);
        return () => document.removeEventListener("keydown", handleKeyDown);
    }, [onConfirm, onCancel, busy]);
    return createPortal(_jsx("div", {
        className: "fixed inset-0 z-[10000] flex items-center justify-center bg-[rgba(0,0,0,0.55)]",
        onClick: () => { if (!busy)
            onCancel(); },
        children: _jsx(Slot, {
            name: "confirm",
            isolate: true,
            data: { message, confirmLabel, cancelLabel, busy },
            actions: { confirm: onConfirm, cancel: onCancel },
            className: "w-[min(360px,calc(100vw_-_2rem))]",
            children: _jsxs("div", {
                className: "w-[min(360px,calc(100vw_-_2rem))] rounded-ui bg-panel-bg p-4 shadow-[0_16px_48px_rgba(0,0,0,0.55)]",
                role: "dialog",
                "aria-modal": "true",
                "aria-label": "Confirm",
                "data-testid": "confirm-dialog",
                onClick: (e) => e.stopPropagation(),
                children: [
                    _jsx("p", {
                        className: "confirm-dialog__message mx-0 mt-0 mb-4 text-[0.88rem] leading-[1.4] whitespace-pre-wrap [overflow-wrap:anywhere] text-fg",
                        children: message
                    }),
                    children,
                    _jsxs("div", {
                        className: "flex justify-end gap-2",
                        children: [
                            _jsx("button", {
                                type: "button",
                                className: buttonClass(),
                                "data-testid": "confirm-cancel",
                                disabled: busy,
                                onClick: onCancel,
                                children: cancelLabel
                            }),
                            _jsx("button", {
                                type: "button",
                                className: buttonClass({ variant: "primary" }),
                                "data-testid": "confirm-accept",
                                disabled: busy,
                                ref: confirmRef,
                                onClick: onConfirm,
                                children: busy ? "Starting…" : confirmLabel
                            })
                        ]
                    })
                ]
            })
        })
    }), document.body);
}
