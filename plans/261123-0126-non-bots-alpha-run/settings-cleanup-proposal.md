# Settings cleanup: audit and proposal

Status: proposal for the owner. No code changed. Date: 2026-11-23.

Every section was captured headless (WebKit, 2x) in light and dark from the parity harness, the same React pages the native
client runs. Shots are in [settings-shots/](settings-shots/):

- `settings.<state>.<theme>.png`: the parity gate's own references (`PARITY_SCREENS=settings npm run parity:web`, 1100×720).
- `desk.<section>.<theme>.png`: every desktop section at 1100×2600, so long pages are shown whole. Includes Mods and
  Permissions, which the gate does not draw.
- `phone.<section>.<theme>.png` and `phone.list.<theme>.png`: the phone layout at 390×844.

Data is the parity fixture (one host `buildbox`, no core answering), so the Agents catalog, devices, permissions and
installed mods show their empty or "not available" states.

How to answer: each item has an id (G1, H3, …). Reply "yes", "no" or "change: …" per id. Items tagged
**needs the owner** change an approved decision or wording the owner owns; the rest are tagged
**consistent with DECISIONS**.

## Summary

The pages share one row pattern (`SettingsGroup` + `SettingRow`), but four sections step outside it (Hosts,
Devices' pairing group, General's working directory, Mods), and that is where most problems sit:

1. **Search misses whole sections.** "ssh", "host", "directory", "delete", "zoom" and "shortcut" find nothing, because the
   SSH hosts page, the working-directory group and the pairing group have no searchable rows and Keyboard is matched
   only by its section name (checked in the harness).
2. **Six button styles.** Accent-filled (Save, Add, Check machine), red-filled (Delete), select-looking (Refresh, Clear
   history, Set default), ghost (Send test, Make my copy, Turn off), soft (relay Save), and **unstyled browser buttons**
   (Devices: Pair a device, Cancel, Revoke; see `desk.devices.light.png`). The last is a bug.
3. **Sub-sessions are filed under Notifications**, though the approved 2026-11-08 decision names a "Settings >
   Sub-sessions" section (and Perch's own `perch guide` tells agents the same).
4. **Hosts can't be edited** (only mode and enabled), deletes with one click and no question, and has no place for
   the new `forwardAgent` field.
5. Accessibility: seven inputs are named only by a placeholder or not at all (working directory, scrollback, the five
   host form fields).

## Shell and search (SettingsPage.tsx)

Shots: `settings.search.light.png`, `desk.general.light.png`.

| Id | Problem | Proposed change | Tag |
|---|---|---|---|
| F1 | The section list is General, Appearance, Agents, **Mods**, Keyboard, Terminal, Notifications, SSH hosts, Devices, Permissions. Mods (a recovery page) sits between everyday sections. | Order by frequency, with recovery last: General, Appearance, Terminal, Keyboard, Notifications, Agents, **Sub-sessions** (new, see N1), Hosts, Devices, Permissions, Mods. | consistent with DECISIONS (2026-11-09 keeps Mods host-owned; it says nothing about order) |
| F2 | The nav says "SSH hosts"; DECISIONS and the docs say "Settings > Hosts". | Rename the section to **Hosts** (title and nav). Keep the testid `settings-nav-hosts`. | consistent with DECISIONS |
| F3 | Search can't find Keyboard commands ("zoom", "shortcut" give "No settings match"). | Let Keyboard rows filter like any other rows (they are already `SettingRow`s), and keep matching the section name too. Risk: the native client draws Keyboard one group at a time because 113 rows exceed its per-frame script budget; a search shows at most the matching rows, so it is smaller, but the batch must run `mods_chrome_screens_window`. | consistent with DECISIONS |
| F4 | Search results head each section with an uppercase 0.75rem label ("TERMINAL"), while pages use a 0.9rem sentence-case group title. | Use the group-title style for the section names in results. | consistent with DECISIONS |

## General (stock:settings-general)

Shots: `desk.general.light.png`, `desk.general.dark.png`, `phone.general.light.png`.

| Id | Problem | Proposed change | Tag |
|---|---|---|---|
| G1 | The "Chat mode" group holds four unrelated rows (UI/CLI, warn before closing, preview tabs, empty workspace). "Interface" holds one row. | Regroup: **Chat** = UI / CLI, Agent on the chat tab, Enter while the agent is working (moved from Appearance, A2). **Tabs** = Warn before closing an agent, Preview files in tabs, Empty workspace opens. **Browser** unchanged. **New sessions** = Default folder (G2). The "Interface" group goes. | consistent with DECISIONS |
| G2 | "Default Working Directory" is Title Case, not a row: a full-width field, a Save button under it, help text under that. It is unsearchable (no `data-setting-row`), and the field has no label. Help says "the server process directory". | One `SettingRow` titled **Default folder**, description "Where a new session starts when it has no project. Empty: the folder Perch was started in." Control: a 16rem field (aria-label "Default folder") and a Save button that is disabled while the text equals the saved value, as the relay row already does. | consistent with DECISIONS |
| G3 | "UI / CLI" title says nothing to someone new. | Title **View for agent tabs**; keep the UI/CLI switch and its description. | needs the owner (the 2026-11-10 entry and the sidebar call it "UI/CLI"; this only renames the row title) |
| G4 | "Clear history" acts at once and looks like a select. | Secondary button (B1) and a "Cleared" note in the description for 3 s. No question: history is a convenience list. | consistent with DECISIONS |

Before/after for G1 and G2:

```
Before                                   After
Chat mode                                Chat
  UI / CLI                    [UI|CLI]     View for agent tabs (G3)     [UI|CLI]
  Warn before closing an agent   (o)       Agent on the chat tab           (o)
  Preview files in tabs          (o)       Enter while the agent works  [Steer v]
  Empty workspace opens    [Ask v]       Tabs
Interface                                  Warn before closing an agent    (o)
  Agent on the chat tab          (o)       Preview files in tabs           (o)
Browser  …                                 Empty workspace opens       [Ask v]
Default Working Directory                Browser  … (unchanged)
  [/path/to/your/project          ]      New sessions
  [Save]                                   Default folder  [/path/…     ] [Save]
  Used as the cwd for new sessions…          Where a new session starts …
```

## Appearance (stock:settings-appearance)

Shots: `settings.appearance.light.png`, `desk.appearance.dark.png`.

| Id | Problem | Proposed change | Tag |
|---|---|---|---|
| A1 | The current theme chip loses its fill (it is the only chip without one) and shows a ✓; it reads as unselected at a glance. 21 chips wrap in three uneven rows. | Selected chip: `surface-1` fill plus the ✓, the others `surface-0`. Keep chips; group light and dark themes into two rows labelled "Light" and "Dark". | consistent with DECISIONS (2026-11-04: selected is a fill) |
| A2 | "Enter while the agent is working" is behaviour, not appearance. | Move to General > Chat (G1). Text size stays here. | consistent with DECISIONS |
| A3 | "Tabs" group with one row. | Keep the row; rename the group **Layout**, so later look-only rows (pane scrollbars, padding) have a home. | consistent with DECISIONS |

## Agents (stock:settings-agents)

Shots: `settings.agents.light.png` (the harness core lists no capabilities, so the catalog itself is not drawn).

| Id | Problem | Proposed change | Tag |
|---|---|---|---|
| AG1 | The Host row's description ("Run your agent's CLI in a workspace folder. Install links …") doesn't describe the host picker. | Title **Computer**, description "Which computer's agents to show." Option label **This computer** instead of "This host". | consistent with DECISIONS (Devices and the relay decisions say "this computer") |
| AG2 | Enabled/Disabled is a two-button segmented control; every other on/off in Settings is a `Switch`. | A `Switch` labelled "<Agent> enabled". Turning on a missing agent still asks first (unchanged). | consistent with DECISIONS |
| AG3 | Harness: the parity fixture says it draws "the agents the host lists", but its core has no `agent.manifest.list` capability, so the reference shows the "does not expose" text. | Give the fixture's `serverInfo` the two capabilities so the gate covers the catalog. | consistent with DECISIONS |

## Keyboard (stock:settings-keyboard)

Shots: `settings.keyboard.light.png`, `desk.keyboard.dark.png`.

| Id | Problem | Proposed change | Tag |
|---|---|---|---|
| K1 | The intro is three sentences beside "Reset all", which is styled like the row icons and floats mid-paragraph. | Intro: "Click a shortcut to record a new one." The rest (leader, Ctrl/Alt precedence, what stays native) moves into a "How keys work" disclosure. "Reset all" becomes a secondary button (B1) at the end of the intro line. | consistent with DECISIONS |
| K2 | Search (F3). | See F3. | consistent with DECISIONS |

## Terminal (stock:settings-terminal)

Shots: `settings.terminal.light.png`, `desk.terminal.dark.png`.

| Id | Problem | Proposed change | Tag |
|---|---|---|---|
| T1 | "Remote file drops" is a row with no control: help text dressed as a setting. | Fold it into the "Wrap dropped paths" description as a second sentence: "Hold Option while dropping on a remote terminal to upload the file instead (up to 1 GiB; 64 MiB through the relay)." Remove the row. | consistent with DECISIONS |
| T2 | Scrollback title "Scrollback (lines)" plus description "100–200000 lines" repeats; the field has no accessible name. | Title **Scrollback**, description "Lines kept per terminal, 100–200,000. New terminals only." Add `aria-label="Scrollback lines"`, and the out-of-range message the run-limit rows already use. | consistent with DECISIONS |
| T3 | Login shell description says "plain terminal panes" twice. | "Start new plain terminals as a login shell. Agent terminals are not affected." | consistent with DECISIONS |

## Notifications (stock:settings-notifications)

Shots: `desk.notifications.light.png`, `settings.notifications.dark.png`.

| Id | Problem | Proposed change | Tag |
|---|---|---|---|
| N1 | The page also holds "Sub-sessions" (5 rows) and "Sub-session summaries" (5 rows), which are not notifications. The 2026-11-08 decision says "Settings > Sub-sessions". | New section **Sub-sessions** with those two groups unchanged ("Starting and limits", "Summaries"). Notifications keeps delivery and Usage (Usage there is approved, 2026-11-04). | consistent with DECISIONS |
| N2 | The first group has no title while the next ones do. | Title it **Alerts**. | consistent with DECISIONS |
| N3 | "Test notification" row holds Send test and Refresh as ghost text; Refresh belongs to the permission row. | Permission row: status text plus Allow / Open macOS Settings / Refresh. Test row: Send test only. Both secondary buttons (B1). | consistent with DECISIONS |

## Sub-sessions (new section, moved rows)

| Id | Problem | Proposed change | Tag |
|---|---|---|---|
| S1 | "Live sub-sessions per run" allows 1–16; AGENTS.md says the owner caps it at 8. | No change to the range; the description gains "Your current limit applies to new spawns." Flagged only so the owner can say if 16 should become 8. | needs the owner (the limit and its range are the owner's) |
| S2 | Summary model rows' descriptions mention model names that go stale ("gpt-6-luna", "claude-haiku-4-5"). | Keep the defaults; descriptions say what is asked and how, and leave model names to the field's suggestions. | consistent with DECISIONS |

## Hosts (stock:settings-hosts), including Forward my SSH agent

Shots: `settings.hosts.light.png`, `desk.hosts.dark.png`, `phone.hosts.light.png`.

Problems seen:

- H-a: A host row can change only its mode and enabled; name, ssh host, port, direct URL and start command can't be
  edited (delete and add again loses nothing on disk, but sessions of a direct host are tagged with its id).
- H-b: **Delete** is red-filled and acts on one click, with no question.
- H-c: "enabled" is a native checkbox, the only one in Settings.
- H-d: The add form shows Port, Direct URL and Remote start cmd for both modes, though direct mode uses none of them;
  the advanced fields sit under "Check machine" at 75% opacity with placeholder-only labels.
- H-e: An ssh error is cut to 40 characters.
- H-f: Nothing on the page is a `SettingRow`, so search never finds it (F3 covers the frame side).
- H-g: In WebKit, Tab skips the buttons and the custom selects (Safari only tabs to fields unless macOS keyboard
  navigation is on); measured order: Name, SSH host, Port, Direct URL, Remote cmd. The Mac app is a WKWebView, so the
  same applies there. No change proposed; noted so a test doesn't assume it.

| Id | Proposed change | Tag |
|---|---|---|
| H1 | Each host is one row: state dot, name, address, a `Switch` (enabled), and **Edit**. Edit opens the host's fields under the row (one open at a time): Name, SSH host, Mode, and for Perch mode Port, Direct URL, Start command; **Forward my SSH agent** (H2); **Delete host…** at the bottom. Changes save with **Save**; **Cancel** discards. Drafts live in `useResourceState` like the add form's. | consistent with DECISIONS |
| H2 | **Forward my SSH agent**, a `Switch` in the host's fields, off by default. Description: "Lets commands on this host use the keys in this computer's ssh-agent, for example to `git push`. Anyone with root on that host can use them while Perch is connected. Applies the next time Perch connects." Saved as `forwardAgent` through `upsertHost` (the field is on main in `hosts.rs` and `protocol.ts`; `settingsRoutes` already spreads the host, so an edit keeps it). The add form gets the same switch under "More options". | consistent with DECISIONS (new field; off by default as `hosts.rs` documents) |
| H3 | Delete asks: "Remove <name>? Perch stops connecting to it. Sessions running there keep running on that computer." Confirm **Remove host**, as `ConfirmDialog` (so a copy of `stock:confirm` draws it). The wording must be checked against what `hosts.delete` does to a direct host's sessions before it ships. | consistent with DECISIONS ("never destroy bookkeeping on uncertainty") |
| H4 | Add form as rows: Name, SSH host (with the ssh-config suggestions), Mode; **More options** disclosure for Port, Direct URL, Start command (Perch mode only) and Forward my SSH agent. Buttons on one line: **Check machine** (secondary) and **Add host** (primary). Every field has a visible label. | consistent with DECISIONS |
| H5 | Mode labels "perch" / "direct" are jargon in a lowercase select. Proposed labels: **Runs Perch** / **SSH only**, with the existing explanation as the description. | needs the owner (mode names appear in docs and the CLI) |
| H6 | An ssh error shows whole under the row, wrapped, in the description style. | consistent with DECISIONS |

Before/after for one host:

```
Before:  ● buildbox  buildbox.lan:7788        [perch v]  [x] enabled  [Delete]
After:   ● buildbox  buildbox.lan:7788 · Runs Perch               (o)  [Edit]
           (Edit open)
           Name            [buildbox          ]
           SSH host        [buildbox.lan      ]
           Mode            [Runs Perch v]
           Port            [7788]
           Direct URL      [                  ]   optional
           Start command   [                  ]   optional, {port} is replaced
           Forward my SSH agent                                     ( )
             Lets commands on this host use the keys in this computer's ssh-agent …
           [Delete host…]                              [Cancel] [Save]
```

## Devices (stock:settings-devices)

Shots: `desk.devices.light.png`, `phone.devices.dark.png`. The gate's `settings.devices.*.png` reference shows
General, not Devices (D5).

| Id | Problem | Proposed change | Tag |
|---|---|---|---|
| D1 | "Pair a device", "Cancel" (pairing) and "Revoke" are unstyled browser buttons (grey bevel), in both themes and on the phone. | Primary for Pair a device; secondary (B1) for Cancel and Revoke. | consistent with DECISIONS |
| D2 | The pairing group has no title; its text is a loose paragraph, a button, then "No paired devices." in a larger size. | Group **Paired devices**: a row "Pair a device" (description: the current sentence) with the button; then one row per device (name, last seen, Revoke); empty state as a muted row "No devices yet." | consistent with DECISIONS |
| D3 | The "Phone access" group's title repeats its first row's title. | Group title **Reach this computer**; rows unchanged. | consistent with DECISIONS (2026-11-02 keeps Wi-Fi, Tailscale and relay side by side) |
| D4 | Relay row: with an empty field and nothing saved, the button reads "Turn off" (disabled). | Label **Save** always; while the saved value is non-empty and the field is cleared, **Turn off**. | consistent with DECISIONS |
| D5 | Harness: the parity reference for `settings/devices` (both themes) is the General page; the click step does not land. A direct click in the same page works. | Fix the fixture step (wait for the nav) and regenerate; the gate currently compares native Devices with a General reference. | consistent with DECISIONS |
| D6 | Copy mixes "host" and "computer" ("Anything reaching this host …"). | "Another computer or phone needs to be paired to reach this one. This computer never does." | consistent with DECISIONS |

## Permissions (stock:settings-permissions)

Shot: `desk.permissions.light.png` (status unavailable in the harness).

| Id | Problem | Proposed change | Tag |
|---|---|---|---|
| P1 | Refresh and Verify terminals sit outside the card under it; the lead paragraph is outside too. | Put the paragraph as the group description and Refresh / Verify terminals as the group's last row, secondary buttons. | consistent with DECISIONS |
| P2 | "Ad-hoc builds may need permissions enabled again" shows in every build. | Show it only for an ad-hoc signed build (the report already knows). | consistent with DECISIONS |

## Mods (ModsSection.tsx, host-owned)

Shot: `desk.mods.light.png`.

| Id | Problem | Proposed change | Tag |
|---|---|---|---|
| M1 | Group "Mods" repeats the page title. | Title it **Safety**. | consistent with DECISIONS |
| M2 | Installed mods, Screens and Window layout rows draw a hairline between rows (`border-b border-surface-1`); the 2026-11-04 language has no hairlines, and `SettingRow` has none. | Same spacing as `SettingRow`, no border. | consistent with DECISIONS |
| M3 | "Make my copy", "Use", "Turn off", "Remove" are small ghost text. | Secondary buttons (B1); Remove asks first, naming the folder it moves to. | consistent with DECISIONS |

## Shared parts (components/ui/settings.ts, setting-row.tsx)

| Id | Problem | Proposed change | Tag |
|---|---|---|---|
| B1 | Six button looks (see Summary). | Three: **primary** (accent fill, at most one per group: Add host, Pair a device, Save in an edit form), **secondary** (`surface-1` fill, the select's look: every other action), **danger** (red text on `surface-1`, only inside a confirm or an edit form). `settingsClass` keeps its keys; `select`/`primary`/`danger` change look only, so copies keep working. | consistent with DECISIONS (2026-11-04: filled, borderless, one radius) |
| B2 | `SettingRow` has no way to label its control, so pages pass aria-labels by hand and some don't. | `SettingRow` gives its control area an id, and fields inside without their own name get `aria-labelledby` the row title. | consistent with DECISIONS (SDK part; no new export) |
| B3 | Dark theme: the accent is a light grey, so a `Switch` that is on and one that is off differ mostly by which side the knob is on (`desk.general.dark.png`). Not measured. | Measure the on and off tracks against each other and the card. If they differ by less than 3:1 (WCAG non-text contrast), darken the off track. Keep the theme's accent. | consistent with DECISIONS |

## Per-project trust: where it would go (not built)

If the owner later wants a per-project trust control (for example "agents may run without asking in this project"),
the honest place is the **project itself**: a "Project settings" area on the Project home tab (2026-11-10), because the
choice belongs to that folder and should be visible where the project is. Settings would show only a read-only
**Projects** section listing each project's choice with "Open project", so nothing is set in two places. Nothing in
this proposal adds it. **needs the owner** (no decision exists).

## Web and native differences

The native client runs these same pages, so every change above reaches it. Known differences, unchanged by this proposal:

- Settings > Mods and Settings > Permissions are a line each natively (where the app keeps them), per NATIVE.md.
- Keyboard draws one group at a time natively (script budget). F3 must keep search results within that budget.
- The long Notifications page drifts up to 3 px natively; N1 makes it shorter.
- The phone keeps Perch's own pages (`exact`), so a person's copy of a page never runs there; Keyboard is not listed on
  a phone.
- A new Sub-sessions section (N1) is a new stock screen: it needs a parity fixture state, the stock export list and the
  native window test.

## Batches (disjoint files)

| Batch | Items | Files | Checks |
|---|---|---|---|
| 1. Shared parts and Mods | B1, B2, B3, M1–M3 | `components/ui/settings.ts`, `components/ui/setting-row.tsx`, `components/ui/switch.tsx`, `components/ModsSection.tsx` | `npm test`, parity gate for every settings state |
| 2. Hosts | H1–H6, `forwardAgent` switch | `stock-ui/settings-hosts/*`, `components/settingsRoutes.tsx` (`HostsSettings` only), `perch-sdk.d.ts` (`HostsSettingsProps` form field) | hosts unit tests, `e2e/settings.spec.ts`, a forwarded-agent row saved and reloaded |
| 3. Sections and frame | F1–F4, N1–N3, S1–S2, new `stock:settings-sub-sessions` | `components/SettingsPage.tsx`, `stock-ui/settings-notifications/*`, new `stock-ui/settings-sub-sessions/*`, new `components/SubSessionsSettings.tsx` (route, as `AgentCatalog.tsx` does), stock export list, `e2e/native-parity/fixtures/settings.json` (new state, D5, AG3) | `npm test`, `parity:web` then the gate, `cargo test -p perch-native --test mods_chrome_screens_window` |
| 4. Page polish | G1–G4, A1–A3, AG1–AG2, K1, T1–T3, D1–D4, D6, P1–P2 | `stock-ui/settings-{general,appearance,agents,keyboard,terminal,devices,permissions}/*` | `npm test`, parity gate, phone shots |

Batch 2 and batch 3 must not both edit `settingsRoutes.tsx`: batch 3 adds its route in a new file, and leaves the
Notifications route's unused model props for a later tidy-up. G1/A2 move a row between two pages in batch 4, so they
land together.

## Unresolved questions

1. G3, H5: rename "UI / CLI" and the host modes, or keep the current words?
2. S1: should the live sub-session range stop at 8, the cap AGENTS.md says the owner uses?
3. H3: what should deleting a direct-mode host do to its sessions' records? The confirm wording depends on it.
4. Per-project trust: is the project home the place, if it is ever built?
