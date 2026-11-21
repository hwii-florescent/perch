// icons.tsx of Perch's stock screen "stock:chat", exported by scripts/export-stock-ui.mjs. A copy is yours to edit.
import { jsx as _jsx } from "react/jsx-runtime";
//! The chat's own icons (part of `stock:chat`).
export function PlusIcon({ size = 14, className }) {
    return (_jsx("svg", {
        className: className,
        width: size,
        height: size,
        viewBox: "0 0 16 16",
        fill: "none",
        stroke: "currentColor",
        strokeWidth: "1.5",
        strokeLinecap: "round",
        "aria-hidden": "true",
        children: _jsx("path", { d: "M8 2.5v11M2.5 8h11" })
    }));
}
export function FolderIcon({ size = 14, className }) {
    return (_jsx("svg", {
        className: className,
        width: size,
        height: size,
        viewBox: "0 0 16 16",
        fill: "none",
        stroke: "currentColor",
        strokeWidth: "1.3",
        strokeLinejoin: "round",
        "aria-hidden": "true",
        children: _jsx("path", { d: "M2 4.5A1.5 1.5 0 0 1 3.5 3h2.6l1.4 1.5h5A1.5 1.5 0 0 1 14 6v5.5a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 11.5z" })
    }));
}
export function CheckIcon({ size = 14, className }) {
    return (_jsx("svg", {
        className: className,
        width: size,
        height: size,
        viewBox: "0 0 16 16",
        fill: "none",
        stroke: "currentColor",
        strokeWidth: "1.5",
        strokeLinecap: "round",
        strokeLinejoin: "round",
        "aria-hidden": "true",
        children: _jsx("path", { d: "M3 8.5l3.2 3.2L13 4.5" })
    }));
}
