// Attachments.tsx of Perch's stock screen "stock:chat", exported by scripts/export-stock-ui.mjs. A copy is yours to edit.
import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ChatVisual, CloseIcon, FileIcon, useAttachmentPreview } from "@perch/sdk";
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
/** The picture full size over the page (`url`, or `children` drawing it). Escape, a click anywhere or Close dismisses it. */
function Lightbox({ url, name, onClose, children }) {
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
            children ?? (url && _jsx("img", {
                src: url,
                alt: name,
                className: "max-h-full max-w-full rounded-ui object-contain shadow-[0_8px_32px_rgba(0,0,0,0.5)]"
            })),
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
                className: "block size-full cursor-pointer overflow-hidden rounded-ui bg-surface-1 p-0 [border:0]",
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
                url: url,
                name: item.name,
                onClose: () => setOpen(false)
            })
        ]
    });
}
/** A picture sent with a message, in the person's bubble: a thumbnail that opens in the same lightbox as the composer's. One the core no
 * longer has is its name, as a file is in the composer. */
function Picture({ picture }) {
    const url = useAttachmentPreview(picture.path);
    const [open, setOpen] = useState(false);
    if (url === null)
        return _jsx("li", {
            className: "flex max-w-[14rem] items-center rounded-ui bg-surface-1 px-2 py-0.5 text-[0.78rem] text-subtext-0",
            title: picture.path,
            "data-testid": "chat-message-picture-missing",
            children: _jsx("span", {
                className: "min-w-0 truncate",
                children: picture.name
            })
        });
    return _jsxs("li", {
        className: "size-20 shrink-0",
        children: [
            _jsx("button", {
                type: "button",
                className: "block size-full cursor-pointer overflow-hidden rounded-ui bg-surface-1 p-0 [border:0]",
                title: `${picture.name}, click to preview`,
                "aria-label": `Preview ${picture.name}`,
                "data-testid": "chat-message-picture",
                onClick: () => setOpen(true),
                children: url && _jsx("img", {
                    src: url,
                    alt: "",
                    className: "size-full object-cover"
                })
            }),
            open && url && _jsx(Lightbox, {
                url: url,
                name: picture.name,
                onClose: () => setOpen(false)
            })
        ]
    });
}
/** The pictures a person sent with a message, above its text. */
export function MessagePictures({ pictures }) {
    return _jsx("ul", {
        className: "m-0 mb-1.5 flex list-none flex-wrap items-center gap-2 p-0",
        "aria-label": "Pictures",
        "data-testid": "chat-message-pictures",
        children: pictures.map((picture) => _jsx(Picture, { picture: picture }, picture.path))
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
/** The kinds this chat draws; any other is a quiet row, so a later kind needs no new capability. */
const VISUAL_KINDS = new Set(["picture", "svg", "html"]);
/** The largest box a visual takes in the transcript, in CSS pixels. */
const VISUAL_BOX = { width: 480, height: 360 };
/** `visual`'s box in the transcript: its own size scaled down (never up) to fit `VISUAL_BOX`, or 4:3 without one. */
export function visualBox({ width, height }) {
    if (!width || !height)
        return { width: 320, height: 240 };
    const scale = Math.min(1, VISUAL_BOX.width / width, VISUAL_BOX.height / height);
    return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}
/** A page an agent showed (`perch show` of an HTML file), as Claude.ai shows an artifact: a card with its title, "Page"
 * and Open, which shows the page beside the chat (`openPage`). Nothing of the page runs or loads in the chat, so a long
 * chat of pages stays light. */
export function PageCard({ title, path, onOpen }) {
    return _jsxs("div", {
        className: "flex w-[360px] max-w-full items-center gap-3 rounded-ui bg-surface-1 py-2 pr-2 pl-3",
        "data-testid": "chat-visual",
        "data-kind": "html",
        children: [
            _jsx(FileIcon, { name: "page.html" }),
            _jsxs("div", {
                className: "flex min-w-0 flex-1 flex-col",
                children: [
                    _jsx("span", {
                        className: "truncate text-[13px] text-fg",
                        title: path ?? title,
                        children: title
                    }),
                    _jsx("span", {
                        className: "text-[12px] text-subtext-0",
                        children: "Page"
                    })
                ]
            }),
            onOpen && _jsx("button", {
                type: "button",
                className: "h-7 shrink-0 cursor-pointer rounded-ui bg-surface-0 px-3 text-[12px] text-fg [border:0] hover:bg-overlay-0",
                "aria-label": `Open ${title}`,
                "data-testid": "chat-visual-page-open",
                onClick: onOpen,
                children: "Open"
            })
        ]
    });
}
/** A picture an agent showed (`perch show`), after the step that showed it: bounded, its title beneath, and a press opens
 * it full size; `openSource` opens the Workspace file it was shown from, when it was one. A page is a card
 * ({@link PageCard}). A kind this chat does not know is a quiet row. */
export function VisualRow({ visual, openSource, openPage }) {
    const [open, setOpen] = useState(false);
    if (visual.kind === "html")
        return _jsx(PageCard, {
            title: visual.title,
            path: visual.path,
            onOpen: openPage && (() => openPage(visual))
        });
    if (!VISUAL_KINDS.has(visual.kind)) {
        return _jsx("div", {
            className: "flex min-h-6 items-center px-1 text-[12px] text-subtext-0",
            role: "note",
            title: visual.title,
            "data-testid": "chat-visual-unknown",
            children: "This app cannot show this visual."
        });
    }
    const box = visualBox(visual);
    return _jsxs("div", {
        className: "flex max-w-full flex-col items-start gap-1 py-1",
        "data-testid": "chat-visual",
        children: [
            _jsx("button", {
                type: "button",
                className: "flex max-w-full cursor-pointer overflow-hidden rounded-ui bg-surface-1 p-0 [border:0]",
                style: { width: box.width, height: box.height },
                title: `${visual.title}, click to enlarge`,
                "aria-label": `Enlarge ${visual.title}`,
                "data-testid": "chat-visual-open",
                onClick: () => setOpen(true),
                children: _jsx(ChatVisual, { visual: visual })
            }),
            _jsxs("div", {
                className: "flex max-w-full items-center gap-2 px-1 text-[12px] text-subtext-0",
                children: [
                    _jsx("span", {
                        className: "min-w-0 truncate",
                        title: visual.path ?? visual.title,
                        children: visual.title
                    }),
                    visual.path && openSource && _jsx("button", {
                        type: "button",
                        className: "shrink-0 cursor-pointer bg-transparent p-0 text-subtext-0 underline-offset-2 [border:0] hover:text-text hover:underline",
                        title: `Open ${visual.path}`,
                        "data-testid": "chat-visual-source",
                        onClick: () => openSource(visual.path),
                        children: "Open file"
                    })
                ]
            }),
            open && _jsx(Lightbox, {
                name: visual.title,
                onClose: () => setOpen(false),
                children: _jsx(ChatVisual, {
                    visual: visual,
                    full: true
                })
            })
        ]
    });
}
