Warning: Code Mode (experimental) isn't available: claude -p and Agent SDK apps get it only when CLAUDE_CODE_EXPERIMENTAL_CODE_MODE is in the env block of --settings (the SDK's settings option). Starting with the ordinary tools.
The main problem is that the document says Perch cannot wait, find a control or repeat a flow. Its own CLI output contradicts that, and two of the six ranked gaps rest on it. Several decision changes are also unflagged or only partly flagged. I ran nothing; everything below is from source.

**Citations opened:** all of the roughly 160 line citations (about 150 distinct), plus the section-only ones. Most hold. The ones that don't are listed below.

## Blocker

**1. Lines 14, 20-22, 93, 167, 180: wrong "Perch cannot".** The document says:
- an agent "cannot wait for text";
- it "must poll with snapshots, one turn each";
- it "cannot wait between steps or name a control it has not read yet";
- a script "breaks at the next load".

What the source says:
- Every verb prints plain text to stdout (`crates/perchd/src/agent_cli.rs:2175-2216`).
- Each snapshot line is `<ref> <role> "<name>"` (`rules:1467-1492`), and the envelope leaves the lines unprefixed (`untrusted.rs:83-87`).
- So one shell command can run `until perch browser text | grep -q Saved; do sleep 1; done`.
- A script can also take a new snapshot after a load, pick the ref by role and name, and click it.

The document already counts `&&` chains as available, so it cannot leave out loops and `grep`. The real gap is that there is no built-in wait: polling is slow, clumsy and easy to get wrong. Re-argue items 1 and 6, "The largest gap", and the "None" in job 13. "Finding an entry: the whole list" (line 101) has the same flaw.

## Important

**2. Lines 137, 256, 264-277: `open --fresh` changes an approved decision and is not flagged.**
- DEC:14 says "**Every** agent's page shares one Agent profile".
- `plan:117` refuses "profiles" to agents, and `phase-08-everyday-browser-and-profiles.md:32` says "agents cannot" switch profile.
- 10B lists only "No hidden panes" and "the browser tab the person sees" as changed. The owner questions never ask about `--fresh`.

**3. Line 216: recommended option A assumes storage that does not exist.** The switch is to be "stored where an agent cannot set it".
- DEC:60-68 says `~/.perch` belongs to the user, the `core.json` token alone is not enough, and a Keychain secret comes only after notarization.
- The window keeps grants in memory per run and drops them on disconnect (ARCH:1199-1204).
- The cited precedent fails the test. The setup switch is an ordinary client message written to the database with no signature check in its handler (`server/workspace.rs:1332-1367`).
- Option A has no cost and appears in no slice.

**4. Lines 250-251 contradict 199-200.** "10A and 10B together let agents drop PW CLI and agent-browser" cannot hold for unattended work. Without option A or B, a sub-session still stops at its card after two minutes.

**5. Lines 8-9, 16, 59, 160, 222: "A page opens only if someone is viewing the agent's tab. A sub-session gets `page_not_shown`" is overstated.**
- `open` adds the tab anyway and returns its page id (`server:1606-1626`).
- Once shown, the page can be read and acted on while hidden, as line 152 itself says.
- Pages belong to the Workspace, not the run (`server:322-351`). A sub-session in the same Workspace can use any live page there after its own card.
- Viewing the tab is also not always enough. A split with its own tree or four panes leaves the new page in the strip (`server:942-951`).

**6. Lines 23-24, 255, 271: "fits every approved decision" conflicts with owner question 3.**
- Lines 23-24 say only items 2 and 5 need the owner, but question 3 asks the owner to approve 10A.
- DEC:17-21 covers computer use only.
- A partial first read changes the browser contract "refused rather than cut" (ARCH:1085-1086, phase 1 lines 61 and 95). That is not flagged.

**7. Lines 128 and 259: decision flags are incomplete.**
- User-agent emulation is marked "later, if WebKit allows". `plan:98` makes user-agent spoofing a non-goal.
- `eval` is said to change `plan:94` only. By the document's own account it exposes cookies and local storage, which also breaks `plan:49-50` and acceptance criterion 4 (`plan:142`).

**8. Lines 100, 258, 273: "plain objects only, with no getter or Proxy run" is unsupported.**
- The cited hook reads nothing of an object because "a read may run the page's getters or a Proxy's traps" (`console_hook.js:7-11`, ARCH:1099-1100).
- The document gives no way to tell a plain object from a Proxy without running a trap. The S to M cost and owner question 4 depend on that.

**9. Lines 253-259: the slices omit work the tables assign to them.**
- 10D lacks popups and new-tab links (line 119, cost M).
- 10C lacks custom lists in `select` (line 83) and modified clicks (line 79).
- 10A lacks the console filter (line 101).
- 10B names pictures but not PDFs (line 145).
- The estimates are therefore too low or the tables are wrong.

## Nits

| Line | Citation | What the source says |
|---|---|---|
| 169 | `tools:63-65` | Those lines list extension tools. `mock_network` is at 59-61 and 734, and it needs a flag. |
| 104 | `tools:30-62` | Misses the performance tools at 26-29. The right range is 26-58. |
| 102 | `tools:358-383` | Names headers and bodies, never status. |
| 102 | `guide:183-186`, `:497-499` | Perch gives the document's status only, not its method (`capture.rs:367`). |
| 256 | DEC:159 | The quoted idea is at DEC:157. |
| 216 | DEC:62-63 | The "Allow given in that window" rule is at 63-65. |
| 178 | `refs:17-24` | The 200-400 token figure is on line 26. |
| 153 | ARCH:1111-1113 | Covers `no_window_to_ask` only. `no_window` is at 1155. |
| 59 | `server:1543-1547` | Consent runs first (`:1532`), so a run without a grant gets `no_window_to_ask`, not `no_window`. |
| 68 | `page.js:80-83` | This is the role set. The flat list is made at 276 and 298-301. |
| 82 | `page.js:535-569` | "Other keys only fire events" is wrong for printable characters, which are inserted (563-565). |
| 100 | `guide:495-501` | Does not mention stacks. `capture.js:47` and `:61-62` do. |
| 117 | `guide:164-167` | Covers `tabs` only. `open` and `notes` list no `--page` (191, 214). |
| 118 | `rules:51-52` | The least recently used page is reused, not the oldest. |
| 144 | `rules:1757-1855` | The answer does say "into the person's Downloads" (1814). Only the file name is missing. |
| 210 | ARCH:1113-1114 | The mark shows in the By status view, and only while the card waits. |
| 284 | wry `:64-140` | The delegate runs from 97 to 261. The conclusion still holds. |
| 35-44 | Sources table | `cli`, `config`, `cli.md`, `openai/codex` and the Playwright tools path are defined but never cited. |
| 111 | "Computed styles: None" | True on demand. `perch browser notes` already gives agents a fixed set of styles for elements the person picked (`browser_notes.rs:767-773`). The document never mentions that verb. |

## What held up

- **Missing verbs:** I found no drag, double click, dialog, `close`, `eval`, full-page picture or frame reading for agents in the Perch source.
- **Consent:** the three "keep every decision" options do keep them. Options A, B and C are correctly labelled as changes.
- **Coverage:** every job and all five AI-fit points have a row.

VERDICT: REQUEST_CHANGES

## Outcome (added by the author, not the reviewer)

Reviewer: `claude -p --model opus` as an adversarial reviewer, read-only, one round (the fallback, for citations). Each finding
was checked against the source: the blocker, all eight important findings and the nits held, and the document was changed for
them after this review. The changed text was not reviewed again.
