# Review, browser phase 4, round 5

Reviewer: pi failed at 10:49 UTC with `Codex error: The usage limit has been reached`, so this round used the first fallback: Claude's `code-review` skill
at high effort on `main...HEAD` (through 9a0c42d3). It was a static read. Its findings follow, condensed, most severe
first; after them, what each came to. This is the last round.

1. IMPORTANT, `crates/perch-core/src/browser_agent_page.js:458`: a secret field inside a picked container keeps its
   attributes in the note's `html`. Round 4's rule ran only on the picked element. A form holding
   `<input autocomplete="cc-number" aria-valuetext="4111 1111 1111 1111">` keeps the card number, because a spaced
   number does not match `secret_value`.
2. IMPORTANT, `packages/web/src/browserNotes.ts:113`: Ask agent can keep Send disabled forever. A picture request that
   fails (socket down, timeout) is never asked again, because the dialog reloads only when the capture changes. Native
   has the same dead end.
3. IMPORTANT, `packages/web/src/stock-ui/browser-notes/main.tsx:98`: the editor compares its state with the latest
   note, so another window's edit makes it "changed" with no typing, and leaving saves the stale text over that edit.
4. NIT, `crates/perch-core/src/server/browser_notes.rs:197`: an edit decodes and draws the PNG on a runtime worker
   while holding `FILES`. A 4 MiB PNG can be huge in pixels, so a delete can stall behind it.
5. NIT, `crates/perch-native/src/workspace/browser_notes.rs:302`: a late picture reply to an earlier request can fill
   Ask agent's dialog with an older drawing. The web has the same issue.
6. NIT, `crates/perch-native/src/workspace/browser_notes.rs:43`: each run's folder of picture copies is left behind
   when the app quits.

## Findings verified and what was done

1. Holds. Fixed where the HTML is checked: the core's `sanitize_html` treats a nested secret field (password, hidden,
   card or one-time-code, as the page script tells) like a picked one, keeping only the attributes that name it. The
   page script applies the same rule when it writes the HTML. Unit test added.
2. Holds. Fixed: each preview (a refresh, a reconnect, a new instruction) asks again for any picture that is neither
   here nor on its way, in the web and native clients. Send still waits until the person can see every picture.
3. Holds. Fixed: a note counts as changed only when it differs from the note as it opened and from the note as it is
   now. A test checks that another window's edit is not saved over. If two windows edit the same note at once, the
   last save wins.
4. Holds in part. Pictures come from the window's crop of a visible page, so they are bounded by the screen. Fixed at
   the boundary: a picture is refused over 40 million pixels (its PNG header is read), so each edit decodes a bounded
   image. Not moved off the worker: with the bound the decode is short, and edits are rare.
5. Holds. Fixed: only a note's latest picture request counts (a request id on the web, a request number in native),
   and a request already on its way is not sent again. Web test added.
6. Holds. Fixed: the app removes this run's folder when it quits. After a crash, the system's temporary-file cleanup
   removes it.

Checks on the result: `perch-core`, `perchd`, clippy (no new warnings), fmt, the WebKit probe, the web build,
mods-runtime `--check`, and the e2e case "browser notes reach a ready Claude" with `claude-haiku-4-5` pass. `npm test`
fails only the 4 `chromeViews` tests that fail on main. The same 10 perch-native binaries fail as on main.

VERDICT: REQUEST_CHANGES (round 5; all six findings fixed, not re-reviewed)
