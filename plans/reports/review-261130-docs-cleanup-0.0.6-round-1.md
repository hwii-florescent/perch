The branch is docs-only and the owner’s decision record is intact. The release draft still overstates several guarantees, and the roadmap reintroduces limits that `main` removed.

### Findings, most severe first

1. **Blocker — `plans/reports/release-notes-v0.0.6.md:40`, `docs/ROADMAP.md:82`: “No network” is not true on every client.** `crates/perch-core/src/visuals.rs:415–424` records an accepted exception on WebKit web clients; the native view disables the affected browser features. Someone opening an agent’s HTML card on a paired phone could rely on a network-isolation guarantee that only holds for the native view.

2. **Important — `docs/ROADMAP.md:281–282,299`: The current summary resurrects removed sub-session limits.** `51dcb5da` removed the eight-per-run total, and `docs/ARCHITECTURE-AGENTS.md:214–218` records that automatic lead wakes are no longer capped. A maintainer could reject a valid ninth sequential child or restore a wake limit the owner removed. Keep those figures in the dated archive, not the current summary.

3. **Important — `plans/reports/release-notes-v0.0.6.md:45`, `docs/ROADMAP.md:84`: Setup does not run in every new worktree.** It runs for local checkouts when the person leaves the setup command selected, or for agent-created checkouts when the Project’s switch is on. The hub strips setup from remote requests. A user following the notes could create a remote checkout and expect dependencies to have been installed.

4. **Important — `plans/reports/release-notes-v0.0.6.md:15–18,31,51`, `docs/ROADMAP.md:79`: Keyboard and link behavior is too broad.** Space does not activate a normal focused link; Return does. Escape returns focus to the pane only when there is nothing to dismiss. The phone opens links externally, and a terminal program that requests mouse events keeps a plain click. A keyboard-only user pressing Space on a link, or a tmux user plain-clicking one, would not get the advertised result.

5. **Important — `plans/reports/release-notes-v0.0.6.md:24–25`: The browser notes omit exceptions users can hit.** A Project’s Allow can end before quitting, including on Stop or when the granting window loses its connection. Nonlocal screenshots **and PDFs** have a separate per-site, per-run approval; a fresh agent page does not share or retain logins. A user who closes the granting window or opens a fresh page can be asked again or find themselves signed out.

6. **Important — `docs/PUBLIC-ALPHA.md:8–12,354–355,404`: Release status is incomplete and partly wrong.** The refresh omits the token fix, the cheaper heap check, and the browser status through 10D. GitHub shows checksums for `perch-core`, not `perchd`; the v0.0.3 and v0.0.4 drafts have no notes. The evidence supports “no candidate has demonstrated all gates,” not “none passes.” As written, a verifier could look for daemon checksums or gate results that do not exist.

7. **Important — `docs/BROWSER-INTEGRATION.md:6–8,21–26,252–256`, `docs/ROADMAP.md:346–348`: Current directions still send contributors back to old work.** The browser plan says all implementation phases await approval and tells readers to start in Tauri, despite the native implementation and the decision to retire Tauri. The roadmap also lists narrow Git and dropdown toggling as unfinished, but the linked release-readiness plan marks them done. A contributor could fix the wrong client or reopen completed work.

8. **Important — `docs/ARCHITECTURE.md:371`, `docs/ROADMAP.md:103–104`, `docs/ORCA-PARITY.md:27`, `docs/NATIVE-UI-PARITY.md:108`: Shipped features still read as missing.** Context Bridge can send directly to Codex, Pi and OMP as well as Claude; HTML visuals shipped separately from `perch-ui` blocks. These lines could lead a contributor to build a duplicate send path or mark HTML cards unsupported.

9. **Important — `docs/archive/ROADMAP-2026-11.md:181`, `docs/archive/UI-UX-DIRECTION-2026-10.md:46`, `docs/archive/PRODUCT-STRATEGY-2026-10.md:54–58`: Some archived text changed beyond link rebasing.** The roadmap replaces an original source path with a shortened name and “(gone)”; the other archives strip link destinations, including working ones. Someone tracing the original research loses the exact historical path or cannot follow a source that still exists.

10. **Important — `plans/reports/release-notes-v0.0.6.md:65,74,77–78`: The first-launch instructions and carried-over limits need qualification.** On macOS 15 and later, right-click → Open is no longer the override for an unnotarized app. No v0.0.6 artifact was available to verify Linux or remote-host install status, and the 400 MB figure was not remeasured. The unchanged Ghostty pin supports carrying over the OSC 8 issue, but the evidence is for terminal **repaint** on reattach or reopen, not every redraw.

11. **Nit — `docs/ROADMAP.md:68`, `docs/ORCA-PARITY.md:36`, `plans/reports/release-notes-v0.0.6.md:11`: Bot lifecycle wording is too absolute.** A stopped bot with pending work can open its session instead of Settings. “Always-running” and “until you press Stop” also imply the process cannot exit on its own. The verified change is that **closing the tab does not stop the bot**.

12. **Nit — `docs/TESTING.md:409`: The split shrank the default long-document fixture.** `UI-UX-DIRECTION.md` is now about 29 KB, not 106 KB, and the other default document also shrank. Running the documented command no longer exercises the original document sizes; the docs can point to a longer archived input via `PERCH_MD_FILES` without changing code.

### Checks completed

- Ran the requested diff and logs against `main` at `2e9eb2fc`. The branch changes 23 files, all under `docs/` except the authorized release draft. The worktree is clean. No files were changed and no runtime tests were run.
- Compared the decision text line by line and reconstructed `main:docs/DECISIONS.md` from the retained text and the five archived entries. The reconstructed file matched the original Git blob exactly.
- The four split-out docs preserve the moved text apart from separator blank lines. The archive exceptions are listed above. All relative links and explicit anchors checked in `AGENTS.md` and `docs/*.md` resolve. The named code references are still findable through the split-doc pointers; `crates/perchd/src/lib.rs:1` already cited a nonexistent numbered `§3` on `main`.
- The code and history support the core status updates: bots, native keyboard navigation, browser work through 10D, the token fix, and the cheaper heap **check**. The heap measurement does not establish that every Tab press is faster. Both `do` verbs and the owner’s keyboard check remain open; the December 10 frame deferral comes from the review brief. The proposed download filenames match the release workflow patterns, but the actual v0.0.6 assets remain unverified.

VERDICT: REQUEST_CHANGES
