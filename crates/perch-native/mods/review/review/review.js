// review.tsx of Perch's stock screen "stock:review", exported by scripts/export-stock-ui.mjs. A copy is yours to edit.
import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
//! The review's presentation: status list, diff, line selection and comments, the comment and commit composers,
//! discard/commit confirmations and the review packet. Everything it shows and does comes in as props from
//! `main.tsx` (Perch's `gitReviewStore` and Context Bridge through `@perch/sdk`); it owns no Git or review logic.
//! What must survive this code being reloaded or swapped (unsent comment and commit text, the line being
//! commented, the prepared packet and its send operation id, a send in flight) is kept by the host under the
//! workspace's key (`useResourceState`), so every copy of this screen for one workspace shares it. Only
//! transient UI (an open confirmation, a busy flag of a request this copy is awaiting) is the copy's own.
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { anchoredPopoverStyle, cn, DiffView, EllipsisIcon, FileIcon, GitMarker, MenuCheckItem, menuPanel, newId, runCommand, segmentClass, Select, useDismissOnOutsideClick, useResourceState, } from "@perch/sdk";
/** The narrow layout applies at or under this width of the review itself. */
const NARROW_WIDTH = 700;
/** The width of the changes rail beside the diff, at most 60% of the review and never under `RAIL_MIN`. */
const RAIL_WIDTH = 272;
const RAIL_MIN = 200;
/** The rail's header and the toolbar are this tall, so the toggle pinned at the review's top-left sits centred on both. */
const HEAD_ROW = "min-h-12";
/** Where the toolbar starts while the rail is shut: past the pinned toggle. */
const TOGGLE_INSET = 46;
/** Context lines that show a whole file: the core's cap. Fewer (3) hides unchanged lines. */
const ALL_LINES = 1000;
const HIDE_CONTEXT = 3;
/** The native diff lays a change out side by side from this width when its layout is `auto` (`SPLIT_WIDTH`). */
const SPLIT_WIDTH = 1000;
/** A two-part control of icon segments. */
const SEGMENTS = "flex shrink-0 items-center overflow-hidden rounded-ui bg-surface-0";
/** A hidden rail: laid out over the diff's area, but neither drawn nor reached by the pointer. */
const RAIL_HIDDEN = { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, visibility: "hidden" };
/** The Compare picker in the rail's header: a title with a chevron, no box. */
const TITLE_PICKER = "min-w-0 max-w-full bg-transparent p-0 text-[0.8rem] font-semibold text-fg";
const EYEBROW = "text-accent text-[0.63rem] font-bold tracking-[0.09em] uppercase";
const CONNECTION = "rounded-[999px] bg-surface-1 px-[0.42rem] py-[0.18rem] text-[0.7rem] whitespace-nowrap";
const CONNECTION_ERROR = "text-red";
const CONNECTION_IDLE = "text-subtext-0";
const BRANCH_DETAIL = "block overflow-hidden text-[0.7rem] text-ellipsis whitespace-nowrap text-subtext-0";
const PATH_BUTTON = "workspace-git__path-button flex min-w-0 flex-1 items-center justify-between gap-[0.4rem] rounded-ui px-3 py-[3px] text-left text-fg [background:none] hover:bg-surface-1";
const PATH_BUTTON_IDLE = "";
const PATH_BUTTON_ACTIVE = "bg-[color-mix(in_srgb,var(--accent)_12%,transparent)]";
const TB_FIELD = "flex min-w-0 max-w-full items-center gap-[0.35rem] text-[0.68rem] text-subtext-0";
const TB_INPUT = "min-w-0 max-w-full rounded-ui bg-surface-1 px-[0.4rem] py-[0.3rem] text-fg";
/** Line icons (24-unit grid, `|` between the strokes of one icon), drawn in `currentColor`. */
const ICONS = {
    refresh: "M21 12a9 9 0 1 1-3-6.7L21 8|M21 3v5h-5",
    files: "M3 6.75A2.25 2.25 0 0 1 5.25 4.5h3.9l2.1 2.25h7.5A2.25 2.25 0 0 1 21 9v8.25a2.25 2.25 0 0 1-2.25 2.25H5.25A2.25 2.25 0 0 1 3 17.25z",
    untracked: "M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z|M14 2v6h6|M12 18v-6|M9 15h6",
    wrap: "M3 6h18|M3 12h15a3 3 0 1 1 0 6h-4|M16 16l-2 2 2 2|M3 18h7",
    // An open box (the "space" symbol) with a text line above it, so it cannot read as an underscore.
    whitespace: "M4 5h16|M4 12v7h16v-7",
    stage: "M5 12h14|M12 5v14",
    unstage: "M5 12h14",
    discard: "M9 14L4 9l5-5|M4 9h10.5a5.5 5.5 0 0 1 0 11H11",
    commit: "M15 12a3 3 0 1 1-6 0a3 3 0 0 1 6 0|M3 12h6|M15 12h6",
    clear: "M18 6L6 18|M6 6l12 12",
    openTab: "M15 3h6v6|M10 14L21 3|M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6",
    search: "M11 18a7 7 0 1 0 0-14a7 7 0 0 0 0 14|M20 20l-4-4",
    previous: "M15 18l-6-6 6-6",
    next: "M9 18l6-6-6-6",
    unified: "M4 5h16|M4 10h16|M4 15h16|M4 20h16",
    split: "M3 4h18v16H3z|M12 4v16",
    // Chevrons pulled apart (every line) and pushed together (only the changes).
    allLines: "M7 9l5-5 5 5|M7 15l5 5 5-5",
    changedLines: "M7 4l5 5 5-5|M7 20l5-5 5 5",
    // A file with a plus and a minus: the review's empty states.
    review: "M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z|M14 2v6h6|M12 10v6|M9 13h6|M9 19h6",
};
function Glyph({ icon, size = 14, className }) {
    return (_jsx("svg", {
        className: className,
        width: size,
        height: size,
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: "currentColor",
        strokeWidth: "2",
        strokeLinecap: "round",
        strokeLinejoin: "round",
        "aria-hidden": "true",
        children: ICONS[icon].split("|").map((d) => _jsx("path", { d: d }, d))
    }));
}
const ICON_BTN = "inline-flex shrink-0 items-center justify-center rounded-ui p-[0.35rem] disabled:cursor-not-allowed! disabled:opacity-[0.45] [&:hover:not(:disabled)]:bg-surface-1";
const ICON_TONE = {
    default: "bg-transparent text-subtext-0 [&:hover:not(:disabled)]:text-fg",
    // A toggle that is on reads as on at a glance: filled and tinted, as an editor's option toggles are.
    on: "bg-[color-mix(in_srgb,var(--accent)_22%,transparent)] text-accent",
    primary: "bg-transparent text-accent",
    danger: "bg-transparent text-red",
};
/** A button that is only an icon: its name is the `label` (the accessible name and the tooltip). `pressed` makes it a
 * toggle that shows when it is on. */
function IconButton({ icon, label, pressed, tone = "default", disabled, onClick, testId }) {
    return (_jsx("button", {
        type: "button",
        className: cn(ICON_BTN, ICON_TONE[pressed ? "on" : tone]),
        "aria-label": label,
        title: label,
        "aria-pressed": pressed,
        "data-testid": testId,
        disabled: disabled,
        onClick: onClick,
        children: _jsx(Glyph, { icon: icon })
    }));
}
/** The toolbar's ← → (36 × 28, a 16 px arrow), faint and inert without files. */
function ArrowButton({ icon, label, disabled, onClick, testId }) {
    return (_jsx("button", {
        type: "button",
        className: "inline-flex h-7 w-9 shrink-0 items-center justify-center rounded-ui bg-transparent text-subtext-0 disabled:cursor-not-allowed! disabled:opacity-40 [&:hover:not(:disabled)]:bg-surface-1 [&:hover:not(:disabled)]:text-fg",
        "aria-label": label,
        title: label,
        disabled: disabled,
        onClick: onClick,
        "data-testid": testId,
        children: _jsx(Glyph, {
            icon: icon,
            size: 16
        })
    }));
}
/** The toolbar's … menu: how many files are viewed, and the diff's view toggles. */
function MoreMenu({ viewed, total, toggles }) {
    const [open, setOpen] = useState(false);
    const [style, setStyle] = useState();
    const anchor = useRef(null);
    const popover = useRef(null);
    useDismissOnOutsideClick(open, setOpen, anchor, popover);
    return (_jsxs(_Fragment, { children: [_jsx("button", {
                ref: anchor,
                type: "button",
                className: cn(ICON_BTN, ICON_TONE[open ? "on" : "default"]),
                "aria-label": "View options",
                title: "View options",
                "aria-haspopup": "menu",
                "aria-expanded": open,
                "data-testid": "git-more",
                onClick: () => { if (!open && anchor.current)
                    setStyle(anchoredPopoverStyle(anchor.current, { minWidth: 200, align: "right" })); setOpen(!open); },
                children: _jsx(EllipsisIcon, { size: 14 })
            }), open && createPortal(_jsxs("div", {
                ref: popover,
                role: "menu",
                "aria-label": "View options",
                "data-testid": "git-tools",
                className: cn(menuPanel, "fixed z-[3100] p-1 text-fg"),
                style: style,
                children: [
                    total > 0 && _jsxs("div", {
                        className: "px-2 pt-1 pb-1.5 text-[0.68rem] text-subtext-0",
                        "data-testid": "git-viewed-count",
                        children: [
                            viewed,
                            "/",
                            total,
                            " viewed"
                        ]
                    }),
                    toggles.map((toggle) => (_jsx(MenuCheckItem, {
                        checked: toggle.on,
                        onSelect: () => toggle.set(!toggle.on),
                        children: toggle.label
                    }, toggle.label)))
                ]
            }), document.body)] }));
}
/** A segmented control of icons: one segment is on. */
function Segmented({ value, options, onChange, label, testId }) {
    return (_jsx("div", {
        className: SEGMENTS,
        role: "group",
        "aria-label": label,
        "data-testid": testId,
        children: options.map((option) => (_jsx("button", {
            type: "button",
            className: cn(segmentClass({ active: option.value === value }), "h-7 w-8 justify-center"),
            "aria-label": option.label,
            title: option.label,
            "aria-pressed": option.value === value,
            onClick: () => onChange(option.value),
            children: _jsx(Glyph, { icon: option.icon })
        }, option.value)))
    }));
}
const TB_GROUP = "flex max-w-full min-w-0 flex-wrap items-center gap-[0.45rem]";
const DIFF_FILE = "flex min-w-0 flex-col items-start gap-[0.1rem] rounded-ui px-[0.45rem] py-[0.42rem] text-left text-fg [background:none] hover:bg-surface-1";
const COMMENT = "workspace-git__comment mt-[0.3rem] rounded-ui bg-surface-0 px-[0.55rem] py-[0.45rem] whitespace-normal [font-family:inherit]";
const COMMENT_TONE = { resolved: "opacity-[0.72]", unresolved: "", stale: "", orphaned: "" };
const PILL_TONE = { resolved: "text-green", unresolved: "text-accent", stale: "text-yellow", orphaned: "text-yellow" };
const COMMENT_FIELD = "block min-h-[3.2rem] w-full resize-y rounded-ui bg-surface-1 p-[0.4rem] text-fg";
// The legacy `.workspace-git button { font: inherit }` out-ranked `__button`'s font-size, so these keep the inherited size
// (and `comment-actions` buttons need `!` to beat that unlayered reset, as the old later same-specificity rule did).
const BTN = "rounded-ui px-2 py-[0.3rem] whitespace-nowrap disabled:cursor-not-allowed! disabled:opacity-[0.45] [&:hover:not(:disabled)]:bg-surface-1";
const BTN_DEFAULT = `${BTN} bg-surface-1 text-fg [&:hover:not(:disabled)]:text-accent`;
// Inside `comment-actions` every button is a transparent accent link; a `__button` there keeps its frame.
const CA_BTN_BASE = "rounded-ui bg-transparent px-2 py-[0.3rem] text-[0.66rem]! whitespace-nowrap text-accent disabled:cursor-not-allowed! disabled:opacity-[0.45] [&:hover:not(:disabled)]:bg-surface-1";
const CA_BTN = `${CA_BTN_BASE} [&:hover:not(:disabled)]:text-accent`;
const CA_BTN_DANGER = `${CA_BTN_BASE} [&:hover:not(:disabled)]:text-red`;
const CA_LINK = "[border:0] bg-transparent px-[0.3rem] py-[0.2rem] text-[0.66rem]! text-accent";
const CA_LINK_DANGER = `${CA_LINK} [&:hover:not(:disabled)]:text-red`;
const COMMENT_ACTIONS = "flex items-center justify-end gap-[0.3rem]";
const SUMMARY = "text-[0.7rem] text-subtext-0";
const EMPTY_BASE = "flex min-h-[10rem] flex-col items-center justify-center gap-[0.35rem] p-6 text-center";
const EMPTY = `${EMPTY_BASE} text-subtext-0 [&_strong]:text-fg`;
const BOXED_NOTE = "mx-[0.7rem] my-[0.55rem] rounded-ui bg-surface-0 px-2 py-[0.4rem] text-[0.7rem]";
const BANNER_INFO = `${BOXED_NOTE} text-accent`;
const BANNER_WARNING = `${BOXED_NOTE} text-yellow`;
const TURN_SUMMARY = "m-0 px-[0.7rem] py-[0.4rem] text-[0.72rem] text-[color:var(--git-muted)]";
const STATUS_NOTE = "px-[0.7rem] py-[0.55rem] text-[0.7rem] text-subtext-0";
/** The file `focus` names once `files` holds it, unless that request was already shown (`shownSeq`). */
export function focusedFile(focus, shownSeq, files) {
    if (!focus || focus.seq === shownSeq)
        return undefined;
    return files.some((file) => filePath(file) === focus.path) ? focus.path : undefined;
}
function targetKey(target) {
    return target.kind === "compare" ? `compare:${target.base}:${target.head ?? ""}` : target.kind;
}
function filePath(file) {
    return file.newPath ?? file.oldPath ?? "(unknown file)";
}
function filePathForSide(file, side) {
    if (side === "old")
        return file.oldPath ?? file.newPath ?? "(unknown file)";
    return file.newPath ?? file.oldPath ?? "(unknown file)";
}
/** What a file's diff says: a file marked viewed stays viewed only while this is unchanged (GitHub clears Viewed when
 * the file changes). The core's per-side source revisions (`path:old`, `path:new`) already fingerprint each side's
 * content, so a file with all of its sides revised costs O(1). Otherwise (an added or binary side, a source past the
 * core's size limit, an older core) it hashes the diff's text, O(lines): callers ask only for files marked viewed.
 * ponytail: a huge viewed file with no revisions still costs O(lines) per snapshot; a Rust-side fingerprint per
 * file in the diff snapshot would remove that. */
export function fileSignature(file, revisions) {
    const sides = [file.oldPath === undefined ? "" : `${file.oldPath}:old`, file.newPath === undefined ? "" : `${file.newPath}:new`].filter(Boolean);
    const known = sides.map((side) => revisions?.[side]);
    if (sides.length > 0 && known.every(Boolean))
        return `${file.status}:${known.join(":")}`;
    let hash = 0x811c9dc5;
    const add = (text) => {
        for (let i = 0; i < text.length; i += 1)
            hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
        hash = Math.imul(hash ^ 10, 0x01000193);
    };
    add(`${file.status}:${file.oldPath ?? ""}:${file.newPath ?? ""}`);
    for (const hunk of file.hunks) {
        add(hunk.header);
        for (const line of hunk.lines)
            add(`${line.kind[0]}${line.content}`);
    }
    return (hash >>> 0).toString(36);
}
function splitPath(path) {
    const cut = path.lastIndexOf("/") + 1;
    return [path.slice(0, cut), path.slice(cut)];
}
/** A name's runs of digits and non-digits: what `naturalCompare` compares. */
function naturalKey(name) {
    return name.match(/\d+|\D+/g) ?? [];
}
function compareKeys(x, y, a, b) {
    for (let i = 0; i < Math.min(x.length, y.length); i += 1) {
        const numbers = /^\d/.test(x[i]) && /^\d/.test(y[i]);
        const order = numbers ? Number(x[i]) - Number(y[i]) : x[i].localeCompare(y[i]);
        if (order)
            return order;
    }
    return x.length - y.length || a.localeCompare(b);
}
/** Names in reading order: a run of digits compares as a number, so `module_2` comes before `module_10`.
 * (`localeCompare`'s numeric option is not honoured by every script runtime the stock screens run on.) */
export function naturalCompare(a, b) {
    return compareKeys(naturalKey(a), naturalKey(b), a, b);
}
/** `items` in reading order of `name`, each name split once rather than on every comparison (a 300-file tree's sort
 * otherwise ran most of a render's budget). */
function naturalSort(items, name) {
    return items
        .map((item) => ({ item, name: name(item), key: naturalKey(name(item)) }))
        .sort((a, b) => compareKeys(a.key, b.key, a.name, b.name))
        .map(({ item }) => item);
}
/** The paths of `entries` in the rail's tree order (folders before files, each by name). */
function treeOrder(entries) {
    return treeRows(entries, new Set(), "").flatMap((row) => (row.kind === "file" ? [row.entry.path] : []));
}
/** The changed paths as a tree, folders before files, each sorted by name (naturally). A folder in `collapsed` hides
 * its contents, unless a filter is typed: then every folder holding a match stays open. */
export function treeRows(entries, collapsed, query) {
    const needle = query.trim().toLowerCase();
    const root = { dirs: new Map(), files: [] };
    for (const entry of entries) {
        if (needle && !entry.path.toLowerCase().includes(needle))
            continue;
        let node = root;
        for (const part of entry.path.split("/").slice(0, -1)) {
            let next = node.dirs.get(part);
            if (!next)
                node.dirs.set(part, (next = { dirs: new Map(), files: [] }));
            node = next;
        }
        node.files.push(entry);
    }
    const rows = [];
    const walk = (node, prefix, depth) => {
        for (const [name, child] of naturalSort([...node.dirs], ([dir]) => dir)) {
            const key = `${prefix}${name}/`;
            const open = needle !== "" || !collapsed.has(key);
            rows.push({ kind: "dir", key, depth, name, open });
            if (open)
                walk(child, key, depth + 1);
        }
        const named = node.files.map((entry) => ({ entry, name: entry.path.slice(entry.path.lastIndexOf("/") + 1) }));
        for (const { entry, name } of naturalSort(named, (file) => file.name))
            rows.push({ kind: "file", key: entry.path, depth, name, entry });
    };
    walk(root, "", 0);
    return rows;
}
/** A long changes tree draws the rows in view and a chunk of this many more on each side (`treeWindow`). */
const TREE_CHUNK = 8;
/** A tree of at most this many rows is drawn whole, measured or not. */
const WHOLE_TREE = 48;
/** The rows a tree of `count` rows draws when the view shows `shown` rows from row `top`: the chunks the view is in,
 * with one more chunk before and after it. A move inside a chunk keeps the same rows. (The Files tree's rule.) */
export function treeWindow(count, top, shown, chunk) {
    // A short list is drawn whole: a measure that came back empty (the native client reports no box until the first
    // layout) must not leave part of it undrawn until the next scroll, and a few dozen rows are well inside the render
    // budget.
    if (count <= WHOLE_TREE)
        return { start: 0, end: count };
    const first = Math.floor(Math.max(0, top) / chunk) - 1;
    const last = Math.floor((Math.max(0, top) + shown) / chunk) + 1;
    const start = Math.min(Math.max(0, first * chunk), Math.max(0, count - chunk));
    return { start: Math.max(0, start), end: Math.min(count, Math.max(start + chunk, (last + 1) * chunk)) };
}
/** Whether a session is an agent (a plain shell has the provider "terminal", or none). */
export function isAgentSession(session) {
    return !!session.agent && session.agent !== "terminal";
}
/** The header's tooltip: the workspace's name and the session review comments go to, never a raw id. */
export function headerTitle(workspaceName, session) {
    return [workspaceName || "Workspace", session && sessionLabel(session)].filter(Boolean).join(" · ");
}
const AGENT_NAME = { claude: "Claude", codex: "Codex", pi: "Pi", omp: "OMP", opencode: "OpenCode" };
/** A session's name in a picker: its agent first (Claude, Codex, …), then its title unless that is only the agent. */
export function sessionLabel(session) {
    const id = session.agent && session.agent !== "terminal" ? session.agent : "";
    const agent = AGENT_NAME[id] ?? (id ? id.charAt(0).toUpperCase() + id.slice(1) : "");
    const title = session.title.trim();
    if (!agent)
        return title;
    return !title || title.toLowerCase() === agent.toLowerCase() || title.toLowerCase() === id ? agent : `${agent} · ${title}`;
}
/** The file filter's "all" entry. The rail lists every changed path, but the working tree's diff leaves out a path
 * changed only in the index and the staged diff one changed only in the working tree, so their counts say how many of
 * the changed paths the comparison shows. */
export function allFilesLabel(shown, changed, kind) {
    const partial = (kind === "workingTree" || kind === "staged") && shown < changed;
    return `All files · ${shown}${partial ? ` of ${changed}` : ""}`;
}
/** The first changed file of the filtered tree, in the tree's order: what Enter in the filter reveals. */
export function firstMatch(rows) {
    const row = rows.find((candidate) => candidate.kind === "file");
    return row?.kind === "file" ? row.entry.path : undefined;
}
/** The lines added and removed over every file the comparison shows (the rail header's `+N −M`). */
export function diffTotals(counts) {
    let added = 0;
    let removed = 0;
    for (const count of counts.values()) {
        added += count.added;
        removed += count.removed;
    }
    return { added, removed };
}
/** Whether Git refused the workspace's folder as no repository (the core passes git's own words on).
 * ponytail: matches git's English message; a structured error code from the core would remove the text match. */
export function isNotRepository(error) {
    return !!error && /not a git repository/i.test(error);
}
/** The path `by` files after `active` in `order` (the rail's tree order), wrapping at both ends, and its 1-based
 * position; from no file (or one not in `order`) the first or the last. Nothing without files. */
export function stepFile(order, active, by) {
    if (order.length === 0)
        return undefined;
    const at = active === undefined ? -1 : order.indexOf(active);
    const next = at < 0 ? (by > 0 ? 0 : order.length - 1) : (at + by + order.length) % order.length;
    return { path: order[next], position: next + 1 };
}
/** The rail's width in a review this wide: 272 px, at most 60% of the review, never under 200 px. */
export function railWidthFor(width) {
    return Math.max(RAIL_MIN, Math.min(RAIL_WIDTH, width * 0.6));
}
/** The changed paths, drawn only around the view (a script render of every row of a long change list ran past the
 * native client's render budget): the chunks in view sit between two spacers that hold the rest's height. */
function ChangesTree({ rows, active, selected, scroller, onScroll, act, shown }) {
    const listRef = useRef(null);
    // Until measured, a short drawer's worth: each row drawn costs the native client's render budget about half a
    // millisecond, so the first draw must not guess tall.
    const [view, setView] = useState({ top: 0, shown: 24 });
    // A folder row and a file row differ in height, and a spacer stands for rows of both: each kind is measured, so the
    // rows above the view take their height and a fold keeps the rows in view where they were. A kind's height is the
    // mean of its drawn rows (a box laid on device pixels may be half a pixel off its own height, and a spacer multiplies
    // that by its rows), measured when the list scrolls or its rows change, while the rail is shown: rows kept while it
    // is hidden are not laid out, so the heights stay and the rail comes back where it was.
    const heights = useRef({ dir: 0, file: 0 });
    const measured = (selector) => {
        const drawn = [...(listRef.current?.querySelectorAll(selector) ?? [])].map((row) => row.getBoundingClientRect().height).filter((h) => h > 0);
        return drawn.length ? drawn.reduce((sum, h) => sum + h, 0) / drawn.length : 0;
    };
    /** Whether a kind's height changed. */
    const measure = () => {
        const known = heights.current;
        const was = { ...known };
        known.dir = measured("button[data-change-row]") || known.dir;
        known.file = measured("div[data-change-row]") || known.file;
        return known.dir !== was.dir || known.file !== was.file;
    };
    const known = heights.current;
    const rowHeight = { dir: known.dir || known.file || 24, file: known.file || known.dir || 24 };
    const spacer = (from, to) => {
        let sum = 0;
        for (let i = from; i < to; i++)
            sum += rows[i].kind === "dir" ? rowHeight.dir : rowHeight.file;
        return sum;
    };
    const { start, end } = treeWindow(rows.length, view.top, view.shown, TREE_CHUNK);
    /** Places the window over the view, measuring the drawn rows first when `remeasure`. */
    /** Whether the rail had a box to place the rows in. */
    const place = (remeasure) => {
        if (!shown)
            return false;
        const remeasured = remeasure && measure();
        const area = scroller.current?.getBoundingClientRect();
        const list = listRef.current?.getBoundingClientRect();
        // No box yet (the native client has not laid the rail out): keep the first draw.
        if (!area || !list || area.height <= 0)
            return false;
        const height = heights.current.file || rowHeight.file;
        const now = { top: Math.max(0, (area.top - list.top) / height), shown: Math.ceil(area.height / height) };
        const next = treeWindow(rows.length, now.top, now.shown, TREE_CHUNK);
        if (remeasured || next.start !== start || next.end !== end)
            setView(now);
        return true;
    };
    onScroll.current = () => { place(true); };
    // Measured once drawn and again when the rows change (a filter, a folded folder). Shown again, the rail is only placed:
    // its rows were not laid out while hidden, so the heights stand, and a mean taken over other drawn rows would move the
    // spacers by its rounding and the rows with them.
    const placedRows = useRef(null);
    useEffect(() => {
        if (!shown)
            return;
        // Rows that changed while hidden are measured once there is a box to measure them in.
        if (place(placedRows.current !== rows || !heights.current.file))
            placedRows.current = rows;
    }, [rows, shown]);
    const chunks = [];
    for (let first = start; first < end; first += TREE_CHUNK)
        chunks.push(first);
    return (_jsxs("div", {
        ref: listRef,
        className: "min-w-0 shrink-0",
        children: [
            _jsx("div", {
                "aria-hidden": true,
                style: { height: spacer(0, start) }
            }),
            chunks.map((first) => (_jsx("div", {
                className: "flex min-w-0 flex-col",
                children: rows.slice(first, Math.min(end, first + TREE_CHUNK)).map((row) => row.kind === "dir"
                    ? _jsx(DirRow, {
                        row: row,
                        act: act
                    }, `dir:${row.key}`)
                    : _jsx(FileRow, {
                        row: row,
                        active: active === row.entry.path,
                        checked: selected.has(row.entry.path),
                        selecting: selected.size > 0,
                        act: act
                    }, `file:${row.key}`))
            }, first))),
            _jsx("div", {
                "aria-hidden": true,
                style: { height: spacer(end, rows.length) }
            })
        ]
    }));
}
const DirRow = memo(function DirRow({ row, act }) {
    return (_jsxs("button", {
        type: "button",
        className: "flex min-w-0 items-center gap-[0.35rem] rounded-ui py-[3px] pr-3 text-left text-subtext-0 [background:none] hover:bg-surface-1",
        style: { paddingLeft: `${0.55 + row.depth * 0.8}rem` },
        role: "treeitem",
        "aria-expanded": row.open,
        "data-change-row": true,
        "data-testid": `git-dir-${row.key}`,
        onClick: () => act.current.toggleDir(row.key),
        children: [
            _jsx("span", {
                className: "w-[0.7rem] shrink-0 text-[0.6rem]",
                "aria-hidden": "true",
                children: row.open ? "▾" : "▸"
            }),
            _jsx("span", {
                className: "min-w-0 overflow-hidden text-ellipsis whitespace-nowrap",
                "data-overflow-title": row.name,
                children: row.name
            })
        ]
    }));
});
// A row's checkbox shows on hover or focus, and on every row once one is ticked; touch screens always show it.
const QUIET_CHECK = "opacity-0 group-hover/frow:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100";
const FileRow = memo(function FileRow({ row, active, checked, selecting, act }) {
    const path = row.entry.path;
    return (_jsxs("div", {
        className: "group/frow flex min-w-0 items-center gap-[0.3rem]",
        role: "treeitem",
        "data-change-row": true,
        children: [
            _jsx("input", {
                className: cn("shrink-0", !selecting && QUIET_CHECK),
                type: "checkbox",
                checked: checked,
                onChange: () => act.current.selectPath(path),
                "aria-label": `Select ${path}`
            }),
            _jsxs("button", {
                type: "button",
                className: `${PATH_BUTTON} ${active ? PATH_BUTTON_ACTIVE : PATH_BUTTON_IDLE}`,
                style: { paddingLeft: `${0.1 + row.depth * 0.8}rem` },
                "data-testid": `git-change-${path}`,
                onClick: () => act.current.revealFile(path),
                children: [
                    _jsx(FileIcon, { name: row.name }),
                    _jsx("span", {
                        className: "min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap",
                        "data-overflow-title": row.name,
                        children: row.name
                    }),
                    _jsx(GitMarker, { decoration: { entry: row.entry } })
                ]
            })
        ]
    }));
});
/** A path with its directory dimmed and its name plain; the directory gives way first when the row is narrow. */
function PathLabel({ path, className }) {
    const [dir, name] = splitPath(path);
    return (_jsxs("span", {
        className: cn("flex min-w-0 overflow-hidden whitespace-nowrap", className),
        children: [
            dir && _jsx("span", {
                className: "min-w-0 overflow-hidden text-ellipsis text-subtext-0",
                children: dir
            }),
            _jsx("span", {
                className: "min-w-0 shrink-[0.001] overflow-hidden text-ellipsis",
                children: name
            })
        ]
    }));
}
/** The branch's tooltip: its commit, how far it is from its upstream, and which upstream. */
function branchTitle(status) {
    return [
        status.head && shortHash(status.head),
        status.ahead ? `${status.ahead} ahead` : "",
        status.behind ? `${status.behind} behind` : "",
        status.upstream ? `tracks ${status.upstream}` : "no upstream",
    ].filter(Boolean).join(" · ");
}
function shortHash(value) {
    return value ? value.slice(0, 8) : "—";
}
function lineNumber(line, side) {
    if (side === "old")
        return line.oldLine;
    if (side === "new")
        return line.newLine;
    return line.newLine ?? line.oldLine;
}
function lineSide(line) {
    if (line.kind === "deletion")
        return "old";
    return "new";
}
function statusSymbol(line) {
    if (line === "addition")
        return "+";
    if (line === "deletion")
        return "−";
    return " ";
}
function newOperationId() {
    return newId();
}
function sourceRevisionFor(diff, path, side) {
    if (!diff)
        return undefined;
    const revisions = diff.sourceRevisions;
    if (revisions) {
        return revisions[`${path}:${side}`] ?? revisions[`${side}:${path}`] ?? revisions[path] ?? diff.sourceRevision;
    }
    return diff.sourceRevision;
}
function sameRange(left, right) {
    return left.start === right.start && left.end === right.end;
}
function anchorMatchesComment(comment) {
    return comment.anchor.path === comment.path
        && comment.anchor.side === comment.side
        && targetKey(comment.anchor.base) === targetKey(comment.base)
        && comment.anchor.baseRevision === comment.baseRevision
        && sameRange(comment.anchor.range, comment.range);
}
/** A comment is eligible for inline rendering only when every server-owned
 * anchor coordinate still describes the selected diff. Path and line alone
 * are insufficient because the same line can exist in working-tree, staged,
 * HEAD, and compare snapshots at once. */
function commentMatchesDiff(comment, diff) {
    if (!diff || comment.status === "stale" || comment.status === "orphaned" || comment.anchorConfidence === "none")
        return false;
    if (comment.side === "file")
        return false;
    if (targetKey(comment.base) !== targetKey(diff.target) || !anchorMatchesComment(comment))
        return false;
    const revision = sourceRevisionFor(diff, comment.path, comment.side);
    return Boolean(revision && comment.baseRevision === revision);
}
function diffContainsCommentLine(comment, diff) {
    if (!commentMatchesDiff(comment, diff) || !diff)
        return false;
    return diff.files.some((file) => {
        const path = filePathForSide(file, comment.side);
        if (path !== comment.path)
            return false;
        return file.hunks.some((hunk) => hunk.lines.some((line) => {
            if (lineSide(line) !== comment.side)
                return false;
            const number = lineNumber(line, comment.side);
            return number !== undefined && number >= comment.range.start && number <= comment.range.end;
        }));
    });
}
function targetLabel(target) {
    switch (target.kind) {
        case "workingTree": return "Working tree";
        case "staged": return "Staged";
        case "head": return "HEAD";
        case "compare": return `Compare ${target.base}${target.head ? `…${target.head}` : "…worktree"}`;
    }
}
function placementLabel(comment, diff) {
    if (comment.status === "stale" || comment.status === "orphaned")
        return `${comment.status} anchor`;
    if (!diff)
        return "Not shown in this diff";
    if (targetKey(comment.base) !== targetKey(diff.target))
        return `Different target · ${targetLabel(comment.base)}`;
    if (!anchorMatchesComment(comment))
        return "Anchor metadata needs review";
    // A file listed without its patch has no revision of its own until it is read.
    if (diff.files.some((file) => file.deferred && filePathForSide(file, comment.side) === comment.path))
        return "Shown when its file is read";
    const revision = sourceRevisionFor(diff, comment.path, comment.side);
    if (!revision)
        return "Source revision unavailable";
    if (comment.baseRevision !== revision)
        return "Source changed since comment";
    return "Outside visible lines";
}
function ReviewStatusPill({ comment }) {
    return (_jsxs("span", {
        className: `rounded-[999px] bg-surface-1 px-[0.3rem] py-[0.1rem] capitalize ${PILL_TONE[comment.status] ?? "text-subtext-0"}`,
        children: [
            comment.status,
            comment.anchorConfidence !== "exact" && ` · ${comment.anchorConfidence} anchor`
        ]
    }));
}
/** What the diff's area shows without a diff: loading, no repository, a failed read with Retry, or no changes. */
function EmptyDiffState({ state, error, notRepository, onRetry }) {
    if (state === "loading")
        return _jsx("div", {
            className: EMPTY,
            role: "status",
            children: "Loading workspace diff\u2026"
        });
    const icon = _jsx(Glyph, {
        icon: "review",
        size: 28,
        className: "mb-[0.35rem] text-subtext-0"
    });
    if (notRepository)
        return (_jsxs("div", {
            className: EMPTY,
            "data-testid": "git-diff-no-repo",
            children: [
                icon,
                _jsx("strong", { children: "Not a Git repository" }),
                _jsx("span", { children: "This workspace's folder has no Git repository, so there are no changes to review." })
            ]
        }));
    if (state === "error")
        return (_jsxs("div", {
            className: EMPTY,
            role: "alert",
            "data-testid": "git-diff-error",
            children: [
                icon,
                _jsx("strong", { children: "The changes could not be read" }),
                _jsx("span", {
                    className: "text-red",
                    children: error || "Diff could not be loaded."
                }),
                _jsx("button", {
                    type: "button",
                    className: cn(BTN_DEFAULT, "mt-[0.35rem]"),
                    onClick: onRetry,
                    "data-testid": "git-retry",
                    children: "Retry"
                })
            ]
        }));
    return (_jsxs("div", {
        className: EMPTY,
        "data-testid": "git-diff-empty",
        children: [
            icon,
            _jsx("strong", { children: "No file changes yet" }),
            _jsx("span", { children: "Project changes will appear here" })
        ]
    }));
}
export function WorkspaceGitReview({ workspaceId, workspaceName, startSnapshot, lastAgentTurn, agentSessionId, status, statusState, statusError, actionError, diff, diffState, diffError, comments, refs = [], batchDelivery, sessions: offered = [], currentRevision, actions, onAskAgent, onOpenAsTab, focus, }) {
    const [target, setTarget] = useResourceState(`review:${workspaceId}:target`, { kind: "workingTree" });
    // Which named preset produced a `compare` target, so the selector can tell
    // "Workspace start" from "Last agent turn" — both are compare targets.
    const [preset, setPreset] = useResourceState(`review:${workspaceId}:preset`, null);
    const [compareOpen, setCompareOpen] = useState(false);
    const [compareBase, setCompareBase] = useResourceState(`review:${workspaceId}:compareBase`, "");
    const [compareHead, setCompareHead] = useResourceState(`review:${workspaceId}:compareHead`, "");
    const [includeUntracked, setIncludeUntracked] = useResourceState(`review:${workspaceId}:includeUntracked`, true);
    const [wrapLines, setWrapLines] = useResourceState(`review:${workspaceId}:wrapLines`, false);
    const [ignoreWhitespace, setIgnoreWhitespace] = useResourceState(`review:${workspaceId}:ignoreWhitespace`, false);
    const [contextLines, setContextLines] = useResourceState(`review:${workspaceId}:contextLines`, 3);
    const [activeFile, setActiveFile] = useResourceState(`review:${workspaceId}:activeFile`, undefined);
    const [selectedPaths, setSelectedPaths] = useResourceState(`review:${workspaceId}:selectedPaths`, new Set());
    const [selection, setSelection] = useResourceState(`review:${workspaceId}:selection`, null);
    const [anchor, setAnchor] = useResourceState(`review:${workspaceId}:anchor`, null);
    const [commentBody, setCommentBody] = useResourceState(`review:${workspaceId}:commentBody`, "");
    const [editingCommentId, setEditingCommentId] = useResourceState(`review:${workspaceId}:editingCommentId`, null);
    const [editingBody, setEditingBody] = useResourceState(`review:${workspaceId}:editingBody`, "");
    const [commitMessage, setCommitMessage] = useResourceState(`review:${workspaceId}:commitMessage`, "");
    const [changesOpen, setChangesOpen] = useResourceState(`review:${workspaceId}:changesOpen`, true);
    const [railOpen, setRailOpen] = useResourceState(`review:${workspaceId}:railOpen`, true);
    const [collapsedDirs, setCollapsedDirs] = useResourceState(`review:${workspaceId}:collapsedDirs`, new Set());
    const [fileFilter, setFileFilter] = useState("");
    const [collapsedFiles, setCollapsedFiles] = useResourceState(`review:${workspaceId}:collapsedFiles`, new Set());
    // Path to the file's signature when it was marked viewed.
    const [viewedFiles, setViewedFiles] = useResourceState(`review:${workspaceId}:viewedFiles`, {});
    // The file the tree last asked this copy's diff to scroll to (each copy scrolls on its own).
    const [reveal, setReveal] = useState(null);
    // The file the reader is on: the last one revealed, then the one at the diff's top as they scroll (`onTopFile`).
    const [topFile, setTopFile] = useState();
    function revealFile(path) {
        setTopFile(path);
        setNarrowView("diff");
        // A one-file diff of another file would not hold it: show every file again, then scroll to it.
        if (activeFile && activeFile !== path)
            setActiveFile(undefined);
        setReveal((previous) => ({ path, seq: (previous?.seq ?? 0) + 1 }));
    }
    const [diffLayout, setDiffLayout] = useResourceState(`review:${workspaceId}:diffLayout`, "auto");
    // Whether the host's diff can show a change side by side (the native client's can).
    const canChooseLayout = DiffView.splitLayout === true;
    // The narrow layout goes by the review's own width. A container query would do on the web, but the native
    // runtime matches those against the window, and its `ResizeObserver` never fires, so the box is read on a timer.
    const rootRef = useRef(null);
    const [narrow, setNarrow] = useState(false);
    const [railWidth, setRailWidth] = useState(RAIL_WIDTH);
    // The diff column's width: what `auto` lays a change out by.
    const [columnWidth, setColumnWidth] = useState(0);
    // Narrow, the review shows the changes list or the diff, never one scroll box inside another.
    const [narrowView, setNarrowView] = useState("diff");
    const [notesOpen, setNotesOpen] = useResourceState(`review:${workspaceId}:notesOpen`, true);
    useEffect(() => {
        const read = () => {
            const width = rootRef.current?.getBoundingClientRect().width ?? 0;
            if (width <= 0)
                return;
            setNarrow(width <= NARROW_WIDTH);
            setRailWidth(railWidthFor(width));
            setColumnWidth(width - (railOpen && width > NARROW_WIDTH ? railWidthFor(width) : 0));
        };
        read();
        const timer = setInterval(read, 250);
        return () => clearInterval(timer);
    }, [railOpen]);
    const [confirmAction, setConfirmAction] = useState(null);
    const [localActionError, setLocalActionError] = useState(null);
    // Only an agent takes a review packet: a plain shell is no target (the core refuses it).
    const sessions = useMemo(() => offered.filter(isAgentSession), [offered]);
    const [selectedSessionId, setSelectedSessionId] = useResourceState(`review:${workspaceId}:selectedSessionId`, sessions[0]?.id);
    const [reviewInstruction, setReviewInstruction] = useResourceState(`review:${workspaceId}:reviewInstruction`, "Please address these review notes.");
    const [batchPreview, setBatchPreview] = useResourceState(`review:${workspaceId}:batchPreview`, null);
    const [batchBusy, setBatchBusy] = useState(false);
    const [batchSending, setBatchSending] = useResourceState(`review:${workspaceId}:batchSending`, false);
    const confirmButtonRef = useRef(null);
    const confirmCardRef = useRef(null);
    const confirmTitleId = `workspace-git-confirm-title-${workspaceId}`;
    const compareTarget = useMemo(() => (compareBase.trim()
        ? { kind: "compare", base: compareBase.trim(), ...(compareHead.trim() ? { head: compareHead.trim() } : {}) }
        : { kind: "head" }), [compareBase, compareHead]);
    useEffect(() => {
        actions.refreshStatus();
        actions.listRefs();
        actions.listComments();
    }, [actions, workspaceId]);
    useEffect(() => {
        if (actionError)
            setBatchSending(false);
    }, [actionError]);
    useEffect(() => {
        if (!confirmAction)
            return;
        confirmButtonRef.current?.focus();
        const handleKeyDown = (event) => {
            if (event.key === "Escape") {
                event.preventDefault();
                setConfirmAction(null);
                return;
            }
            if (event.key !== "Tab")
                return;
            const card = confirmCardRef.current;
            if (!card)
                return;
            const focusable = [...card.querySelectorAll("button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled])")];
            if (focusable.length === 0)
                return;
            const first = focusable[0];
            const last = focusable[focusable.length - 1];
            if (!first || !last)
                return;
            if (event.shiftKey && document.activeElement === first) {
                event.preventDefault();
                last.focus();
            }
            else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault();
                first.focus();
            }
        };
        document.addEventListener("keydown", handleKeyDown);
        return () => document.removeEventListener("keydown", handleKeyDown);
    }, [confirmAction]);
    // A turn without a base ref is not a comparison, whatever else it says.
    const turnBase = lastAgentTurn && lastAgentTurn.state !== "unavailable" && lastAgentTurn.beforeRef
        ? { kind: "compare", base: lastAgentTurn.beforeRef, ...(lastAgentTurn.afterRef ? { head: lastAgentTurn.afterRef } : {}) }
        : null;
    // Each state gets its own words. "(none recorded)" and "(not captured)" are
    // different facts and a reviewer acts differently on them.
    const turnLabel = !lastAgentTurn
        ? "Last agent turn (none recorded)"
        : lastAgentTurn.state === "unavailable" || !lastAgentTurn.beforeRef
            ? `Last agent turn (${lastAgentTurn.agent} · not captured)`
            : lastAgentTurn.state === "running"
                ? `Last agent turn (${lastAgentTurn.agent} · running)`
                : `Last agent turn (${lastAgentTurn.agent})`;
    // The preset names *whichever* turn is current, so when that turn changes or
    // stops being reviewable the loaded diff is stale. Re-point it, or fall back
    // to the working tree — otherwise the summary line and the diff below it
    // describe two different turns, which is the failure this preset must not have.
    useEffect(() => {
        if (preset !== "lastAgentTurn")
            return;
        if (!turnBase) {
            setPreset(null);
            setTarget({ kind: "workingTree" });
            setActiveFile(undefined);
            setSelection(null);
            return;
        }
        setTarget((previous) => (previous.kind === "compare" && previous.base === turnBase.base && previous.head === turnBase.head
            ? previous
            : turnBase));
    }, [preset, turnBase?.base, turnBase?.head]);
    // Where this branch left the default branch (on it, its upstream): the core's. The Branch preset follows it as the
    // branch moves (a rebase, a pull), and falls back to the working tree when there is none.
    const branchBase = status?.branchBase;
    useEffect(() => {
        if (preset !== "branch" || !status)
            return;
        if (!branchBase) {
            setPreset(null);
            setTarget({ kind: "workingTree" });
            return;
        }
        setTarget((previous) => (previous.kind === "compare" && previous.base === branchBase.commit && !previous.head ? previous : { kind: "compare", base: branchBase.commit }));
    }, [preset, Boolean(status), branchBase?.commit]);
    // Two states (owner, 2026-11-30): a saved ±0 or ±8 from before reads as Hide unchanged lines.
    const showAllLines = contextLines >= ALL_LINES;
    const requestedContext = showAllLines ? ALL_LINES : HIDE_CONTEXT;
    function reloadDiff() {
        actions.loadDiff(compareOpen && compareBase.trim() ? compareTarget : target, activeFile, {
            includeUntracked,
            ignoreWhitespace,
            contextLines: requestedContext,
        });
    }
    useEffect(reloadDiff, [actions, activeFile, compareBase, compareHead, compareOpen, requestedContext, ignoreWhitespace, includeUntracked, target, workspaceId, compareTarget]);
    function retry() {
        actions.refreshStatus();
        reloadDiff();
    }
    useEffect(() => {
        if (!status)
            return;
        setSelectedPaths((previous) => {
            const available = new Set(status.entries.map((entry) => entry.path));
            const next = new Set([...previous].filter((path) => available.has(path)));
            return next.size === previous.size ? previous : next;
        });
    }, [status]);
    useEffect(() => {
        if (sessions.length === 0) {
            setSelectedSessionId(undefined);
            return;
        }
        if (!selectedSessionId || !sessions.some((session) => session.id === selectedSessionId)) {
            setSelectedSessionId(sessions[0]?.id);
        }
    }, [selectedSessionId, sessions]);
    const changedFiles = status?.entries ?? [];
    const diffFiles = diff?.files ?? [];
    // Added and removed lines per path, from the diffs shown for this comparison: a diff of one file adds that file's
    // counts to the ones already known, so choosing a file does not blank the others.
    const countCache = useRef({ key: "", counts: new Map() });
    const lineCounts = useMemo(() => {
        const key = diff ? targetKey(diff.target) : "";
        if (diff && countCache.current.key !== key)
            countCache.current = { key, counts: new Map() };
        for (const file of diff?.files ?? []) {
            // The native client counts in Rust and reads a file's lines only when asked (`additions`, `deletions`).
            let added = file.additions ?? 0;
            let removed = file.deletions ?? 0;
            if (file.additions === undefined)
                for (const hunk of file.hunks)
                    for (const line of hunk.lines) {
                        if (line.kind === "addition")
                            added += 1;
                        else if (line.kind === "deletion")
                            removed += 1;
                    }
            countCache.current.counts.set(filePath(file), { added, removed });
        }
        return new Map(countCache.current.counts);
    }, [diff]);
    // Only files marked viewed are signed: a big diff nobody marked costs nothing here.
    const viewedPaths = useMemo(() => diffFiles.map(filePath).filter((path, index) => path in viewedFiles && viewedFiles[path] === fileSignature(diffFiles[index], diff?.sourceRevisions)), [diffFiles, diff?.sourceRevisions, viewedFiles]);
    function toggleCollapsed(path) {
        setCollapsedFiles((current) => { const next = new Set(current); if (!next.delete(path))
            next.add(path); return next; });
    }
    /** Marking a file viewed folds it; unmarking unfolds it. */
    function toggleViewed(path) {
        const file = diffFiles.find((candidate) => filePath(candidate) === path);
        if (!file)
            return;
        const signature = fileSignature(file, diff?.sourceRevisions);
        const on = viewedFiles[path] !== signature;
        setViewedFiles((current) => { const next = { ...current }; if (on)
            next[path] = signature;
        else
            delete next[path]; return next; });
        setCollapsedFiles((current) => { const next = new Set(current); if (on)
            next.add(path);
        else
            next.delete(path); return next; });
    }
    const treeShown = useMemo(() => treeRows(changedFiles, collapsedDirs, fileFilter), [changedFiles, collapsedDirs, fileFilter]);
    const totals = useMemo(() => diffTotals(lineCounts), [lineCounts]);
    // The files of the diff in the rail's tree order: what ← → step through. A one-file diff holds only its file, so
    // there the arrows step the file picker through the rail's changed files instead.
    const fileOrder = useMemo(() => treeOrder(diffFiles.map((file) => ({ path: filePath(file) }))), [diffFiles]);
    const oneFile = activeFile !== undefined;
    const railOrder = useMemo(() => (oneFile ? treeOrder(changedFiles) : []), [changedFiles, oneFile]);
    const notRepository = statusState === "error" && isNotRepository(statusError);
    const treeRef = useRef(null);
    const treeScrolled = useRef(null);
    // The latest handlers behind one ref the rows keep: a row draws again only when what it shows changes.
    const treeAct = useRef({ toggleDir, selectPath, revealFile });
    treeAct.current = { toggleDir, selectPath, revealFile };
    function toggleDir(key) {
        setCollapsedDirs((current) => { const next = new Set(current); if (!next.delete(key))
            next.add(key); return next; });
    }
    const unresolvedCount = comments.filter((comment) => comment.status === "unresolved").length;
    const inlineCommentIds = useMemo(() => new Set(comments.filter((comment) => diffContainsCommentLine(comment, diff)).map((comment) => comment.id)), [comments, diff]);
    const unplacedComments = comments.filter((comment) => !inlineCommentIds.has(comment.id));
    const targetSession = sessions.find((session) => session.id === selectedSessionId);
    const hasNotes = unresolvedCount > 0 || unplacedComments.length > 0 || Boolean(batchPreview) || batchSending;
    // A packet being prepared or sent always shows.
    const notesShown = hasNotes && (notesOpen || Boolean(batchPreview) || batchSending);
    const stagedCount = changedFiles.filter((entry) => entry.staged).length;
    function askAboutDiff(file, range) {
        if (!diff || !onAskAgent)
            return;
        const text = [
            `--- ${file.oldPath ?? "/dev/null"}`,
            `+++ ${file.newPath ?? "/dev/null"}`,
            ...(range ? [`Selected ${range.side} lines ${range.start}–${range.end}`] : []),
            ...(diff.truncated ? ["WARNING: this displayed diff is truncated."] : []),
            ...file.hunks.flatMap((hunk) => {
                const lines = hunk.lines.filter((line) => {
                    const number = range ? lineNumber(line, range.side) : undefined;
                    return !range || (number !== undefined && number >= range.start && number <= range.end);
                });
                return lines.length ? [hunk.header, ...lines.map((line) => `${line.oldLine ?? "-"}:${line.newLine ?? "-"} ${statusSymbol(line.kind)}${line.content}`)] : [];
            }),
        ].join("\n");
        onAskAgent({ kind: "diff", path: range?.path ?? filePath(file), text, comparison: targetLabel(diff.target), revision: diff.sourceRevision ?? "unversioned displayed snapshot" });
    }
    const selectedCount = selectedPaths.size;
    const selectedFile = activeFile && diffFiles.some((file) => filePath(file) === activeFile) ? activeFile : undefined;
    // A file the host asked for waits for the diff to hold it, then is shown once.
    const shownFocus = useRef(0);
    const focused = focusedFile(focus, shownFocus.current, diffFiles);
    useEffect(() => {
        if (!focus || focused === undefined)
            return;
        shownFocus.current = focus.seq;
        revealFile(focused);
    }, [focus, focused]);
    function chooseTarget(value) {
        if (value === "compare") {
            setCompareOpen(true);
            setPreset(null);
            setTarget({ kind: "head" });
            return;
        }
        setCompareOpen(false);
        if (value === "workspaceStart") {
            if (!startSnapshot)
                return;
            setPreset("workspaceStart");
            setTarget({ kind: "compare", base: startSnapshot });
        }
        else if (value === "branch") {
            if (!branchBase)
                return;
            setPreset("branch");
            // The merge base against the working tree: the branch's commits and what is not committed yet.
            setTarget({ kind: "compare", base: branchBase.commit });
        }
        else if (value === "lastAgentTurn") {
            if (!turnBase)
                return;
            setPreset("lastAgentTurn");
            // The recorded after side pins the turn's own end. A turn still running
            // has none, so the working tree stands in and the diff grows as the
            // agent works. A turn whose after side will never arrive is not offered.
            setTarget(turnBase);
        }
        else {
            setPreset(null);
            setTarget({ kind: value });
        }
        setActiveFile(undefined);
        setSelection(null);
    }
    function selectPath(path) {
        setSelectedPaths((previous) => {
            const next = new Set(previous);
            if (next.has(path))
                next.delete(path);
            else
                next.add(path);
            return next;
        });
    }
    function selectAllPaths(checked) {
        setSelectedPaths(checked ? new Set(changedFiles.map((entry) => entry.path)) : new Set());
    }
    function selectLine(path, side, number, shiftKey) {
        if (shiftKey && anchor && anchor.path === path && anchor.side === side) {
            setSelection({ path, side, start: Math.min(anchor.line, number), end: Math.max(anchor.line, number) });
        }
        else {
            setAnchor({ path, side, line: number });
            setSelection({ path, side, start: number, end: number });
        }
        setLocalActionError(null);
    }
    function startComment() {
        if (!selection)
            return;
        setCommentBody("");
        setLocalActionError(null);
    }
    function submitComment() {
        if (!selection || !commentBody.trim())
            return;
        actions.createComment({ ...selection, body: commentBody.trim() });
        setCommentBody("");
        setSelection(null);
        setAnchor(null);
    }
    function beginEdit(comment) {
        setEditingCommentId(comment.id);
        setEditingBody(comment.body);
        setLocalActionError(null);
    }
    function saveEdit(comment) {
        if (!editingBody.trim())
            return;
        actions.updateComment(comment.id, editingBody.trim(), comment.version);
        setEditingCommentId(null);
    }
    async function requestDiscard(mode) {
        if (selectedCount === 0) {
            setLocalActionError("Select at least one changed path first.");
            return;
        }
        setLocalActionError(null);
        const receipt = await actions.discardPreview(mode, [...selectedPaths]);
        if (receipt)
            setConfirmAction({ kind: "discard", receipt });
        else
            setLocalActionError("The discard preview could not be created. Refresh status and try again.");
    }
    async function requestCommitPreview() {
        if (!commitMessage.trim()) {
            setLocalActionError("Enter a commit message first.");
            return;
        }
        setLocalActionError(null);
        const receipt = await actions.commitPreview(commitMessage.trim());
        if (receipt)
            setConfirmAction({ kind: "commit", receipt, message: commitMessage.trim() });
        else
            setLocalActionError("The commit preview could not be created. Refresh status and try again.");
    }
    async function requestBatchPreview() {
        if (unresolvedCount === 0)
            return;
        if (!selectedSessionId) {
            setLocalActionError("Choose a target agent session before preparing the review packet.");
            return;
        }
        if (!currentRevision) {
            setLocalActionError("The diff has no server-issued source revision. Refresh the diff before preparing a packet.");
            return;
        }
        setBatchBusy(true);
        setBatchSending(false);
        setLocalActionError(null);
        const preview = await actions.previewBatch({
            sendOperationId: newOperationId(),
            ...(selectedSessionId ? { targetSessionId: selectedSessionId } : {}),
            currentRevision,
            instruction: reviewInstruction,
        });
        setBatchPreview(preview);
        setBatchBusy(false);
        if (!preview)
            setLocalActionError("The review packet could not be prepared. Refresh comments and try again.");
    }
    async function sendBatch() {
        if (!batchPreview || batchSending)
            return;
        setLocalActionError(null);
        setBatchSending(true);
        try {
            await actions.sendBatch(batchPreview.packetId, batchPreview.sendOperationId);
        }
        catch (error) {
            setLocalActionError(error instanceof Error ? error.message : "Review send could not be confirmed.");
        }
        finally {
            setBatchSending(false);
        }
    }
    function renderCommentCard(comment, inline) {
        return (_jsxs("article", {
            className: `${COMMENT} ${COMMENT_TONE[comment.status] ?? ""}`,
            "data-testid": inline ? "git-inline-comment" : "git-review-list-comment",
            children: [
                _jsxs("div", {
                    className: "flex items-center justify-between gap-2 text-[0.66rem] text-subtext-0",
                    children: [
                        _jsx("span", { children: inline ? `Lines ${comment.range.start}${comment.range.end !== comment.range.start ? `–${comment.range.end}` : ""}` : `${comment.path} · ${comment.side} · ${targetLabel(comment.base)}` }),
                        _jsx(ReviewStatusPill, { comment: comment })
                    ]
                }),
                !inline && _jsx("span", {
                    className: "mt-[0.15rem] block text-[0.64rem] text-subtext-0",
                    children: placementLabel(comment, diff)
                }),
                editingCommentId === comment.id ? (_jsxs(_Fragment, { children: [_jsx("textarea", {
                            className: COMMENT_FIELD,
                            value: editingBody,
                            onChange: (event) => setEditingBody(event.target.value),
                            "aria-label": "Edit review comment"
                        }), _jsxs("div", {
                            className: COMMENT_ACTIONS,
                            children: [
                                _jsx("button", {
                                    type: "button",
                                    className: CA_LINK,
                                    onClick: () => saveEdit(comment),
                                    children: "Save edit"
                                }),
                                _jsx("button", {
                                    type: "button",
                                    className: CA_LINK,
                                    onClick: () => setEditingCommentId(null),
                                    children: "Cancel"
                                })
                            ]
                        })] })) : _jsx("p", {
                    className: "mx-0 my-[0.28rem] whitespace-pre-wrap",
                    children: comment.body
                }),
                editingCommentId !== comment.id && (_jsxs("div", {
                    className: COMMENT_ACTIONS,
                    children: [
                        _jsx("button", {
                            type: "button",
                            className: CA_LINK,
                            onClick: () => beginEdit(comment),
                            children: "Edit"
                        }),
                        _jsx("button", {
                            type: "button",
                            className: CA_LINK,
                            onClick: () => actions.resolveComment(comment.id, comment.status !== "resolved", comment.version),
                            children: comment.status === "resolved" ? "Reopen" : "Resolve"
                        }),
                        _jsx("button", {
                            type: "button",
                            className: CA_LINK_DANGER,
                            onClick: () => actions.deleteComment(comment.id, comment.version),
                            children: "Delete"
                        })
                    ]
                }))
            ]
        }, comment.id));
    }
    function openFile(path) {
        if (!runCommand("file.open", { workspaceId, path }))
            setLocalActionError(`${path} could not be opened.`);
    }
    const stepOrder = selectedFile ? railOrder : fileOrder;
    // Until the reader scrolls or steps, the diff's first file is the one at its top.
    const activePath = selectedFile ?? topFile ?? stepOrder[0];
    // Open file for the file the reader is on; a deleted one has nothing left to open.
    const openablePath = activePath && diffFiles.some((file) => filePath(file) === activePath && file.status !== "deleted") ? activePath : undefined;
    const filePosition = activePath ? stepOrder.indexOf(activePath) + 1 : 0;
    function stepTo(by) {
        const next = stepFile(stepOrder, activePath, by);
        if (!next)
            return;
        if (selectedFile) {
            setActiveFile(next.path);
            setSelection(null);
        }
        else
            revealFile(next.path);
    }
    const showRail = narrow ? narrowView === "files" : railOpen;
    const showDiff = !narrow || narrowView === "diff";
    // The rail stays mounted while hidden (a diff shown in a narrow drawer, or closed), out of the flow and unseen, so it
    // comes back scrolled where it was.
    // The Compare picker sits in the rail's header while the rail is beside the diff, else at the toolbar's start.
    const pickerInRail = !narrow && railOpen;
    const comparePicker = (titled) => (_jsx("label", {
        className: cn(TB_FIELD, "shrink-0"),
        title: "Compare",
        children: _jsx(Select, {
            className: titled ? TITLE_PICKER : TB_INPUT,
            testId: "git-diff-target",
            ariaLabel: "Compare",
            value: compareOpen ? "compare" : target.kind === "compare" ? (preset ?? "compare") : target.kind,
            onChange: chooseTarget,
            options: [
                { value: "workingTree", label: "Working tree", description: "Every change not yet committed" },
                { value: "staged", label: "Staged", description: "What the next commit will contain" },
                { value: "head", label: "HEAD", description: "What the last commit changed" },
                { value: "branch", label: branchBase ? `Branch (${branchBase.name} → ${status?.branch || "HEAD"})` : "Branch (no base branch)", disabled: !branchBase, description: branchBase ? `Everything this branch adds over ${branchBase.name}` : "Everything this branch adds over its base" },
                { value: "workspaceStart", label: startSnapshot ? "Workspace start" : "Workspace start (not recorded)", disabled: !startSnapshot, description: "Everything changed since this workspace was opened" },
                { value: "lastAgentTurn", label: turnLabel, disabled: !turnBase, description: "What the agent changed in its latest turn" },
                { value: "compare", label: "Another ref…", description: "Compare with a branch, tag or commit you choose" },
            ]
        })
    }));
    const totalsLabel = diffFiles.length > 0 && (_jsxs("span", {
        className: "shrink-0 whitespace-nowrap text-[11px] [font-variant-numeric:tabular-nums]",
        "data-testid": "git-totals",
        title: `${totals.added} added, ${totals.removed} removed`,
        children: [
            _jsxs("span", {
                className: "text-green",
                children: [
                    "+",
                    totals.added
                ]
            }),
            _jsxs("span", {
                className: "ml-[0.3rem] text-red",
                children: [
                    "\u2212",
                    totals.removed
                ]
            })
        ]
    }));
    // The toggle is pinned at the review's top-left while the rail is beside the diff: over the rail's header, and
    // before the toolbar when the rail is shut.
    const railToggle = narrow
        ? _jsx(IconButton, {
            icon: "files",
            label: showRail ? "Show diff" : "Show files",
            testId: "git-rail-toggle",
            pressed: showRail,
            onClick: () => setNarrowView(showRail ? "diff" : "files")
        })
        : _jsx(IconButton, {
            icon: "files",
            label: railOpen ? "Hide files" : "Show files",
            testId: "git-rail-toggle",
            pressed: railOpen,
            onClick: () => setRailOpen(!railOpen)
        });
    const rail = (_jsxs("aside", {
        className: "flex min-h-0 shrink-0 flex-col [border-right:1px_solid_var(--git-border)]",
        style: { ...(narrow ? { width: "100%", minWidth: 0, flex: "1 1 auto", borderRight: "none" } : { width: railWidth }), ...(showRail ? {} : RAIL_HIDDEN) },
        "aria-hidden": showRail ? undefined : true,
        "data-testid": "git-status",
        children: [
            !narrow && (_jsxs("div", {
                className: cn(HEAD_ROW, "flex shrink-0 items-center gap-2 pr-[0.7rem]"),
                style: { paddingLeft: TOGGLE_INSET },
                "data-testid": "git-rail-header",
                children: [
                    pickerInRail && comparePicker(true),
                    _jsx("span", { className: "flex-1" }),
                    totalsLabel
                ]
            })),
            narrow && _jsx("div", {
                className: "flex items-center justify-between gap-[0.6rem] px-[0.7rem] py-[0.35rem]",
                children: _jsxs("button", {
                    type: "button",
                    className: "flex min-w-0 items-center gap-[0.35rem] text-left text-fg [background:none]",
                    style: narrow ? undefined : { pointerEvents: "none" },
                    "aria-expanded": changesOpen,
                    onClick: () => setChangesOpen(!changesOpen),
                    children: [
                        _jsx("span", {
                            className: "text-[0.6rem] text-subtext-0",
                            style: narrow ? undefined : { display: "none" },
                            "aria-hidden": "true",
                            children: changesOpen ? "▾" : "▸"
                        }),
                        _jsx("strong", { children: changedFiles.length ? `${changedFiles.length} changed path${changedFiles.length === 1 ? "" : "s"}` : "No changes" })
                    ]
                })
            }),
            _jsxs("div", {
                className: "flex min-h-0 flex-1 flex-col",
                style: narrow && !changesOpen ? { display: "none" } : undefined,
                "data-open": changesOpen,
                children: [
                    statusState === "loading" && _jsx("div", {
                        className: STATUS_NOTE,
                        role: "status",
                        children: "Reading Git status\u2026"
                    }),
                    statusState === "error" && !notRepository && _jsx("div", {
                        className: cn(STATUS_NOTE, "text-red"),
                        role: "alert",
                        children: statusError || "Git status is unavailable."
                    }),
                    changedFiles.length > 0 && (
                    // Borderless, as the source's: Enter reveals the first match in the tree's order.
                    _jsxs("label", {
                        className: "mx-[0.5rem] mb-[0.35rem] flex items-center gap-[0.4rem] px-[0.2rem] py-[0.3rem] text-subtext-0",
                        children: [
                            _jsx(Glyph, {
                                icon: "search",
                                size: 13,
                                className: "shrink-0"
                            }),
                            _jsx("input", {
                                className: "min-w-0 flex-1 bg-transparent text-[0.72rem] text-fg outline-none placeholder:text-subtext-0",
                                "aria-label": "Filter changed files",
                                value: fileFilter,
                                onChange: (event) => setFileFilter(event.target.value),
                                onKeyDown: (event) => { if (event.key !== "Enter")
                                    return; const path = firstMatch(treeShown); if (path) {
                                    event.preventDefault();
                                    revealFile(path);
                                } },
                                placeholder: "Filter files\u2026",
                                "data-testid": "git-filter"
                            })
                        ]
                    })),
                    _jsxs("div", {
                        ref: treeRef,
                        className: "flex min-h-0 flex-1 flex-col overflow-y-auto px-[3px] pb-[0.3rem]",
                        role: "tree",
                        "aria-label": "Changed paths",
                        onScroll: () => treeScrolled.current?.(),
                        children: [
                            _jsx(ChangesTree, {
                                rows: treeShown,
                                active: activeFile ?? reveal?.path,
                                selected: selectedPaths,
                                scroller: treeRef,
                                onScroll: treeScrolled,
                                act: treeAct,
                                shown: showRail
                            }),
                            statusState === "ready" && changedFiles.length === 0 && _jsx("div", {
                                className: STATUS_NOTE,
                                children: "Working tree is clean."
                            }),
                            changedFiles.length > 0 && treeShown.length === 0 && _jsx("div", {
                                className: STATUS_NOTE,
                                children: "No changed file matches."
                            })
                        ]
                    }),
                    _jsxs("div", {
                        className: "flex flex-col gap-[0.35rem] p-[0.5rem] [border-top:1px_solid_var(--git-border)]",
                        children: [
                            _jsxs("div", {
                                className: "flex items-center gap-[0.2rem]",
                                children: [
                                    _jsxs("label", {
                                        className: "mr-auto inline-flex min-w-0 items-center gap-[0.35rem] overflow-hidden text-[0.68rem] whitespace-nowrap text-subtext-0",
                                        children: [
                                            _jsx("input", {
                                                type: "checkbox",
                                                className: "shrink-0",
                                                checked: changedFiles.length > 0 && selectedCount === changedFiles.length,
                                                onChange: (event) => selectAllPaths(event.target.checked),
                                                "aria-label": "Select all changed paths"
                                            }),
                                            selectedCount > 0 ? `${selectedCount} selected` : changedFiles.length ? `${changedFiles.length} changed path${changedFiles.length === 1 ? "" : "s"}` : "No changes"
                                        ]
                                    }),
                                    _jsx(IconButton, {
                                        icon: "stage",
                                        label: "Stage selected",
                                        disabled: selectedCount === 0,
                                        onClick: () => actions.stage([...selectedPaths])
                                    }),
                                    _jsx(IconButton, {
                                        icon: "unstage",
                                        label: "Unstage",
                                        disabled: selectedCount === 0,
                                        onClick: () => actions.unstage([...selectedPaths])
                                    }),
                                    _jsx(IconButton, {
                                        icon: "discard",
                                        label: "Discard selected",
                                        tone: "danger",
                                        testId: "git-discard-preview",
                                        disabled: selectedCount === 0,
                                        onClick: () => requestDiscard("worktree")
                                    })
                                ]
                            }),
                            _jsxs("div", {
                                className: "flex items-center gap-[0.3rem]",
                                children: [
                                    _jsx("input", {
                                        className: `${TB_INPUT} min-w-0 flex-1`,
                                        "aria-label": "Commit staged changes",
                                        value: commitMessage,
                                        onChange: (event) => setCommitMessage(event.target.value),
                                        placeholder: "Describe the change"
                                    }),
                                    _jsx(IconButton, {
                                        icon: "commit",
                                        label: "Preview commit",
                                        tone: "primary",
                                        disabled: stagedCount === 0 || !commitMessage.trim(),
                                        onClick: requestCommitPreview
                                    })
                                ]
                            })
                        ]
                    })
                ]
            })
        ]
    }));
    // Where this review's notes go: in the notes bar, "Send N notes to [session]", beside Preview.
    const sessionPicker = sessions.length > 0 && (
    /* The packet is sent to this agent session, only on an explicit Send after its preview. */
    _jsxs("label", {
        className: "flex min-w-0 items-center gap-[0.35rem] text-[0.68rem] text-subtext-0",
        "data-testid": "git-session-picker",
        title: "The agent session these notes are sent to",
        children: [
            _jsx("span", {
                className: "shrink-0",
                children: `Send ${unresolvedCount} note${unresolvedCount === 1 ? "" : "s"} to`
            }),
            _jsx(Select, {
                ariaLabel: "Send to agent session",
                testId: "git-review-session",
                className: "min-w-0 max-w-[12rem] rounded-ui bg-surface-1 px-[0.4rem] py-[0.3rem] text-fg",
                title: targetSession ? sessionLabel(targetSession) : "Choose a session",
                value: selectedSessionId ?? "",
                onChange: (value) => setSelectedSessionId(value || undefined),
                options: [
                    { value: "", label: "Choose a session" }, ...sessions.map((session) => ({ value: session.id, label: sessionLabel(session) }))
                ]
            })
        ]
    }));
    // The toolbar's controls in a defined order: the pickers (what is compared, whose turn, which file), then the tools
    // (viewed count, toggles, layout, context lines). With room they share one row and the file picker takes the spare
    // width; with less the tools take a row of their own under the pickers; narrow (a drawer) they all wrap in that order.
    // The room is a width the review reads from itself, not what happens to fit, so both clients break at the same place
    // (the native diff offers one more tool, a layout choice).
    const toolbarPickers = (_jsxs(_Fragment, { children: [!pickerInRail && comparePicker(!narrow), !narrow && !railOpen && totalsLabel, (narrow || !railOpen) && stepOrder.length > 0 && _jsxs("span", {
                className: "shrink-0 text-[0.68rem] text-subtext-0 [font-variant-numeric:tabular-nums]",
                "data-testid": "git-file-position",
                title: "This file's place among the changed files",
                children: [
                    filePosition > 0 ? filePosition : "–",
                    "/",
                    stepOrder.length
                ]
            }), _jsxs("div", {
                className: "flex shrink-0 items-center",
                children: [
                    _jsx(ArrowButton, {
                        icon: "previous",
                        label: "Previous file",
                        testId: "git-file-previous",
                        disabled: stepOrder.length === 0,
                        onClick: () => stepTo(-1)
                    }),
                    _jsx(ArrowButton, {
                        icon: "next",
                        label: "Next file",
                        testId: "git-file-next",
                        disabled: stepOrder.length === 0,
                        onClick: () => stepTo(1)
                    })
                ]
            }), preset === "lastAgentTurn" && _jsx("label", {
                className: `${TB_FIELD} shrink-0`,
                title: "Whose last agent turn the comparison uses",
                children: _jsx(Select, {
                    className: TB_INPUT,
                    testId: "git-turn-session",
                    ariaLabel: "Turn session",
                    value: agentSessionId ?? "",
                    onChange: (value) => {
                        chooseTarget("workingTree");
                        actions.selectAgentSession(value || undefined);
                    },
                    options: [
                        { value: "", label: "Latest in workspace" }, ...sessions.map((session) => ({ value: session.id, label: sessionLabel(session) }))
                    ]
                })
            }), (narrow || !railOpen) && _jsx("label", {
                className: `${TB_FIELD} min-w-[8rem] flex-1`,
                title: "File",
                children: _jsx(Select, {
                    className: `${TB_INPUT} min-w-0 flex-1`,
                    ariaLabel: "Diff file",
                    testId: "git-diff-file-select",
                    value: selectedFile ?? "",
                    onChange: (value) => { setActiveFile(value || undefined); setSelection(null); },
                    options: [
                        { value: "", label: allFilesLabel(diffFiles.length, changedFiles.length, target.kind) }, ...diffFiles.map((file) => { const path = filePath(file); return { value: path, label: `${file.status} · ${path}` }; })
                    ]
                })
            }), compareOpen && (_jsxs(_Fragment, { children: [_jsx("label", {
                        className: TB_FIELD,
                        title: "Base",
                        children: _jsx(Select, {
                            freeText: true,
                            className: TB_INPUT,
                            testId: "git-base-selector",
                            ariaLabel: "Base ref",
                            value: compareBase,
                            onChange: setCompareBase,
                            placeholder: "main",
                            options: [
                                ...new Map(refs.map((ref) => [ref.name, { value: ref.name, label: _jsxs(_Fragment, { children: [ref.name, " ", _jsx("span", {
                                                    className: "text-subtext-0",
                                                    children: ref.target.slice(0, 8)
                                                })] }), text: ref.name }])).values()
                            ]
                        })
                    }), _jsx("label", {
                        className: TB_FIELD,
                        title: "Head (optional)",
                        children: _jsx("input", {
                            className: `${TB_INPUT} w-[6rem]`,
                            "aria-label": "Head (optional)",
                            value: compareHead,
                            onChange: (event) => setCompareHead(event.target.value),
                            placeholder: "HEAD"
                        })
                    }), _jsx(IconButton, {
                        icon: "clear",
                        label: "Clear base",
                        onClick: () => { setCompareBase(""); setCompareHead(""); setCompareOpen(false); setTarget({ kind: "workingTree" }); }
                    })] }))] }));
    // `auto` (until the person picks one) shows the layout the view's width gives.
    // ponytail: guessed from the screen's own measure of the diff's column (read every 250 ms), not the width the native
    // view draws at, so near 1000 px or mid-resize the segment can briefly name the other layout. The view reporting the
    // layout it drew would close that.
    const shownLayout = diffLayout === "auto" ? (columnWidth >= SPLIT_WIDTH ? "split" : "unified") : diffLayout;
    const toolbarTools = (_jsxs(_Fragment, { children: [openablePath && _jsx(IconButton, {
                icon: "openTab",
                label: "Open file",
                testId: "git-toolbar-open-file",
                onClick: () => openFile(openablePath)
            }), _jsx(MoreMenu, {
                viewed: viewedPaths.length,
                total: diffFiles.length,
                toggles: [
                    { label: "Untracked files", on: includeUntracked, set: setIncludeUntracked },
                    { label: "Wrap lines", on: wrapLines, set: setWrapLines },
                    { label: "Ignore whitespace", on: ignoreWhitespace, set: setIgnoreWhitespace },
                ]
            }), _jsxs("div", {
                className: "flex shrink-0 items-center gap-3",
                children: [
                    _jsx(Segmented, {
                        label: "Unchanged lines",
                        testId: "git-context-lines",
                        value: showAllLines ? "all" : "changed",
                        onChange: (value) => setContextLines(value === "all" ? ALL_LINES : HIDE_CONTEXT),
                        options: [
                            { value: "changed", icon: "changedLines", label: "Hide unchanged lines" }, { value: "all", icon: "allLines", label: "Show all lines" }
                        ]
                    }),
                    canChooseLayout && !narrow && _jsx(Segmented, {
                        label: "Diff layout",
                        testId: "git-diff-layout",
                        value: shownLayout,
                        onChange: setDiffLayout,
                        options: [
                            { value: "unified", icon: "unified", label: "Unified" }, { value: "split", icon: "split", label: "Split" }
                        ]
                    })
                ]
            })] }));
    const toolbar = narrow ? (_jsxs("div", {
        className: "flex shrink-0 flex-wrap items-center gap-x-[0.4rem] gap-y-[0.3rem] px-[0.7rem] py-[0.4rem]",
        "data-testid": "git-toolbar",
        children: [
            toolbarPickers,
            toolbarTools
        ]
    })) : (_jsxs("div", {
        className: cn(HEAD_ROW, "flex shrink-0 flex-wrap items-center gap-x-[0.4rem] gap-y-[0.3rem] px-[0.7rem] py-[0.55rem] [border-bottom:1px_solid_var(--git-border)]"),
        style: railOpen ? undefined : { paddingLeft: TOGGLE_INSET },
        "data-testid": "git-toolbar",
        children: [
            _jsx("div", {
                className: `flex min-w-0 flex-1 items-center gap-x-[0.4rem] gap-y-[0.3rem] ${compareOpen ? "flex-wrap" : ""}`,
                children: toolbarPickers
            }),
            _jsx("div", {
                className: "ml-auto flex shrink-0 items-center gap-[0.4rem]",
                children: toolbarTools
            })
        ]
    }));
    return (_jsxs("section", {
        ref: rootRef,
        className: "workspace-git",
        "data-testid": "workspace-git-review",
        "aria-label": "Git and review",
        children: [
            _jsxs("header", {
                className: `flex shrink-0 items-center gap-x-2 gap-y-[0.3rem] px-[0.7rem] py-[0.4rem] ${narrow ? "flex-wrap" : ""}`,
                "data-testid": "git-header",
                title: headerTitle(workspaceName, sessions.find((session) => session.id === selectedSessionId)),
                children: [
                    _jsx("div", {
                        className: "flex min-w-[7rem] flex-1 items-center gap-2 overflow-hidden",
                        "data-testid": "git-branch",
                        title: status ? branchTitle(status) : undefined,
                        children: _jsx("strong", {
                            className: "min-w-0 overflow-hidden text-[0.8rem] text-ellipsis whitespace-nowrap",
                            children: status ? status.branch || "Detached HEAD" : workspaceName || "Changes"
                        })
                    }),
                    (statusState === "loading" || statusState === "error") && _jsx("span", {
                        className: cn(CONNECTION, statusState === "error" ? CONNECTION_ERROR : CONNECTION_IDLE),
                        role: "status",
                        "data-testid": "git-status-pill",
                        children: statusState === "loading" ? "Updating…" : "Status unavailable"
                    }),
                    narrow && railToggle,
                    onOpenAsTab && _jsx(IconButton, {
                        icon: "openTab",
                        label: "Open as tab",
                        testId: "git-open-tab",
                        onClick: onOpenAsTab
                    }),
                    _jsx(IconButton, {
                        icon: "refresh",
                        label: "Refresh",
                        testId: "git-refresh",
                        onClick: () => { actions.refreshStatus(); actions.listComments(); }
                    })
                ]
            }),
            _jsxs("div", {
                className: "relative flex min-h-0 min-w-0 flex-1 overflow-hidden",
                style: narrow ? { flexDirection: "column" } : undefined,
                children: [
                    !narrow && _jsx("div", {
                        className: cn(HEAD_ROW, "absolute top-0 left-0 z-[2] flex items-center pl-2"),
                        children: railToggle
                    }),
                    rail,
                    showDiff && _jsxs("div", {
                        className: "flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden",
                        children: [
                            toolbar,
                            preset === "lastAgentTurn" && lastAgentTurn && (
                            /* The gate asks for the *agent's* changes, so say whose turn this
                               is and how much it touched — a diff alone does not answer that. */
                            _jsxs("p", {
                                className: TURN_SUMMARY,
                                "data-testid": "git-turn-summary",
                                children: [
                                    _jsx("strong", { children: lastAgentTurn.agent }),
                                    lastAgentTurn.state === "running"
                                        ? " · turn in progress, comparing against the working tree"
                                        : _jsxs(_Fragment, { children: [" changed ", lastAgentTurn.changedPathCount === undefined ? "at least " : "", lastAgentTurn.changedPathCount ?? lastAgentTurn.changedPaths.length, " ", (lastAgentTurn.changedPathCount ?? lastAgentTurn.changedPaths.length) === 1 ? "path" : "paths", lastAgentTurn.completedAt ? ` · ${new Date(lastAgentTurn.completedAt).toLocaleTimeString()}` : ""] })
                                ]
                            })),
                            lastAgentTurn?.state === "unavailable" && (
                            /* Never silently substitute an older turn for this one: the newest
                               turn is the one the label promises, and it was not captured. */
                            _jsx("p", {
                                className: STATUS_NOTE,
                                "data-testid": "git-turn-unavailable",
                                children: "This agent turn was not captured, so it cannot be compared. The next turn records a fresh baseline."
                            })),
                            _jsx("div", {
                                className: "flex min-h-0 min-w-0 flex-1 flex-col",
                                children: diffState === "loading" || diffFiles.length === 0 ? (_jsx("div", {
                                    className: "workspace-git__diff min-h-0 min-w-0 flex-1 overflow-auto overscroll-contain",
                                    "data-testid": "git-diff",
                                    children: _jsx(EmptyDiffState, {
                                        state: diffState,
                                        error: diffError,
                                        notRepository: notRepository,
                                        onRetry: retry
                                    })
                                })) : (_jsxs(_Fragment, { children: [diff?.truncated && _jsx("div", {
                                            className: `${BANNER_WARNING} shrink-0`,
                                            role: "status",
                                            children: "This diff is truncated. Narrow the path or comparison before commenting."
                                        }), diffState === "error" && _jsxs("div", {
                                            className: cn(BANNER_WARNING, "flex shrink-0 items-center gap-2"),
                                            role: "alert",
                                            "data-testid": "git-diff-error",
                                            children: [
                                                _jsx("span", {
                                                    className: "min-w-0 flex-1",
                                                    children: diffError || "The changes could not be read."
                                                }),
                                                _jsx("button", {
                                                    type: "button",
                                                    className: BTN_DEFAULT,
                                                    onClick: retry,
                                                    "data-testid": "git-retry",
                                                    children: "Retry"
                                                })
                                            ]
                                        }), _jsx(DiffView, {
                                            workspaceId: workspaceId,
                                            path: selectedFile,
                                            wrap: wrapLines,
                                            layout: diffLayout,
                                            selection: selection,
                                            editingCommentId: editingCommentId,
                                            editingBody: editingBody,
                                            reveal: reveal,
                                            collapsed: [
                                                ...collapsedFiles
                                            ],
                                            onToggleCollapsed: toggleCollapsed,
                                            viewed: viewedPaths,
                                            onToggleViewed: toggleViewed,
                                            onSelectLine: selectLine,
                                            onAddComment: (path, side, line) => { selectLine(path, side, line, false); startComment(); },
                                            commentBody: commentBody,
                                            commentTarget: targetSession?.title,
                                            onCommentBody: setCommentBody,
                                            onSubmitComment: submitComment,
                                            onCancelComment: () => { setSelection(null); setAnchor(null); },
                                            onAskLines: onAskAgent ? () => { if (!selection)
                                                return; const file = diffFiles.find((candidate) => filePathForSide(candidate, selection.side) === selection.path); if (file)
                                                askAboutDiff(file, selection); } : undefined,
                                            onAskAgent: onAskAgent ? (path) => { const file = diffFiles.find((candidate) => filePath(candidate) === path); if (file)
                                                askAboutDiff(file); } : undefined,
                                            // ponytail: a gap's press shows every line of every file, not that one gap; per-file context in the Git
                                            // store would let one gap open alone.
                                            onShowAllLines: showAllLines ? undefined : () => setContextLines(ALL_LINES),
                                            onTopFile: setTopFile,
                                            onOpenFile: openFile,
                                            onEditComment: beginEdit,
                                            onEditBody: setEditingBody,
                                            onSaveEdit: saveEdit,
                                            onCancelEdit: () => setEditingCommentId(null),
                                            onResolve: (comment) => actions.resolveComment(comment.id, comment.status !== "resolved", comment.version),
                                            onDelete: (comment) => actions.deleteComment(comment.id, comment.version)
                                        })] }))
                            }),
                            hasNotes && _jsxs("section", {
                                className: cn("shrink-0 [border-top:1px_solid_var(--git-border)]", notesShown && "max-h-[40%] overflow-y-auto"),
                                "data-testid": "git-review-panel",
                                children: [
                                    _jsxs("div", {
                                        className: "flex flex-wrap items-center justify-between gap-x-[0.6rem] gap-y-[0.3rem] px-[0.7rem] py-[0.35rem]",
                                        children: [
                                            _jsxs("button", {
                                                type: "button",
                                                className: "flex min-w-0 items-center gap-[0.35rem] text-left text-fg [background:none]",
                                                "aria-expanded": notesShown,
                                                "data-testid": "git-notes-fold",
                                                onClick: () => setNotesOpen(!notesOpen),
                                                children: [
                                                    _jsx("span", {
                                                        className: "text-[0.6rem] text-subtext-0",
                                                        "aria-hidden": "true",
                                                        children: notesShown ? "▾" : "▸"
                                                    }),
                                                    _jsx("strong", {
                                                        title: "Notes stay attached to their path and core-derived anchor. Stale or orphaned anchors require an explicit correction before sending.",
                                                        children: "Notes"
                                                    })
                                                ]
                                            }),
                                            unresolvedCount > 0 && _jsxs("div", {
                                                className: "ml-auto flex min-w-0 items-center gap-[0.6rem]",
                                                children: [
                                                    sessionPicker,
                                                    _jsx("button", {
                                                        type: "button",
                                                        className: BTN_DEFAULT,
                                                        disabled: batchBusy,
                                                        title: "See exactly what will be sent before sending it",
                                                        onClick: requestBatchPreview,
                                                        "data-testid": "git-review-preview",
                                                        children: batchBusy ? "Preparing…" : sessions.length > 0 ? "Preview" : `Preview ${unresolvedCount} note${unresolvedCount === 1 ? "" : "s"}`
                                                    })
                                                ]
                                            })
                                        ]
                                    }),
                                    notesShown && _jsxs(_Fragment, { children: [unplacedComments.length > 0 && (_jsxs("div", {
                                                className: "mx-[0.7rem] mb-[0.55rem] rounded-ui bg-[color-mix(in_srgb,var(--surface-1)_42%,transparent)] p-2",
                                                "data-testid": "git-review-list",
                                                children: [
                                                    _jsxs("div", {
                                                        className: "flex items-center justify-between gap-2",
                                                        children: [
                                                            _jsx("span", {
                                                                className: EYEBROW,
                                                                children: "Other review notes"
                                                            }),
                                                            _jsx("strong", { children: unplacedComments.length })
                                                        ]
                                                    }),
                                                    _jsx("p", {
                                                        className: `${SUMMARY} pt-[0.2rem] pb-[0.25rem]`,
                                                        children: "These notes are kept with their server anchor and are not placed on the current diff."
                                                    }),
                                                    unplacedComments.map((comment) => renderCommentCard(comment, false))
                                                ]
                                            })), unresolvedCount > 0 && (_jsx("div", {
                                                className: "flex items-end gap-[0.55rem] px-[0.7rem] pb-[0.55rem]",
                                                style: narrow ? { flexDirection: "column", alignItems: "stretch" } : undefined,
                                                children: _jsxs("label", {
                                                    className: `${TB_FIELD} flex-[2]`,
                                                    children: [
                                                        _jsx("span", { children: "Request" }),
                                                        _jsx("input", {
                                                            className: `${TB_INPUT} min-w-0 flex-1`,
                                                            value: reviewInstruction,
                                                            onChange: (event) => setReviewInstruction(event.target.value)
                                                        })
                                                    ]
                                                })
                                            })), batchPreview && (_jsxs("div", {
                                                className: "mx-[0.7rem] mb-[0.7rem] rounded-ui bg-surface-0 p-[0.55rem]",
                                                "data-testid": "git-review-packet",
                                                children: [
                                                    _jsxs("div", {
                                                        className: "flex flex-wrap items-center gap-[0.55rem]",
                                                        children: [
                                                            _jsx("strong", { children: "Packet ready" }),
                                                            _jsxs("span", {
                                                                className: "text-[0.7rem] text-subtext-0",
                                                                children: [
                                                                    batchPreview.comments.length,
                                                                    " anchored note",
                                                                    batchPreview.comments.length === 1 ? "" : "s"
                                                                ]
                                                            }),
                                                            _jsx("code", {
                                                                className: "ml-auto text-[0.62rem] text-subtext-0",
                                                                children: batchPreview.packetId
                                                            })
                                                        ]
                                                    }),
                                                    _jsx("pre", {
                                                        className: "my-[0.45rem] max-h-[8rem] overflow-auto border p-[0.45rem] text-[0.68rem] text-fg whitespace-pre-wrap [font-family:var(--font-mono)]",
                                                        children: batchPreview.markdown
                                                    }),
                                                    _jsxs("div", {
                                                        className: COMMENT_ACTIONS,
                                                        children: [
                                                            _jsx("button", {
                                                                type: "button",
                                                                className: CA_BTN,
                                                                onClick: sendBatch,
                                                                disabled: batchSending,
                                                                "data-testid": "git-review-send",
                                                                children: batchSending ? "Sending…" : `Send ${batchPreview.comments.length} note${batchPreview.comments.length === 1 ? "" : "s"}${targetSession ? ` to ${sessionLabel(targetSession)}` : ""}`
                                                            }),
                                                            _jsx("button", {
                                                                type: "button",
                                                                className: CA_BTN,
                                                                onClick: () => setBatchPreview(null),
                                                                disabled: batchSending,
                                                                children: "Close preview"
                                                            })
                                                        ]
                                                    })
                                                ]
                                            })), batchDelivery && batchDelivery.packetId === batchPreview?.packetId && _jsx("div", {
                                                className: BANNER_INFO,
                                                role: "status",
                                                "data-testid": "git-review-delivery",
                                                children: batchDelivery.delivery === "delivered" ? "Agent received the review packet."
                                                    : batchDelivery.delivery === "unconfirmed" ? "Delivery could not be confirmed. Check the agent conversation before starting another review."
                                                        : "Waiting for the agent to receive the review packet…"
                                            }), batchSending && (!batchDelivery || batchDelivery.packetId !== batchPreview?.packetId) && _jsx("div", {
                                                className: BANNER_INFO,
                                                role: "status",
                                                children: "Sending review packet\u2026 waiting for server confirmation."
                                            })] })
                                ]
                            })
                        ]
                    })
                ]
            }),
            (localActionError || actionError) && _jsxs("div", {
                className: "absolute right-[0.8rem] bottom-[0.8rem] z-[5] flex max-w-[min(30rem,calc(100%-1.6rem))] items-center gap-2 rounded-ui bg-panel-bg px-[0.65rem] py-[0.55rem] text-red shadow-[0_8px_24px_rgba(0,0,0,0.35)]",
                role: "alert",
                children: [
                    localActionError || actionError,
                    _jsx("button", {
                        type: "button",
                        className: "[border:0] bg-transparent text-inherit",
                        "aria-label": "Dismiss",
                        title: "Dismiss",
                        onClick: () => setLocalActionError(null),
                        children: "\u00D7"
                    })
                ]
            }),
            confirmAction && (_jsx("div", {
                className: "absolute inset-0 z-10 grid place-items-center bg-[rgba(0,0,0,0.62)] p-4",
                role: "dialog",
                "aria-modal": "true",
                "aria-labelledby": confirmTitleId,
                children: _jsxs("div", {
                    className: "max-h-[90%] w-[min(32rem,100%)] overflow-auto rounded-ui bg-panel-bg p-[0.9rem] shadow-[0_12px_32px_rgba(0,0,0,0.5)]",
                    ref: confirmCardRef,
                    children: [
                        _jsxs("span", {
                            className: EYEBROW,
                            children: [
                                "Confirm ",
                                confirmAction.kind
                            ]
                        }),
                        _jsx("h3", {
                            className: "my-[0.3rem]",
                            id: confirmTitleId,
                            children: confirmAction.kind === "commit" ? "Commit staged changes?" : "Discard selected changes?"
                        }),
                        _jsx("p", {
                            className: "text-subtext-0",
                            children: confirmAction.kind === "commit" ? `This will create “${confirmAction.message}” in ${workspaceName || workspaceId}.` : `This permanently changes ${confirmAction.receipt.paths.length} selected path${confirmAction.receipt.paths.length === 1 ? "" : "s"}.`
                        }),
                        _jsx("ul", {
                            className: "my-[0.55rem] max-h-[8rem] overflow-auto pl-[1.2rem] text-[0.7rem] [font-family:var(--font-mono)]",
                            children: confirmAction.receipt.paths.map((path) => _jsx("li", { children: path }, path))
                        }),
                        _jsxs("div", {
                            className: COMMENT_ACTIONS,
                            children: [
                                _jsxs("button", {
                                    ref: confirmButtonRef,
                                    type: "button",
                                    className: CA_BTN_DANGER,
                                    "data-testid": "git-confirm-action",
                                    onClick: () => { if (confirmAction.kind === "commit")
                                        actions.commit(confirmAction.receipt.previewId, confirmAction.message);
                                    else
                                        actions.discard(confirmAction.receipt.previewId); setConfirmAction(null); },
                                    children: [
                                        "Confirm ",
                                        confirmAction.kind
                                    ]
                                }),
                                _jsx("button", {
                                    type: "button",
                                    className: CA_BTN,
                                    "data-testid": "git-cancel-action",
                                    onClick: () => setConfirmAction(null),
                                    children: "Cancel"
                                })
                            ]
                        })
                    ]
                })
            }))
        ]
    }));
}
