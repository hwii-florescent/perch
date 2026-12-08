# Comparison: Orca's computer use and what Perch would do

Read 2026-11-30 from the reference checkout of Orca (`stablyai/orca` at `c65c4996`; paths below are relative to it).
These are source and documentation readings, not runtime checks: Orca was never run. "Not found" means a search of
the named files found nothing, not that it cannot exist elsewhere. `main.swift` is
`native/computer-use-macos/Sources/OrcaComputerUseMacOS/main.swift`, and `Core/` is
`native/computer-use-macos/Sources/OrcaComputerUseMacOSCore/`.

## Verbs and targeting

| Capability | Orca | Perch today | Perch plan |
|---|---|---|---|
| Command surface | `orca computer capabilities, list-apps, permissions, launch-app, list-windows, get-app-state, wait, click, perform-secondary-action, scroll, drag, type-text, press-key, hotkey, paste-text, set-value` (`src/cli/specs/computer.ts`) | None | `perch computer status, apps, windows, snapshot, shot, wait, press, set, type, choose, scroll, action, launch, key, click` (plan, "Verbs"). |
| Choosing an app | Bundle id, unambiguous name, or `pid:N`; a name prefers the app with a Dock icon (`main.swift`, lines 843 to 865; `skill-guides/orca-computer-use.md`, "App Selectors") | None | Same three forms (phase 3). |
| Windows | `list-windows`; `--window-id` or `--window-index`; reads minimized, hidden and other-Space windows (`skill-guides/orca-computer-use.md`, "Background and Foreground Input") | None | `windows` and `--window <id>`; minimized and hidden windows read but not pictured (phase 3). |
| Tree snapshot | `get-app-state`: tree text plus a screenshot by default; `--query`, `--max-elements`, `--element-index` for a subtree; truncation markers (`docs/site/content/docs/cli/computer-use.mdx`, "Snapshot → act → snapshot") | None | `snapshot` with `--find`, `--within`, `--depth`; no picture unless asked; refuses rather than truncates silently past 256 KiB (phase 3). |
| Element identity | Numeric indexes that "keep their index across reads while it exists" on macOS (`Core/StableElementIndexes.swift`), though the guide also calls them short-lived and stale after re-renders (`skill-guides/orca-computer-use.md`, "Core Loop") | None | Refs `e<n>` per app window per run, kept by element identity while the element exists; `stale_ref` after (phase 3). |
| Changes after an action | Only changed lines, with `~`, `+`, `-` marks; `--full-tree` for all (`src/main/computer/computer-snapshot-tree-diff.ts`) | None | Same, and `snapshot --changes` (phases 3 and 4). |
| Waiting | `wait --text / --enabled / --window-title`, 10 s default, 120 s cap (`src/shared/computer/computer-wait-timeout.ts`, `src/cli/computer/computer-wait.ts`) | None | Same, plus `--gone <ref>`; polls only while waiting (phase 3). |
| Window picture | PNG or JPEG, `--screenshot-scale`, `--screenshot-max-edge`, saved to a file (`computer-use.mdx`, "Screenshots"); `CGWindowListCreateImage` and `SCScreenshotManager` (`main.swift`, lines 3517 to 3540) | None | `shot`, one window or one element's frame, PNG, `--max-edge`; ScreenCaptureKit where available (phases 1 and 3). |
| Semantic actions | `click --element-index`, `set-value`, `perform-secondary-action`, `scroll`, `type-text --element-index` with caret insertion and read-back (`Core/TextInsertionReadback.swift`) | None | `press`, `set`, `type`, `choose`, `scroll`, `action`, each read back (phase 4). |
| Keys | `press-key`, `hotkey` (`src/cli/specs/computer.ts`) | None | `key`, under the foreground grant (phase 5). |
| Pointer | `click --x --y`, modifiers, right and middle buttons, click count, `drag` (`src/cli/specs/computer.ts`) | None | `click <ref>` at the ref's frame only, under the foreground grant; no raw coordinates, no drag (phase 5). |
| Clipboard | `paste-text` (`src/cli/specs/computer.ts`) | None | Not offered: it overwrites the person's clipboard. |
| Starting an app | `launch-app` in the background, `--activate` to bring it forward (`main.swift`, lines 873 onward; `NSWorkspace.OpenConfiguration.activates`) | None | `launch` in the background; `--front` needs the foreground grant (phase 4). |
| Verification | `verified`, `unverified (accessibility action unasserted / suspected noop / synthetic input / text mismatch)` (`skill-guides/orca-computer-use.md`, "Action Rules") | None | Same states, and `unconfirmed` when no answer came back (phase 4). |
| Sensitive input | `--value-stdin`, `--text-stdin` (`computer-use.mdx`, "Sensitive input") | None | Same (phase 4). |

## Focus and delivery

| Capability | Orca | Perch today | Perch plan |
|---|---|---|---|
| Background delivery | Every macOS action runs in the background by default; keys and pointer through private SkyLight and HIServices symbols resolved with `dlsym` (`SLPSPostEventRecordTo`, `CGEventSetWindowLocation`, `GetProcessForPID`; `Core/BackgroundInputTransport.swift`, lines 407 to 453), with key-window focus records that do not activate the app (lines 235 to 274) | None | Public accessibility calls in the background; keys and pointer under a foreground grant; private calls only if D3 approves (phases 1, 4, 5). |
| Delivery report | `action.delivery`: `background` or `foreground` (`computer-use.mdx`) | None | Same, measured from the front app, key window and pointer before and after (phase 4). |
| Foreground | `--restore-window`, a flag the agent passes; the guide and error text tell it to ask the user first (`src/shared/computer/computer-use-error-recovery.ts`, line 6) | AGENTS.md: ask the owner first | A foreground grant on Perch's card, per app per run, used only after 2 s without the person's input, front app and pointer restored (phase 5). |
| Menus and dialogs in the background | Refused: right-clicks, popup menus, menu buttons, combo boxes, `<select>`, buttons ending in "…" (`skill-guides/orca-computer-use.md`, "Background and Foreground Input") | None | Same refusals; `choose` sets such controls (phase 4). |
| Choosing from an AppKit pop-up button in the background | Refused (row above) | None | Measured in phase 1: setting the value did nothing, and a closed pop-up lists no items to press, so `choose` cannot work as the row above expects (`reports/spike-focus-identity.md`, "Step 3", on `phase-computer-use-phase-1-spikes`). Typing letters at it is untested; see item 8 and decision D in [research-ai-use.md](research-ai-use.md). |

## Safety and consent

| Capability | Orca | Perch today | Perch plan |
|---|---|---|---|
| Per-app or per-run consent | Not found in `src/main/computer/`, `src/shared/computer/`, the helper or the Settings pane | None | One card per app per run, a second for the foreground, host-owned (phase 3). |
| On/off switch | Only a team policy flag, `computer_use_disabled` (`src/main/computer/computer-team-policy.ts`) | None | Settings > Computer use, off by default (phase 3). |
| Visible indicator and Stop | Not found in the helper or the renderer's status bar and sidebar | None | A floating panel that never takes focus, and a bar in Perch's window, both with Stop (phase 3). |
| Refused apps | Eight password-manager bundle ids (`main.swift`, lines 1531 to 1540); Keychain Access, System Settings and Orca itself are not in the list | None | Those, plus Perch and its helper, Keychain Access, Passwords, the authentication agents, the login window and System Settings; the person may add more (phase 3). |
| Secure fields | Values shown `[redacted]` in trees (`main.swift`, lines 3043 to 3045), detected by subrole and words in role, title, description and placeholder (lines 3210 to 3225); writing into them is allowed, only read-back is skipped (lines 1352 and 1395) | None | Values hidden, and `set`, `type` and `key` into them refused (phases 3 and 4). |
| System shortcuts | Quit, log out, lock, force quit and empty Trash refused, unless the agent passes `--allow-system-shortcut` (`src/main/computer/action-contracts/computer-blocked-key-combos.ts`, lines 38 to 44) | None | The same chords refused, with no override (phase 5). |
| Locked screen | Detected and reported, not mistaken for a missing permission (`Core/SessionLockProbe.swift`) | None | `screen_locked`, every verb refused (phase 2). |
| Untrusted labelling | None found in `src/cli/computer/computer-format.ts`; the guide says to read only what the user asked for | Agent mail quotes peer text (`crates/perch-core/src/agent_mail.rs`) | The browser plan's envelope on every app-derived output (phase 3). |

## Permissions, process and cost

| Capability | Orca | Perch today | Perch plan |
|---|---|---|---|
| Identity holding the grants | A separate helper app, "Orca Computer Use", bundle id `com.stablyai.orca.computer-use` (`src/main/computer/macos-permissions/macos-computer-use-permissions.ts`, line 21). It is spawned directly (`src/main/computer/macos-native/macos-native-provider-transport.ts`, line 107); only the dev and probe paths disclaim responsibility through `responsibility_spawnattrs_setdisclaim` (`main.swift`, lines 5330 to 5360). How the packaged helper gets its own macOS identity was not verified. | Perch's own process; terminals inherit it (`crates/perchd/src/permissions.rs`, `crates/perch-core/src/permissions.rs`) | `Perch Computer Use.app` with its own grants, launched so macOS judges it and not Perch, proven in phase 1 (D1). |
| Permission setup | A helper window listing missing grants, opening the System Settings pane, with a drag assistant (`main.swift`, lines 1671 to 1678 and 4111 to 4191; `Core/PermissionWindowCopy.swift`) | Settings > Permissions rows that open the pane after the person's click (`permissions.rs`, `allow`) | Two rows for the helper in Settings > Computer use, using the same `allow` path; the helper asks macOS only after the person's click (phase 2). |
| Transport | Unix socket in a 0700 temporary folder, a token file, a peer check of the caller's bundle id (`macos-native-provider-transport.ts`, lines 95 to 135; `Core/TrustedOrcaApplication.swift`; `Core/AgentSessionOwnership.swift`) | perchd's private socket pattern (`crates/perchd/src/server.rs`) | The same shape, owned by `perch-core` (phase 2). |
| Timeouts | 60 s per request, then the helper is shut down (`src/main/computer/macos-native/macos-native-provider-client.ts`, line 32) | None | 2 s per accessibility call, 10 s per request, `unconfirmed` on timeout, never retried (phase 2). |
| Idle cost | The helper stops when the sidecar disconnects (`src/main/computer/computer-sidecar.ts`, lines 15 to 24); no idle exit found | None | No process until used; exits 60 s after its last request (phase 2). |
| Platforms | macOS (Swift helper), Linux (`native/computer-use-linux/runtime.py`, AT-SPI), Windows (`native/computer-use-windows/runtime.ps1`, UI Automation) | macOS client | macOS only (non-goal). |
| Distribution to agents | The `orca-computer-use` skill: a stub that loads the live guide from the CLI (`docs/site/content/docs/cli/skills.mdx`; `skill-stubs/orca-computer-use.md`) | `perch guide` topics (`crates/perchd/src/guide.rs`) | `perch guide computer`; every agent Perch launches already reads `perch guide` (phase 3). |
| Tests | Desktop end-to-end tests (`tests/e2e/desktop/computer-use/computer-mac.e2e.ts`), a task benchmark (`config/benchmarks/computer-use/`), a macOS CI workflow (`.github/workflows/computer-macos-native.yml`) | None | Core rule tests with a fake helper, `PERCH_AX_PROBE=1` helper tests on a fixture app, and one live run per provider (each phase). |

## Emulators

Orca ships two more skills. `orca-emulator` drives a booted iOS Simulator through serve-sim (`skill-guides/orca-emulator.md`),
and `orca-emulator-android` drives an adb device or AVD (`skill-guides/orca-emulator-android.md`). Both show the device
in an emulator pane (`src/renderer/src/components/emulator-pane/EmulatorPane.tsx`), use normalised tap coordinates,
read the device's own accessibility tree, and offer `exec`, which passes a string to serve-sim or `adb shell`
unvalidated.

They belong in a later plan, not this one:

- **Different engines.** They need serve-sim or simctl, and adb and the Android SDK, not the macOS accessibility API.
  Perch would add tooling, a device registry and a live device view; this plan adds none.
- **Different risk.** A simulator or test device is the developer's own sandbox, closer to the browser plan's loopback
  pages than to the person's Mail or Messages. Its consent can be lighter, which deserves its own decision.
- **What this plan already gives.** Simulator.app is an ordinary app to `perch computer`, so an agent with a grant can
  read whatever it exposes to macOS accessibility and press its controls. How much of the iOS device's own tree reaches
  macOS accessibility was not verified.
- **Perch would not port `exec`.** Unvalidated passthrough is the kind of verb the browser plan refuses.

## Not verified

- Whether Orca's packaged helper is judged by macOS as itself or as Orca.app (see "Identity holding the grants").
- Whether any Orca surface outside the files named above shows that an agent is using an app.
- The entitlements of Orca's helper: `resources/build/entitlements.computer-use.mac.plist` could not be read in this
  environment.
- Which of Orca's background deliveries work on which apps: Orca's own benchmark exists but was not run.
