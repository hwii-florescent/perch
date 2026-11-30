// @vitest-environment jsdom
import { expect, it } from "vitest";
import type { GitDiffFile, GitDiffLine } from "@perch/sdk";
import { allFilesLabel, diffTotals, fileSignature, firstMatch, stepFile, focusedFile, headerTitle, isAgentSession, isNotRepository, naturalCompare, railWidthFor, sessionLabel, treeRows, treeWindow } from "./review";

/** A 50,000-line file whose lines count every read of their text. */
function bigFile(): { file: GitDiffFile; reads: () => number } {
  let reads = 0;
  const lines: GitDiffLine[] = Array.from({ length: 50_000 }, (_, i) => ({
    kind: "addition",
    newLine: i + 1,
    get content() { reads += 1; return `line ${i} of a vendored lockfile, about sixty characters long`; },
  }));
  const file: GitDiffFile = {
    oldPath: "Cargo.lock",
    newPath: "Cargo.lock",
    status: "modified",
    isBinary: false,
    hunks: [{ oldStart: 1, oldCount: 0, newStart: 1, newCount: lines.length, header: "@@ -1,0 +1,50000 @@", lines }],
  };
  return { file, reads: () => reads };
}

it("signs a big file from the core's source revisions without reading its lines", () => {
  const { file, reads } = bigFile();
  const revisions = { "Cargo.lock:old": "r1", "Cargo.lock:new": "r2" };
  const signature = fileSignature(file, revisions);
  expect(reads()).toBe(0);
  expect(fileSignature(file, { ...revisions, "Cargo.lock:new": "r3" })).not.toBe(signature);
});

it("falls back to hashing the diff's text when a side has no revision", () => {
  const { file, reads } = bigFile();
  const signature = fileSignature(file, { "Cargo.lock:old": "r1" });
  expect(reads()).toBe(50_000);
  expect(fileSignature(file)).toBe(signature);
});

it("draws a long changes tree only around the view, so a first draw stays inside the native render budget", () => {
  // About half a millisecond of the native client's 50 ms render budget per row: a first draw of 162 changed files
  // (the 24-row guess before measuring) must draw a few dozen rows, not all of them.
  expect(treeWindow(162, 0, 24, 8)).toEqual({ start: 0, end: 40 });
  // A tall drawer, measured: still a bounded window that covers the view.
  const { start, end } = treeWindow(1000, 500, 40, 8);
  expect(start).toBeLessThanOrEqual(500);
  expect(end).toBeGreaterThanOrEqual(540);
  expect(end - start).toBeLessThanOrEqual(64);
  // A short list is drawn whole, even when the view could not be measured (a view of no rows).
  expect(treeWindow(5, 0, 24, 8)).toEqual({ start: 0, end: 5 });
  expect(treeWindow(34, 0, 0, 8)).toEqual({ start: 0, end: 34 });
});

it("says how many of the changed paths a working tree or staged comparison shows, so the counts agree", () => {
  expect(allFilesLabel(32, 33, "workingTree")).toBe("All files · 32 of 33");
  expect(allFilesLabel(33, 33, "workingTree")).toBe("All files · 33");
  // Another comparison is not the rail's set of paths: no claim about it.
  expect(allFilesLabel(7, 33, "head")).toBe("All files · 7");
});

it("offers only agents as review targets and names each once", () => {
  expect(isAgentSession({ id: "a", title: "Terminal", agent: "terminal" })).toBe(false);
  expect(isAgentSession({ id: "b", title: "Fix the build", agent: "claude" })).toBe(true);
  expect(sessionLabel({ id: "b", title: "Fix the build", agent: "claude" })).toBe("Fix the build · claude");
  expect(sessionLabel({ id: "c", title: "Claude", agent: "claude" })).toBe("Claude");
});

it("the header's tooltip names the workspace and the chosen session, never an id", () => {
  expect(headerTitle("perch", { id: "1dfaaee1-a03c", title: "Fix the build", agent: "claude" })).toBe("perch · Fix the build · claude");
  expect(headerTitle("perch")).toBe("perch");
  expect(headerTitle(undefined)).toBe("Workspace");
});

it("shows the file a host asked for once the diff holds it, and only once per request", () => {
  const changed = (path: string): GitDiffFile => ({ oldPath: path, newPath: path, status: "modified", isBinary: false, hunks: [] });
  const files = [changed("src/a.rs"), changed("src/b.rs")];
  const focus = { path: "src/b.rs", seq: 1 };
  // The diff has not arrived: nothing yet, and the request is not spent.
  expect(focusedFile(focus, 0, [])).toBeUndefined();
  expect(focusedFile(focus, 0, files)).toBe("src/b.rs");
  // Shown: a diff refresh does not scroll back to it; a new request for the same file does.
  expect(focusedFile(focus, 1, files)).toBeUndefined();
  expect(focusedFile({ ...focus, seq: 2 }, 1, files)).toBe("src/b.rs");
  // No request, or a file that did not change: nothing to show.
  expect(focusedFile(undefined, 0, files)).toBeUndefined();
  expect(focusedFile({ path: "src/c.rs", seq: 3 }, 0, files)).toBeUndefined();
});

it("sorts changed paths by their numbers, not letter by letter, in the rail's tree", () => {
  expect(["module_10.ts", "module_2.ts", "module_1.ts", "a.ts"].sort(naturalCompare)).toEqual(["a.ts", "module_1.ts", "module_2.ts", "module_10.ts"]);
  expect(["v1.10", "v1.9", "v1.2"].sort(naturalCompare)).toEqual(["v1.2", "v1.9", "v1.10"]);
  const entry = (path: string) => ({ path, status: "modified", staged: false }) as never;
  const rows = treeRows(["src/module_10.ts", "src/module_2.ts", "src/module_1.ts", "dir_10/x.ts", "dir_9/x.ts"].map(entry), new Set(), "");
  expect(rows.map((row) => row.name)).toEqual(["dir_9", "x.ts", "dir_10", "x.ts", "src", "module_1.ts", "module_2.ts", "module_10.ts"]);
});

it("Enter in the filter reveals the first matching file in the tree's order, folders first", () => {
  const entry = (path: string) => ({ path, status: "modified", staged: false }) as never;
  const entries = ["zeta.ts", "src/Module_b.ts", "src/module_a.ts", "docs/module.md"].map(entry);
  // Folders come before files and each level is sorted, so docs/ wins over the root's files; the match is case-blind.
  expect(firstMatch(treeRows(entries, new Set(), "MODULE"))).toBe("docs/module.md");
  expect(firstMatch(treeRows(entries, new Set(), "src/"))).toBe("src/module_a.ts");
  // A folded folder does not hide a match while a filter is typed.
  expect(firstMatch(treeRows(entries, new Set(["docs/"]), "module.md"))).toBe("docs/module.md");
  expect(firstMatch(treeRows(entries, new Set(), "nothing"))).toBeUndefined();
});

it("sums the rail header's totals over every file shown", () => {
  expect(diffTotals(new Map([["a", { added: 3, removed: 1 }], ["b", { added: 0, removed: 4 }]]))).toEqual({ added: 3, removed: 5 });
  expect(diffTotals(new Map())).toEqual({ added: 0, removed: 0 });
});

it("tells a folder with no repository from another failed Git read", () => {
  expect(isNotRepository("The status could not be read: git failed with status Some(128): fatal: not a git repository (or any of the parent directories): .git")).toBe(true);
  expect(isNotRepository("The Git request timed out. Check the host connection and try again.")).toBe(false);
  expect(isNotRepository(undefined)).toBe(false);
});

it("keeps the rail between 200 px and 272 px, at most 60% of the review", () => {
  expect(railWidthFor(1400)).toBe(272);
  expect(railWidthFor(400)).toBe(240);
  expect(railWidthFor(250)).toBe(200);
});

it("steps through the files in the rail's order, wrapping both ways", () => {
  const order = ["docs/a.md", "src/b.ts", "src/c.ts"];
  expect(stepFile(order, "src/b.ts", 1)).toEqual({ path: "src/c.ts", position: 3 });
  expect(stepFile(order, "src/c.ts", 1)).toEqual({ path: "docs/a.md", position: 1 });
  expect(stepFile(order, "docs/a.md", -1)).toEqual({ path: "src/c.ts", position: 3 });
  // From no file, or one that left the diff: the first going forward, the last going back.
  expect(stepFile(order, undefined, 1)).toEqual({ path: "docs/a.md", position: 1 });
  expect(stepFile(order, "gone.rs", -1)).toEqual({ path: "src/c.ts", position: 3 });
  // A single file stays put; no files, nothing.
  expect(stepFile(["only.rs"], "only.rs", 1)).toEqual({ path: "only.rs", position: 1 });
  expect(stepFile([], undefined, 1)).toBeUndefined();
});
