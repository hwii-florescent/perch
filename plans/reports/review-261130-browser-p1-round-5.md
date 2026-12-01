# Review of browser phase 1, round 5: Claude code-review skill at high effort on main...HEAD

pi was out of usage ("Codex error: The usage limit has been reached", 05:42 UTC), so this round used step 4 of the review gate: the `code-review` skill at high effort. It reported 10 findings without a verification pass.

1. Important. `browser_agent.rs:29`: a picture up to PICTURE_MAX (32 MiB) is about 43 MiB in base64, in one WebSocket frame, over the core's 16 MiB frame limit. A large shot drops the window's connection.
2. Important. `workspace/browsing.rs:129`: drawer ids are `<pid>-<n>` per window; two windows in one process would share a key and a page id.
3. Important. `browser_agent_page.js:361`: `shot --element` with a text node's ref throws (Text has no getBoundingClientRect) and answers engine_error every time.
4. Important. `browser_agent_page.js:256`: MAX_NODES limits nodes visited, so `--interactive` on a page over 20,000 nodes is too_large too, though the refusal suggests it.
5. Important. `browser_agent_page.js:36`: past 50,000 refs every new ref rescans the map; a big snapshot can freeze the page.
6. Pre-existing in this branch. `server/browser_agent.rs:257`: a waiting entry stays if the agent's request is dropped before the window answers.
7. Pre-existing in this branch. `browser_agent_page.js:257`: text under `visibility:hidden` is listed, and labelText reads `display:none` subtrees.
8. Nit. `view.rs:467`: `world()` took round_bottom's doc comment.
9. Nit. `browser_agent.rs:3` and others: comments name the plan path and phase numbers.
10. Nit. `browser_agent.rs:560`: STATES contains "" and prefix matching lets `checked=anything` through; `--page` on tabs is silently ignored.

## Verification and outcome

- Fixed: 1, 3, 4, 5, 6, 7, 8, 9, 10.
- Not a defect: 2. The native client opens one window per process (`main.rs` has one `open_window`), so `std::process::id()` makes drawer ids unique between windows.
