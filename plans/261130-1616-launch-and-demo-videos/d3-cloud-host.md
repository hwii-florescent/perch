# D3 on a free-tier cloud Linux host

Goal: pass PUBLIC-ALPHA's D3 on a real Linux x86_64 machine the owner controls, then keep the VM for reruns before each release.

## Which free tier

| | Google Cloud, always free | AWS, Free plan (accounts made since 2025-07-15) |
| --- | --- | --- |
| Machine | One `e2-micro`: 2 shared vCPUs (about a quarter sustained), 1 GB of memory | `t3.small`: 2 vCPUs, 2 GB, paid from the plan's credits |
| How long | No end date (Google may change it with 30 days' notice) | Until the credits run out or 6 months, whichever is first; then the account closes unless upgraded |
| Where | us-west1, us-central1 or us-east1 only | Any region where the console marks the type "Free tier eligible" |
| Disk and traffic | 30 GB standard disk; 1 GB a month out of North America | Charged to credits |
| Risk | Charges if the VM is outside those regions or bigger; set a budget alert | The Free plan bills credits, not the card |

**Recommendation:** Google's e2-micro, because it stays free for every release after launch.
- Add 2 GB of swap: 1 GB is tight for perch-core, perchd and one agent CLI together.
- If the agent CLI still runs out of memory, use AWS's t3.small for the alpha period instead.

Sources: the search results of 2026-11-30, which cite cloud.google.com/free, AWS's Free Tier FAQ and the EC2 docs. Confirm both on the live pages when creating the account.

## The owner creates (needs a card and an account, so not an agent's job)

1. **The VM:** Ubuntu 24.04 LTS, x86_64, with a 30 GB standard disk, in one of the free regions.
2. **SSH:**
   - Key login only. Disable password login.
   - The firewall lets port 22 in from the owner's own IP only.
   - Open no other port: Perch reaches the remote core through an SSH tunnel.
3. **Budget alert at $1:** a Google Cloud billing budget, or an AWS budget.
4. **On the VM:**
   - `sudo apt install tmux`. Perch starts the remote core in tmux.
   - 2 GB of swap.
   - `unattended-upgrades` on.
5. **A host alias** in `~/.ssh/config` on the Mac, for example `perch-d3`.
6. **A login for one real CLI on the VM:** `claude` (log in with a device code) or `codex`.
   - Test turns use only `claude-haiku-4-5` or `gpt-5.6-luna` (AGENTS.md).

## Before the run: a Linux build Perch can install

- **The problem:** Perch installs `perch-core` on a Linux host by downloading `perch-core-linux-x86_64` from the GitHub release named `v<version>` (`crates/perch-core/src/machine.rs`, `release_tag`). It is `v0.0.1` today, and that release does not exist. The only release is `v0.0.1-beta.1` from 2026-10-07, which is older than the remote runtime work.
- **Option 1:**
  - Cut a pre-release from `main` (the `release` workflow builds the static musl `perch-core` and `perchd` for Linux).
  - Build the Mac app with `PERCH_RELEASE_TAG` set to that tag.
  - Publishing a release is public, so the owner approves it first.
- **Option 2:**
  - Build `x86_64-unknown-linux-musl` locally or take the CI artifact.
  - Copy it to `~/.local/bin/perch-core` on the VM.
  - Check first whether the probe accepts a pre-installed copy of the same version.

## The run

Follow PUBLIC-ALPHA D3 steps 1 to 7 from the installed app or an isolated hub core (`PERCH_DB`, `PERCH_HOSTS`, `PERCHD_DIR`, `PERCH_SETTINGS`):
1. Add the host.
2. Open a remote project, and start the real CLI under the remote perchd.
3. Edit a remote file and read its diff beside the terminal.
4. Make a worktree and check that its resources belong to it.
5. Drop the tunnel, then restart the local core.
6. Recover the same runtime: same pid and incarnation, no local fallback.
7. Close the runtime and remove the worktree after reconnecting.

Record the following as `docs/evidence/remote-d3-<date>.md`, without the host's name, IP or account:
- The commands and their results.
- The distribution and kernel.
- The Perch commit.
- The agent CLI's version.

## Afterwards

- **Between runs:** stop the agent and the remote core. Keep the VM; e2-micro hours are free all month.
- **When done with it:** delete the VM and the firewall rule.
