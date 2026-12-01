# Draft check: read the whole input line

Fixed: input_is_empty now reads the whole input line, so a Codex, Pi or OMP draft with its cursor moved back into it is never taken as an empty prompt.

Cause, proved: typed::input_is_empty (crates/perch-core/src/native_ui/typed.rs) counted only the text before the cursor. In headless tmux with "hello world" typed and then Home pressed, the screens were "› hello world" at col 2 (Codex), "hello world" at col 0 (Pi) and "❯ hello world" at col 2 (OMP). All three read as empty. Its only caller is typed::input_ready, which serves agent mail (agent_mail.rs deliver_native), Context Bridge (context_bridge.rs agents() and through_bridge) and slash-command prepare. read_draft, which pickup and clear_pickup use, had the same before-the-cursor rule.

Fix, in one place: input_is_empty(agent, …) is now read_draft(…) == Draft::Empty, and read_draft reads the whole line. A line counts as empty only when nothing is on it, or when it shows the CLI's own placeholder, recognised by its words and where the cursor sits. Those placeholders are Codex's "Ask Codex to do anything" and "Ask a follow-up question" (the only two in the codex 0.166 binary), and OMP's right-aligned key hint (the only two in OMP 19.4's composer-hints). Anything unknown is not empty. A Codex input row with something non-blank right under it is Unreadable. Review round 1 found that clear_pickup's Ctrl-U deletes only what is before the cursor, so a Codex, Pi or OMP draft is now also Unreadable unless the cursor is at its end. Such a draft is never picked up, cleared or treated as empty. No new keys are sent.

Commits (branch draft-check-reads-the-whole-line, fast-forwarded to main dffa8d0b first, nothing pushed):
- ae3166b4: the fix, the regression tests and the e2e probe extension.
- 302209c3: the cursor-at-end rule for pickup and clear.
- c0b92365: the review records and a TESTING.md note.

Checks:
- The new regression tests fail on the old body: a mutation with the old before-cursor rule failed 2 tests, and the fix passes them.
- cargo test -p perch-core: 1343 passed, 0 failed.
- cargo fmt --check: clean. (cargo fmt --all also reformats vendor/gpui-kit on main; I reverted that.)
- cargo clippy --workspace --all-targets: no warnings in typed.rs. All existing warnings are elsewhere.
- npm ci and npm run build: ok.
- e2e/context-bridge.spec.ts "keeps a half-typed draft", Chromium headless, isolated PERCH_DB, PERCH_HOSTS, PERCHD_DIR and PERCH_SETTINGS, gpt-5.6-luna banner checked before any prompt: Codex, Pi and OMP each passed. In each run the draft's cursor was moved 6 to the left (the middle), then to Home; the send was refused both times with the draft kept and no operation recorded. After the draft was cleared, one luna turn was delivered. OMP first failed twice because of a race in the test itself: OMP draws its prompt with the luna banner and opens its first-run setup a moment later, so the old "Setup step or luna" wait never skipped the setup. The test now waits for the setup screen; that rerun passed. The probes ran before 302209c3, which only turns some non-empty drafts from Text into Unreadable, so input_is_empty gives the same answers. I did not rerun them because Codex quota showed 5h 100%.

Review: pi (gpt-6.2-sol) failed both times with "Codex error: The usage limit has been reached". Fallback was the code-review skill at high effort on main...HEAD.
- Round 1, REQUEST_CHANGES: I fixed the Ctrl-U partial-clear finding and added a ponytail note for the Codex multi-line limit. I rejected the others with evidence.
- Round 2: none of its 3 important findings held up. More Codex placeholders: the binary has 0 such strings. Other OMP hints: its source has only two. Wide characters: already a ponytail note. I fixed two nits. Final verdict: APPROVE after verification, round 2.
- Records: plans/reports/review-261201-draft-check-round-{1,2}.md.

Known limits and follow-ups:
1. A Codex draft whose second line is empty, read with the cursor on its first row, still reads as that first row. A ponytail note names it; the fix needs a per-CLI editor API.
2. A draft with wide characters or typed trailing spaces is Unreadable. It is never sent over, but it can't be picked up either.
3. Pre-existing and not changed: Claude's clear_pickup also sends Ctrl-U, and its cursor is untrusted, so a Claude draft with the cursor moved back could be partly cleared. The verify step afterwards then refuses the send.
4. The probe doesn't assert that the cursor actually moved.
5. Starting OMP in my tmux probe let OMP run its own startup "Optimizing skills" model call on the person's configured model (GPT-Reserve max). It failed on the ChatGPT usage limit. OMP's setup choice went only to a copied config.yml. The tmux server and scratch copies are removed. target/ is 16 GB.

Status: DONE_WITH_CONCERNS
Summary: input_is_empty and read_draft now read the whole line, so a Codex, Pi or OMP draft with a moved cursor is never sent over or partly cleared. Regression tests fail without the fix, and the Codex, Pi and OMP luna probes passed.
Concerns/Blockers: The external pi review was unavailable (usage limit), so the fallback reviewer was used. The limits listed above remain.
