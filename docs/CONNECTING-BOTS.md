# Connecting a bot to Telegram, Slack, GitHub or Linear

How a person sets up a bot in Settings > Bots and links it to the services people will message it from. For what a bot is, see
[DECISIONS](DECISIONS.md) ("Perch bots"). The tab sits between Agents and Mods.

> Status: written from the Settings > Bots source before the bots work reached `main` (it was on the `nm/bots-merge` branch); the screen is in `main` now (`crates/perch-native/mods/settings/settings-bots/`). The screen has not yet been checked by hand in a window with
> real accounts; [Trying it beside your real Perch](#trying-it-beside-your-real-perch) is how to do that. Where this page says
> "check", the app's own wording is the authority.

## What you do, in order

1. **Settings > Bots > New bot.** Give it a Name, an Agent, and optionally a Model and Effort. The **Default Project** is where a job that
   names none runs (the bot works in every Project; with none set, it asks). Once saved, the bot has a home folder of its own, with
   `SOUL.md` (who it is; you write it) and `MEMORY.md` (what it remembers) under **Soul and memory** ([DECISIONS](DECISIONS.md) 2026-11-26).
2. **Approval** decides what happens when the bot starts a job (`perch spawn`):
   *Ask* makes each job a Pending decision for you; *Start* lets it start within the sub-session limits. Start with **Ask**.
3. **Posting** decides what Perch does with a reply: *Post at once*, or *Hold in an outbox* ("Replies waiting to be posted": Post, Edit or
   Discard each one). Use the outbox for a first test against real accounts.
4. **Connectors** (this page also says *source*): tick *Use* for each service, fill in its settings, and add **Who can ask** (see below).
5. **Save.** Tokens can only be entered after the bot is saved: reopen it with **Edit** and paste each token into its field.
   A token field is write-only: it shows "Set" or "Not set", never the value. **Clear** removes it.
6. **Start** the bot from the list. It shows Running, Stopped or State unknown. A source's last problem (a refused token, a repository the
   token cannot read, a spent rate limit) appears in a red "<Source> status" row.
7. Message the bot from the service, and watch its session and chat.

**Who can ask.** Each source has its own list. Anyone not on it gets a short note to ask you, and the bot never reads their message.
The list takes GitHub logins, Telegram user ids, Slack member ids and Linear user ids. To find an id you do not have, leave the person off
the list and have them message the bot once: the refusal row in the bot's chat shows the id to add.

**Where tokens live.** On macOS, in the login Keychain (macOS may ask once to allow it). A clone made by the script below keeps them in a
private file in its own data folder instead. The agent never sees a token.

## Telegram

1. In Telegram, message **@BotFather**, send `/newbot`, and copy the token it gives you.
2. In the bot's Telegram section, paste it as **Bot token**. Do not let any other program read that token (a webhook or a second
   poller shows up as a problem row).
3. Add the Telegram user ids that may ask.
4. In a group: add the bot, and for mentions to arrive turn off Privacy Mode (`/setprivacy`, Disable in @BotFather), then remove the bot
   from the group and add it again. Replies to the bot arrive either way. A private chat needs none of this.

## Slack

One Slack app per bot, over Socket Mode (no public address needed).

1. At api.slack.com/apps choose **Create New App > From a manifest**, pick the workspace, and paste the manifest from the bot's Slack
   section (**Copy manifest**).
2. **Install** the app to the workspace and paste its *Bot User OAuth Token* (`xoxb-…`) as the **Slack bot token**.
3. Under **Basic Information > App-Level Tokens**, generate a token with the `connections:write` scope and paste it (`xapp-…`) as the
   **Slack app-level token**.
4. Add the Slack member ids that may ask. Mention the bot in a conversation it is in, or message it directly.

## GitHub

Perch polls GitHub about every 30 seconds (no webhook, no open port) and answers with a comment.

1. Create a **fine-grained personal access token** limited to the repositories you will use, with Issues and Pull requests read and
   write; Contents read and write (for answers on a commit, such as a failed push run); and Actions read (for failed checks).
2. Best: use a GitHub account made for the bot, so its comments are kept apart from yours. The token's own login is the name people mention.
3. In the bot's GitHub section set **GitHub repositories** (`owner/name`, comma separated), optionally a **GitHub label** (adding it to an
   issue or pull request asks the bot), and **Failed checks** (a failed Actions run started by someone on the list asks the bot).
4. **Save**, then paste the token as the **GitHub access token**, then **Save** again. Logins on the list are checked with GitHub when you
   save, so set the token first and re-save after.
5. Ask it: comment `@<the token's login> …` on an issue or pull request in a listed repository, or add the label.
6. A refusal to someone not on the list is a public comment. Only list people you mean to answer.

## Linear

Perch polls Linear about every 10 seconds and answers with a comment on the issue.

1. In Linear: **Settings > Security & access**, create a **personal API key** for the member the bot acts as (a member made for the bot
   keeps its comments apart from yours).
2. In the bot's Linear section set **Linear team** (the key in issue ids, `ENG` for ENG-123) and optionally **Linear label**.
3. Save, then paste the key as the **Linear API key**, then Save again.
4. Ask it: assign an issue in that team to the bot's member, give it the label, or mention it in a comment.
5. Add the Linear user ids that may ask (use the refusal row to find yours).

## Schedules

Tick *Schedule* to give the bot jobs on a timer (days of the week and a local time). A schedule's reply goes to a chat or channel on one of
the bot's other sources. No token and no Who-can-ask list: a schedule is yours.

## Checking that it works

- Start with *Ask* and *Hold in an outbox*. Use a throwaway repository, Linear team, Telegram bot or Slack workspace.
- Send a message as someone **not** on the list: it must be refused, and nothing is read or posted.
- Send one as yourself: the job appears as a Pending decision, then the reply appears under "Replies waiting to be posted", then Post.
- Quit and reopen the app: the bot, its sources and its "Set" tokens are still there; a bot that was running is not started again for you.
- A bad token on purpose: the source's status row says so, and no token text appears anywhere in the page, chat or logs.

## Trying it beside your real Perch

`scripts/install-desktop-native-clone.sh` builds the current checkout and installs it as **/Applications/perch-bots.app**, a clone that
runs next to `/Applications/perch.app` and never replaces it:

| | real app | clone |
|---|---|---|
| Bundle id | `dev.hwii.perch` | `dev.hwii.perch.clone` (macOS asks for permissions again) |
| Data folder | `~/.perch` | `~/.perch-clone` (database, settings, hosts, daemon) |
| Core port / phone port | 47788 / 47789 | 47790 / 47791 |
| Tokens | login Keychain | `~/.perch-clone/bot-secrets.json` (mode 0600) |
| `perch://` links | opens the real app | not registered |

It starts with empty data: your Projects and sessions are not copied, so add a Project first. `~/.perch/worktrees`, uploads and
`bot-files` are shared with the real app, and agent logins (claude, codex) work as usual.

```sh
cd ~/.perch/worktrees/perch/bots-merge        # or any checkout
sh scripts/install-desktop-native-clone.sh    # build, install, open without taking focus
sh scripts/install-desktop-native-clone.sh --quit
```

To remove it: `--quit`, then delete `/Applications/perch-bots.app` and `~/.perch-clone` (which holds the clone's tokens).
