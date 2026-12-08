# Review of phase 10A, round 2

Reviewer: Claude's `code-review` skill, high effort, on `main...HEAD`, after the fixes of round 1. `pi` with
`openai-codex/gpt-6.2-sol` was tried first again and answered "Codex error: The usage limit has been reached". The reviewer
read only and ran nothing. It gives no verdict line; with seven important findings this counts as REQUEST_CHANGES.

| # | Severity | Finding | Outcome |
|---|---|---|---|
| 1 | important | `--interactive` missed controls after the first 20,000 elements | Fixed: past the bound, controls alone are still read. Checked in the WebKit probe |
| 2 | important | A wait for a path with a secret-looking query key never matched | Fixed: both sides are redacted, as for a whole address. Test `a_wait_for_a_path_takes_a_secret_in_it_as_a_read_shows_it` |
| 3 | important | `goto --expect` to the hash route the page is already at was always `not_met` | Fixed: no move is needed there. Test `a_goto_to_the_hash_route_the_page_is_at_needs_no_move` |
| 4 | important | `--find` said a text was absent when it was past the first 200 characters of an element | Fixed: the answer says `complete: false`, how many long texts there are, and names `text --full`. Test `interactive_lists_controls_and_find_lists_matches_with_their_row` |
| 5 | important | A failed `open` that reused a page did not say which page | Fixed. Test `a_refused_reuse_leaves_where_later_windows_start_the_page` |
| 6 | important | A wait ran to its full timeout when the window had no Allow for the page | Fixed: it ends after a second. Test `a_wait_ends_when_its_window_has_no_allow_for_the_page` |
| 7 | important | After 50,000 refs of one document, the next small update forgot them all | Fixed: the ones before stay until 50,000 more. Test `refs_just_shown_outlast_the_bound_on_how_many_are_remembered` |
| 8 | nit | An older core ignored `--find`, `--full` and `--errors` without a word | Fixed: the CLI says so and fails. Test in `agent_cli.rs` |
| 9 | nit | "The page was still loading after 1 second" was said after other times | Fixed: "The page was still loading." |
| 10 | nit | The guide and ARCHITECTURE said every read is cut at 20,000 characters, which `console` and `network` are not | Fixed in both |
