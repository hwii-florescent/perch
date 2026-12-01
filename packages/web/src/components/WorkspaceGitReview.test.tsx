// @vitest-environment jsdom

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { sessionLabel, WorkspaceGitReview, type WorkspaceGitReviewProps } from "../stock-ui/review/review";
import { chooseDropdown, openDropdown } from "./ui/selectTesting";
import { resetResourceStateForTest } from "../resourceState";
import { EMPTY_GIT_REVIEW_STATE, useWorkspaceGitReviewStore } from "../gitReviewStore";
import type {
  GitDiffSnapshot,
  GitStatusSnapshot,
  ReviewBatchPreview,
  ReviewComment,
  WorkspaceGitReviewActions,
} from "./gitReviewModels";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const status: GitStatusSnapshot = {
  workspaceId: "workspace-test",
  root: "/tmp/review",
  branch: "main",
  head: "head-revision",
  entries: [{ path: "src/main.ts", index: "modified", worktree: "modified", staged: false, unstaged: true }],
  dirty: true,
  conflicted: false,
};

const diff: GitDiffSnapshot = {
  workspaceId: "workspace-test",
  target: { kind: "workingTree" },
  sourceRevision: "source-revision",
  files: [{
    oldPath: "src/main.ts",
    newPath: "src/main.ts",
    status: "modified",
    isBinary: false,
    hunks: [{
      oldStart: 1,
      oldCount: 1,
      newStart: 1,
      newCount: 1,
      header: "@@ -1 +1 @@",
      lines: [{ kind: "addition", content: "new anchor", newLine: 1 }],
    }],
  }],
  hunkCount: 1,
  truncated: false,
};

const receipt = {
  previewId: "preview-1",
  operation: "discard",
  workspaceId: "workspace-test",
  paths: ["src/main.ts"],
  status,
  expiresAt: Date.now() + 60_000,
};

const comment: ReviewComment = {
  id: "comment-1",
  workspaceId: "workspace-test",
  path: "src/main.ts",
  base: { kind: "workingTree" },
  baseRevision: "source-revision",
  side: "new",
  range: { start: 1, end: 1 },
  body: "Please keep this anchor stable.",
  anchor: {
    path: "src/main.ts",
    side: "new",
    base: { kind: "workingTree" },
    baseRevision: "source-revision",
    range: { start: 1, end: 1 },
    before: [],
    selected: ["new anchor"],
    after: [],
  },
  status: "unresolved",
  anchorConfidence: "exact",
  createdAt: Date.now(),
  updatedAt: Date.now(),
  version: 1,
};

const packet: ReviewBatchPreview = {
  packetId: "packet-1",
  idempotencyKey: "packet-key",
  sendOperationId: "send-1",
  workspaceId: "workspace-test",
  targetSessionId: "session-target",
  currentRevision: "source-revision",
  comments: [{
    commentId: comment.id,
    version: comment.version,
    path: comment.path,
    side: comment.side,
    range: comment.range,
    body: comment.body,
    snippetBefore: [],
    snippet: ["new anchor"],
    snippetAfter: [],
    anchorConfidence: "exact",
  }],
  markdown: "# Review packet\n",
};

function actions(overrides: Partial<WorkspaceGitReviewActions> = {}): WorkspaceGitReviewActions {
  return {
    refreshStatus: vi.fn(() => "status-request"),
    selectAgentSession: vi.fn(),
    loadDiff: vi.fn(() => "diff-request"),
    loadDiffFile: vi.fn(() => null),
    stage: vi.fn(),
    unstage: vi.fn(),
    discardPreview: vi.fn(async () => receipt),
    discard: vi.fn(),
    commitPreview: vi.fn(async () => null),
    commit: vi.fn(),
    listComments: vi.fn(() => "comments-request"),
    listRefs: vi.fn(() => "refs-request"),
    createComment: vi.fn(),
    updateComment: vi.fn(),
    resolveComment: vi.fn(),
    deleteComment: vi.fn(),
    previewBatch: vi.fn(async () => packet),
    sendBatch: vi.fn(async () => null),
    ...overrides,
  };
}

function props(actionSet: WorkspaceGitReviewActions): WorkspaceGitReviewProps {
  return {
    workspaceId: "workspace-test",
    workspaceName: "Review",
    status,
    statusState: "ready",
    diff,
    diffState: "ready",
    comments: [],
    sessions: [{ id: "session-target", title: "Target session", agent: "claude" }],
    currentRevision: "source-revision",
    actions: actionSet,
  };
}

let root: Root | null = null;
let host: HTMLDivElement | null = null;

async function render(nextProps: WorkspaceGitReviewProps): Promise<void> {
  if (!host) {
    host = document.createElement("div");
    document.body.appendChild(host);
  }
  if (!root) root = createRoot(host);
  // The screen's props and its `DiffView` read one store in the app (`useGitReview`); here the props are the truth.
  useWorkspaceGitReviewStore.setState((state) => ({
    workspaces: {
      ...state.workspaces,
      [nextProps.workspaceId]: { ...EMPTY_GIT_REVIEW_STATE, diff: nextProps.diff ?? null, diffState: nextProps.diffState, comments: nextProps.comments },
    },
  }));
  await act(async () => {
    root?.render(<WorkspaceGitReview {...nextProps} />);
  });
}

afterEach(async () => {
  if (root) {
    await act(async () => root?.unmount());
  }
  root = null;
  host?.remove();
  host = null;
  document.body.innerHTML = "";
  resetResourceStateForTest();
});

/** Replaces the view, as a code reload, a swap to a clone, a released hidden copy or the phone/desktop breakpoint do. */
async function replaceView(nextProps: WorkspaceGitReviewProps): Promise<void> {
  await act(async () => root?.unmount());
  root = null;
  await render(nextProps);
}

describe("review state the host keeps for the workspace", () => {
  it("keeps the commit message, the comment draft and a prepared packet when the view is replaced", async () => {
    const actionSet = actions();
    await render({ ...props(actionSet), comments: [comment] });
    const commit = document.querySelector<HTMLInputElement>('input[placeholder="Describe the change"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(commit, "Fix the anchor");
      commit.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => {
      (document.querySelector('[data-testid="git-review-preview"]') as HTMLButtonElement).click();
      await Promise.resolve();
    });
    expect(document.querySelector('[data-testid="git-review-packet"]')).not.toBeNull();
    await replaceView({ ...props(actionSet), comments: [comment] });
    expect(document.querySelector<HTMLInputElement>('input[placeholder="Describe the change"]')!.value).toBe("Fix the anchor");
    expect(document.querySelector('[data-testid="git-review-packet"]')?.textContent).toContain(packet.packetId);
    expect(actionSet.previewBatch).toHaveBeenCalledTimes(1);
  });

  it("does not send a packet twice when the view is replaced while it is in flight", async () => {
    let settle!: (value: null) => void;
    const actionSet = actions({ sendBatch: vi.fn(() => new Promise<null>((resolve) => { settle = resolve; })) });
    await render({ ...props(actionSet), comments: [comment] });
    await act(async () => {
      (document.querySelector('[data-testid="git-review-preview"]') as HTMLButtonElement).click();
      await Promise.resolve();
    });
    await act(async () => (document.querySelector('[data-testid="git-review-send"]') as HTMLButtonElement).click());
    await replaceView({ ...props(actionSet), comments: [comment] });
    const send = document.querySelector('[data-testid="git-review-send"]') as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    await act(async () => send.click());
    expect(actionSet.sendBatch).toHaveBeenCalledTimes(1);
    // The answer reaches the replaced view: the shared state, not the view that sent it, settles.
    await act(async () => { settle(null); });
    expect((document.querySelector('[data-testid="git-review-send"]') as HTMLButtonElement).disabled).toBe(false);
    expect(actionSet.sendBatch).toHaveBeenCalledWith(packet.packetId, packet.sendOperationId);
  });
});

describe("WorkspaceGitReview interaction truthfulness", () => {
  it("selects one file; the diff scrolls down and each file sideways on its own", async () => {
    const actionSet = actions();
    const twoFileDiff: GitDiffSnapshot = {
      ...diff,
      files: [
        ...diff.files,
        { ...diff.files[0]!, oldPath: "src/other.ts", newPath: "src/other.ts" },
      ],
    };
    await render({ ...props(actionSet), diff: twoFileDiff });
    // Beside the rail its tree picks the file: the file picker comes with the rail shut.
    await act(async () => document.querySelector<HTMLButtonElement>('[data-testid="git-rail-toggle"]')?.click());

    const picker = document.querySelector('[data-testid="git-diff-file-select"]');
    expect(picker).not.toBeNull();
    if (!picker) throw new Error("missing narrow diff file picker");
    await chooseDropdown(picker, "src/other.ts");

    const editor = document.querySelector('[data-testid="git-diff"]');
    expect(editor?.className).toContain("overflow-y-auto");
    expect(editor?.className).toContain("overflow-x-hidden");
    expect(editor?.querySelector('[data-testid="git-diff-file-body"]')?.className).toContain("overflow-x-auto");
    expect(editor?.querySelectorAll("article")).toHaveLength(1);
    expect(editor?.textContent).toContain("src/other.ts");
    expect(editor?.textContent).not.toContain("src/main.ts");
    const line = editor?.querySelector<HTMLElement>('[data-testid="git-diff-line"]');
    expect(line?.className).toContain("min-w-max");
    expect(line?.querySelector("code")?.className).toContain("overflow-visible");
    expect(line?.querySelector("code")?.className).not.toContain("overflow-x-auto");
  });

  it("a file in the tree scrolls the diff to it and keeps every file", async () => {
    const scrolled: string[] = [];
    Element.prototype.scrollIntoView = function (this: Element) { scrolled.push(this.getAttribute("data-file-path") ?? ""); };
    const actionSet = actions();
    await render(props(actionSet));

    const file = document.querySelector<HTMLButtonElement>('[data-testid="git-status"] [role="treeitem"] button:not([aria-expanded])');
    await act(async () => file?.click());
    await act(async () => file?.click());
    expect(scrolled).toEqual(["src/main.ts", "src/main.ts"]);
    expect(actionSet.loadDiff).not.toHaveBeenCalledWith(expect.anything(), "src/main.ts", expect.anything());
  });

  it("keeps one vertical scroller per column: no notes shows no notes bar, and narrow shows the files or the diff", async () => {
    await render(props(actions()));
    // With no notes there is nothing to send: no bar, no picker, no Preview.
    expect(document.querySelector('[data-testid="git-review-panel"]')).toBeNull();
    expect(document.querySelector('[data-testid="git-review-preview"]')).toBeNull();
    expect(document.querySelector('[data-testid="git-review-session"]')).toBeNull();

    // Narrow: the review is 500 px wide.
    const measure = vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({ width: 500, height: 600, x: 0, y: 0, top: 0, left: 0, right: 500, bottom: 600, toJSON: () => ({}) } as DOMRect);
    Element.prototype.scrollIntoView = () => {};
    try {
      await replaceView(props(actions()));
      expect(document.querySelector('[data-testid="git-status"]')?.getAttribute("aria-hidden")).toBe("true"); // kept mounted, hidden, so its scroll survives
      expect(document.querySelector('[data-testid="git-diff"]')).not.toBeNull();
      await act(async () => document.querySelector<HTMLButtonElement>('[data-testid="git-rail-toggle"]')?.click());
      expect(document.querySelector('[data-testid="git-status"]')?.hasAttribute("aria-hidden")).toBe(false);
      expect(document.querySelector('[data-testid="git-diff"]')).toBeNull();
      const file = document.querySelector<HTMLButtonElement>('[data-testid="git-status"] [role="treeitem"] button:not([aria-expanded])');
      await act(async () => file?.click());
      expect(document.querySelector('[data-testid="git-status"]')?.getAttribute("aria-hidden")).toBe("true"); // kept mounted, hidden, so its scroll survives
      expect(document.querySelector('[data-testid="git-diff"]')).not.toBeNull();

      // Narrow, the list folds away under its count.
      await act(async () => document.querySelector<HTMLButtonElement>('[data-testid="git-rail-toggle"]')?.click());
      const list = document.querySelector('[data-testid="git-status"] [data-open]');
      const fold = document.querySelector<HTMLButtonElement>('[data-testid="git-status"] button[aria-expanded]');
      expect(list?.getAttribute("data-open")).toBe("true");
      await act(async () => fold?.click());
      expect(list?.getAttribute("data-open")).toBe("false");
      expect(fold?.getAttribute("aria-expanded")).toBe("false");
    } finally {
      measure.mockRestore();
    }
  });

  it("compares the branch with where it left main, and follows that point as the branch moves", async () => {
    const actionSet = actions();
    const branched: GitStatusSnapshot = { ...status, branch: "feature", ahead: 2, upstream: "origin/feature", branchBase: { name: "main", commit: "fork-1" } };
    await render({ ...props(actionSet), status: branched });
    // The header is the branch alone: its commit and upstream are in its tooltip, and no Dirty or Clean pill.
    expect(document.querySelector('[data-testid="git-branch"]')?.getAttribute("title")).toBe("head-rev · 2 ahead · tracks origin/feature");
    expect(document.querySelector('[data-testid="git-status-pill"]')).toBeNull();
    const picker = document.querySelector('[data-testid="git-diff-target"]')!;
    await chooseDropdown(picker, "branch");
    expect(actionSet.loadDiff).toHaveBeenLastCalledWith({ kind: "compare", base: "fork-1" }, undefined, expect.anything());
    expect(picker.textContent).toContain("Branch (main → feature)");
    await render({ ...props(actionSet), status: { ...branched, branchBase: { name: "main", commit: "fork-2" } } });
    expect(actionSet.loadDiff).toHaveBeenLastCalledWith({ kind: "compare", base: "fork-2" }, undefined, expect.anything());
    // No base any more (the default branch is gone): back to the working tree.
    await render({ ...props(actionSet), status: { ...branched, branchBase: undefined } });
    expect(actionSet.loadDiff).toHaveBeenLastCalledWith({ kind: "workingTree" }, undefined, expect.anything());
  });

  it("opens the comment composer inside the diff, under the selected line", async () => {
    const actionSet = actions();
    await render(props(actionSet));
    await act(async () => document.querySelector<HTMLElement>('[data-testid="git-diff-line"]')?.click());
    const composer = document.querySelector('[data-testid="git-diff"] [data-testid="git-comment-composer"]');
    expect(composer).not.toBeNull();
    expect(composer?.previousElementSibling?.getAttribute("data-testid")).toBe("git-diff-line");
    const body = document.querySelector<HTMLTextAreaElement>('[data-testid="git-comment-body"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(body, "Rename this");
      body.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const add = [...composer!.querySelectorAll("button")].find((button) => button.textContent?.startsWith("Add"));
    expect(composer?.querySelector('[data-testid="git-comment-target"]')?.textContent).toBe("→ Target session");
    await act(async () => add?.click());
    expect(actionSet.createComment).toHaveBeenCalledWith({ path: "src/main.ts", side: "new", start: 1, end: 1, body: "Rename this" });
    expect(document.querySelector('[data-testid="git-comment-composer"]')).toBeNull();
  });

  it("folds a file from its header, and marking it viewed folds it until its diff changes", async () => {
    const actionSet = actions();
    await render(props(actionSet));
    const lines = () => document.querySelectorAll('[data-testid="git-diff-line"]').length;
    const count = () => document.querySelector('[data-testid="git-viewed-count"]')?.textContent;
    // The viewed count is in the view menu.
    await act(async () => document.querySelector<HTMLButtonElement>('[data-testid="git-more"]')?.click());
    expect(lines()).toBe(1);
    await act(async () => document.querySelector<HTMLButtonElement>('[data-testid="git-file-fold"]')?.click());
    expect(lines()).toBe(0);
    await act(async () => document.querySelector<HTMLButtonElement>('[data-testid="git-file-fold"]')?.click());
    expect(lines()).toBe(1);

    await act(async () => document.querySelector<HTMLInputElement>('[data-testid="git-file-viewed"]')?.click());
    expect(count()).toBe("1/1 viewed");
    expect(lines()).toBe(0);
    // The same file with another change is no longer viewed.
    const changed: GitDiffSnapshot = { ...diff, files: [{ ...diff.files[0]!, hunks: [{ ...diff.files[0]!.hunks[0]!, lines: [{ kind: "addition", content: "newer anchor", newLine: 1 }] }] }] };
    await render({ ...props(actionSet), diff: changed });
    expect(count()).toBe("0/1 viewed");
    expect(document.querySelector<HTMLInputElement>('[data-testid="git-file-viewed"]')?.checked).toBe(false);
  });

  it("wraps long diff lines at the pane instead of scrolling sideways when asked", async () => {
    await render(props(actions()));
    const line = () => document.querySelector<HTMLElement>('[data-testid="git-diff-line"]');
    expect(line()?.className).toContain("min-w-max");

    await act(async () => document.querySelector<HTMLButtonElement>('[data-testid="git-more"]')?.click());
    const wrap = [...document.querySelectorAll<HTMLButtonElement>('[data-testid="git-tools"] [role="menuitemcheckbox"]')].find((item) => item.textContent?.includes("Wrap lines"));
    await act(async () => wrap?.click());
    expect(line()?.className).toContain("whitespace-pre-wrap");
    expect(line()?.className).not.toContain("min-w-max");
  });

  it("focuses the destructive confirmation and closes it with Escape", async () => {
    const actionSet = actions();
    await render(props(actionSet));

    const checkbox = document.querySelector('input[aria-label="Select src/main.ts"]') as HTMLInputElement;
    await act(async () => checkbox.click());
    await act(async () => {
      (document.querySelector('[data-testid="git-discard-preview"]') as HTMLButtonElement).click();
      await Promise.resolve();
    });

    const confirm = document.querySelector('[data-testid="git-confirm-action"]') as HTMLButtonElement | null;
    expect(confirm).not.toBeNull();
    if (!confirm) throw new Error("missing confirm action");
    expect(document.activeElement).toBe(confirm);

    const cancel = document.querySelector('[data-testid="git-cancel-action"]') as HTMLButtonElement;
    cancel.focus();
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }));
    });
    expect(document.activeElement).toBe(confirm);
    confirm.focus();
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true, shiftKey: true }));
    });
    expect(document.activeElement).toBe(cancel);

    await act(async () => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it("says what the notes bar sends, to which agent, and keeps Preview before any send", async () => {
    const actionSet = actions();
    await render({ ...props(actionSet), comments: [comment] });
    const picker = document.querySelector('[data-testid="git-review-panel"] [data-testid="git-session-picker"]');
    expect(picker?.textContent).toContain("Send 1 note to");
    expect(picker?.textContent).toContain("Claude · Target session");
    expect(document.querySelector('[data-testid="git-review-preview"]')?.textContent).toBe("Preview");
    // Nothing is sent from the bar itself: Preview prepares the packet, and Send is the packet's own button.
    expect(actionSet.sendBatch).not.toHaveBeenCalled();
    expect(sessionLabel({ id: "s", title: "codex", agent: "codex" })).toBe("Codex");
    expect(sessionLabel({ id: "s", title: "Fix the build", agent: "opencode" })).toBe("OpenCode · Fix the build");
    expect(sessionLabel({ id: "s", title: "zsh", agent: "terminal" })).toBe("zsh");
  });

  it("shows pending send until the server delivery result arrives", async () => {
    let settle!: (value: null) => void;
    const pending = new Promise<null>((resolve) => { settle = resolve; });
    const actionSet = actions({ sendBatch: vi.fn(() => pending) });
    await render({ ...props(actionSet), comments: [comment] });

    await act(async () => {
      (document.querySelector('[data-testid="git-review-preview"]') as HTMLButtonElement).click();
      await Promise.resolve();
    });
    expect(document.querySelector('[data-testid="git-review-packet"]')).not.toBeNull();
    expect(document.querySelector('[data-testid="git-review-send"]')?.textContent).toBe("Send 1 note to Claude · Target session");
    expect(actionSet.previewBatch).toHaveBeenCalledWith(expect.objectContaining({ targetSessionId: "session-target" }));

    await act(async () => {
      (document.querySelector('[data-testid="git-review-send"]') as HTMLButtonElement).click();
    });
    expect(document.body.textContent).toContain("Sending review packet");
    expect(document.body.textContent).not.toContain("Review send is");
    expect(actionSet.sendBatch).toHaveBeenCalledWith(packet.packetId, packet.sendOperationId);
    expect((document.querySelector('[data-testid="git-review-send"]') as HTMLButtonElement).disabled).toBe(true);

    await render({
      ...props(actionSet),
      comments: [comment],
      batchDelivery: {
        packetId: packet.packetId,
        sendOperationId: packet.sendOperationId,
        delivery: "queued",
        targetSessionId: packet.targetSessionId,
      },
    });
    expect(document.body.textContent).toContain("Waiting for the agent to receive the review packet…");
    expect(document.body.textContent).not.toContain("Sending review packet");
    await act(async () => { settle(null); });
    expect((document.querySelector('[data-testid="git-review-send"]') as HTMLButtonElement).disabled).toBe(false);
  });

  it("keeps comments from other diff targets out of inline placement", async () => {
    const actionSet = actions();
    const stagedComment: ReviewComment = {
      ...comment,
      id: "comment-staged",
      body: "This belongs to the staged source.",
      base: { kind: "staged" },
      baseRevision: "staged-revision",
      anchor: {
        ...comment.anchor,
        base: { kind: "staged" },
        baseRevision: "staged-revision",
      },
    };
    await render({ ...props(actionSet), comments: [comment, stagedComment] });

    expect(document.querySelectorAll('[data-testid="git-inline-comment"]')).toHaveLength(1);
    expect(document.querySelector('[data-testid="git-inline-comment"]')?.textContent).toContain(comment.body);
    const list = document.querySelector('[data-testid="git-review-list"]');
    expect(list?.textContent).toContain(stagedComment.body);
    expect(list?.textContent).toContain("Different target");
    expect(list?.querySelectorAll('[data-testid="git-review-list-comment"]')).toHaveLength(1);
  });

  it("keeps stale comments in the review list with their state", async () => {
    const actionSet = actions();
    const staleComment: ReviewComment = {
      ...comment,
      id: "comment-stale",
      status: "stale",
      anchorConfidence: "none",
      body: "This needs a deliberate reanchor.",
    };
    await render({ ...props(actionSet), comments: [staleComment] });

    expect(document.querySelectorAll('[data-testid="git-inline-comment"]')).toHaveLength(0);
    const list = document.querySelector('[data-testid="git-review-list"]');
    expect(list?.textContent).toContain(staleComment.body);
    expect(list?.textContent).toContain("stale anchor");
    expect(list?.querySelector('[data-testid="git-review-list-comment"]')).not.toBeNull();
  });
});

describe("binary files, pictures and files too large to show", () => {
  const sized = (path: string, oldSize: number, newSize: number) => ({ oldPath: path, newPath: path, status: "binary" as const, hunks: [], isBinary: true, oldSize, newSize });
  const many: GitDiffSnapshot = {
    ...diff,
    files: [
      sized("assets/font.woff", 1024, 2048),
      diff.files[0]!,
      sized("assets/logo.png", 300, 400),
      { oldPath: "big.ts", newPath: "big.ts", status: "modified", hunks: [], isBinary: false, tooLarge: true },
      { oldPath: "later.ts", newPath: "later.ts", status: "modified", hunks: [], isBinary: false, deferred: true },
    ],
  };

  it("draws other binaries as one-line rows at the end, pictures side by side, and the rest as one line each", async () => {
    const actionSet = actions();
    await render({ ...props(actionSet), diff: many });
    const view = document.querySelector('[data-testid="git-diff"]')!;
    const order = [...view.querySelectorAll<HTMLElement>("article[data-file-path]")].map((node) => node.dataset.filePath);
    expect(order.at(-1)).toBe("assets/font.woff");
    const row = view.querySelector('[data-testid="git-binary-row"]')!;
    expect(row.textContent).toContain("binary · 1 KB → 2 KB");
    expect(view.textContent).not.toContain("Binary content is not rendered");
    const images = [...view.querySelectorAll<HTMLImageElement>('[data-testid="git-image-pair"] img')];
    expect(images.map((image) => new URL(image.src).searchParams.get("side"))).toEqual(["old", "new"]);
    expect(new URL(images[0]!.src).pathname).toMatch(/git-blob$/);
    expect(view.querySelector('[data-testid="git-image-pair"]')?.textContent).toContain("Before · 300 B");
    const notes = [...view.querySelectorAll('[data-testid="git-file-note"]')].map((node) => node.textContent);
    expect(notes).toEqual(["Too large to show", "Loading…"]);
  });

  it("draws checkable menu rows with the check at the right end", async () => {
    await render(props(actions()));
    await act(async () => document.querySelector<HTMLElement>('[data-testid="git-more"]')?.click());
    const rows = [...document.querySelectorAll<HTMLElement>('[data-testid="git-tools"] [role="menuitemcheckbox"]')];
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(row.className).toContain("justify-between");
      expect(row.firstElementChild?.textContent).not.toContain("✓");
      if (row.getAttribute("aria-checked") === "true") expect(row.lastElementChild?.textContent).toBe("✓");
    }
  });

  it("describes each comparison under its name", async () => {
    await render(props(actions()));
    const options = await openDropdown(document.querySelector('[data-testid="git-diff-target"]')!);
    const text = (value: string) => options.find((option) => option.dataset.value === value)?.textContent;
    expect(text("workingTree")).toContain("Working treeEvery change not yet committed");
    expect(text("staged")).toContain("What the next commit will contain");
    expect(text("compare")).toContain("Compare with a branch, tag or commit you choose");
  });
});
