# Lead check before merge, round 15 (Claude Opus)

Warning: Code Mode (experimental) isn't available: claude -p and Agent SDK apps get it only when CLAUDE_CODE_EXPERIMENTAL_CODE_MODE is in the env block of --settings (the SDK's settings option). Starting with the ordinary tools.
I found nothing that blocks the merge. There is one nit, introduced by d8705f0e. Everything here comes from reading the code; I didn't run cargo, because it writes to `target/`.

**(1) Is the agents' browser channel only on the checked consent link?** Yes, for the native window.
- **From the WebSocket:** the only message passed to the browser and consent handler is `server.info` (`client.rs:2086`). In the window it only clears state: cards, grants, Allows and `linked`.
- **From the link only:** commands, opens, Stop's marker, activity, cards and grants arrive only through `ConsentLink::next` (`client.rs:2148-2158`).
- **To the link only:** page reports, results, consent answers and Stop's revoke go out only on the link (`on_link`, `client.rs:2252-2266`). Without a link they are dropped.
- **Other WebSocket paths I checked:**
  - `workspace.tabs` can add a browser tab. It can't load anything, because a page is only made by `ensure`. That happens on the person's own open (`browsing.rs:793`), for an agent page recorded only from a link message (`browsing.rs:196`), or for a page kept from an earlier run.
  - `open.request` opens files and reviews only.
  - History, suggestion and notes replies answer the person's own requests.
  - `agent_command` has one caller (`browsing.rs:277`).
  - The page script refuses a `goto` whose origin doesn't match the destination the window computed (`browser_agent_page.js:606`).
- **One caveat:** the core still sends commands to WebSocket windows that report pages, kept on purpose for older clients. The native window ignores them.

**(2) Is Allow cleared on disconnect and refused while the link is down?** Yes.
- `follow` sends `ConsentLost` after `attempt` fails and before the next connect (`client.rs:1932`).
- It goes on the same ordered channel that `main.rs` drains in a single task. So `lost()` clears Allows, cards, grants and `linked` before any message of the next connection is handled.
- `linked` becomes true only on the first line from a link that passed the check.
- `give` and `permits` refuse everything while `!linked` (`browser_consent.rs:151`, `:191`). Stop's key says it can't reach the core.

**(3) Are round 14's fixes correct?** Yes, all seven. None adds a bug.
- `unpin`, joining a card across windows, `shown_to`'s `is_some_and`, link-only open answers, `unslot` and the restored doc comments all work as described.
- The blank-destination change also loosens `goto` and `open`: `origin()` returns None for something like `https:bank.test/`. It isn't exploitable. The core's `web_address` never sends such an address, and the page script refuses a null destination.

## Finding

**Nit: a run can stay refused as `stopped` after a consent link drops and comes back while the WebSocket stays up** (`crates/perch-native/src/workspace/browser_consent.rs:141`)

d8705f0e moved Stop's marker from the WebSocket to the link, but `lost()` still keeps `stopped`.

Scenario:
1. The person clicks Stop on the agent bar for run S. S goes into `stopped`, and the revoke goes over link L1.
2. The core revokes and queues `browser.stopped` on L1.
3. L1 closes before the window reads the marker, for example through `out.failed()` (`server/agent_consent.rs:275`). The WebSocket stays up, so the window opens L2.
4. `lost()` keeps S in `stopped`, and the core never resends the marker on L2.
5. S asks again and the person allows it in this window. Every command is still refused as `stopped` (`browsing.rs:273`).
6. The core forgets no grant on `stopped`, so no new card appears. S stays stuck until the person presses Stop again or the WebSocket reconnects.

It fails closed, so this is about recovery, not safety. **Fix:** clear `stopped` in `lost()`, as `server.info` already does. Commands from a closed link can't arrive on the new one.

VERDICT: APPROVE
[stderr]

Shell cwd was reset to /Users/hwiii/Github/perch
