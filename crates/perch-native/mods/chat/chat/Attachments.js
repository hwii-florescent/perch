// Attachments.tsx of Perch's stock screen "stock:chat", exported by scripts/export-stock-ui.mjs. A copy is yours to edit.
import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { CloseIcon } from "@perch/sdk";
/** An object URL that lives exactly as long as the component using it (created and revoked in one effect, so a
 * remount or a double effect run never leaves a revoked URL behind). */
function useObjectUrl(file) {
    const [url, setUrl] = useState();
    useEffect(() => {
        const made = URL.createObjectURL(file);
        setUrl(made);
        return () => URL.revokeObjectURL(made);
    }, [file]);
    return url;
}
/** The picture full size over the page. Escape, a click anywhere or Close dismisses it. */
function Lightbox({ file, name, onClose }) {
    const url = useObjectUrl(file);
    useEffect(() => {
        const onKey = (event) => { if (event.key === "Escape") {
            event.stopPropagation();
            onClose();
        } };
        document.addEventListener("keydown", onKey, true);
        return () => document.removeEventListener("keydown", onKey, true);
    }, [onClose]);
    return createPortal(_jsxs("div", {
        className: "fixed inset-0 z-[2100] flex items-center justify-center bg-[rgba(0,0,0,0.7)] p-6",
        role: "dialog",
        "aria-modal": "true",
        "aria-label": `Preview of ${name}`,
        "data-testid": "native-cli-image-preview",
        onClick: onClose,
        children: [
            url && _jsx("img", {
                src: url,
                alt: name,
                className: "max-h-full max-w-full rounded-ui object-contain shadow-[0_8px_32px_rgba(0,0,0,0.5)]"
            }),
            _jsx("button", {
                type: "button",
                className: "absolute top-4 right-4 flex size-8 cursor-pointer items-center justify-center rounded-full bg-surface-1 text-fg [border:0] hover:bg-surface-0",
                "aria-label": "Close preview",
                onClick: onClose,
                children: _jsx(CloseIcon, { size: 14 })
            })
        ]
    }), document.body);
}
function ImageTile({ item, file, onRemove }) {
    const url = useObjectUrl(file);
    const [open, setOpen] = useState(false);
    return _jsxs("li", {
        className: "group relative size-14 shrink-0",
        children: [
            _jsx("button", {
                type: "button",
                className: "size-full cursor-pointer overflow-hidden rounded-ui bg-surface-1 p-0 [border:0]",
                title: `${item.name}, click to preview`,
                "aria-label": `Preview ${item.name}`,
                "data-testid": "native-cli-attachment-preview",
                onClick: () => setOpen(true),
                children: url && _jsx("img", {
                    src: url,
                    alt: "",
                    className: "size-full object-cover"
                })
            }),
            _jsx("button", {
                type: "button",
                className: "absolute -top-1.5 -right-1.5 flex size-5 cursor-pointer items-center justify-center rounded-full bg-surface-1 text-subtext-0 shadow-[0_1px_4px_rgba(0,0,0,0.4)] [border:0] hover:text-fg",
                "aria-label": `Remove ${item.name}`,
                "data-testid": "native-cli-attachment-remove",
                onClick: onRemove,
                children: _jsx(CloseIcon, { size: 10 })
            }),
            open && _jsx(Lightbox, {
                file: file,
                name: item.name,
                onClose: () => setOpen(false)
            })
        ]
    });
}
/** Staged files above the textarea; each is removable until it is sent. Pictures are thumbnails you can open, other files a chip. */
export function Attachments({ items, onRemove }) {
    if (!items.length)
        return null;
    return _jsx("ul", {
        className: "m-0 flex list-none flex-wrap items-center gap-2 px-3 pt-2.5",
        "aria-label": "Attachments",
        "data-testid": "native-cli-attachments",
        children: items.map((item) => item.file?.type.startsWith("image/")
            ? _jsx(ImageTile, {
                item: item,
                file: item.file,
                onRemove: () => onRemove(item.id)
            }, item.id)
            : _jsxs("li", {
                className: "flex max-w-[14rem] items-center gap-1.5 rounded-ui bg-surface-1 py-0.5 pr-1 pl-2 text-[0.78rem] text-subtext-0",
                children: [
                    _jsx("span", {
                        className: "min-w-0 truncate",
                        title: item.path,
                        children: item.name
                    }),
                    _jsx("button", {
                        type: "button",
                        className: "cursor-pointer bg-transparent px-1 text-subtext-0 [border:none] hover:text-fg",
                        "aria-label": `Remove ${item.name}`,
                        title: `Remove ${item.name}`,
                        "data-testid": "native-cli-attachment-remove",
                        onClick: () => onRemove(item.id),
                        children: "\u00D7"
                    })
                ]
            }, item.id))
    });
}
