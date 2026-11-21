// ChangedFiles.tsx of Perch's stock screen "stock:chat", exported by scripts/export-stock-ui.mjs. A copy is yours to edit.
import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useState } from "react";
import { cn } from "@perch/sdk";
const MAX_LINES = 200;
/** One file's change in this turn, fetched (`load`, Perch's Git compare of the turn's refs) when its row is opened. */
function FileDiff({ load, path }) {
    const [loaded, setLoaded] = useState(null);
    useEffect(() => {
        let live = true;
        load(path).then((files) => { if (live)
            setLoaded({ files }); }, () => { if (live)
            setLoaded({ error: "This change could not be loaded." }); });
        return () => { live = false; };
    }, [load, path]);
    if (!loaded)
        return _jsx("p", {
            className: "m-0 text-[12px] text-subtext-0",
            children: "Loading\u2026"
        });
    if ("error" in loaded)
        return _jsx("p", {
            className: "m-0 text-[12px] text-red",
            role: "alert",
            children: loaded.error
        });
    const lines = loaded.files.flatMap((file) => file.isBinary ? [{ kind: "context", content: "Binary file" }] : file.hunks.flatMap((hunk) => [{ kind: "context", content: hunk.header }, ...hunk.lines]));
    if (!lines.length)
        return _jsx("p", {
            className: "m-0 text-[12px] text-subtext-0",
            children: "No textual change."
        });
    return _jsxs("pre", {
        className: "m-0 max-h-72 overflow-auto rounded-ui bg-surface-1 p-2 text-[0.78rem] whitespace-pre-wrap [overflow-wrap:anywhere]",
        "data-testid": "native-cli-turn-diff",
        children: [
            lines.slice(0, MAX_LINES).map((line, index) => _jsxs("span", {
                className: cn("block", line.kind === "addition" && "text-green", line.kind === "deletion" && "text-red", line.kind === "context" && "text-subtext-0"),
                children: [
                    line.kind === "addition" ? "+" : line.kind === "deletion" ? "-" : " ",
                    line.content
                ]
            }, index)),
            lines.length > MAX_LINES && _jsxs("span", {
                className: "block text-subtext-0",
                children: [
                    "\u2026 ",
                    lines.length - MAX_LINES,
                    " more lines. Open the Git view for the full diff."
                ]
            })
        ]
    });
}
/** What the agent changed in its last turn: the files, each opening to its diff. */
export function ChangedFiles({ turn, load }) {
    const total = turn.changedPathCount ?? turn.changedPaths.length;
    // A diff is fetched only for a row the user opens, never for every file at once.
    const [opened, setOpened] = useState(new Set());
    return _jsxs("section", {
        className: "flex flex-col gap-1 rounded-soft bg-surface-0 px-3 py-2 text-[0.85rem]",
        "aria-label": "Files changed this turn",
        "data-testid": "native-cli-changed-files",
        children: [
            _jsxs("strong", {
                className: "font-semibold",
                children: [
                    "Changed ",
                    total,
                    " ",
                    total === 1 ? "file" : "files"
                ]
            }),
            turn.changedPaths.map((path) => _jsxs("details", {
                className: "[&_summary]:cursor-pointer",
                onToggle: (event) => { if (event.currentTarget.open)
                    setOpened((before) => new Set(before).add(path)); },
                children: [
                    _jsx("summary", {
                        className: "truncate",
                        title: path,
                        children: path
                    }),
                    opened.has(path) && _jsx(FileDiff, {
                        load: load,
                        path: path
                    })
                ]
            }, path)),
            total > turn.changedPaths.length && _jsxs("span", {
                className: "text-[12px] text-subtext-0",
                children: [
                    "and ",
                    total - turn.changedPaths.length,
                    " more in the Git view"
                ]
            })
        ]
    });
}
