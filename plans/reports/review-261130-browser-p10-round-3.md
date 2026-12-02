# Review of phase 10A, round 3

Reviewer: Claude's `code-review` skill, high effort, on `main...HEAD`, after the fixes of round 2. `pi` with
`openai-codex/gpt-6.2-sol` was tried first again and answered "Codex error: The usage limit has been reached". The reviewer
read only and ran nothing. It gives no verdict line; with seven important findings this counts as REQUEST_CHANGES. This was
the last round the gate allows: the fixes below are tested and were not reviewed again.

| # | Severity | Finding | Outcome |
|---|---|---|---|
| 1 | important | A cut `--interactive` read could name itself as the next command | Fixed: the hints count, and the part just read is never named. Test `the_part_named_after_a_cut_list_of_controls_can_be_read_whole` |
| 2 | important | `--interactive --depth` counted every level of the page, so it dropped controls | Fixed: it counts controls again. Checked in the WebKit probe |
| 3 | important | After an action on a page read only in part, changes could be told wrongly | Fixed: none are told. Test `a_page_read_only_in_part_does_not_tell_what_an_action_changed` |
| 4 | important | After a Stop during `open --expect`, `next` asked the person again | Fixed. Test `after_a_result_lost_on_another_site_or_to_a_stop_next_asks_the_person_nothing` |
| 5 | important | `not_met` on a site without a grant named a `next` that asks the person | Fixed, for actions and `open`. Same test, for an action |
| 6 | important | A route change in the same document answered `met` for text that was there all along | Fixed: `already_true`. Test `what_held_before_a_route_change_in_the_same_document_proves_nothing` |
| 7 | important | When the look before an action failed, an old result could count as `met` | Fixed: one more try, then the action is refused with `sent: no`. Test `an_action_is_not_sent_when_what_held_before_it_cannot_be_told` |
| 8 | nit | `text --within --full` named a `next` for the whole page | Fixed, without a test of its own |
| 9 | nit | A control in a disabled fieldset was not listed as disabled | Fixed. Checked in the WebKit probe |
| 10 | nit | A comment named a constant that is gone | Fixed |

Found while testing number 3, and on `main` too: an action that stayed in its document never listed the changed lines,
because the pauses of `settle` used up its whole second before the snapshot. The last pause is now 250 ms.
