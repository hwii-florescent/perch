// @vitest-environment jsdom
import { expect, it } from "vitest";
import type { GitDiffFile, GitDiffLine } from "@perch/sdk";
import { allFilesLabel, fileSignature, focusedFile, headerTitle, isAgentSession, naturalCompare, sessionLabel, treeRows, treeWindow } from "./review";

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
