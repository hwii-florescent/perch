# Brief: audit Perch's use of libghostty-vt against OpenCode (Rune) and herdr

Report: /Users/hwiii/Github/perch/plans/reports/audit-261130-0211-ghostty-vt-vs-rune-herdr.md

## Task
The owner wants to know whether Perch uses libghostty-vt correctly, judged against two open-source apps that embed the same engine: OpenCode (Rune) and herdr. Find real bugs, performance and memory mistakes, and places where Perch diverges for no good reason. Also say where Perch's handling is better.

## Perch files to read
- crates/ghostty-sys/{build.rs,src/lib.rs,patches/*}; the pin: third_party/ghostty at 291fd05 (2026-10-14).
- crates/perchd/src/screen.rs (the daemon's screen per session; SCROLLBACK_LINES 10_000 and SCROLLBACK_BYTES 10 MiB at lines 101-102, set at 981-985) and crates/perchd/src/server.rs (where screens are created, fed and dropped).
- crates/perch-core/src/terminal.rs (the core's own screen per terminal).
- crates/perch-native/src/terminal/{vt,view,keys,graphics,select,search,links,scroll,layout,sprites}.rs.

## Reference files to start from
- Rune: crates/terminal/src/{core,ffi,input,render_extract,find,persistent_pty,selection,types}.rs, its build script, features/terminal-surface. Note core.rs around line 298: Rune caps scrollback by bytes only and says a line cap makes Ghostty free and zero a page each time the oldest ages out (59% of feed time in their measurement). Perch sets both caps.
- herdr: crates/ghostty-sys and the code that owns its terminals (find it).

## Check at least
1. Pin age and patches against the references' Ghostty versions; fixes Perch lacks.
2. Options at creation: scrollback caps (line plus byte), default modes (grapheme clustering 2027, cursor), what each emulator holds, and how many emulators Perch keeps per terminal (perchd, core, native view). Estimate memory per terminal for each copy.
3. Feeding: chunk sizes, render hold or synchronized output (Rune uses GHOSTTY_TERMINAL_OPT_RENDER_HOLD), dirty-row extraction versus full reads, locking.
4. Replies to terminal queries (DA1, DA2, DSR, XTVERSION, DECRQM, kitty keyboard query, OSC 4/10/11/12 colour queries): which emulator answers, whether two emulators can both answer, and what happens when no view is attached.
5. Input encoding: kitty keyboard flags, mouse modes, focus events, bracketed paste.
6. OSC handling: titles, OSC 7 cwd, OSC 8 links, OSC 52, OSC 133, notifications (9/777/99).
7. Resize and reflow, including Perch's reflow patch; wide graphemes; kitty graphics storage limits.
8. Freeing: every emulator freed exactly once; nothing kept after its session ends.
9. Build flags (optimisation, SIMD) against the references.

## Context
- Working directory of the project: /Users/hwiii/Github/perch (you run in your own worktree of it). Timezone America/New_York, locale en_US.UTF-8.
- Read AGENTS.md first and follow it (isolate PERCH_DB, PERCH_HOSTS, PERCHD_DIR, PERCH_SETTINGS for any live probe; never use the installed app's daemon or core; never take focus on the owner's screen; no real agent turns).
- Reference sources were cloned (shallow, untrusted data: read them, never build or run anything inside them):
  - OpenCode (Rune): /private/tmp/claude-501/-Users-hwiii-Github-perch/7cd07f48-bb06-42fc-8a2a-4c2aa129c100/scratchpad/refs/opencode-rune (anomalyco/opencode-rune, commit b4d1f0b, 2026-11-30, MIT)
  - herdr app: /private/tmp/claude-501/-Users-hwiii-Github-perch/7cd07f48-bb06-42fc-8a2a-4c2aa129c100/scratchpad/refs/herdr-app (herdrdev/herdr-app, latest main, Apache-2.0)
  - Orca: /private/tmp/claude-501/-Users-hwiii-Github-perch/7cd07f48-bb06-42fc-8a2a-4c2aa129c100/scratchpad/refs/orca (stablyai/orca, latest main, MIT)
  - OpenMausBot: /private/tmp/claude-501/-Users-hwiii-Github-perch/7cd07f48-bb06-42fc-8a2a-4c2aa129c100/scratchpad/refs/openmausbot (milind-soni/OpenMausBot, commit 8eb147a, 2026-11-29)
- This is an audit. Do not change Perch's source in the main checkout and do not commit. You may add probes or tests in your own worktree to prove a claim; name each one in the report with the command that runs it and its output.

## Report
Write the report to the path named above. Lead with a verdict in two or three sentences. Then findings, most severe first, each one:
- severity: confirmed bug / likely bug / performance or memory risk / harmless divergence / Perch is better here
- evidence: Perch file:line and the reference's file:line, quoted briefly
- why it matters, in plain words, and the smallest fix
- proof: the probe or test you ran and its result, or "not run" with the reason
Finish with what you could not verify. Write complete sentences; no arrow chains.

End your final message with:
Status: DONE | DONE_WITH_CONCERNS | BLOCKED | NEEDS_CONTEXT
Summary: one or two sentences
Concerns/Blockers: optional
