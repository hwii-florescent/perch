# Review, round 1 (draft-check)

Pi (openai-codex/gpt-6.2-sol) failed: `Codex error: The usage limit has been reached`. The fallback reviewer was Claude's `code-review` skill at high effort on main...HEAD.

Verdict: REQUEST_CHANGES (two important findings held up).

## Findings and what was done

1. **Important, fixed.** `clear_pickup`'s Ctrl-U deletes only the text before the cursor. Since the whole line is now picked up, a draft with its cursor moved back could be partly deleted. Fix: for Codex, Pi and OMP, `read_draft` returns `Unreadable` unless the cursor is at the draft's end, so the draft is never picked up or cleared, and never reads as empty (commit 302209c3).
2. **Important, accepted as a known limit.** A Codex draft whose second line is empty, read with the cursor on its first line, looks like Codex's blank spacer row. The text can't tell them apart, so a `ponytail:` note names the case and the upgrade (a per-CLI editor API).
3. **Rejected.** "Codex sends are refused if anything is drawn right under the input line." Every live capture shows a blank row there (codex 0.166 in tmux: idle, typed, after the update banner, and the e2e probe through perchd). Anything else is an unknown layout, which fails closed by design ("unknown is not empty"). The cost is a refusal, never a lost draft.
4. **Rejected.** "In a narrow terminal OMP's hint has no gap before it." This is speculative: OMP right-aligns the hint after a gap in every capture. Failing closed here only refuses a send.
5. **Nit, rejected.** The old marks (`>`, `│`, `┃`, `▌`): none of Codex, Pi or OMP draws them on the input row in the live captures, and `read_draft` (the reader pickup already used) never stripped them.
6. **Nit, kept.** The OMP probe waits up to 30 s for its setup. In the fixture's copied home the setup opened on every run, so the wait ends early. A late setup still fails the test, just less clearly.

The reviewer's six findings are summarized above, each with what was done. Its transcript is not kept.
