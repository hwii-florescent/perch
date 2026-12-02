# Can agents use Perch's browser instead of Playwright and the like?

Read 2026-12-01. Sources were read only: no tool was run or installed, and neither was Perch. The tables say what source and
docs claim, not what was seen working. Perch is main at `5cca55a1`.

## Short answer

**Partly.** An agent can drop the other browsers today for one kind of work: looking at a local page and using plain forms
on it, while the person has that agent's tab on screen in the native app. It cannot drop them for work nobody is watching,
which a headless browser does well.

The shortest list of what is missing, most important first:

1. **Working while nobody looks.** A new page stays unopened until someone views it, and each run waits for a click on its
   consent card. So a sub-session, or an agent left alone, usually cannot test.
2. **Real input and dialogs.** There is no drag, double click or real hover, and `confirm()` is probably answered Cancel
   without a word.
3. **A wait that is built in.** `perch browser wait` knows only `--shown`. An agent can poll in a shell loop (`until perch browser
   text | grep -q Saved`), which is slow and easy to get wrong.
4. **Request status.** An agent cannot see that `POST /api/save` answered 500.
5. **A first read that fits.** A snapshot may be 256 KiB, more than an agent gets back from one command.
6. **Flows in one call.** Known refs can be chained with `&&` today, up to a second each. Past a page load, a script has to take
   a new snapshot and pick refs out of its text.

Items 1, 4 and 5 change part of the approved design, and 3 and 6 add to it, so "Owner decisions" asks about each. Item 2 needs no
new decision. Projects' own Playwright tests stay either way: Perch's browser is not a test runner and
does not exist in CI.

**Consent on localhost is one click per run.** That is fine when the person is there. It stops an unattended agent after two
minutes. The options are under "Consent on localhost".

## Sources

Paths in the tables are relative to these roots. A bare `:12` continues the file named just before it.

| Name | What it is | Root and revision |
|---|---|---|
| Perch | This repository | main `5cca55a1`. `rules` is `crates/perch-core/src/browser_agent.rs`; `server` is `crates/perch-core/src/server/browser_agent.rs`; `page.js` is `crates/perch-core/src/browser_agent_page.js`; `consent` is `crates/perch-core/src/agent_consent.rs`; `guide` is `crates/perchd/src/guide.rs`; `native` is `crates/perch-native/src/browser/`; ARCH and DEC are `docs/ARCHITECTURE.md` and `docs/DECISIONS.md`; `plan` is this folder's `plan.md` |
| PW CLI | Playwright's command line for agents | `microsoft/playwright-cli` `bca79d3`. `README`; `SKILL` is `skills/playwright-cli/SKILL.md` |
| PW MCP | Playwright's MCP server | `microsoft/playwright-mcp` `1c32920` |
| agent-browser | Vercel Labs, open source | `vercel-labs/agent-browser` `c38b566`. `SKILL` is `skill-data/core/SKILL.md`; `commands`, `refs` and `trust` are `commands.md`, `snapshot-refs.md` and `trust-boundaries.md` in `skill-data/core/references/` |
| DevTools MCP | Google, for Chrome | `ChromeDevTools/chrome-devtools-mcp` `6e07ea6`. `tools` is `docs/tool-reference.md` |
| browser-use | Python helpers over Chrome's protocol | `browser-use/browser-use` `211fd14`. `SKILL` is `skills/browser-use/SKILL.md` |
| Stagehand | Browserbase's SDK and its `browse` command | `browserbase/stagehand` `3d901dc`. `browse` is `packages/cli/README.md` |
| Claude in Chrome | Anthropic's extension; acts in the person's own Chrome | [Docs](https://code.claude.com/docs/en/chrome.md), read 2026-12-01 ("doc" plus line of the Markdown page); the `anthropic-skills:chrome-browser` skill |
| Claude's Browser pane | The browser inside Claude's desktop app | [Docs](https://code.claude.com/docs/en/desktop.md), read 2026-12-01 ("pane doc"); the `anthropic-skills:built-in-browser` skill |
| Codex | The browser in the ChatGPT app, closed source | Its plugin in ChatGPT.app 26.1111.21308, `Contents/Resources/plugins/openai-bundled/plugins/browser/`: `SKILL` is `skills/control-in-app-browser/SKILL.md`, the rest is `docs/`. The open CLI, `openai/codex` `fad6612`, holds only settings for it (`codex-rs/config/src/browser_use.rs:7-22`) |
| Orca | The closest product to Perch | `stablyai/orca` `caa8af46`. `basic` and `advanced` are `src/cli/specs/browser-basic.ts` and `browser-advanced.ts` |

**Costs** are my estimates: S is up to half a day, M is one to two days, L is three to five days.

**Phases.** The phases still open (5 web and Tauri, 6 phone, 7 remote hosts, 9 docs) own none of these gaps except the two
marked. The rest would be a new phase, called **10** here ("Agents test a local app"). Its slices are 10A waiting, steps and
reads; 10B pages nobody is watching; 10C real input and dialogs; 10D requests, frames and scripts. No phase file was changed.

## The jobs, one table each

### 1. Open a local dev server

| | Perch today | Best other tool | Gap | Cost | Phase |
|---|---|---|---|---|---|
| Open the page | `open <url>` adds a tab beside the agent's (`server:1524-1635`). When no window views the agent's tab, or its split is custom or already has four panes (`server:942-951`), the new tab waits in the strip and `open` answers `page_not_shown` with its id (`server:1619-1626`) | PW CLI opens a browser of its own, headless by default (`README:76`) | The page cannot be read until the person shows it once. Any page already live in the same Workspace can be used instead (`server:335`) | L | 10B, owner decision |
| Reload after an edit | `reload` (`guide:194`) | The same everywhere | None | none | none |
| A server on another computer | Not yet | Orca sends a remote Workspace's page traffic, loopback included, through that host (`docs/site/content/docs/browser/overview.mdx:29`) | An agent on a remote host cannot use the desktop's pages | planned | 7 |

### 2. Read a page

| | Perch today | Best other tool | Gap | Cost | Phase |
|---|---|---|---|---|---|
| Accessibility snapshot | A tree with refs; `--interactive`, `--within`, `--depth`, `--changes` (`guide:168-173`). At most 256 KiB, then refused rather than cut (`rules:35`, `:1276-1285`) | PW CLI saves the snapshot to a file and can search it, with lines of context (`SKILL:325-361`) | The first read can be larger than the agent's tool returns. See "Fit for an AI" | M | 10A |
| Rows with the same button | `--interactive` is a flat list of controls (`page.js:276`, `:298-301`), so ten "Delete" buttons look alike | agent-browser adds a hint such as `in:Blue mug` (`refs:65-78`); `browse snapshot --filter` keeps a match's ancestors (`browse:102`) | No row context in the short read | S | 10A |
| Text | `text`, at most 64 KiB (`rules:37`) | `browse get markdown` (`browse:137`) | None that matters | none | none |
| Picture | `shot`, the visible part or one element (`guide:176-178`), only of a page on screen (`native/mod.rs:841`) | PW CLI `--full-page` (`README:211-217`); agent-browser `--annotate` puts refs on the picture (`SKILL:215-222`) | No full-page picture; none of a hidden page | M | 10B; full page is out of this plan (`plan:101`) |
| Frames | Never entered (`page.js:315-317`) | agent-browser puts a frame's contents in the snapshot (`SKILL:249`) | An embedded editor, checkout or Storybook canvas is blank to the agent | M for frames of the same site, L for others | 10D |
| Shadow DOM | Open roots are read (`page.js:321`); closed ones cannot be | Chrome's protocol reaches more | Small | none | none |

### 3. Act

| | Perch today | Best other tool | Gap | Cost | Phase |
|---|---|---|---|---|---|
| Click | Pointer and mouse events, then `el.click()`, all synthetic (`page.js:475-485`) | agent-browser sends trusted input and refuses a click on a covered element (`commands:133`) | A covered button is "clicked" anyway, so a test passes where a person would fail. A page that checks `isTrusted` may ignore it | S for the covered check, L for trusted input | 10C |
| Double, right and modified clicks | None | PW CLI `dblclick`, modifiers and buttons (`README:143-179`) | Missing | S | 10C |
| Type and fill | Works on inputs and text areas, with React-safe value setting (`page.js:436-454`). In a rich editor the text is appended as plain text (`:442-446`) | Trusted key input in every tool built on Chrome's protocol | Rich editors (ProseMirror, Lexical, Monaco) are doubtful. Not tested | L, with trusted input | 10C |
| Several fields at once | One verb per field. After one snapshot an agent can chain them with `&&` in one shell command, at up to 1 s each (`server:1427-1452`) | PW MCP `browser_fill_form` (`README:1034`); DevTools MCP `fill_form` (`tools:125-131`) | Slow, not impossible: six fields take about six seconds | in `do` | 10A |
| Keys | 26 named keys and characters. Characters are typed, and Enter, Space, Tab and Backspace do their usual work; other named keys only fire events, with no `code` or `keyCode` (`page.js:455-456`, `:535-569`) | PW CLI and the others press real keys | Arrow keys do not move a native slider or caret; shortcuts read by `code` do not fire | S for `code`, the rest with trusted input | 10C |
| Select | Native `<select>` only; for others the refusal says to click (`rules:1244-1247`) | agent-browser's `select` also opens a custom list and picks the option (`commands:106-108`) | One more turn per custom list | S | 10C |
| Dialogs | No verb. `alert` probably closes by itself and `confirm` answers Cancel (inferred, see the end), and the agent is not told | agent-browser accepts an `alert` and lets the agent answer `confirm` and `prompt` (`SKILL:251`) | "Delete, then confirm" cannot be tested, and looks like a button that does nothing | M | 10C |
| Hover | Events only (`page.js:486-488`) | Every tool built on Chrome's protocol moves a real pointer | CSS `:hover` menus do not open | L, with trusted input | 10C |
| Drag | None | PW CLI `drag` and `drop` (`README:143-179`); Orca `drag --from --to` (`basic:190-192`) | Sortable lists, sliders and canvas cannot be tested | M for drag by events; canvas needs trusted input | 10C |
| Upload | One file, 5 MiB, a card every time, even on localhost (`page.js:616-628`, `rules:60`, `consent:180-195`) | DevTools MCP takes several files (`tools:183-192`) | One file at a time, and each one asks | S for several files; the card is an owner decision | 10C |

### 4. Wait

| | Perch today | Best other tool | Gap | Cost | Phase |
|---|---|---|---|---|---|
| For a result | No verb: `wait` without `--shown` is refused (`rules:767-770`), and an action waits at most 1 s for the page (`rules:50`, `server:1427-1452`). A shell loop over `text` or `snapshot` works, since every verb prints plain text | agent-browser waits for an element, text, an address, a script or a load state (`SKILL:152-164`) and says "Agents fail more often from bad waits than from bad selectors" | Each agent writes its own loop, starts a process per look, and must remember a time limit. The guide shows no example | M for the verb; S for a guide example today | 10A |
| For a load | An action's answer says whether the page had settled (`rules:1767-1768`, `:1862`) | `browse wait load` (`browse:149`) | Covered by the same verb | in the above | 10A |

### 5. Console and network

| | Perch today | Best other tool | Gap | Cost | Phase |
|---|---|---|---|---|---|
| Console | Errors with stacks, and log, warn and error text, last 500 entries (`guide:495-501`, `browser_agent/capture.js:42-72`). A logged object shows only as `[object]` (`browser_agent/console_hook.js:61-84`) | DevTools MCP returns messages with source-mapped stacks (`README:18-19`, `tools:451-465`) | `console.log(state)` tells the agent nothing. An agent that edits the app can log `JSON.stringify(state)` instead | leave: the hook reads no object on purpose, since a read can run the page's code (`browser_agent/console_hook.js:7-12`). Say the workaround in the guide | none |
| Finding an entry | The whole list, or `| grep` | PW CLI filters by level (`README:293-323`); Claude in Chrome takes a pattern (skill, "Reading console output") | Small | S | 10A |
| Requests | Address, kind, size and time. Status only for the document, and no method (`guide:183-186`, `:497-499`), because WebKit does not give them (`phase-03-console-network-pdf.md`, Outcome) | DevTools MCP gives status (`src/formatters/NetworkFormatter.ts:197`), headers and bodies (`tools:358-368`) | A failed `fetch` looks like a good one unless the page logs it | M: wrap `fetch` and `XMLHttpRequest` on local pages, as the console hook wraps the console. This widens the approved script (DEC:162-167) | 10D, owner decision |
| Headers and bodies | Never (`plan:33`, `:49`) | DevTools MCP, PW CLI | Debugging an API from the page. The agent can often use `curl` or the server's log instead | leave | none |
| Performance, memory, Lighthouse | None | DevTools MCP only (`tools:26-58`) | Real, and rare | leave | none |

### 6. Run a script in the page

| | Perch today | Best other tool | Gap | Cost | Phase |
|---|---|---|---|---|---|
| Evaluate | Refused by design (`plan:94`, `:117`) | Playwright `browser_evaluate` (PW MCP `README:1013`); DevTools MCP `evaluate_script` with refs as arguments (`tools:389-406`) | No computed style, no app state, no setup such as "log me in as this test user" | M on local pages | 10D, **changes a decision** |
| Computed styles | Only those in a Design mode note the person made and shared (`perch browser notes`, `crates/perch-core/src/browser_notes.rs:767-773`) | DevTools MCP `get_css_styles` (`tools:422-434`) | "Why is this button blue?" needs a guess or a picture | S: a read-only `style <ref>` needs no script | 10D |

### 7. Several tabs

| | Perch today | Best other tool | Gap | Cost | Phase |
|---|---|---|---|---|---|
| List and address | `tabs` lists the Workspace's pages, and the verbs that read or act on one take `--page` (`guide:164-213`) | DevTools MCP needs a page id on each call (`tools:88-93`) | None | none | none |
| How many | Two pages an agent opened per run; a third reuses the least recently used (`rules:51-52`) | No such limit in the others | Comparing three sizes or two users needs care | S, owner decision (`plan:236`) | 10B |
| A link to a new tab | Takes over the same page (`native/view.rs:243-246`, `:265-280`) | PW CLI and Orca open a tab | A popup sign-in that talks to its opener cannot work on an agent's page | M | 10D |
| Close | No verb; the person closes it | `tab close` everywhere | Pages pile up, at most two a run | S | 10B |

### 8. Viewport, device and dark mode

| | Perch today | Best other tool | Gap | Cost | Phase |
|---|---|---|---|---|---|
| Size | Any size from 200 to 4096, or phone, tablet, laptop (`rules:61-68`) | PW CLI `resize` (`README:143-179`) | None | none | none |
| Dark mode | `--appearance light\|dark\|system` (`guide:211-213`) | PW CLI emulates it too (`README:266-275`) | None | none | none |
| Touch, pixel ratio, reduced motion, user agent | None. Another user agent is a non-goal (`plan:98`) | PW CLI `--device` (`README:367-380`); DevTools MCP `emulate` (`tools:285-301`) | A site that looks at touch or the user agent stays on its desktop version | M for the first three, if WebKit allows each | later; the user agent stays out |
| Geolocation, offline, slow network | None; out of this plan (`plan:101`) | DevTools MCP `emulate` | Accepted | leave | none |

### 9. Logins and profiles

| | Perch today | Best other tool | Gap | Cost | Phase |
|---|---|---|---|---|---|
| Stay signed in | All agents' pages share one Agent profile that lasts between launches, macOS 14 and later (DEC:14-16, `native/view.rs:235-255`) | Orca has named profiles (`docs/site/content/docs/browser/profiles.mdx:5-11`) | None for everyday use | none | none |
| Type a test password | Allowed on local pages only (`consent:165-179`) | No limit in PW CLI | None on localhost | none | none |
| A clean start, or two users at once | No verb; the profile is shared | PW CLI starts each session in memory and can open an isolated context (`README:84-92`, `:223-227`) | "Sign up as a new user" starts signed in as the last one, and two agents on one app share its cookies | M: `open --fresh`, a store of its own that keeps nothing, as before macOS 14 today. The person can clear a profile by hand (`phase-08-everyday-browser-and-profiles.md:32-33`) | 10B, **changes a decision**: every agent's page shares one profile (DEC:14), and agents do not choose profiles (`plan:117`) |
| Save, load or edit cookies | Refused (`plan:95`) | PW CLI `state-save` and cookie verbs (`README:233-260`) | Accepted. A fresh store covers the testing case | leave | none |

### 10. Downloads and PDFs

| | Perch today | Best other tool | Gap | Cost | Phase |
|---|---|---|---|---|---|
| Download | Goes to the person's Downloads folder (`native/view.rs:282-288`); the action's answer counts it and says so (`rules:1812-1816`) | Orca `download --selector --path` (`advanced:277-279`) | The agent learns that a file came, not its name | S: name the file in the effects | 10D |
| PDF | `pdf`, the whole page, only of a page on screen (`native/mod.rs:841`) | PW CLI `pdf` (`README:217`) | Same as job 1: someone must be looking | in 10B | 10B |

### 11. Without taking focus, or headless

| | Perch today | Best other tool | Gap | Cost | Phase |
|---|---|---|---|---|---|
| Keyboard and focus | Never takes the person's keyboard (ARCH:1143-1150). Better than a headed browser | Codex keeps browser work in the background by default (`docs/visibility.md:2-4`) | None | none | none |
| A page in the background | Reads and actions work on a hidden page once it has been shown; pictures and PDFs do not (`native/mod.rs:826-848`) | Codex; Orca opens a tab behind the visible one (`basic:236-243`) | A page nobody has shown has no view at all | L | 10B, owner decision |
| No window at all: CI, SSH, Linux, the phone | Not possible: `no_window_to_ask` (ARCH:1111-1113), or `no_window` when the run was already allowed (`server:1532-1547`) | PW CLI and agent-browser, headless | Permanent. Use Playwright there | leave | none |

### 12. Several agents at once

| | Perch today | Best other tool | Gap | Cost | Phase |
|---|---|---|---|---|---|
| Separate pages | Each run opens its own, and each run has its own grants and refs (ARCH:1109-1110, `:1139-1140`) | agent-browser gives each session a browser (`SKILL:236-245`) | Pages are separate, cookies are not (job 9) | in `--fresh` | 10B |
| Sub-sessions | Each needs its own card, and each new page must be shown once. Several may share one live page of their Workspace (`server:335`), but then they act on the same page | No card and no window in PW CLI | With eight sub-sessions, the person answers eight cards and shows each new page | L | 10B, owner decision |
| Clashes with the person | Waits while the person uses the page (`rules:44-48`) | Claude in Chrome works in its own tab group (doc:13) | None; Perch is careful here | none | none |

### 13. A repeatable flow or test

| | Perch today | Best other tool | Gap | Cost | Phase |
|---|---|---|---|---|---|
| Repeat a flow | No verb. A ref belongs to one document (`page.js:54-60`), so a shell script must take a new snapshot after each load and find its refs by role and name with `grep` | agent-browser saves and replays flows, experimental (`commands:313-333`) | Possible and fragile: ten buttons named "Delete" break it | M: `do` takes steps that name a control by role and name, so the steps are a file the agent keeps | 10A |
| Become a real test | None | PW CLI records actions and prints them as Playwright code (`README:311-312`); PW MCP has test assertions (`README:1660-1706`) | **Do not build.** A project's tests must run in CI and in Chromium and Firefox. Perch's pages are WebKit only | leave | none |
| Mock a request | Refused (`plan:95`) | PW CLI `route` (`README:281-286`); DevTools MCP `mock_network` (`tools:59-61`) | "What does the page show when the API fails?" needs a change in the app or Playwright | leave | none |

## Fit for an AI

The owner approved these five points for computer use on 2026-12-01 (DEC:17-22). That approval does not name the browser,
and the browser verbs have none of the five in full.

| Point | Perch's browser today | Best other tool | Gap | Cost | Phase |
|---|---|---|---|---|---|
| Small reads | 256 KiB is about 65,000 tokens. Claude Code returns 30,000 characters of a command by default and Codex 10,000 tokens (`plans/261130-2136-computer-use/research-ai-use.md:12-14`). Past the limit it refuses, so a big page costs a turn and shows nothing. `--changes` is good | agent-browser claims 200 to 400 tokens for a compact read against 3,000 to 5,000 for the page (`refs:20-27`); Codex returns only what changed by default (`docs/accessibility.md:13`) | No short first read that says what it left out and how to get it | M | 10A |
| Act and wait in one call | An action reports changes after at most 1 s (`server:1427-1452`). That helps with a fast page and misses a slow one | Codex batches actions and the new state in one call (`docs/accessibility.md:15`, `:52`) | `click e12 --expect-text "Saved"` does not exist; `click e12 && until …` does | S after `wait` | 10A |
| Several steps in one call | Half there. A refused verb fails its command, so `fill e3 … && fill e4 … && click e5` works on refs the agent has read, up to 1 s each. Waiting between steps, or using a control that appears later, takes a loop and `grep` over a new snapshot | agent-browser `batch` (`commands:43-64`); Codex and browser-use take a whole script (`docs/accessibility.md:27-38`; browser-use `SKILL:36-42`); Claude in Chrome `browser_batch` (doc:139) | Most agents will take another turn rather than write that script | M | 10A |
| One error shape | A code, a message and `mayHaveStarted` (`rules:85-92`). Most messages name the next step in words (`rules:1170-1274`) | agent-browser lists its errors with the fix for each (`SKILL:253-270`) | No retry flag and no next command as fields. Computer use will have them, so agents would learn two shapes | S | 10A |
| Checking a ref before acting | A ref is the element itself, and must be in the run's last snapshot (`page.js:40-60`, `server:1307-1320`). Gone elements answer `stale_ref` | omp checks that the control still has the role and label the agent read (research-ai-use.md, "Short answer" 4) | A list that reuses its rows keeps the element and changes the label, so "Delete Blue mug" can delete another item | S | 10A |

Perch is ahead of most of them in three ways. Page content always arrives fenced and marked untrusted (`guide:457-460`);
agent-browser's markers are optional (`trust:7-19`). `unconfirmed` is never sent again (`rules:40-41`). And
`--expect-url` is checked in the same step as the action (`page.js:404-405`).

## Consent on localhost

**What it asks today.** The first verb on a local page shows one card: "Let <agent> use browser pages in <workspace>?". The
command waits for the click. One Allow covers reading and acting on every local page of the Workspace until the run ends or
the person presses Stop (`consent:97-99`, `:216-229`). Pictures and PDFs of local pages need no other card (`:196-201`). Every
upload asks again (`:180-195`). Nobody answers in two minutes: `not_answered` (`:26-27`). No signed Perch window is open:
`no_window_to_ask` at once (ARCH:1111-1113).

**Does it get in the way?**

- **Person at the desk, one agent: no.** It is one click per run.
- **Person away, or many sub-sessions: yes.** The agent stops after two minutes and cannot test. Each new run asks again, and only
  the signed native app can answer until phase 6 lets the phone do it (ARCH:1165-1169, DEC:75-76).
- **For comparison:** Claude's Browser pane needs no approval for local dev servers (pane doc:191). Claude in Chrome can allow
  a site for the session (doc:79). PW CLI and agent-browser ask nothing by default.

**Options that keep every approved decision:**

| Option | What it does | Cost |
|---|---|---|
| Ask early | The guide tells an agent that will test a page to open it at the start of its run, while the person is likely still there | S |
| Phone answers | Already approved and planned | phase 6 |
| Wait in the background | While a card waits, the By status view shows the session as blocked (ARCH:1113-1114). The guide tells the agent to go on with other work and try once more at the end, instead of giving up | S |

**Options that change an approved decision:**

| Option | What changes | My view |
|---|---|---|
| **A. A third answer on the card: "Allow local pages in this Project until Perch quits"** | Grants belong to one run today (ARCH:1108-1109, `plan:107-108`). This one would cover every run in the Project, sub-sessions and new runs included, until Perch quits or the person presses Stop. The person still gives it in the signed window, and the window keeps it only in memory, as it keeps today's grants (ARCH:1197-1204) | **Recommended.** Cost M. "Local" means every port, so it also covers other local tools, such as a database admin page; the card must say so |
| A2. The same as a saved Project setting | As A, and also that an Allow outlives the app | Not yet. Anything saved under `~/.perch` can be written by an agent (DEC:62-63), so it needs the Keychain secret that comes after notarization (DEC:67-68). The switch for agents' worktrees (DEC:112-113) has no such protection and is not a model for this |
| B. A sub-session inherits its lead's local-pages Allow | Grants are held by one run today (ARCH:1108-1109) | Good if A is refused. It fixes the many-cards case and nothing else |
| C. No card to upload a Workspace file to a local page | "An upload asks every time" (`plan` "Consent model", `consent:165-168`) | Reasonable, but only with A or B. The file reaches a server on this computer, which may pass it on |

## What an agent can drop today

In the native app, on macOS, with the agent's tab on screen and one Allow, an agent needs no other browser to:

- open a local page, reload it after an edit, and look at it in a picture;
- read its text and controls, and see uncaught errors and console text;
- click ordinary buttons and links, and fill, tick, choose and submit an ordinary form, including a test login;
- check phone, tablet and laptop sizes, and light and dark;
- save a PDF;
- act on the same page the person is looking at, which Playwright's own browser cannot do.

So **Claude in Chrome, Claude's Browser pane, Codex's browser and DevTools MCP are not needed for a quick look at a local
page** with the person there. No live agent has finished a whole flow yet: phase 2's haiku and luna runs were deferred
(`phase-02-consent-and-action-verbs.md:176`). Run them before telling agents to prefer Perch.

**Keep for now:**

- **PW CLI or agent-browser** for unattended testing, until 10A, 10B and consent option A are done.
- **DevTools MCP** for performance, memory, request bodies and Chrome-only bugs. Perch should not build these.
- **A project's own Playwright tests, always.** They run in CI and in other browsers.
- **Claude in Chrome** for work that needs the person's own Chrome logins.
- **browser-use and Stagehand** add nothing for this work. Stagehand's `act` and `extract` call a second model with its own key
  (`README:53-83`). browser-use attaches to the person's running Chrome (`SKILL:64`) and says parallel tasks there "fight over
  tabs and focus" (`:105`).

**Perch's own Playwright e2e** (68 spec files under `e2e/`) can go when the browser web client goes, which is last, after the
native mobile app exists (DEC:25-29); a spec that really tests the core needs a Rust test first.

## What must be built

In build order: 10A is first because it is cheap and helps every agent at once. 10A, 10B and consent option A together let
agents drop PW CLI and agent-browser for most local work while Perch is open. Without option A, an agent left alone still
stops at its card.

| Slice | What | Cost | Decision |
|---|---|---|---|
| **10A Waiting, steps, reads** | First `wait --text\|--gone\|--ref\|--url\|--load` and the same as `--expect-…` on every action; with `&&` that covers most flows. A first read of about 20,000 characters, controls first, with row context, `complete: false` and the next command. `snapshot --find` and a console filter. The computer-use failure shape (sent, retry, next). A check that the ref still has its role and name. Last, `perch browser do`: steps that may name a control by role and name, each with today's checks, stopping at the first refusal | 5 to 7 days | Extends DEC:17-22 from computer use to the browser. The short first read **changes** "refused rather than cut" (ARCH:1085), as computer use already did (DEC:20) |
| **10B Pages nobody is watching** | An agent's page gets a view as a background tab. The person sees it in the tab row, can open it at any time and can press Stop. Pictures and PDFs of it work. `open --fresh` gives a store that keeps nothing; `close` closes the agent's own page. Consent option A | 6 to 9 days | **Changes** "No hidden panes" (`plan:53`, `:97`, `:146`) and "the browser tab the person sees" (DEC:157). `--fresh` **changes** the one shared profile (DEC:14, `plan:117`). Option A **changes** grants per run |
| **10C Input and dialogs** | First a one-day spike of real mouse and key events sent to the view without taking focus; phase 2 planned it and did not run it (`phase-02-consent-and-action-verbs.md:50`, `:95`). Then, with or without it: refuse a covered element, double, right and modified clicks, drag, `select` on custom lists, key `code`, several upload files, and answers to `alert`, `confirm` and `prompt` that the agent can choose and sees in the effects | 1 day, then 5 to 7 | Adds to the approved verbs |
| **10D Local pages only: requests, frames, styles** | Method and status of the page's own requests, same-site frames, `style <ref>`, links and popups that open a tab of the agent's own, and the name of a downloaded file | 5 to 7 days | Requests **widen** the page-world hook (DEC:162-167) |
| 10D, optional: `eval` | A script in the page, on local pages only, its result fenced as untrusted | 1 to 2 days | **Changes** `plan:94` and `:117`. It also lets an agent read local storage and non-HttpOnly cookies of local pages, against `plan:49` and acceptance criterion 4 (`:142`) |

**Not now:** headless use, CI, cookie and storage verbs, request mocks, performance and memory tools, a test runner, and a
Chromium engine.

## Owner decisions

1. **May an agent's page work as a background tab that nobody is looking at (10B)?** Recommended: yes, as a normal tab in the
   row with the agent's mark, never an invisible page. Without it, sub-sessions keep needing Playwright or agent-browser.
   The cost is memory, against the +100 MB budget (`plan:53`).
2. **May one Allow cover a Project's local pages until Perch quits (option A)?** Recommended: yes, as a third answer on the card.
   Otherwise option B.
3. **Should the browser verbs take the five computer-use points (10A)?** Recommended: yes, and first. This includes a short,
   marked first read where Perch refuses today. `do` comes last of the five, since the shell can already chain steps; build it
   together with `perch computer do`.
4. **May Perch record the method and status of a local page's own requests?** Recommended: yes, local pages only, never headers
   or bodies.
5. **`eval` on local pages?** Recommended: not yet. Build `style <ref>` and request status first and see what agents still
   miss.
6. **May an agent open a page with a fresh, empty store (`open --fresh`)?** Recommended: yes, beside the shared Agent profile,
   which stays the default.
7. **Is two pages per run still right** (`plan:236`)? Recommended: raise it to four with 10B, if memory allows.

## What could not be verified

- Nothing was run. Whether real pages (React forms, Radix menus, rich editors) accept Perch's synthetic events is not known.
- **Dialogs.** That `confirm()` answers Cancel is inferred. WebKit does so when the app implements no panel
  ([`WKUIDelegate.h`](https://github.com/WebKit/WebKit/blob/main/Source/WebKit/UIProcess/API/Cocoa/WKUIDelegate.h)), wry 0.55.1's
  delegate has none (`src/wkwebview/class/wry_web_view_ui_delegate.rs:97-261`), and none was found in Perch's crates.
- **Background pages.** WebKit may slow timers and animation in a view that is not on screen. 10B must measure it. Chrome does
  the same, and agent-browser has a verb against it (`commands:374`).
- **Trusted input** into a WKWebView without taking focus is the open question of the 10C spike.
- Codex's full browser reference is printed by its closed runtime. Only the files in its plugin were read.
- Claude in Chrome's tools were read from docs and skill text, not from their schemas.
- The token figures for agent-browser are its own claims. Costs here are estimates.
