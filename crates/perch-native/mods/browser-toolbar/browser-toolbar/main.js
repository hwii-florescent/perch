// main.tsx of Perch's stock screen "stock:browser-toolbar", exported by scripts/export-stock-ui.mjs. A copy is yours to edit.
import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
//! Browser toolbar, the stock screen `stock:browser-toolbar`: the row over a browser page (a tab's, or the drawer's):
//! back, forward, reload, the address with its suggestions (typed text to go to or search for, engine suggestions
//! when the person turned them on, and remembered pages, each removable), Design mode (notes on the page's elements,
//! where Perch has it for the page) and Open externally.
//!
//! The page is Perch's (the engine: the desktop's native webview, or a sandboxed frame without the desktop app), and so
//! are where it goes, what the address holds while typed (it survives this screen being swapped), the suggestions and
//! the keys that walk them (`address.onKeyDown`: arrows, Enter, Escape). This screen draws them and asks; a copy may
//! handle keys itself before or instead of `address.onKeyDown`. Back and Forward need the desktop app (`native`).
//! Perch shows this screen, or the person's package chosen for it (`perch mod use stock:browser-toolbar <id>`), with
//! the same props.
//!
//! Under the row, when Perch gives them: why the page's last load failed, with Retry (`failure`); Find in page while
//! open (`find`: Enter for the next match, Shift-Enter for the one before, Escape closes); and the workspace's
//! downloads (`downloads`), each with Cancel or Show in Finder, its name cut only before its end (its extension always
//! shows) and a finished one the system will not check marked. `zoom` is the page's own zoom, shown when it is not
//! 100%, with its reset. `viewport` (where Perch has it) is a button that opens a row for the page's size (a preset, or
//! the size an agent set) and its appearance, and says how far the page is scaled down to fit. `profile` (where the
//! core keeps profiles) is a button, named for the page's profile when it is not Default, that opens a row to move the
//! page to another profile or clear the profile's data after a confirm; an agent's page shows its profile, fixed. Each is a row 32 pixels
//! high, as Perch lays the page under them.
//!
//! This file is the source of a package: `scripts/export-stock-ui.mjs` turns it into the plain JS the app runs and
//! `perch mod clone stock:browser-toolbar` copies. It may import only `react`, `react-dom`, `@perch/sdk` and files
//! beside it (docs/MOD-SDK.md).
import { useEffect, useRef, useState } from "react";
import { cn, ghostButton, PageIcon, segmentClass } from "@perch/sdk";
// No SDK call at a stock source's top level (docs/MOD-SDK.md, "Stock screen sources"): the class is joined when drawn.
const BTN_LOOK = "grid h-7 w-7 shrink-0 place-items-center focus-visible:outline focus-visible:outline-1 focus-visible:outline-offset-1 focus-visible:outline-fg max-[700px]:size-11";
const LINE = { fill: "none", stroke: "currentColor", strokeWidth: "1.3", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true };
/** A row under the toolbar's own: 32 pixels, as Perch lays the page under it. */
const ROW = "flex h-8 shrink-0 items-center gap-2 bg-surface-0 px-[10px] text-[11px] text-subtext-0";
const TEXT_BTN = "h-6 shrink-0 rounded-ui px-2 text-[11px] text-fg focus-visible:outline focus-visible:outline-1 focus-visible:outline-fg disabled:opacity-50";
/** The sizes the viewport row offers, as the core's `VIEWPORTS` (`perch browser viewport phone`). */
const VIEWPORTS = [["Phone", 390, 844], ["Tablet", 820, 1180], ["Laptop", 1280, 800]];
const APPEARANCES = [{ value: "system", label: "System" }, { value: "light", label: "Light" }, { value: "dark", label: "Dark" }];
const size = (bytes) => (bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`);
/** A download's name as shown: without characters that show nothing (format characters, the other default-ignorable
 * ones such as U+034F, and combining marks on no letter), spaces run together, and split so only its start is ever
 * cut: the extension after its last dot, with the dot, always shows (a longer one than 16 characters, its last 16). */
function nameParts(name) {
    const shown = name
        .replace(/[\p{Cf}\p{Default_Ignorable_Code_Point}]/gu, "")
        .replace(/(?<![\p{L}\p{N}\p{M}])\p{Mn}+/gu, "")
        .replace(/\s+/g, " ");
    const chars = Array.from(shown);
    const dot = chars.lastIndexOf(".");
    const extension = dot > 0 ? chars.length - dot - 1 : -1;
    const tail = extension < 0 ? 0 : extension <= 16 ? extension + 1 : 16;
    return [chars.slice(0, chars.length - tail).join(""), chars.slice(chars.length - tail).join("")];
}
/** How far a download is, or how it ended. */
function downloadState(download) {
    if (download.state === "done")
        return size(download.received);
    if (download.state === "failed")
        return download.reason || "Failed";
    if (download.state === "cancelled")
        return "Cancelled";
    return download.total > 0 ? `${Math.floor((download.received / download.total) * 100)}%` : size(download.received);
}
/** The viewport row: the page's size (a preset, or one an agent set), its appearance, how far it is scaled down. Segments,
 * not lists: the native window draws this screen under the page, where a list could not open. */
function ViewportRow({ viewport, textButton }) {
    const sized = viewport.width && viewport.height ? `${viewport.width}x${viewport.height}` : "fit";
    const sizes = [
        { value: "fit", label: "Fill", title: "The page fills its pane" },
        ...VIEWPORTS.map(([label, w, h]) => ({ value: `${w}x${h}`, label, title: `${label}, ${w}×${h}` })),
    ];
    if (!sizes.some((size) => size.value === sized))
        sizes.push({ value: sized, label: sized.replace("x", "×"), title: "The size an agent set" });
    const set = (next) => viewport.onSet({ width: viewport.width, height: viewport.height, appearance: viewport.appearance, ...next });
    const SEGMENT = "h-6 shrink-0 px-2 text-[11px]";
    return (_jsxs("div", {
        className: ROW,
        "data-testid": "browser-viewport-row",
        children: [
            _jsx("div", {
                className: "flex shrink-0 items-center gap-0.5",
                role: "group",
                "aria-label": "Page size",
                children: sizes.map((size) => (_jsx("button", {
                    type: "button",
                    className: cn(segmentClass({ active: size.value === sized }), SEGMENT),
                    "data-testid": `browser-viewport-size-${size.value}`,
                    title: size.title,
                    "aria-pressed": size.value === sized,
                    onClick: () => {
                        const [width, height] = size.value === "fit" ? [null, null] : size.value.split("x").map(Number);
                        set({ width, height });
                    },
                    children: size.label
                }, size.value)))
            }),
            _jsx("div", {
                className: "flex shrink-0 items-center gap-0.5",
                role: "group",
                "aria-label": "Appearance",
                children: APPEARANCES.map((look) => (_jsx("button", {
                    type: "button",
                    className: cn(segmentClass({ active: look.value === viewport.appearance }), SEGMENT),
                    "data-testid": `browser-viewport-appearance-${look.value}`,
                    "aria-pressed": look.value === viewport.appearance,
                    onClick: () => set({ appearance: look.value }),
                    children: look.label
                }, look.value)))
            }),
            viewport.scale < 1 && _jsxs("span", {
                className: "min-w-0 truncate",
                "data-testid": "browser-viewport-scale",
                children: [
                    "Scaled to ",
                    Math.round(viewport.scale * 100),
                    "% to fit"
                ]
            }),
            _jsx("span", { className: "flex-1" }),
            _jsx("button", {
                type: "button",
                className: textButton,
                "data-testid": "browser-viewport-done",
                title: "The page fills its pane again, in the system's appearance",
                onClick: viewport.onToggle,
                children: "Done"
            })
        ]
    }));
}
/** The profile row: the profiles the page may be on, and its profile's Clear data, which asks first in the same row. */
function ProfileRow({ profile, textButton }) {
    const [confirming, setConfirming] = useState(false);
    const name = profile.options.find((option) => option.id === profile.current)?.name ?? "Default";
    const SEGMENT = "h-6 shrink-0 px-2 text-[11px]";
    if (confirming) {
        return (_jsxs("div", {
            className: ROW,
            role: "alertdialog",
            "aria-label": `Clear ${name}'s data`,
            "data-testid": "browser-profile-row",
            children: [
                _jsxs("span", {
                    className: "min-w-0 truncate text-fg",
                    children: [
                        "Clear ",
                        name,
                        "'s cookies and site data? You are signed out of its sites."
                    ]
                }),
                _jsx("span", { className: "flex-1" }),
                _jsx("button", {
                    type: "button",
                    className: textButton,
                    "data-testid": "browser-profile-clear-cancel",
                    onClick: () => setConfirming(false),
                    children: "Cancel"
                }),
                _jsx("button", {
                    type: "button",
                    className: cn(textButton, "text-red"),
                    "data-testid": "browser-profile-clear-confirm",
                    onClick: () => { setConfirming(false); profile.onClear(); },
                    children: "Clear data"
                })
            ]
        }));
    }
    return (_jsxs("div", {
        className: ROW,
        "data-testid": "browser-profile-row",
        children: [
            _jsx("div", {
                className: "flex shrink-0 items-center gap-0.5",
                role: "group",
                "aria-label": "Profile",
                children: profile.options.map((option) => (_jsx("button", {
                    type: "button",
                    className: cn(segmentClass({ active: option.id === profile.current }), SEGMENT),
                    "data-testid": `browser-profile-${option.id || "default"}`,
                    "aria-pressed": option.id === profile.current,
                    disabled: profile.locked,
                    onClick: () => profile.onPick(option.id),
                    children: option.name
                }, option.id)))
            }),
            profile.locked && _jsx("span", {
                className: "min-w-0 truncate",
                children: "An agent's page stays on Agent."
            }),
            !profile.locked && !profile.named && _jsx("span", {
                className: "min-w-0 truncate",
                children: "Profiles need macOS 14 or later."
            }),
            _jsx("span", { className: "flex-1" }),
            profile.canClear !== false && _jsx("button", {
                type: "button",
                className: textButton,
                "data-testid": "browser-profile-clear",
                title: `Clear ${name}'s cookies and site data`,
                onClick: () => setConfirming(true),
                children: "Clear data\u2026"
            }),
            _jsx("button", {
                type: "button",
                className: textButton,
                "data-testid": "browser-profile-done",
                onClick: profile.onToggle,
                children: "Done"
            })
        ]
    }));
}
export default function BrowserToolbar({ native, started, icon, address, onChoose, onRemove, onBack, onForward, onReload, onOpenExternal, design, failure, find, zoom, downloads, viewport, profile }) {
    const profileName = profile?.options.find((option) => option.id === profile.current)?.name;
    const { rows, picked } = address;
    const BTN = cn(ghostButton, BTN_LOOK);
    const TEXT = cn(ghostButton, TEXT_BTN);
    const shelf = downloads?.items ?? [];
    // The Find key again while Find is open: the field takes the keyboard back, its text selected (blurred first, so
    // the window hears the focus move even when the field kept it).
    const findField = useRef(null);
    const asked = find?.asked ?? 0;
    useEffect(() => {
        const field = findField.current;
        if (!field || !asked)
            return;
        field.blur?.();
        field.focus();
        field.select();
    }, [asked]);
    return (_jsxs(_Fragment, { children: [_jsxs("div", {
                className: "browser-toolbar flex h-[43px] shrink-0 items-center gap-1 bg-surface-0 px-[10px] text-subtext-0 max-[700px]:h-12",
                "data-testid": "browser-toolbar",
                children: [
                    _jsx("button", {
                        type: "button",
                        className: BTN,
                        title: native ? "Back" : "Back is available in the desktop app",
                        "aria-label": "Back",
                        disabled: !native || !started,
                        onClick: onBack,
                        children: _jsx("svg", {
                            width: "15",
                            height: "15",
                            viewBox: "0 0 20 20",
                            ...LINE,
                            children: _jsx("path", { d: "m12 5-5 5 5 5" })
                        })
                    }),
                    _jsx("button", {
                        type: "button",
                        className: BTN,
                        title: native ? "Forward" : "Forward is available in the desktop app",
                        "aria-label": "Forward",
                        disabled: !native || !started,
                        onClick: onForward,
                        children: _jsx("svg", {
                            width: "15",
                            height: "15",
                            viewBox: "0 0 20 20",
                            ...LINE,
                            children: _jsx("path", { d: "m8 5 5 5-5 5" })
                        })
                    }),
                    _jsx("button", {
                        type: "button",
                        className: BTN,
                        title: "Reload",
                        "aria-label": "Reload",
                        disabled: !started,
                        onClick: onReload,
                        children: _jsx("svg", {
                            width: "15",
                            height: "15",
                            viewBox: "0 0 20 20",
                            ...LINE,
                            children: _jsx("path", { d: "M16 7a6 6 0 1 0 0 6M16 3v4h-4" })
                        })
                    }),
                    _jsxs("div", {
                        className: "relative mx-[11px] flex h-7 min-w-0 flex-1 items-center gap-[7px] rounded-ui bg-[var(--bg)] px-[10px] focus-within:outline focus-within:outline-1 focus-within:outline-fg @max-[460px]:mx-1 max-[700px]:h-9",
                        children: [
                            _jsx(PageIcon, {
                                icon: icon,
                                fallback: _jsxs("svg", {
                                    width: "12",
                                    height: "12",
                                    className: "shrink-0",
                                    viewBox: "0 0 20 20",
                                    fill: "none",
                                    stroke: "currentColor",
                                    strokeWidth: "1.3",
                                    "aria-hidden": "true",
                                    children: [
                                        _jsx("circle", {
                                            cx: "10",
                                            cy: "10",
                                            r: "7"
                                        }),
                                        _jsx("ellipse", {
                                            cx: "10",
                                            cy: "10",
                                            rx: "3",
                                            ry: "7"
                                        }),
                                        _jsx("path", { d: "M3 10h14" })
                                    ]
                                })
                            }),
                            _jsx("input", {
                                ref: address.ref,
                                role: "combobox",
                                "aria-expanded": rows.length > 0,
                                "aria-controls": "browser-suggestions",
                                "aria-autocomplete": "list",
                                "aria-activedescendant": picked >= 0 ? `browser-suggestion-${picked}` : undefined,
                                className: "h-full min-w-0 flex-1 bg-transparent p-0 text-[11px] text-fg [border:0] [font-family:inherit] outline-none placeholder:text-subtext-0",
                                "aria-label": "Address",
                                "data-testid": "browser-address",
                                placeholder: "Search or enter an address",
                                value: address.value,
                                spellCheck: false,
                                autoCapitalize: "none",
                                autoCorrect: "off",
                                onChange: (event) => address.onChange(event.target.value),
                                onFocus: address.onFocus,
                                onMouseUp: address.onMouseUp,
                                onBlur: address.onBlur,
                                onKeyDown: address.onKeyDown
                            }),
                            rows.length > 0 && (_jsx("ul", {
                                id: "browser-suggestions",
                                role: "listbox",
                                "aria-label": "Suggestions",
                                "data-testid": "browser-suggestions",
                                className: "absolute top-full right-0 left-0 z-50 mt-1 list-none overflow-hidden rounded-ui bg-surface-0 p-1 text-[11px] text-fg shadow-lg",
                                children: rows.map((row, i) => (_jsxs("li", {
                                    id: `browser-suggestion-${i}`,
                                    role: "option",
                                    "aria-selected": i === picked,
                                    className: cn("group flex cursor-default items-center gap-2 rounded-ui px-2 py-1", i === picked ? "bg-surface-1" : "hover:bg-surface-1"),
                                    // mousedown, not click: the input must not blur (closing the list) before the choice lands.
                                    onMouseDown: (event) => { event.preventDefault(); onChoose(row); },
                                    children: [
                                        _jsx("span", {
                                            className: "min-w-0 flex-1 truncate",
                                            children: row.kind === "search" ? `Search for “${row.title}”` : row.kind === "suggest" ? row.title : row.kind === "go" ? `Go to ${row.title}` : row.title
                                        }),
                                        row.kind === "page" && _jsx("span", {
                                            className: "min-w-0 max-w-[55%] shrink truncate text-subtext-0",
                                            children: row.url.replace(/^https?:\/\/(www\.)?/, "")
                                        }),
                                        row.kind === "page" && (_jsx("span", {
                                            role: "button",
                                            "aria-label": `Remove ${row.title} from history`,
                                            title: "Remove from history",
                                            className: "shrink-0 px-1 text-subtext-0 opacity-0 group-hover:opacity-100 hover:text-fg",
                                            onMouseDown: (event) => { event.preventDefault(); event.stopPropagation(); onRemove(row); },
                                            children: "\u00D7"
                                        }))
                                    ]
                                }, `${row.kind}:${row.url}`)))
                            }))
                        ]
                    }),
                    zoom && zoom.level !== 1 && (_jsxs("button", {
                        type: "button",
                        className: cn(BTN, "w-auto px-1 text-[10px]"),
                        "data-testid": "browser-zoom",
                        title: "Reset this page's zoom",
                        "aria-label": `Page zoom ${Math.round(zoom.level * 100)}%, reset`,
                        onClick: zoom.onReset,
                        children: [
                            Math.round(zoom.level * 100),
                            "%"
                        ]
                    })),
                    profile && (_jsxs("button", {
                        type: "button",
                        className: cn(profile.current ? TEXT : BTN, "flex items-center gap-1", profile.open && "bg-surface-1 text-fg"),
                        "data-testid": "browser-profile",
                        title: `Profile: ${profileName ?? "Default"}`,
                        "aria-label": `Profile: ${profileName ?? "Default"}`,
                        "aria-pressed": profile.open,
                        onClick: profile.onToggle,
                        children: [
                            _jsxs("svg", {
                                width: "14",
                                height: "14",
                                viewBox: "0 0 20 20",
                                ...LINE,
                                children: [
                                    _jsx("circle", {
                                        cx: "10",
                                        cy: "7",
                                        r: "3"
                                    }),
                                    _jsx("path", { d: "M4.5 16.5c.8-3 3-4.5 5.5-4.5s4.7 1.5 5.5 4.5" })
                                ]
                            }),
                            profile.current && _jsx("span", {
                                className: "max-w-[96px] truncate",
                                children: profileName ?? "Default"
                            })
                        ]
                    })),
                    viewport && (_jsx("button", {
                        type: "button",
                        className: cn(BTN, viewport.open && "bg-surface-1 text-fg"),
                        "data-testid": "browser-viewport",
                        title: viewport.open ? "Fill the pane again" : "Viewport: this page at a size of its own, light or dark",
                        "aria-label": "Viewport",
                        "aria-pressed": viewport.open,
                        disabled: !started,
                        onClick: viewport.onToggle,
                        children: _jsxs("svg", {
                            width: "14",
                            height: "14",
                            viewBox: "0 0 20 20",
                            ...LINE,
                            children: [
                                _jsx("rect", {
                                    x: "6",
                                    y: "3",
                                    width: "8",
                                    height: "14",
                                    rx: "1.5"
                                }),
                                _jsx("path", { d: "M9 14.5h2" })
                            ]
                        })
                    })),
                    design && (_jsx("button", {
                        type: "button",
                        className: cn(BTN, design.on && "bg-surface-1 text-fg"),
                        "data-testid": "browser-design",
                        title: design.on ? "Leave Design mode" : "Design mode: notes on this page's elements",
                        "aria-label": "Design mode",
                        "aria-pressed": design.on,
                        disabled: !started,
                        onClick: design.onToggle,
                        children: _jsx("svg", {
                            width: "14",
                            height: "14",
                            viewBox: "0 0 20 20",
                            ...LINE,
                            children: _jsx("path", { d: "M4 16l1-4 8-8 3 3-8 8-4 1zM11 6l3 3" })
                        })
                    })),
                    _jsxs("button", {
                        type: "button",
                        className: cn(BTN, "w-auto gap-2 px-1 text-[10px] @min-[461px]:flex"),
                        "data-testid": "browser-open-external",
                        "aria-label": "Open externally",
                        disabled: !started,
                        onClick: onOpenExternal,
                        children: [
                            _jsx("span", {
                                className: "@max-[460px]:hidden",
                                children: "Open externally"
                            }),
                            _jsx("svg", {
                                width: "14",
                                height: "14",
                                viewBox: "0 0 20 20",
                                ...LINE,
                                children: _jsx("path", { d: "M11 3h6v6m0-6-8 8m-1-7H4v12h12v-4" })
                            })
                        ]
                    })
                ]
            }), failure && (_jsxs("div", {
                className: ROW,
                role: "alert",
                "data-testid": "browser-failure",
                children: [
                    _jsxs("span", {
                        className: "min-w-0 flex-1 truncate",
                        title: failure.url,
                        children: [
                            _jsx("span", {
                                className: "text-fg",
                                children: "This page didn't load."
                            }),
                            " ",
                            failure.reason
                        ]
                    }),
                    _jsx("button", {
                        type: "button",
                        className: TEXT,
                        "data-testid": "browser-retry",
                        onClick: failure.onRetry,
                        children: "Retry"
                    })
                ]
            })), find && (_jsxs("div", {
                className: ROW,
                role: "search",
                "data-testid": "browser-find",
                children: [
                    _jsx("input", {
                        ref: findField,
                        autoFocus: true,
                        className: "h-6 min-w-0 max-w-[260px] flex-1 rounded-ui bg-[var(--bg)] px-2 text-[11px] text-fg [border:0] [font-family:inherit] outline-none focus:outline focus:outline-1 focus:outline-fg",
                        "aria-label": "Find in page",
                        "data-testid": "browser-find-input",
                        placeholder: "Find in page",
                        value: find.query,
                        spellCheck: false,
                        onChange: (event) => find.onChange(event.target.value),
                        onKeyDown: (event) => {
                            if (event.nativeEvent?.isComposing)
                                return;
                            if (event.key === "Enter") {
                                event.preventDefault();
                                if (event.shiftKey)
                                    find.onPrevious();
                                else
                                    find.onNext();
                            }
                            else if (event.key === "Escape") {
                                event.preventDefault();
                                find.onClose();
                            }
                        }
                    }),
                    _jsx("span", {
                        className: "min-w-0 truncate",
                        "aria-live": "polite",
                        "data-testid": "browser-find-status",
                        children: find.query && find.found === false ? "No matches" : ""
                    }),
                    _jsx("span", { className: "flex-1" }),
                    _jsx("button", {
                        type: "button",
                        className: BTN,
                        title: "Previous match",
                        "aria-label": "Previous match",
                        disabled: !find.query,
                        onClick: find.onPrevious,
                        children: _jsx("svg", {
                            width: "14",
                            height: "14",
                            viewBox: "0 0 20 20",
                            ...LINE,
                            children: _jsx("path", { d: "m5 12 5-5 5 5" })
                        })
                    }),
                    _jsx("button", {
                        type: "button",
                        className: BTN,
                        title: "Next match",
                        "aria-label": "Next match",
                        disabled: !find.query,
                        onClick: find.onNext,
                        children: _jsx("svg", {
                            width: "14",
                            height: "14",
                            viewBox: "0 0 20 20",
                            ...LINE,
                            children: _jsx("path", { d: "m5 8 5 5 5-5" })
                        })
                    }),
                    _jsx("button", {
                        type: "button",
                        className: TEXT,
                        "data-testid": "browser-find-done",
                        onClick: find.onClose,
                        children: "Done"
                    })
                ]
            })), profile?.open && _jsx(ProfileRow, {
                profile: profile,
                textButton: TEXT
            }), viewport?.open && _jsx(ViewportRow, {
                viewport: viewport,
                textButton: TEXT
            }), downloads && shelf.length > 0 && (_jsxs("div", {
                className: ROW,
                role: "region",
                "aria-label": "Downloads",
                "data-testid": "browser-downloads",
                children: [
                    _jsx("ul", {
                        className: "flex min-w-0 flex-1 list-none items-center gap-2 overflow-x-auto p-0",
                        children: shelf.map((download) => (_jsxs("li", {
                            className: "flex shrink-0 items-center gap-1 rounded-ui bg-surface-1 py-0.5 pr-0.5 pl-2",
                            "data-testid": "browser-download",
                            children: [
                                (() => {
                                    const [start, end] = nameParts(download.name);
                                    return (_jsxs("span", {
                                        className: "flex min-w-0 whitespace-pre text-fg",
                                        title: start + end,
                                        children: [
                                            _jsx("span", {
                                                className: "min-w-0 max-w-[10rem] truncate",
                                                children: start
                                            }),
                                            _jsx("span", {
                                                className: "shrink-0",
                                                "data-testid": "browser-download-end",
                                                children: end
                                            })
                                        ]
                                    }));
                                })(),
                                _jsx("span", {
                                    className: "shrink-0",
                                    children: downloadState(download)
                                }),
                                download.state === "done" && !download.quarantined && (_jsx("span", {
                                    className: "shrink-0 text-red",
                                    title: "The system has no record that this file came from the web, so it will not check it before it opens",
                                    "data-testid": "browser-download-unchecked",
                                    children: "Not quarantined"
                                })),
                                download.state === "active" && (_jsx("button", {
                                    type: "button",
                                    className: cn(TEXT, "px-1"),
                                    "aria-label": `Cancel ${download.name}`,
                                    title: "Cancel",
                                    onClick: () => downloads.onCancel(download.id),
                                    children: "\u00D7"
                                })),
                                download.state === "done" && (_jsx("button", {
                                    type: "button",
                                    className: cn(TEXT, "px-1"),
                                    "aria-label": `Show ${download.name} in Finder`,
                                    title: "Show in Finder",
                                    onClick: () => downloads.onReveal(download.id),
                                    children: _jsxs("svg", {
                                        width: "12",
                                        height: "12",
                                        viewBox: "0 0 20 20",
                                        ...LINE,
                                        children: [
                                            _jsx("circle", {
                                                cx: "9",
                                                cy: "9",
                                                r: "5"
                                            }),
                                            _jsx("path", { d: "m13 13 4 4" })
                                        ]
                                    })
                                }))
                            ]
                        }, download.id)))
                    }),
                    shelf.some((download) => download.state !== "active") && (_jsx("button", {
                        type: "button",
                        className: TEXT,
                        "data-testid": "browser-downloads-clear",
                        onClick: downloads.onClear,
                        children: "Clear"
                    }))
                ]
            }))] }));
}
