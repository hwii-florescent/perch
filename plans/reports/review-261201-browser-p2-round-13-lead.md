# Lead review, round 13 (Claude Opus; pi refused the prompt as a possible cybersecurity risk)

Warning: Code Mode (experimental) isn't available: claude -p and Agent SDK apps get it only when CLAUDE_CODE_EXPERIMENTAL_CODE_MODE is in the env block of --settings (the SDK's settings option). Starting with the ordinary tools.
I found one blocker, and the verdict is REQUEST_CHANGES. Round 12's blocker #2, where a new core reuses an earlier Allow, is only fixed when that new core cooperates. Everything here comes from reading the code. I didn't build or run any tests, because cargo writes to `target/` and this review had to stay read-only.

### 1. Blocker: a WebSocket drop leaves the window's Allows in place, and only the next core's own `server.info` clears them
- **Where:**
  - `crates/perch-native/src/client.rs:1909`: `follow` handles a drop without sending `ConsentLost`. The consent link only exists inside `live` (`:2002`) and is dropped silently.
  - `crates/perch-native/src/workspace/browser_consent.rs:342`: the only clear on reconnect is when a `ServerInfo` message arrives.
  - `browser_consent.rs:177`: `permits` never checks `linked`.
  - `browser_consent.rs:498`: `give` records an Allow even when no link exists.
- **Scenario:**
  1. The person allows run S on bank.test, using a real card from the real core.
  2. The agent points `core.json`'s port at its own WebSocket server, then kills the core or waits for any drop.
  3. The window reconnects to the fake core, which never sends `server.info`. The Allows, `linked = true`, cards and grants all stay as they were.
  4. The fake core sends `browser.command {sessionId: S}`: first `snapshot` to get refs, then `click` or `type` on the bank.test tab. `permits` finds S's Allow and runs them.
  5. This connection has no consent link, so neither the run's end nor the grants list ever retires that Allow.
- **The UI is wrong in the same state:**
  - The bar never shows the "can't reach the core" text.
  - Stop returns Ok, but its revoke frame is dropped (`client.rs:2243-2249` has no link to send it on).
  - The real core's old cards stay clickable. Allow on one is recorded locally, though the answer reaches no core.
- **Fix direction:** clear the Allows on the client's own disconnect, before the next connection's first message. Also refuse `give` and `permits` while `!linked`. The test only injects a `ServerInfo` message; it never drops a connection.

### 2. Important: recovery from `no_window_grant` forgets the wrong site for navigations, and a refused open sends nothing back
- **Where:**
  - `crates/perch-core/src/server/browser_agent.rs:1258` passes `target.url` (the current page) to `window_lacks`. The destination's grant is never forgotten.
  - `browser_consent.rs:324-335` drops a `browser.agent.open` without any answer.
- **Navigation scenario:**
  1. After a consent-link reconnect (`lost()`), or after an Allow given in another window, the core still holds the run's grants for localhost and shop.test. Window B holds no Allows.
  2. `goto https://shop.test/` from a localhost page in window B is refused, because the destination isn't given in B.
  3. The core forgets the localhost grant but keeps shop.test. The next try asks for localhost again, the person allows it, and B refuses again.
  4. This loops forever, and shop.test is never asked about.
- **Other cases that get stuck the same way:**
  - Back and Forward to a granted history entry behave the same way.
  - A `goto` from a blank page forgets nothing (`forget("")`), so it never asks again.
  - `open`: B drops the message silently, and the core tells the agent `page_not_shown` with a hint to wait for the page. Nothing is forgotten, so every retry ends the same way.
- **Round 12's original case still loops:** cards show in every linked window, so a person who keeps answering in the window they're looking at never gives the Allow to the window that holds the page.

### 3. Nit: `browser.agent.open` trusts the page key the core sends, so a page can open with the person's logins under a "without your logins" label
- **Where:** `browser_consent.rs:324-335`, `crates/perch-native/src/browser/view.rs:111-119` and `browser_consent.rs:407`.
- **Scenario:** a fake core that has S's bank.test Allow sends `key: "w1\n\0browser\nhttps://bank.test/"` and lays out the tab.
  - The key lacks `blank:agent-`, so the page opens in the person's own data store, logged in.
  - The bar still says "Opened by Claude, without your logins".
- **Fix:** refuse any key that isn't `{ws}\n\0browser\nblank:agent-…`.

### 4. Nit: the window leaves the "other site's frame" and "secret field" refusals for pictures to the core
- **Where:** `browser_consent.rs:205-208`, where pictures of local pages pass freely.
- **Scenario:** a fake core asks for a `shot` of the person's localhost tab. The tab embeds an iframe of another site, or shows a revealed password or card field.
  - The window returns the picture even though it counted `foreign: 1` or `secrets` above zero.
  - The real core refuses both cases (`server/browser_agent.rs:1539` and `:1559`).
  - WebKit's third-party cookie blocking limits the iframe case.

### 5. Important, older than this branch: a user mod can open or navigate the person's logged-in pages with no card
- **Where:** `crates/perch-native/src/mods/perch.rs:1672` and `:2438` let a mod run every `browser.*` command; `workspace/browsing.rs:819-851` handles them.
- **Scenario:**
  1. An agent writes a user mod that overrides a stock screen. User mods live under the core's data folder, which the agent can write to, and they reload when the files change.
  2. The mod calls `perch.run("browser.open", {url: "https://bank.test/…"})` from any handler.
  3. The page opens in the person's own data store, with no Allow. `browser.addressChange` and `addressKey` can likewise navigate existing tabs.
- This isn't a core message, but it gets around "acts on a page only on an Allow".

### What held up
- **Only shipped scripts run.** `own_script` is the only agent path; `browsing.rs:277` is the sole caller. Design mode's and capture's scripts are compiled into the app.
- **The window's own state decides.** `origin` and `secretOk` come from the window's own last-known address, and the page script checks the origin before acting. `destination` is the same URL that `permits` checks.
- **Reads are pinned.** A read is pinned to the site the window shows (`at`). For pictures and PDFs, the window counts again after taking the picture and compares the document, so a page that navigates in between gives `page_changed`.
- **Cards and grants come only over the link** (`client.rs:2060-2066`).
- **The listener check holds.** It runs on the connected stream itself, so there's no race on the socket path. It checks both the pid in `core.json` and the code signature of that process.
- **The core reads its requirement once,** in `listen`, before it accepts anyone. A failed read stays failed and passes nobody.
- **The activation-click rule holds.** The card's wait resets on every activation change, the click that activates the window is ignored, and the window must be active.
- **Stop clears the window's Allows first.**

### Open question
The WebSocket still isn't tied to the checked core. Suppose `core.json` keeps the real core's pid but points its port at a relaying proxy:
- The consent link checks out against the real core.
- The proxy can still send commands under any run the person allowed in this window, including another agent's run.
- It can hide those commands by dropping the activity messages the agent bar shows.

Is that accepted? Sending `browser.command` only over the checked link would close both this and finding 1.

VERDICT: REQUEST_CHANGES
[stderr]

Shell cwd was reset to /Users/hwiii/Github/perch

## Resolution (implementer)

All five findings and the open question are addressed in d8705f0e and 0c89b8c9.

1. Agents' browser channel now rides only the checked consent link, which also answers the open question. The window
   reports its pages and answers over the link, and takes commands, Stop's marker, opens and activity only from it.
   The client's own disconnect clears the window's Allows, cards and grants before the next connection says
   anything. While the link is down, `give` records nothing and `permits` refuses everything. The client test drops
   a real connection and reconnects to a fake core that never sends `server.info`: nothing reaches the window, the
   window sends that core no pages or answers, and the loss arrives between the two connections.
2. A window that lacks the Allow for where a navigation goes answers `no_window_grant_destination`, and the core
   forgets that site's grant (the goto's address, or the history entry for back and forward). Each window answers an
   `open` under its own request id; when no window makes the page, nothing opens and the site's grant is forgotten.
   A card about a page shows only in the window holding it. Both the goto loop and the refused open have core tests.
3. The window opens only keys of the agent form (`{workspace}\n\0browser\nblank:agent-<hex>`) and answers
   `bad_request` otherwise.
4. The window refuses a picture or PDF of any page that counts another site's frame (`needs_consent`) or a secret
   field (`secret_field`), local pages included. The WebKit probe checks both refusals.
5. A mod's `run` of `browser.open` with an address, `browser.addressKey` or `browser.choose` is refused outside the
   person's own click or key in that mod. `browser.addressChange` stays open: it comes from the text input's change
   event, which gpui-kit dispatches without a gesture. It only sets the draft that Enter loads, and Enter is gated.
   It is written into the phase file as follow-up.
