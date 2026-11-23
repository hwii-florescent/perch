# Mobile route after the native client: scout

Date: 2026-11-18. Read-only: no source edited. Evidence is `file:line` on `main`.
Goal under review: the phone as "almost a remote reflection of the desktop app", with shared order in the core.

## Summary

- **Works today, in code:** pairing, LAN and Tailscale access, the relay's core side, the iOS shell, and shared order and settings. The native client writes the same order and settings messages the Tauri web did.
- **Biggest gap: the core has no new home.** Every phone path (LAN, Tailscale, relay, iOS) is served by the core inside `/Applications/perch.app`, which is still the Tauri app. The native client does not start a core; it only attaches to one. No script starts a headless `perch-core`.
- **Relay goes stale.** The native install script has no relay deploy. Only `scripts/reinstall-desktop.sh` redeploys the Worker.
- **Tabs, splits and focus are not mirrored, and the native client writes none of the per-viewer rows the web wrote.** That is by the 2026-11-03 per-viewer rule, not a regression. It conflicts with the owner's "remote reflection" goal and needs a decision.
- **"Open in Perch" still needs Tauri.** Files, changes, browser, chat and settings are only reachable through `perch.app`, which owns the `perch://` scheme.

## 1. How a phone reaches the core

**Core host.** `perch-core` serves the web build from disk (`crates/perch-core/src/server/mod.rs:996`, `ServeDir`). The build is found via `PERCH_WEB_DIST`, then `Contents/Resources/web-dist` inside the app bundle, then `packages/web/dist` (`crates/perch-core/src/boot.rs:216-230`). The Tauri app embeds the same core in-process (`crates/perch-desktop/src/main.rs:142`, `:203-205`) and binds loopback only (`:179`, `:233`).

**Pairing.** Tokens are stored only as SHA-256 hashes; codes are one-shot and in memory (`crates/perch-core/src/devices.rs:1-30`). The phone's web app gates on `PairingGate` (`packages/web/src/App.tsx:188`). Phones can only pair through a LAN listener or the relay.

**LAN and Tailscale.** `crates/perch-core/src/server/phone_access.rs` serves the same router on a second listener bound to every interface, only while "Phone access" is on. It is off by default (`crates/perch-core/src/settings.rs:110-113`, `:188`). Every non-local request still needs a paired token. Tailscale status is reported by the core (`phone.access.status`, `crates/perch-core/src/protocol.rs:3258`), not by Tauri.

**Relay.** `relay/` is a Cloudflare Worker (`relay/wrangler.toml`): static assets from `../packages/web/dist`, and one Durable Object per room, reached on `/r/*`. The core dials out to it (`crates/perch-core/src/relay/host.rs`; the phone-side switch is `packages/web/src/relay/`). The key sits in the link `#fragment`. Deploy steps are in `relay/README.md`. The Worker is deployed only by `scripts/reinstall-desktop.sh:73-90`, which skips when a stamp matches.

**iOS.** `ios/Perch/PerchApp.swift` and `DesktopView.swift:54` open a `WKWebView` on the paired address (LAN, Tailscale or relay). The `perchApp` bridge handles paste and disconnect (`packages/web/src/nativeApp.ts`). The app has no Tauri dependency, but it needs a reachable core. It has not been run on a phone (`docs/ROADMAP.md:133-134`).

## 2. What the phone mirrors, and from where

| What | Source of truth | Native client writes it? | Phone follows it? |
|---|---|---|---|
| Project and chat order | Core (`workspace_order`, `workspace.order.set`, capability `workspace.order.v1`) | Yes, full list (`crates/perch-native/src/client.rs:1761`) | Yes (`docs/DECISIONS.md` 2026-11-03, "The phone reflects the desktop") |
| Settings, including `chatMode`, `phoneAccess`, `relayUrl` | Core (`settings.update`) | Yes (`client.rs:1800`, `:1973`, `:1988`; `mods/settings/settings-general/main.js` writes `chatMode`) | Yes |
| Active project and workspace | Core DB focus (`crates/perch-core/src/db/projects.rs:680-688`), via `workspace.focus` | Yes (`crates/perch-native/src/workspace.rs`) | No. A viewer adopts the server's focus only when it has none of its own (`packages/web/src/store/index.ts:1806-1812`); later focus replies are matched to the viewer's own request (`:1974-1986`) |
| Phone's own UI or CLI mode | This device's storage (`perch.phoneChatMode`) | n/a | Per device by design (`docs/DECISIONS.md` 2026-11-10, lines 191-194) |
| Strip order, active tab, splits, file tabs | Per viewer: `viewer.presentation.set` rows keyed by viewer id (`packages/web/src/surfaceSync.ts:186-205`; `viewer.ts:34`) | **No.** `crates/perch-native/src/tabs.rs:7-8` says so explicitly | No. The phone keeps only its own rows |
| Per-session dockview layout | Core (`session.layout.set`, `packages/web/src/store/index.ts:1554`; called from `dockview/DockviewShell.tsx:438`) | **No** | Nothing reads it on the phone (`grep` finds readers only in `DockviewShell` and the store) |
| Canonical open files and reviews | Core surfaces (`surface.open` / `surface.close`, `surfaceSync.ts`) | **No** | No |
| Session state, attention, output | Core | Yes (reads) | Yes |

Phone screens: five `stock:mobile-*` screens (`packages/web/src/stock-ui/mobile-{header,switcher,panes,files,keys}`), shown by `responsive.ts` for narrow, sideways or relay pages (`packages/web/src/App.tsx:44`, `:183-188`; `docs/DECISIONS.md` 2026-11-10, lines 171-198).

## 3. Tauri-only pieces the mobile route depended on

- **`perch://` handoff.** The native "Open in Perch" calls `open perch://open?place=…` (`crates/perch-native/src/handoff.rs:1-12`, `:60-93`). The receiver is `crates/perch-desktop/src/open_url.rs`, which the scheme registers in `perch.app`'s `Info.plist`. `packages/web/src/openRequest.ts` acts on it. The native bundle declares no URL scheme (`scripts/reinstall-desktop-native.sh:59-75`), so once `perch.app` is gone the handoff has no receiver. The handoff covers files, changes, browser, chat and settings, which `docs/ROADMAP.md:600-602` still lists as Tauri-only.
- **Relay deploy.** Only `scripts/reinstall-desktop.sh:73-90`. The native script has no relay step.
- **Web code that calls Tauri.** `links.ts:54`, `:58` (`open_external`), `:73` (`open_in_default_app`); `navigation.ts:321-326` (folder picker); `components/LayoutRoot.tsx:294` (traffic lights); `notifications.ts:77`. All guarded on `__TAURI_INTERNALS__`, so the phone's browser falls back. No phone break found.
- **Notifications.** The native client posts system notifications through `UNUserNotificationCenter` inside its bundle (`crates/perch-native/src/notify.rs:1-12`). Phones have no push at all (`docs/ROADMAP.md:136-138`: "relay-aware push notifications" is open). Nothing lost for phones.
- **Core host** (see section 1). This is the real dependency.

## 4. Does the native client expose Settings > Devices and pairing?

Yes, in code.

- Settings has a Devices page: `crates/perch-native/mods/settings/main.js:84`, using the stock screen `mods/settings/settings-devices/` (main, phone-access, draft).
- Props come from `crates/perch-native/mods/react-runtime/settings-props.js:242-266`: `phone.access.get`, `device.list`, `device.pair.start`, `settings.update`.
- Requests are whitelisted in `crates/perch-native/src/client.rs:990-1002`: `device.pair.start|cancel`, `device.revoke`, `phone.access.get`.

Not verified: no run is recorded. `docs/ROADMAP.md:600-602` still lists "pairing a phone" as Tauri-only, so either the roadmap is stale or the path is untested.

## 5. Ranked gaps

1. **Core host has no new home (blocker).** The core in use is `/Applications/perch.app/Contents/MacOS/perch-core` (pid 10253, started 14:34 today, from `~/.perch/daemon/core.json`). `reinstall-desktop-native.sh:6-8` and `:82-86` say the same: the native client needs `perch.app`'s core, and it warns if none runs. Retiring the Tauri app takes the phone's host with it. No script starts a headless `perch-core`; `daemon.rs` covers only `perchd` terminals. Fix: a launcher, or a decision that `perch.app` keeps hosting.
2. **Relay goes stale (high).** The native install does not redeploy the Worker, so relay phones keep the page from the last Tauri deploy, while LAN and Tailscale phones get the current build from disk. Protocol drift grows with each release. Fix: a relay step in the native install, or a separate command.
3. **"Open in Perch" needs Tauri (high, for the desktop).** Files, changes, browser, chat and settings still need `perch.app`. Without it the handoff targets nothing (section 3).
4. **Tabs, splits and focus are not mirrored (decision, medium).** Per-viewer by the 2026-11-03 rule, and native writes none of the rows. This is the gap against the owner's "remote reflection" goal, but changing it narrows an approved rule.
5. **Session layout not written (low).** Native never sends `session.layout.set`. No phone reader exists, so the only loss is desktop-web restore of native-made splits.
6. **Pairing unverified (medium).** Code exists (section 4); no run is recorded and the roadmap says otherwise.
7. **No phone push (low, not a regression).** Phones never had push.

## 6. Open questions

1. **Which app runs the core?** `scripts/reinstall-desktop-native.sh` installs `/Applications/perch-native.app` and keeps `perch.app` as the core host. The memory note `rebuild-relaunch-preapproved.md` says "perch.app is now the native client". These disagree, and the owner should confirm which is true.
2. **Who hosts the core after Tauri?** A headless `perch-core` launcher, or `perch.app` kept as a core-only app?
3. **Should native write per-viewer tabs and splits (`viewer.presentation.set`) so the phone can reflect them?** That narrows the 2026-11-03 rule for focus and splits, so it is the owner's call.
4. **Should the phone follow the desktop's focus after first load?** Today it keeps its own (`store/index.ts:1806-1812`).
5. **Where does the relay redeploy live?** Native install, or a separate step? The Tauri script never fails the install if Cloudflare login is missing.
6. **Is native pairing verified on a machine?** `docs/ROADMAP.md:600-602` says no; the code says yes.

## Not checked

- Whether the phone reads another viewer's presentation rows anywhere. I only checked the writers and the `viewerKey` helper.
- The iOS app on a device; the relay Worker in a live deploy; WebKit.
- Test suites. This was a read-only scout.
