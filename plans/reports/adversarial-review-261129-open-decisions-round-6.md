# Adversarial review, round 6: open-decisions-on-main

**DO NOT MERGE — 1 blocker, 1 should-fix, 0 nits.** A Markdown preview still loses keyboard access to its file links when it rerenders without a change to the document.

Reviewed `f93fe824..5da0c8af` against the November 28 decisions. Source locations are at `5da0c8af`. Same-account escalation and threats already accepted in DECISIONS are out of scope.

## BLOCKER

1. **Markdown preview file links lose their tab stops on a normal rerender (round 5 keyboard finding).** The preview adds `tabindex` and the link role in an effect that only depends on `html`, but passes React a fresh `dangerouslySetInnerHTML` object on every render (`packages/web/src/components/WorkspaceMarkdownPreview.tsx:74–78,100–104`). React replaces the anchors even when the HTML string is unchanged; the effect does not rerun. For example, use the editor toolbar’s **Wrap** toggle while Preview is selected, then Tab into the preview. The editor subscribes to Wrap and rerenders the same preview (`packages/web/src/sdk.ts:423,449; packages/web/src/stock-ui/files/files.tsx:656,683`), and the local file links are skipped again. I confirmed with the exact component and React in jsdom that an unchanged-content parent rerender replaces the anchors, drops both attributes, and leaves the new anchors unable to take focus. The same replacement happens when the preview itself displays a link error. The new test dispatches keys against the first render and does not exercise either rerender (`packages/web/src/components/WorkspaceViewers.test.tsx:291–325`). **Fix:** Keep the injected markup stable across unrelated renders, and give the sanitized anchors their semantics as part of their insertion. Add a regression that focuses a local link and activates it after an unchanged-content rerender. Keep its target inert.

## SHOULD-FIX

1. **An unusually late remote Run reply can still leave an invisible approval.** The hub does not forward an in-flight cancel until it sees `WorkspaceRunAsked`; a later abandonment prunes entries more than five minutes old (`crates/perch-core/src/hub/runtime.rs:41–42,413–421,682–692,729–737,896–909`). If the remote’s folder lookup is stalled (for example on a network mount), the user gives up, a later abandonment prunes the entry, and then the lookup completes on the same socket, the hub drops the reply without cancelling the approval. Nothing runs, but the approval occupies a remote slot. This is separate from the round-5 lock races and requires an unusually long delay and another abandonment. **Fix:** Send in-flight cancels promptly to cores that reserve the slot before resolving, while preserving late cancellation for older peers, or make abandoned approvals expire at the core. Test a reply after the current pruning horizon.

## Round 5 disposition and checks

- The reported lock gaps are closed: reply publication, pending cancellation, the timer, and browser departure use the same hub lock for their transitions. The direct handler reserves a slot before spawning the resolver; cancellation removes it before it can be held. The new race and core state tests passed.
- Chat file links take focus and activate through the click path in the targeted tests. Markdown preview activation works on initial render, but the blocker above means the keyboard finding is not fully fixed. A root workspace now sends `/` as the base for a top-level document. Plain `:12` at the end of a `file:` URL remains a line number; `%3A12` remains part of the filename.
- `git diff --check` passed. At the exact revision in the existing branch worktree, 156 targeted web tests and 19 Rust tests passed. The web suite emitted jsdom canvas and React `act` warnings. The separate jsdom check reproduced the preview focus loss without opening a window. No product source was edited; no installed daemon or live agent turns were used.
- Real-system Tauri/WKWebView keyboard hand-off, Finder, and RTL rendering remain out of scope and unverified; the platform gate stays open.

**DO NOT MERGE.**
