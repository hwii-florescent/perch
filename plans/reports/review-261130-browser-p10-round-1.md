# Review of phase 10A, round 1

Reviewer: Claude's `code-review` skill, high effort, on `main...HEAD`. The first choice, `pi` with `openai-codex/gpt-6.2-sol`,
answered "Codex error: The usage limit has been reached". The reviewer read only and ran nothing. It gives no verdict
line; with eight important findings this counts as REQUEST_CHANGES.

| # | Severity | Finding | Outcome |
|---|---|---|---|
| 1 | important | Changes that a cut `snapshot --changes` left out were never told again | Fixed: a cut list keeps the old starting point. Test `changes_a_cut_answer_left_out_are_told_again` |
| 2 | important | An action whose wait ended in a Stop was missing from the person's activity, and a reused `open` was not retold | Fixed: both happen as soon as the page acted. Checked in `a_stop_while_an_action_waits_for_its_result_says_it_was_done` |
| 3 | important | After a Stop during a wait, `next` was a read that asks the person again | Fixed: consent codes name `tabs` whatever was sent. Test `every_refusal_names_a_read_to_run_next` |
| 4 | important | `--changes` on a page read only in part said it was complete | Fixed. Test `changes_list_what_went_and_what_came` |
| 5 | important | A wait for a hash route (`/#/orders`) held on any page of the app | Fixed: a fragment that is asked for must match. Test `a_wait_finds_only_what_a_read_would_show` |
| 6 | important | The CLI gave up after 300 s while the core could still wait | Fixed: 420 s, which covers two cards and the longest wait |
| 7 | important | `next` for a page read in part could repeat itself or lose `--within` | Fixed: fewer levels each time, then the text. Test `reading_on_in_a_page_with_too_many_elements_gets_narrower_every_time` |
| 8 | important | `wait --gone` held at once for an option of a closed select | Fixed: the rule a snapshot lists by. Checked in the WebKit probe |
| 9 | pre-existing | A click on a text ref threw in the page and answered `sent: unknown` | Fixed: it goes to the element the words are in. Checked in the WebKit probe |
| 10 | nit | The browser bar said "waited for the page to show" for every wait | Fixed: "waited for the page" |
