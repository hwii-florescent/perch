# Context Bridge

Context Bridge brings an excerpt from a local workspace into an existing agent's
conversation without manually reconstructing its location or copying between
surfaces. It is a CLI workflow, not an extension of Hosted chat.

## Use it

- **Editor:** select code and right-click → **Ask agent about selection…**.
  With no selection, the action captures the document. **Ask agent…** in the
  editor toolbar uses the same selection. Line numbers refer to the captured
  editor document, not necessarily disk.
- **Explorer:** right-click a file → **Ask agent about file…**. An unsaved
  draft in this view takes precedence over disk.
- **Git:** **Ask agent about diff…** captures a displayed file diff.
  Select a line (Shift-click for a range), then **Ask agent about lines…**
  for a focused excerpt with old/new line coordinates.
- **Terminal:** select output and right-click → **Ask agent about selection…**.
  In a mouse-reporting TUI, use the terminal's Shift-selection gesture.
- **Browser (Design mode):** on a page of a local workspace in the desktop app,
  click the toolbar's pencil and point at elements: Esc or **Stop picking**
  stops, Tab and Shift-Tab walk the page's controls, Enter or a click picks. Each pick is a note
  in the tray beside the page. Write what to do (Fix, Change or Question) and draw
  on its picture (Pen, Arrow, Box; **B** boxes the whole element; Undo per
  stroke). Then choose notes and **Ask agent about chosen…**. The web app lists,
  edits and sends the same notes but has no picker.

The shared dialog shows the exact prepared text, its workspace identity, and an
optional question. Opening, typing a question, refreshing, copying and cancelling
never send input, start an agent, save a file, or execute a command.

**Copy context** works without choosing an agent. If clipboard access is denied,
the read-only preview remains selectable. An already prepared packet can still
be copied while disconnected.

Choose an agent in the same workspace, review the packet, then explicitly click
**Send to agent**. This starts a turn in that existing Claude, Codex, Pi or OMP
CLI. **Open agent** returns to its tab; the original file and unsaved draft
remain open.

## Safety and limits

- Local workspaces only in v1 (`context.bridge.v1`). Remote workspaces are not
  guessed from paths and never fall back to a local workspace.
- Direct send supports **Claude, Codex, Pi and OMP** ([DECISIONS](DECISIONS.md)
  2026-11-30). Each refuses, fail-closed, unless its prompt is empty: Claude's
  input box check, and for Codex, Pi and OMP nothing typed, no dialog, no
  overlay on screen and no input in the last two seconds (Claude's send has no
  such quiet window). Their check reads the input row before the cursor, so a
  draft to the right of a cursor moved to its start is not seen. Each was enabled only
  after a probe showed a half-typed draft survives a refused send
  (`e2e/context-bridge.spec.ts`). OpenCode and shells have Copy context. No
  arbitrary shell/terminal receives pasted input.
- The core rechecks durable workspace/host/provider identity, live runtime,
  native idle/nonblocked status, input authority, and Claude's actual PID and
  empty prompt before dispatch. It refuses another view's input lease rather
  than silently taking over. Any borrowed lease is released on failure as
  well as success. Preview never takes a lease.
- A rejected preflight creates no phantom user turn. A dispatched prompt uses
  the existing SQLite `prompt_operations` ledger (not an in-memory cache).
  Double-clicks/replayed IDs
  cannot dispatch it twice. Disconnects and unconfirmed deliveries are never
  retried automatically: inspect the CLI before making another send.
- The dialog is a stock screen (`stock:context-bridge`) a person may replace
  with a copy, but the send is Perch's (`components/ContextBridge.tsx`; in the
  native client the window's, `crates/perch-native/src/workspace/context_bridge.rs`,
  which sends on the target terminal's own connection when the window holds its
  input): one
  operation id per capture and at most one send, whatever calls the screen's
  `send` action; Perch's own screen calls it only from Send. A copy swapped in
  mid-send sees the send as made and cannot send again. A copy is trusted code
  (docs/MOD-SDK.md, "Not a sandbox").
- Editor excerpts, terminal selections and Git diffs are **captured view
  snapshots**. The packet labels unsaved drafts and possibly outdated diffs;
  it does not claim they match current disk/Git state. It never saves a draft.
  Whole-file disk references are confined through FileService, re-read at
  Send, and rejected if their prepared digest changed.
- Excerpts are limited to 32 KiB, questions to 4 KiB, and prepared packets to
  48 KiB. Overlarge content is rejected with guidance to narrow the selection,
  never silently truncated. Control characters are refused; Markdown fences
  are longer than any backtick run in the excerpt.
- Review text before sharing: output and source files can contain secrets.
  Packets include the absolute workspace path and workspace UUID, including when
  copied outside Perch. Common secret-file names get an additional warning. This is not a secret
  scanner. Only explicitly sent prompts enter the existing prompt history;
  merely prepared captures have no new persistence layer.

### Browser notes

- Notes are kept by the core, per local workspace (`browser.notes.v1`): at most
  50 per page and 200 per workspace. Pictures are files in `browser-notes/`
  beside the database (`~/.perch/browser-notes/`; folder 0700, files 0600),
  removed with their note or its project. A drawing is flattened onto the picture by the core.
- The picker is the window's. While it picks, the window takes every mouse event
  over the page and the picking keys, so the page receives none of them and
  cannot see or block it. It asks the core's page script, in the isolated world
  agents use, what is under the pointer and draws the highlight itself. Picking
  ends with the pick.
- A secret field (password, one-time code, card) is never pictured, and its
  name, text and markup are not kept. A picture that would show another
  origin's frame or a secret field as typed (a password field the page
  unmasked) is not kept either, nor one over 4 MiB or 40 million pixels (the
  note is kept without it). Attribute values pass an allowlist and a secret check, read as the page
  holds them (not their escaped HTML); a secret field, picked or inside the
  picked element, keeps only the attributes that name it. URLs, also those in text and titles, lose tokens and fragments.
  The picture check cannot see inside a closed shadow root (the same limit as
  agents' `perch browser shot` and `pdf`); the person sees every picture before
  an agent can.
- In the packet, the person's words are under "Your notes". Everything the page
  gave (text, HTML, styles, URL, title) is inside an untrusted block named by
  the note's origin (one block per origin). Each note's picture the dialog shows
  (its drawing, else the element's) is listed as a path, marked as the page's
  pixels; Send waits until the pictures have loaded. The digest covers the
  notes' revisions, so a drawing saved after the preview needs a new one, and a
  note edited while its send awaits the agent is not marked sent. "Likely source (a
  guess)" lists up to three files from a bounded `git grep` of the workspace. A
  dev build's `data-inspector-*` attributes stay with the element, inside the
  untrusted block. Hints are never used to edit.
- Notes reach an agent only through this dialog's Send, or after **Share with
  agents in this workspace**: `perch browser notes` lists only shared or sent
  notes of the agent's own workspace. A send covers what was sent: a note edited
  after it is listed again only once it is sent or shared. Remote workspaces have
  no notes in v1.
  This holds for Perch's routes. The database and the pictures folder are the
  person's files: an agent running unsandboxed as the same user can read them,
  as it can read any of their files.

Claude's installed prompt-layout check is deliberately conservative. A new CLI
layout may become Copy-only until the check is updated. Native snapshot and
prompt checks are not a transaction with input from outside Perch; the bridge
uses the existing CLI transport rather than claiming a new exactly-once provider
protocol.

## Checks

```sh
cargo test -p perch-core
npm test
npm run build
cargo build -p perch-core
cd e2e && npx playwright test -c context-bridge.config.ts
cargo test -p perch-native --lib browser::design
cargo test -p perch-native --test browser_notes_window
PERCH_WEBKIT_PROBE=1 cargo test -p perch-native --test browser_webkit
```

The isolated headless Chromium/WebKit probe verifies all four entry points,
desktop/mobile layouts, an unsaved-draft Haiku roundtrip, stale-file and
cross-workspace refusal, CLI draft preservation, lease cleanup, deduplication and
refusal after Claude exits back to its shell. It pins and checks Haiku before
the prompt, owns scratch settings/DB/hosts/perchd, and cleans up its processes.
Its browser-notes case sends a page's notes to Haiku. One case per Codex, Pi and
OMP (luna, checked on screen first) shows a half-typed draft surviving a refused
send, then the context submitted once the prompt is empty. The fixture skips a
first-run hooks or setup screen in its private copy of the CLI's home.
