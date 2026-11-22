// AddMenu.tsx of Perch's stock screen "stock:chat", exported by scripts/export-stock-ui.mjs. A copy is yours to edit.
import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { anchoredPopoverStyle as computeAnchoredPopoverStyle, cn, menuItemClass as menuItem, menuPanel, useDismissOnOutsideClick } from "@perch/sdk";
import { PlusIcon } from "./icons.js";
/** The composer's `+`: one menu for everything that adds to a message (files now; Orca/ChatGPT/Claude all
 * group these here). Entries are the caller's, so an entry the provider cannot honour is simply not passed. */
export function AddMenu({ entries, disabled }) {
    const [open, setOpen] = useState(false);
    const [style, setStyle] = useState({});
    const trigger = useRef(null);
    const panel = useRef(null);
    useLayoutEffect(() => { if (open && trigger.current)
        setStyle(computeAnchoredPopoverStyle(trigger.current, { align: "left", minWidth: 240 })); }, [open]);
    useDismissOnOutsideClick(open, setOpen, trigger, panel);
    return _jsxs(_Fragment, { children: [_jsx("button", {
                ref: trigger,
                type: "button",
                "data-testid": "native-cli-add",
                "aria-label": "Add to message",
                title: "Add to message",
                "aria-haspopup": "menu",
                "aria-expanded": open,
                disabled: disabled,
                className: "flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full bg-transparent text-subtext-0 [border:0] hover:bg-surface-1 hover:text-fg disabled:cursor-not-allowed disabled:opacity-40",
                onMouseDown: (event) => event.preventDefault(),
                onClick: () => setOpen((value) => !value),
                children: _jsx(PlusIcon, { size: 16 })
            }), open && createPortal(_jsx("div", {
                ref: panel,
                role: "menu",
                "aria-label": "Add to message",
                style: style,
                className: cn("z-[9999]", menuPanel),
                children: entries.map((entry) => _jsxs("button", {
                    type: "button",
                    role: "menuitem",
                    "data-testid": `native-cli-add-${entry.id}`,
                    disabled: entry.disabled,
                    className: cn(menuItem(), "flex flex-col"),
                    onMouseDown: (event) => event.preventDefault(),
                    onClick: () => { setOpen(false); entry.run(); },
                    children: [
                        _jsx("span", { children: entry.label }),
                        entry.detail && _jsx("span", {
                            className: "text-[0.72rem] text-subtext-0",
                            children: entry.detail
                        })
                    ]
                }, entry.id))
            }), document.body)] });
}
