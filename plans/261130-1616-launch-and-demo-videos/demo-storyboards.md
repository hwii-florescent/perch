# Demo storyboards

Each flow proves one claim from [plan.md](plan.md) and lasts 15 to 40 seconds. Times are approximate. Captions are the on-screen text; keep each under about 8 words.

**Tracks:**
- **A:** headless, rendered from a script with recorded terminal bytes.
- **B:** a real screen session, which needs the owner.

**Common setup:**
- A demo repository: a small public open-source app with a real bug to fix.
- Dark theme, larger font, a fixed 1600 by 1000 window.
- No personal data on screen.

## 1. Quit mid-turn, nothing changes (claim: Exact) · Track A, with a Track B take for the hero

- **Setup:** Claude Code mid-refactor in one pane, Codex running tests in a split, htop in a third tab.
- **Beats:**
  - 0-4 s: the three panes working. Caption: "Three agents, mid-task."
  - 4-7 s: Cmd-Q, and the window is gone. Caption: "Quit."
  - 7-10 s: reopen. The same panes, cursor, colours and scrollback; htop's full screen intact. Caption: "Same screens. Still running."
  - 10-15 s: zoom on Claude's output still streaming. Caption: "Ghostty's engine keeps every screen exact."
- **Proof line in the description:** perchd owns the processes and repaints from libghostty-vt.
- **Avoid:** don't claim others lose agents; Orca and Paradev don't.

## 2. The chat is your real CLI (claim: Real) · Track A

- **Setup:** a project with a custom slash command and a hook (for example a pre-commit check the hook runs).
- **Beats:**
  - 0-5 s: Claude Code in its terminal; run `/fix-tests`. Caption: "Your Claude Code, your commands."
  - 5-12 s: switch to Chat on the same session; the same turn reads as a conversation. Caption: "Chat is the same session."
  - 12-20 s: the hook's output appears in both views. Caption: "Hooks, skills, plugins: unchanged."
  - 20-25 s: type a follow-up in Chat, and it shows up in the terminal. Caption: "One process. Two views."
- **Gate:** none.

## 3. Light (claim: Light) · composition from benchmark data, plus a Track B shot

- **Setup:** phase 2's published numbers.
- **Beats:**
  - 0-6 s: ten agents working in Perch. Caption: "Ten agents."
  - 6-16 s: animated bars of footprint and CPU, Perch against the Electron peers, with their versions in small type. Caption: the measured ratio, verbatim.
  - 16-20 s: the command to rerun the benchmark. Caption: "Rerun it yourself."
- **Gate:** phase 2 is done. No number appears before it is measured.

## 4. One task, three providers · Track A

- **Setup:** a Claude lead session with a task that splits naturally (backend fix, tests, docs).
- **Beats:**
  - 0-6 s: the lead plans and runs `perch spawn` for Codex and Pi sub-sessions. Caption: "A Claude lead starts Codex and Pi."
  - 6-14 s: the sidebar shows the stack with live status; switch through the three. Caption: "Each in its real CLI."
  - 14-20 s: receipts come back to the lead. Caption: "Results come back with receipts."

## 5. Review and send back · Track A

- **Setup:** an agent has finished a change across 6 files.
- **Beats:**
  - 0-6 s: open Review; the rail with totals, and the diff with syntax colour. Caption: "Review what changed."
  - 6-14 s: select lines and write a note; it is sent to the agent explicitly. Caption: "Send a note to the agent."
  - 14-22 s: the agent's fix appears; commit and push from Perch. Caption: "Commit and push. No context switch."

## 6. Reclaim disk space · Track A on a fixture, or Track B on a real machine with the owner's approval

- **Setup:** several old Rust and Node projects with `target/` and `node_modules`.
- **Beats:**
  - 0-5 s: open Storage; the scan lists rebuildable leftovers with sizes. Caption: "Rebuildable leftovers, found by fixed rules."
  - 5-12 s: an item in use shows a lock with its reason. Caption: "Anything in use stays locked."
  - 12-18 s: approve, and the space is freed. Caption: "Deleted only when you approve."
- **Note:** this is the broadest-appeal clip; good for X.

## 7. Your phone, no account · Track B

- **Setup:** the phone on the same LAN or tailnet; an agent asking a question.
- **Beats:**
  - 0-6 s: pair by QR on the desktop. Caption: "No account. Your network."
  - 6-14 s: the phone shows the desktop's tabs; answer the agent's question. Caption: "Answer from your phone."
  - 14-18 s: the desktop terminal continues. Caption: "Same session."

## 8. A message becomes a session · Track A with mocked services, after the bots gates

- **Beats:**
  - 0-6 s: a Slack message mentions the bot. Caption: "A Slack message…"
  - 6-14 s: a session appears in the sidebar and works in its terminal. Caption: "…becomes a session you can watch."
  - 14-20 s: take over in the terminal, then the reply posts to the thread. Caption: "Take over any time."
- **Gate:** the two bots audit fixes in plan phase 1.

## 9. Remote that survives · Track B, after D3

- **Beats:**
  - 0-6 s: an agent on a Linux host over SSH. Caption: "Agents on your server."
  - 6-12 s: close the laptop lid, or drop Wi-Fi. Caption: "Laptop sleeps."
  - 12-20 s: reopen; it reattaches and the agent kept working. Caption: "It kept working."
- **Gate:** D3 passes on a real Linux host. Until then this clip is not made.

## Hero video (60 to 90 seconds)

1. Flow 1, short (Exact).
2. Flow 2, short (Real).
3. Flow 3 (Light).
4. Flow 4 or 5, whichever reads better.
5. End card: the one line, "GPL-3.0 · no account · macOS", and the install link.
