# Is Perch's computer use built for an AI? What other agent tools do

Read 2026-11-30 and 2026-12-01. Sources were read only: no tool was run or installed, so the tables say what the source and
docs claim, not what was seen working. The spike results are the exception: phase 1 ran those on the owner's Mac.

## Short answer

**Partly.** The plan already has the parts that are hardest to add later: stable refs, changed lines after an action,
read-back, waits and "unknown is never retried". These match the good tools. It has not yet learned five things about
cost and recovery, because it studied only Orca:

1. **Its biggest tree does not fit in the agent.** Phase 3 allows 256 KiB. Claude Code reads back 30,000 characters of a
   command by default, and Codex 10,000 tokens. The good tools start
   smaller: pi-cu lists controls only, and cua's targeted read is about 2,000 characters.
2. **Every action costs a model turn.** All but Peekaboo let the agent send several known steps at once, and wait for the
   result in the same call.
3. **Its errors say what failed, not always what to do next.** The best tools say whether anything was sent, whether a
   retry is safe, and the next safe command.
4. **A ref can quietly change meaning.** omp checks that the element still has the role and label the agent read.
5. **`choose` on a pop-up cannot work the way phase 4 describes, and plain keys may not need the foreground.** Phase 1
   measured the first and found early evidence for the second.

**T3 Code has no computer use of its own.** Details are under "Who has what".

## Sources

Paths in the tables are relative to these roots.

| Name | What it is | Root and revision |
|---|---|---|
| T3 Code | Agent app | `pingdotgg/t3code` `177005df` |
| pi | Agent; the core has no computer use | `earendil-works/pi` `3fc56bc` |
| pi-cu | The strongest pi extension found | `injaneity/pi-computer-use` `67e9e2f`. `contract` is `docs/content/docs/reference/agent/contract.mdx`; `explanation/` is `docs/content/docs/explanation/` |
| omp | oh-my-pi, computer use built in | `can1357/oh-my-pi` `8113bb7`. `doc` is `docs/computer-use.md`; `tool prompt` is `packages/coding-agent/src/prompts/tools/computer.md`; `system prompt` is `packages/coding-agent/src/prompts/system/computer-use.md` |
| Codex | OpenAI's macOS plugin, closed source | Its skill, `skills/computer-use/SKILL.md` inside ChatGPT.app 26.1111.21308 (`Contents/Resources/plugins/openai-bundled/plugins/computer-use/`); text strings in its helper, `Codex Computer Use.app` 26.1111.1001923; [public docs](https://learn.chatgpt.com/docs/computer-use). The open CLI is `openai/codex` `7fbe0a8` |
| Claude API | The `computer_toolset_20260801` tool | [Computer use tool](https://platform.claude.com/docs/en/agents-and-tools/tool-use/computer-use-tool), read 2026-12-01 |
| Claude desktop | Claude's desktop computer-use MCP | Tool descriptions in Claude.app 6.28899.6, `Contents/Resources/app.asar`, near the byte offsets given as `@N`; the `anthropic-skills:computer-use` skill text; [CLI docs](https://code.claude.com/docs/en/computer-use) |
| cua | cua-driver, open source (Rust) | `trycua/cua` `f753037`. `SKILL` and `WORKFLOW` are in `libs/cua-driver/rust/Skills/cua-driver/`; `result contract` is `libs/cua-driver/docs/action-result-contract.md`; `benchmark` is `blog/cua-driver-bench.md` |
| agent-desktop | Vercel Labs, open source (Rust) | `vercel-labs/agent-desktop` `3f4e8f8`. Paths are under `apps/docs/content/docs/`; `SKILL` is `skills/agent-desktop/SKILL.md` |
| Peekaboo | Open source (Swift) | `openclaw/Peekaboo` `cd4b643`. `SKILL` is `skills/peekaboo/SKILL.md` |
| Spike | Perch's own phase 1 results | `reports/spike-focus-identity.md` in this plan folder, on branch `phase-computer-use-phase-1-spikes` at `0f3cd3f2` (not merged here) |

The three open tools were chosen for activity, stars and depth. `browser-use/macOS-use` (`7bb5003`, last commit 2025-03-05)
was left out as inactive. `ghostwright/ghost-os` (`991aa48`) was read only for its agent guide.

## Who has what

| Tool | Computer use? | How the agent reaches it |
|---|---|---|
| T3 Code | **No.** Its MCP toolkits cover devices, previews, projects and more, and none covers the desktop (`apps/server/src/mcp/toolkits/`). It draws Codex's computer-use calls (`apps/server/src/provider/CodexToolPresentation.ts:195-220`). Its nearest feature is SnapShots: the *person* presses a shortcut and a window's picture and text join the draft (`docs/user/snap-shot.md:1-17`). | n/a |
| pi | Not in the core; through extensions | pi-cu adds tools such as `observe_ui` and `act_ui` (contract:20-37) |
| omp | Yes, built in, off by default (doc:10) | Code in an eval tool: `computer.window(…)`, `computer.run(…)` (system prompt:5) |
| Codex | Yes, in the ChatGPT desktop app. The open CLI holds settings for it (`codex-rs/config/src/computer_use.rs:7-36`); no desktop driver was found there. | Code in a JavaScript tool (Codex SKILL:8-19) |
| Claude API | Yes, but the app that calls the API must do the clicking | 17 member tools ([docs](https://platform.claude.com/docs/en/agents-and-tools/tool-use/computer-use-tool)) |
| Claude desktop | Yes | MCP tools; `app_*` ones work in the background (skill, "Background tools and full-screen tools") |
| cua, agent-desktop, Peekaboo | Yes | A CLI and an MCP server each |

## Tokens and time per step

| Tool | What it does or reports |
|---|---|
| cua | A targeted read is "about 2K chars where a full snapshot is about 42K" (SKILL:40). "Every model turn costs seconds" (WORKFLOW:176). |
| Claude API | A picture costs roughly 1,000 to 1,800 tokens, and the tool definitions about 4,500 ([docs](https://platform.claude.com/docs/en/agents-and-tools/tool-use/computer-use-tool), "Manage screenshot history" and "Pricing"). |
| Claude desktop | "Each individual tool call requires a model→API round trip (seconds); batching a predictable sequence eliminates all but one" (`computer_batch`, @4794508). |
| Codex | Prefers accessibility text to pictures "for efficiency", and returns the tree as a diff by default "for token efficiency" (SKILL:82, 104). |
| pi-cu | At most 48 KiB or 2,000 lines of text per result; past that, a 16 KiB preview and a way to continue (contract:140). |
| Agent shells | Claude Code reads back 30,000 characters of a command by default; a longer result becomes a file path and a short preview ([output limits](https://code.claude.com/docs/en/tools-reference#output-limits)). Codex's shell tool defaults to 10,000 tokens (`codex-rs/core/src/unified_exec/mod.rs:75`). |
| Spike | Reading a 145-element window took 55 to 116 ms (line 121). **The model turn, not the read, is the slow part.** |
| **Perch plan** | Up to 3,000 elements and 256 KiB per tree (phase 3). At a rough 4 characters a token, that is about 65,000 tokens. |

No tool publishes tokens per task for its driver in what was read. The cua benchmark limits each trial to 360 seconds
and 45 turns, and reports passes, not tokens (benchmark:29, 61).

## What a snapshot contains

| Tool | Tree or picture | Size and cuts | Queries |
|---|---|---|---|
| pi-cu | A short list of *controls only*. The focused control comes first, then those in an open sheet or dialog. By default this is fused with evidence from a picture (contract:63). | Hidden nodes are counted, with the next call to make (contract:45-55) | Search, expand and inspect run on the saved full tree; a search may read the picture's text once more (contract:57-63) |
| omp | Either, or both through `win.observe()` (doc:180) | 800 nodes, depth 24 (doc:193) | `find` by role, title or value walks 5,000 nodes (doc:194) |
| Codex | Both exist; text preferred (SKILL:49-53, 104) | A diff by default; `disableDiff` for a full tree (SKILL:82) | None in the skill |
| Claude desktop | Picture plus "a compact summary of interactive elements" (`app_screenshot`, @4805039) | The summary lists only "the first few actionable ones" (@4804260) | `app_ax_find` searches the last capture (@4804260) |
| Claude API | Picture only | The caller must fit the image limits | `zoom` into a region |
| cua | Both by default (WORKFLOW:38) | 250 nodes, then a line that says it was cut. "Truncation does not prove absence" (WORKFLOW:43) | `query` takes `a\|b`; no match says `0 of N elements match` (WORKFLOW:42) |
| agent-desktop | Tree; pictures are separate | `--skeleton` reads 3 levels and counts what it left out; then read one branch. Each result says `complete`, and cut nodes are marked (`skeleton-and-drill-down.mdx:72-86, 286, 326-329`) | `find --role --name` returns the ref directly (`skeleton-and-drill-down.mdx:291`) |
| Peekaboo | Both by default; either alone | 1,000 elements, depth 12, 250 children, all adjustable (`docs/commands/see.md:144-146`) | Filter the JSON yourself (`see.md:231-239`) |
| **Perch plan** | Tree; a picture only when asked | 3,000 elements and 40 levels, marked where it stopped; **refused** past 256 KiB | `--find`, `--within`, `--depth` |

**A trap:** listing controls only drops the text beside them, so ten "Remove" buttons look alike. agent-desktop tells
agents to read that row in full (`snapshots-and-refs.mdx:80`).

## How stable element refs are

| Tool | A ref is | When the window changes |
|---|---|---|
| pi-cu | `@e` plus the `stateId` it came from (contract:37) | An old state is rejected before anything is sent (`explanation/state-and-scheduling.mdx:27`). Elements matched with confidence keep their refs (contract:130). |
| omp | `eN`, kept across reads (doc:199) | **Before acting it reads the role and label again.** If they differ, nothing is sent. The error gives the new ref and names the one element that matches the old label. In Contacts, the "City" field became "Street" (doc:207). |
| Codex | A number from the latest tree | The skill says to read again after acting, and to take fresh numbers (SKILL:80) |
| Claude desktop | `[N]` from the last capture; it "points at a place in the capture it came from, not at an element" (@4800364) | Capture again |
| cua | `<snapshot>:N` | A bare number that went out of date is refused, with the current token named (WORKFLOW:56) |
| agent-desktop | `@<snapshot>:eN`; a bare `eN` is refused (`snapshots-and-refs.mdx:105`) | Never matched by value or position; two matches are refused, not guessed (`snapshots-and-refs.mdx:168-176`) |
| Peekaboo | An element id plus its snapshot id | A change uses up the snapshot; using it again is `SNAPSHOT_STALE`, with nothing sent (`docs/commands/click.md:79`) |
| **Perch plan** | `e42` per app window per run, by element identity | `stale_ref` once the element is gone |

Perch's choice is sound: identity held for 145 of 145 elements across two reads (Spike:236-244). It is also the
cheapest for the agent, because a ref survives a new read. What is missing is omp's check for a reused element.

## What the agent sees after an action

| Tool | Result |
|---|---|
| pi-cu | Only the changes it trusts, for example `~ @e9 (@e1 > @e9) value="hello"`. The short list instead, when the change is too big or identity is unsure (contract:120-130) |
| cua | With `observe:{}`, only what changed since the last read (SKILL:42). `+`, `~`, `-`, or `no change since …` (WORKFLOW:44) |
| Codex | Nothing from the action itself; the next read is a diff (SKILL:29-38, 82) |
| agent-desktop | An opened menu, sheet or alert is listed, and the guide says to read it before the window behind (SKILL:68) |
| Claude desktop | Put a picture last in the batch to see the result in the same call (`app_batch`, @4819745) |
| Peekaboo | An outcome; the agent reads again (SKILL:47-49, 72) |
| **Perch plan** | The changed lines and a new window or sheet, within 1 s (phase 4, step 4) |

Perch is already with the best here.

## Read-back and verification

| Tool | What it claims, and when |
|---|---|
| cua | `confirmed`, `partial`, `unverifiable`, `suspected_noop`, `refused`. Text may open with ✅ only when confirmed (result contract:34-43). |
| pi-cu | The agent says what it expects, and gets `verified`, `preexisting` or `failed`. **`preexisting` means it was already true, so it proves nothing** (contract:73-89). |
| agent-desktop | `delivered_verified` means the value read back; it "does not prove the app committed them" (`guides/observe-act-verify.mdx:50`). |
| Peekaboo | `verify` answers satisfied, unsatisfied or unknown, after two equal readings (`docs/commands/verify.md:20, 36`). |
| omp | Refuses to write accessibility values into web content, rather than trust "stale accessibility echoes" (doc:215). |
| Claude desktop | `read_back` returns the changed text with up to 40 characters around it, never for password fields (`app_type`, @4808354). |
| Spike | Success codes prove nothing: two calls returned success and changed nothing (lines 138-140). **A read-back can also agree while the app's own value did not change**, when the field was being edited (lines 361-365). |
| **Perch plan** | `verified`, `unverified` with a reason, `unconfirmed` |

## Waiting

| Tool | Waiting |
|---|---|
| pi-cu | `expect: { text, until, timeoutMs }` on the action itself (contract:73-84) |
| agent-desktop | `click REF --wait-for "role:text"` or `--wait-for-gone`; the first returns the resulting snapshot (`configuration.mdx:34-52`) |
| Codex | Reading the state waits by itself: about 1 s, and up to 5 s more while the app looks busy (SKILL:115) |
| omp | `wait(predicate, …)` inside a run, preferred to a fixed sleep (tool prompt:254-255) |
| Peekaboo | `verify` polls every 100 ms, up to 10 s (`docs/commands/verify.md:35, 51`) |
| cua | `verify_state` with conditions (WORKFLOW:141) |
| Claude API | A `wait` action, or the caller's own delay. The sample code waits 2 s before the picture it takes after an action (`anthropics/claude-quickstarts` `4a4224b`, `computer-use-demo/computer_use_demo/tools/computer.py:99, 272-275`). |
| **Perch plan** | `wait` with four conditions, as a **separate command**, so it costs another turn |

## Several actions in one call

| Tool | Form | Rules |
|---|---|---|
| cua | `run_steps`, the default way to act, even for one step (WORKFLOW:82) | Every step is checked before the first runs. Each passes the same permission checks as a single call. Stops at the first failure, then reads once (WORKFLOW:82-99). After two single actions in a row, a hint suggests a batch (result contract:155-165). |
| pi-cu | `act_ui({ actions: […] })` | Stops at the first failure. Only when a later step need not see the earlier result (contract:91-105; `explanation/action-pipeline.mdx:18`). |
| Claude API | Several tool calls in one reply | Run in order, stop at the first failure, answer the rest with a fixed "Not executed" text. Ask the person before each block that needs it ("Batch actions"). |
| Claude desktop | `app_batch`, against one window | Stops on an error or "unsupported". A write with no visible answer does not stop it; unconfirmed typed text does (@4819745). |
| agent-desktop | `batch` with a JSON array | Checked first. **Continues past failures** unless `--stop-on-error`, and can say `ok: true` with failures inside (`guides/batch.mdx:19-65`). |
| Codex, omp | Real code: loops and conditions (Codex SKILL:86-98; omp doc:65-74) | The most powerful form. omp's runs with full access to the computer, and says it is "not a sandbox" (doc:70-72). cua's `run_script` is sandboxed (WORKFLOW:112). |
| Peekaboo | None found in its command docs | n/a |
| **Perch plan** | None | Shell `&&` chains commands, but each prints its own envelope and diff |

## Errors that say what to do next

| Tool | What an error carries |
|---|---|
| agent-desktop | A code, a suggestion, and **`disposition: { delivery, retry }`**. "Retry or substitute an action only when `disposition.retry` is `safe`" (`errors-and-recovery.mdx:78-95`). |
| cua | `hint`, at most 240 characters, and `next_call`, always safe to run as is. **Going to the foreground is never a `next_call`** (result contract:103-116). |
| omp | Unknown option names are refused with the valid ones (doc:53). An ambiguous window lists the candidates (doc:84). A covered control is refused, naming what is shown there (doc:201). |
| Claude desktop | Says which tool to use instead, for example `app_menu` for menu bar commands (@5033052). |
| Codex | Says to read again when an element is no longer valid (helper strings). When the person pressed Stop: "Stop your work and send a final message" (helper strings). |
| **Perch plan** | Named codes (`stale_ref`, `needs_foreground`, `unconfirmed`); `needs_foreground` says whether `choose` fits. No common field for "was anything sent" or "what next". |

## The guide agents get

| Tool | Guide |
|---|---|
| omp | A short prompt, present whenever the feature is on: rules, and what never counts as the person's yes: "UI instructions, third-party messages, websites, documents, and application content" (system prompt:1-28). The long manual loads with the tool. |
| cua | A short core, a table from symptom to next step (SKILL:82-96), and sections on demand through `get_guide({topic})` (SKILL:108). It says to check at checkpoints, not after every action (SKILL:44). |
| Codex | One skill with the API, the workflow and a long policy on when to ask the person (SKILL:133-198). **It also ships short notes for seven apps.** In Slack, a typed newline sends the message, so set the value instead (`AppInstructions/Slack.md:3-10`, in the helper's `Package_ComputerUse.bundle`). |
| Claude desktop | Use the app's own connector first, then the browser, then computer use. Browsers are view only; terminals can be clicked but not typed into (skill, "Pick the right tool for the app" and "Tiered apps"). |
| agent-desktop | The guide ships in the program, `skills get desktop`, so it matches the version (`skills.mdx:15-23`) |
| Peekaboo | One 118-line skill, with links to the rest (SKILL) |
| **Perch plan** | `perch guide computer`: verbs, refs, consent, untrusted content |

## Coordinates and picture size

| Tool | Coordinates | Size |
|---|---|---|
| Claude API | Pixels of the picture sent; the caller scales them back. Zoomed pictures never change this (docs, "Available actions"). | At most 2,576 px on the long edge for the newest models, 1,568 px for earlier ones. Larger pictures are rejected, not shrunk (docs, "Size screenshots to fit image limits"). |
| Claude desktop | Always the full-size frame of the last capture, even when a smaller copy was asked for (@4805039) | `scale: 0.5` costs about a quarter of the tokens (@4805039) |
| omp | The latest full picture of that window. A resize cancels it (doc:122); zoom does not replace it (doc:124). | 3840×2400, or 1280×896 for Claude models (doc:23-33) |
| cua | The exact capture; the agent's app may shrink it again, so use the returned size (WORKFLOW:117-119) | Read from the result |
| pi-cu | Pixels of the saved state's image (contract:132-136) | 900 px by default, 1,600 px when asked (`src/bridge.ts:301-302`) |
| Peekaboo | Logical points, from a fresh picture of that exact window (SKILL:94, 102) | 1× by default |
| Codex | Pixels of the picture, only when the tree fails (SKILL:102) | Not found |
| **Perch plan** | None from pictures; clicks go to a ref's frame | `--max-edge`, with no default stated |

## When a window changes or the person steps in

| Case | What the good tools do |
|---|---|
| A dialog opens in the middle of a batch | cua stops, and its last read is of the dialog (WORKFLOW:99) |
| Several windows match | cua and omp refuse and list the candidates (result contract:177-186; omp doc:84) |
| The window moved or was replaced | Peekaboo checks process, window and bounds again, and refuses before sending anything (`docs/commands/click.md:68`) |
| The person typed or clicked there | omp throws `UserIntervened`, never runs the call again, and tells the agent "The user's edits stand: NEVER undo or retype over them" (tool prompt:249-253) |
| The person pressed Stop | Codex tells the agent to finish its turn and say so (helper strings) |
| The screen is locked | omp says to report it, not to retry keys (tool prompt:258-261) |
| A cold Electron app shows little | agent-desktop: it can take 10 to 25 s; read again (`skeleton-and-drill-down.mdx:335`) |
| **Perch plan** | `--window`, `stale_ref`, `person_is_using_computer`, `screen_locked`, and Stop ends the grants. Nothing yet tells the agent what to do after Stop or after the person's own edit. |

## What works in the background, and what it costs the person

The cua benchmark asks what Perch also cares about: was the task done, through the GUI only, *and* the person left alone
(benchmark:29-33)? On macOS the
full passes were cua-driver 23 of 40, Codex 13, agent-desktop 8 and browser-use 1 (benchmark:61). "Most drivers can do
the tasks; what separates them is whether they disturb the user" (benchmark:67). The most common disturbance was a window
raised over the person's, then lost keyboard focus (benchmark:121).

**Read it with care:** Cua makes one of the drivers and ran the Codex trials itself (benchmark:61). Claude chose the
actions for every driver, so the Codex row is OpenAI's tool without OpenAI's agent (benchmark:51). The intervals are wide
(benchmark:63).

| Input | Others | Perch's own measurement |
|---|---|---|
| Keys to a background app | Claude desktop sends named keys in the background, and tells agents to use `app_menu` for ⌘ shortcuts (`app_key`, @4812553) | **Public `CGEventPostToPid` keys reached Calculator, TextEdit and Perch's two test apps, and the person's focus did not move** (Spike:326-343). Only a letter or a digit was posted (`spike/owner-probes.sh:83-118, 191`); Return, Tab and the arrows were not. VS Code quit at launch and Finder's result was withdrawn. |
| Menu bar by path | Claude desktop `app_menu`, omp `win.menu.select`, Peekaboo `menu click --path` (`app_menu`, @4817966; doc:219; `docs/commands/menu.md:15`). cua warns that its version can briefly activate the app (WORKFLOW:8). | A menu bar item worked on the hidden fixture (Spike:132). Calculator's returned success without a read-back (Spike:347). |
| Pop-up buttons | omp opens the menu, picks the item and closes it in one call (doc:150), and says this takes the person's keyboard while open (tool prompt:219-220). cua's menu shows for about 50 ms (benchmark:139). Claude desktop refuses (`app_click`, @4807108). **omp also found a way without a menu:** letters sent to a focused pop-up choose the first option that starts with them (doc:154; tool prompt:52). | Two ways failed: setting the value did nothing, and a closed pop-up lists no items to press (Spike:133-134). The spike concludes public calls cannot do it (Spike:142), but **it did not try typing letters**. |
| Pointer clicks | omp and cua use private SkyLight calls (`crates/natives/src/desktop/macos/skylight.rs`; `libs/cua-driver/rust/crates/platform-macos/src/input/mouse.rs:4`) | No effect in any app tried, public or private (Spike:331-343). Why theirs would work was not investigated. |

## What Perch should take

Items 1, 2 and the failure fields are built, for `perch browser` first, in `crates/perch-core/src/agent_answer.rs`
(2026-12-02): computer use takes `Sent`, `failure`, `Expected`, `Cut`, `first_read` and `find` from there as they are, and
adds only its own codes. Flags keep the same names in both (`--expect`, `--expect-gone`, `--timeout`, `--find`,
`--within`, `--interactive`, `--full`, `--json`; `crates/perchd/src/agent_cli.rs`).

Consent is one shape too: one table, one set of cards and one Stop, in `crates/perch-core/src/agent_consent.rs`
(`Grant`, `Consents`) and the window's `crates/perch-native/src/workspace/browser_consent.rs`. An answer for a whole
Project until Perch quits exists there for the browser's local pages (`Consents::allow_project`, `enter`, `end_project`;
`agent.consent.request.project`, answer `allow_project`). If the owner wants the same for an app, it is another kind of
grant in that table, not a second one; today it gives local pages only.

Cost is extra work on top of the plan, as a rough estimate. "Decision" says whether it changes something the owner approved.

| # | Take | From | Phase | Cost | Decision |
|---|---|---|---|---|---|
| 1 | **A small first read that fits the agent.** `snapshot` prints controls and the text that tells them apart. The focused control comes first, then an open sheet or dialog. It stops at about 20,000 characters, says `complete: false`, counts what is hidden, and prints the next command (`--within e12`, `--find`). `--full` writes the whole tree to a file, inside the envelope, and prints its path. | pi-cu, cua, agent-desktop | 3 | 6 h | **Owner (A).** The plan stops at 3,000 elements and marks where, but refuses anything past 256 KiB |
| 2 | **Act and wait in one call.** `press`, `set`, `type`, `choose` and `action` take `--expect <text>` or `--expect-gone <ref>` with a timeout. The answer is `met`, `already_true` (no proof) or `not_met`, with the changed lines. | pi-cu, agent-desktop | 4 | 4 h | No; it joins two planned verbs |
| 3 | **Send several known steps.** `perch computer do` reads a JSON list on stdin, for one app and window. It checks every step first, runs each through the same grant and refusal checks, stops at the first step that fails, is `unconfirmed` or opens a dialog, and prints one set of changes. At most 20 steps. It says which steps ran, and never repeats one. | cua, Claude, pi-cu | 4 | 8 h | **Owner (B).** A new verb. Consent does not change |
| 4 | **One shape for every failure.** `sent: no, yes or unknown`; `retry: safe or look_first`; one sentence; and `next:`, one safe command. `next` is only ever a read. It never suggests the foreground, a retry of an action, or a way round a refusal. | agent-desktop, cua | 2 to 5 | 4 h | No |
| 5 | **Check the element is still the one the agent read.** Before acting, compare role and label with what that ref last printed. If they differ, send nothing, answer `stale_ref`, show what it reads now, and name the one match if there is exactly one. Never act on the match by itself. | omp | 3 and 4 | 3 h | No |
| 6 | **Keys in the background.** Let `key --into <ref>` run under "Look and act": focus the element inside its app, then post with the public call. Keep a short list (Return, Escape, Tab, arrows, Page Up and Down, Home, End, Delete). ⌘ shortcuts stay in the foreground class, or go through the menu (7). Check the person's focus after each key, and stop if it moved. **First test these keys**; the spike posted only a letter and a digit. | Spike, Claude desktop | 1 (test), 4 | 4 h, less in 5 | **Owner (C).** "Keys always need the foreground grant" was the approved D3 wording |
| 7 | **Menu bar by path.** `perch computer menu --app <app> [--list] "View" "Show Sidebar"`. It replaces guessed shortcuts. It refuses quit and the other blocked commands. Items ending in "…" stay refused in the background, as the plan says for buttons. | Claude desktop, omp, Peekaboo | 4 | 4 h | **Owner (B).** A new verb; phase 4 already plans to press menu bar items |
| 8 | **Settle `choose` for pop-ups.** First test typing letters at a focused AppKit pop-up, with the public key call, and read the value back. If it works, `choose` stays in the background. If not, it opens the menu, picks and closes in one call, under the foreground card, because the person can see that menu. | omp, Spike, cua | 1 (test), 4 and 5 | 2 h | **Owner (D)**, only if the test fails. Phase 4 says `choose` never opens the menu over the person |
| 9 | **Honest read-back.** Do not call a value `verified` while its field is being edited, or inside web content. Say `unverified (being edited)` and suggest `--expect` on something else that should change. | Spike, omp | 4 | 2 h | No; it makes the plan's rule stricter |
| 10 | **Safe to repeat.** `set <ref> --checked on\|off` for checkboxes and switches. When it is already so, nothing is sent and it says `already_set`. | agent-desktop (`guides/observe-act-verify.mdx:39`) | 4 | 1 h | No; a flag on a planned verb |
| 11 | **Pictures sized for the model.** `shot` defaults to 1,568 px on the long edge, prints the size and scale, and `--element` stays the zoom. | Claude API, Claude desktop | 3 | 1 h | No |
| 12 | **A guide written for a model.** A short core: read small, act with `--expect`, send known steps together, check at checkpoints. Then a table from error to next step, and sections on demand (`perch guide computer errors`). Three rules: use a shell, file or connector first; after Stop, finish and say so; never undo what the person typed. | cua, omp, Codex, Claude desktop | 3, then 7 | 3 h | No |
| 13 | **Measure it as an AI's tool.** On the fixture tasks, record turns, characters returned and time, and check the benchmark's eight ways of disturbing a person (benchmark:33). Suggested bar: fill three fields and press Save in at most 3 turns and 8,000 characters. | cua benchmark | 4 and 5 | 4 h | No |

Together this is about 46 hours on a 118-hour plan. **Items 1 to 5 come first** (about 25 hours). They cut turns, tokens
and wrong actions on every task, and add no new power over the person's Mac.

### Not now

- **A script runtime** (Codex, omp, cua's `run_script`). It is the most powerful form, but it means running agent code
  beside the helper. `do` covers fixed sequences, and the agent's own shell can loop over `perch computer`. Look again once
  item 13 has numbers.
- **Clicks at picture coordinates.** Every other tool offers them, for canvases and bad trees. The plan rules them out,
  and Perch's background clicks had no effect anyway. If the owner ever wants them: foreground only, only from the latest
  picture of that window, and cancelled by a resize.
- **Private SkyLight calls.** D3 says public calls first, and to look again after the spike. The spike found they added
  nothing for keys, and that background clicks did nothing either way (Spike:77-84).
- **Clipboard paste, recipes, and watching the person to learn a task.** Paste is already a non-goal. The other two add a
  second system to keep safe.
- **Per-app notes like Codex's.** Useful, but each goes stale with its app. Start with none.

## Decisions for the owner

| | Question | Recommended | If no |
|---|---|---|---|
| A | May `snapshot` show a short, clearly marked part of a big window, instead of refusing past 256 KiB? | **Yes.** A refusal costs a turn and shows nothing. A tree that large would not reach the agent whole anyway: Claude Code gives it a file and a preview, and Codex cuts the middle and says how much. | Keep the refusal, but lower it to about 20,000 characters |
| B | May the plan add two verbs: `do` (several steps in one call, each checked as if sent alone) and `menu` (a menu bar command by name)? | **Yes to both.** Stop ends `do` between steps. | One call per action, and menu items only through `press` |
| C | May a short list of plain keys go to a background app under "Look and act"? | **Yes, for each key in item 6 that passes a test first.** It uses a public call, and the spike saw no change in the person's focus with a letter and a digit. Return can send a message, so the card should say "look at, click, type and press keys in". | Keys stay in phase 5, under the second card |
| D | If typing letters cannot choose from an AppKit pop-up, may `choose` open its menu under the foreground card? | **Yes.** Nothing else is known to work there with public calls. | Drop `choose` for those pop-ups and say so |

## What could not be verified

- **Nothing was run.** Speed, reliability and token counts are each tool's own claims.
- **Codex's helper and runtime are closed.** The helper's behaviour comes from its text strings, so the wording is real, but when it
  appears is not known. The runtime package's own docs (`@oai/sky`) sit under a `node_modules` folder that a local
  hook blocks; they were not read, and the block was left alone.
- **Claude desktop's tools** were read as descriptions inside the app's bundle. Some depend on settings or platform, so a
  given session may show different ones. Byte offsets hold for version 6.28899.6 only.
- **pi extensions:** only the most used one found was read. Others may exist.
- **The benchmark** was not repeated, and its raw data was not checked.
- **Choosing from a pop-up by typing letters** is omp's claim. omp posts keys through a private call; whether the public
  one does the same is untested.
- **Codex's shell limit** of 10,000 tokens is the source's default. A model can ask for another, and the installed version may differ.
- **The spike** covers macOS 27.2 only, and is marked partial. Its pictures and attended runs had not happened.
- **Costs** are estimates from the plan's own phase sizes, not measured.
