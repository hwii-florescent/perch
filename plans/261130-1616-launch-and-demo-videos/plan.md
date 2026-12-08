# Launch Perch's public alpha, with demo videos for its main flows

Status: proposed, 2026-11-30. Nothing is scheduled or started.
Inputs:
- [positioning, checked against competitors' code](../reports/research-261130-1437-perch-position-editors-ades.md)
- [memory and audits](../reports/research-261130-0211-perch-vs-rune-memory-and-benefits.md)
- [alpha contract](../../docs/PUBLIC-ALPHA.md)

## Decisions (owner, 2026-11-30)

- **Captions only:** no voiceover in any video.
- **D3 stays a launch gate.** It runs on a free-tier cloud Linux VM (Google Cloud or AWS) that the owner creates; see [d3-cloud-host.md](d3-cloud-host.md).
- **Signing:** the owner buys the Apple Developer ID ($99 a year) at launch. The private alpha uses ad-hoc signed builds; the public alpha is notarized.
- **Feedback:** GitHub Issues on the public repo `hwii-florescent/perch`. Issues are enabled; there are no templates yet.
- **Editor:** Perch keeps both its own editor and "open in your editor".
- **Demo turns:** a generic Claude model (Sonnet).
- **Launch:** some time in December 2026. No domain yet, so the GitHub README and Releases page are the landing page.
- **Benchmark:** the competing apps are installed in this macOS user account (owner approved, 2026-11-30).
- **Release now, test later:** 0.0.2 is published as a GitHub pre-release with the native macOS app and the Linux alpha. Verification (D3, the Linux desktop) follows.

## Outcome

A Mac public alpha people can install, and a set of short videos that each prove one claim. The claims are the ones only Perch can make. Each has a check anyone can rerun.

## What to say (and what not to)

**One line:**

> Perch: a native workspace for the agent CLIs you already use. Real Claude Code and Codex, Ghostty-exact terminals, a fraction of the memory, nothing to sign into.

**Four claims, in this order:**
1. **Light.** Native Rust (GPUI, libghostty-vt), where Orca, Paradev, T3 Code and Emdash are Electron.
   - Say a number only after phase 2 has measured it.
2. **Exact.** Full-screen TUIs (Claude Code, Codex, vim, htop) come back identical after the app quits or crashes, because the daemon's screen is Ghostty's engine.
3. **Real.** The chat is a view over the real CLI. Your hooks, skills, plugins and slash commands work in it, and no second login or SDK path is involved.
4. **Yours.** GPL-3.0, no account, no analytics library in the source. The phone connects over your LAN, Tailscale or a relay you deploy.

**Don't lead with:**
- Agents that survive quitting the app (Orca and Paradev do it too). Show it as part of "Exact".
- Bots, a phone app or SSH remotes (all now common).
- Anything about remote until D3 passes on a real Linux host.

**Audience:**
- People who live in Claude Code or Codex in a terminal and run several at once: tmux users, Ghostty users, people who avoid Electron.
- Secondary: Rust and GPUI developers interested in how it is built.

## Phases

| # | Phase | Done means | Depends on |
| --- | --- | --- | --- |
| 1 | Launch gates | Every item below is closed or explicitly labelled in the release notes | none |
| 2 | Benchmark | One script measures Perch and the Electron peers in the same states, and its results and raw data are published | 1 (native memory) |
| 3 | Demo pipeline | A flow can be re-rendered from a script after a UI change, with no screen or focus taken | none, runs beside 1 |
| 4 | Videos | A hero video, the flow clips and the README loops are cut, captioned and reviewed by the owner | 2, 3 |
| 5 | D3 on a cloud host | PUBLIC-ALPHA's seven D3 steps pass on a free-tier Linux x86_64 VM, recorded in `docs/evidence/` | the owner creates the VM |
| 6 | Launch | Private alpha, then public alpha day, then technical posts, in the order below | 1, 4, 5 |

### 1. Launch gates

- **Signing, private alpha:** ad-hoc signed builds, as today (`.github/workflows`). The install page explains the one-time Gatekeeper override.
- **Signing, public alpha:** notarized with the owner's Developer ID.
  - Enrol about a week before launch day. Enrolment can take a day or two.
  - Notarization needs the hardened runtime, so the notarized build must still pass the alpha checks: perchd spawning, the CLI, browser panes and the phone relay.
- **Updates:** an update path that keeps running terminals, which perchd already allows.
- **Memory:**
  - Explain and fix the native window's growth past 400 MB.
  - Keep `scripts/measure-native-memory.sh` budgets green; idle is 120 MB.
- **Links:** OSC 8 links survive a repaint. Upstream `510b253db` as a patch, from the ghostty audit. Links show in every demo.
- **Tests:** the 4 failing `chromeViews.test.tsx` tests (from `4e3dbc66`) are fixed or the test updated.
- **Bots:**
  - One refusal per stranger, not per message (GitHub comments are public).
  - A stopped bot stops polling.
  - Both are from the bots audit, and are needed before bots appear in any video.
- **First run:** Perch finds the installed CLIs, needs no account, and offers a sample project. It must not touch `~/.claude` or `~/.codex` beyond reading.
- **Feedback through GitHub Issues:**
  - Issue templates: bug, install or first-run problem, and feature idea, each asking for the Perch version, macOS version and which agent CLIs.
  - Labels: `alpha`, `install`, `crash`, `remote`, `bots`.
  - A "Report a problem" item in Perch opens a pre-filled new-issue page in the browser. Nothing is sent by itself.
- **README:** what it is, the four claims with links to their checks, install, a 20-second loop, and the support envelope from PUBLIC-ALPHA (Mac Apple Silicon; remote experimental unless D3 passes).

### 2. Benchmark

- **Apps and states:**
  - Perch's native client against Orca, T3 Code and Paradev, plus Emdash if it installs cleanly.
  - States: idle, one terminal, 4 agents, and 10 agents working for an hour.
  - Each app on its default settings with the same agent CLIs, model and repository.
- **What is measured:**
  - Physical footprint summed over each app's own processes (`footprint`, as `measure-native-memory.sh` does).
  - CPU time.
  - Energy impact (`powermetrics` needs sudo, so ask, or use `top`'s power column).
  - Time to first frame.
- **Isolation:** run the competitors in a separate macOS user account, so their installs and daemons never touch the owner's setup.
  - That means installing third-party apps, so the owner decides.
- **Publication:** the script, the machine and OS, the versions and the raw numbers. A claim in the copy links to the run.

### 3. Demo pipeline

Two tracks, because hero shots need the real app and flow clips need to be rebuilt every time the UI changes.

- **Track A: scripted and headless (most clips).**
  - **Rendering:** perch-native's test platform already renders windows into a texture and saves PNGs with `SHOT=<dir>`. Its rig presses keys and clicks without taking focus (`crates/perch-native/AGENTS.md`).
  - **Demo harness:** a small harness built on `tests/common/mod.rs` advances the clock at 30 fps, saves a frame each step, and logs every action with its time.
  - **Terminal content:** replayed from a real session's bytes, which perchd already logs. Record a real Claude Code or Codex turn once, then replay it byte for byte, so every render is identical and costs nothing.
  - **Assembly:** frames go to ffmpeg. A composition tool reads the action log for zooms, a drawn cursor (headless has none) and captions.
  - **Composition tool:** Remotion fits, since the UI is React, but check its licence (free for individuals and small companies). HyperFrames, HTML-based, is the alternative.
- **Track B: the real screen (hero video, phone shots).**
  - **Setup:** the installed app with real logins, a clean macOS user, a demo repository, larger fonts and a fixed window size.
  - **Capture:** window capture with ScreenCaptureKit, or a screen recorder that adds zoom automatically.
  - **Scheduling:** this takes the screen, so it runs only in a session the owner schedules.
- **Privacy, both tracks:**
  - No real names, emails, paths, tokens, session titles or repositories.
  - Bots use a test Slack workspace and a test Telegram bot.

### 4. Videos

- **Hero:** 60 to 90 seconds, 16:9, captions burned in, no voiceover. Built from flows 1, 2, 3 and 4 in [demo-storyboards.md](demo-storyboards.md).
- **Flow clips:** 15 to 40 seconds each, one claim each.
  - Formats: 16:9 for YouTube and the site, 1:1 and 9:16 crops for X, LinkedIn and Shorts.
  - Captions only: every clip must read with the sound off.
- **README loops:** 6 to 8 seconds as WebP or MP4, under 5 MB, one per claim.
- **Review:** the owner approves each cut before it is published.

### 5. D3 on a cloud host

Run PUBLIC-ALPHA's D3 (connect over SSH, start a real CLI under the remote perchd, edit and diff, an isolated worktree, disconnect and restart, recover the same runtime, close and clean up) on the owner's free-tier VM. Record the result as `docs/evidence/remote-d3-<date>.md`. The VM setup and the run are in [d3-cloud-host.md](d3-cloud-host.md).

### 6. Launch

1. **Private alpha, 2 to 3 weeks before the public launch.**
   - Who: 15 to 30 people from terminal and agent CLI communities.
   - Collect install failures, first-run confusion and quotes, and fix the top issues.
   - Feedback goes to GitHub Issues with the alpha templates. Perch has no analytics, so issues and the testers' own reports are the only signal.
2. **Public alpha day (a Tuesday or Wednesday morning, US time).**
   - Show HN, linking the benchmark and the README.
   - An X thread with the hero video, then one clip per claim.
   - r/ClaudeAI and r/commandline.
   - r/rust and Lobsters with a "how it's built" angle: GPUI plus libghostty-vt in a daemon.
   - The Ghostty and Zed/GPUI communities, which feature projects built on their libraries.
3. **Week 1 to 2:** technical posts.
   - "A daemon that keeps agent terminals exact": perchd, libghostty-vt, the repaint check.
   - "The benchmark, and how to rerun it."
   - A 8 to 10 minute walkthrough on YouTube.
4. **Week 2 to 3:** Product Hunt, once the first fixes from the public alpha are in.
5. **Signals to watch:** GitHub release downloads, stars, issues and discussions, private alpha retention reported by the testers themselves, and replies on each channel.

## Risks

- **"Light" may be close for some states.** WebKit browser panes cost about 100 MB. Publish whatever the numbers say, and lead with the states where the difference is real.
- **A benchmark of competitors invites dispute.** Publish the script, the versions and the defaults, and invite reruns.
- **Agents change:** Claude Code or Codex output may change between recording and launch. Track A replays recorded bytes, so record close to launch.
- **Overreach:** remote and bots appear only as "experimental" until their gates pass.

## Unresolved questions

1. Google Cloud's always-free e2-micro (1 GB of memory) or AWS's free plan (a 2 GB t3.small on credits, for up to 6 months)? See [d3-cloud-host.md](d3-cloud-host.md).
2. Which day in December?
