Perch is a native macOS workspace for the agent CLIs you already use. It runs your own Claude Code, Codex, Pi or OMP in real terminals beside files, review and preview. Terminals keep running when the app quits, and a phone can follow along over your own network. There is no account and no analytics.

This is an **alpha**. Expect rough edges; please report them in [GitHub Issues](https://github.com/hwii-florescent/perch/issues).

## What is new in 0.0.6

### Bots in the sidebar

- A **Bots** section sits above your Projects. Every bot you have saved has a row there, and you can start it, stop it or make a new one (the **+**) without opening Settings.
- A bot that is waiting for you, for example with a job card or a held reply, shows up in **Needs you** like any other agent. Its jobs are listed under the bot.
- Closing a bot's tab no longer stops the bot; stopping it is always your press of Stop.
- Bots, Projects and Quickchat each fold from their heading, and Perch remembers which are folded.
- **New session** and **Search sessions** now share one row at the top of the sidebar.

### Use the keyboard everywhere in the app

- **Tab** and **Shift-Tab** move through the buttons and fields of the sidebar, tab strip, Settings, dialogs and menus. **Return** presses the button or follows the link you are on, **Space** presses a button, and a clear focus ring shows where you are.
- **F6** and **Shift-F6** jump between the parts of the window: sidebar, tab strip, pane header, content, drawer and status bar. **Escape**, when there is nothing to cancel, gives the keyboard back to the pane you were in. A terminal, the editor or a web page that has the keyboard keeps Tab.
- F6 no longer reaches programs in a terminal unless you rebind it. Every command, F6 included, can be rebound in **Settings > Keyboard**.

### Your agents can use Perch's browser

- Agents can open and read pages in Perch's own browser, click, type, drag and press keys, wait for a result, and read a page's console, failed requests and PDF. An agent can test your local site this way without a separate browser-automation tool.
- **You stay in charge.** Before an agent uses a page, Perch asks on a card: **Allow**, **Not now** or **Stop**. You can allow all of a Project's local pages until Perch quits; Stop, or the window that gave the Allow losing its connection, ends it sooner. Only the Perch app itself can answer a card, not an agent. Pictures and PDFs of a site that is not on your own computer ask first, per site and per run.
- Agents' pages open as ordinary tabs, even when nobody is looking at them, and share one **Agent** browser profile that keeps their logins between launches (macOS 14 or later); a page an agent opens fresh starts with an empty store, so it keeps no login.
- **Design mode:** point at things on a page, write a note on each, and send the notes to an agent.
- Some pages hold a frame from another address, such as `localhost:3000` inside `localhost:5173`. Agents cannot read or act inside such a frame yet.

### A better browser for you

- Web links open in Perch by default, in terminals, chat and every screen. **Cmd-click** opens the system browser instead. (On a phone, links open in the phone's own browser, and a terminal program that uses the mouse, such as vim or tmux, keeps the plain click.)
- Pages now show a failed load with a **Retry**, and have **Find**, **page zoom**, **popups** and **downloads**.
- A page can be shown at a size of its own, light or dark.
- Browser profiles: a page can use a profile with its own cookies and logins (macOS 14 or later).

### Pictures, diagrams and pages in the chat

- Agents can show you a picture or SVG in the chat with `perch show`.
- **Mermaid diagrams** and **math** in a chat message are drawn for you.
- An agent's **HTML page** shows as a card in the chat and opens beside it. In the Mac app it has no network at all, and its scripts cannot reach Perch, your files or your logins; on a phone it is shown in a sandboxed frame.

### Git and worktrees

- The Git view shows a very large comparison in parts instead of failing. Compare explains each choice, and pictures show before and after.
- A Project can have a **setup command** that Perch runs once in a new local worktree, in its own terminal, when the create form has it ticked (for an agent's worktree, only if the Project allows it). Remote workspaces do not run it.

### Fixes and speed

- A long-running agent no longer loses its ability to use the `perch` command after macOS cleans up old temporary files.
- Large reviews do less housekeeping after each key press (a check that took about 7 ms in a 300-file review now takes under 1 ms), and an idle Perch uses less CPU.
- Clicking a link in a terminal opens it on a plain click, and a drag still selects text. A program that uses the mouse (vim, tmux) keeps the plain click; Cmd-click opens the link.

## Downloads

| File | What |
| --- | --- |
| `perch-v0.0.6-macos-arm64.dmg` | **The macOS app** (Apple Silicon, macOS 12 or later), native (GPUI and libghostty-vt). |
| `perch_0.0.6_amd64.deb`, `perch-0.0.6-1.x86_64.rpm`, `perch_0.0.6_amd64.AppImage` | **Linux desktop, experimental** (x86_64). This build uses a web view (Tauri) and has not yet been tried on a real Linux desktop. |
| `perch-core-linux-*`, `perchd-linux-*` | **Remote hosts.** Perch installs these on a Linux computer you add under Settings → Hosts. Not yet verified on a real Linux host for this build. |
| `perch-core-macos-*` | The same, for a Mac you add as a host. |

## Install on macOS

1. Open the disk image and drag **perch** to Applications.
2. This build is not notarized yet. The first time, run the command below (on macOS 15 or later right-click → Open no longer works; **Open Anyway** in System Settings → Privacy & Security does):
   ```sh
   xattr -dr com.apple.quarantine /Applications/perch.app
   ```
3. Have at least one agent CLI installed and logged in (for example `claude` or `codex`). Perch uses your own login and never asks for credentials.

## Known limits

- **Not notarized** (see above).
- **Linux desktop and remote hosts:** built, but not yet verified on real machines for this release.
- **Windows:** not supported.
- **Agents and the browser:** only on the macOS app, and only for the pages and computers you allow. Agents cannot yet read or act inside a frame from another address, and the phone cannot answer an agent's Allow card yet.
- **Memory:** the app's window can grow past 400 MB in long sessions (seen in 0.0.5).
- **Links:** clickable links printed by programs (OSC 8) become plain text after a terminal repaints, for example when a tab is reattached or reopened.

---

*Drafting notes for the person publishing (delete this section; it is not part of the release):*

- *Checked against `git log v0.0.5..main` at `2e9eb2fc` (611 commits) and the code. Items named in the roadmap as built but waiting for the owner's check are in: keyboard navigation (the owner has not tried it on a real keyboard) and the Settings > Keyboard layout.*
- *The two last known limits (memory past 400 MB, OSC 8 links) are carried over from 0.0.5. No commit since then claims to fix either, but neither was re-measured for this draft. Confirm or drop them.*
- *The version is still 0.0.5 in `Cargo.toml`; the file names above follow the release workflow's patterns for 0.0.6 and need the version bump.*
- *The phone and agents: the decision that a paired phone can answer consent cards is recorded but not built; the notes say so.*
