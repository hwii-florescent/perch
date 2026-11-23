---
phase: 4
title: "Signed native DMG, README and release notes"
status: blocked
priority: P1
effort: "1-1.5d lead + owner steps"
dependencies: [2, 3, owner signing decision]
---

# Phase 4: Signed native DMG, README and release notes

<!-- Updated: Validation Session 1 - owner: signing later, the Apple Developer Program is not paid yet. -->

Contract: [release plan phase 7](../261121-1519-macos-release-readiness/phase-07-readme-and-release.md).

## Key facts (scouted 2026-11-22)

- **No Developer ID on this Mac.** `security find-identity -v -p codesigning` lists one identity, an
  *Apple Development* certificate, which `tauri.macos.conf.json` names. Notarization needs a *Developer ID
  Application* certificate (paid Apple Developer Program) and stored notary credentials. `notarytool` 1.1.3 and
  `stapler` are present.
- `scripts/reinstall-desktop-native.sh` already stages the native bundle (perch-native, perch-core, perch,
  web-dist, Info.plist) and signs with `--options runtime` and `crates/perch-desktop/Entitlements.plist`. It refuses a
  different identity unless `PERCH_ALLOW_IDENTITY_CHANGE=1`: switching to Developer ID changes the designated
  requirement, so macOS privacy grants on the owner's installed app reset once.
- `.github/workflows/release.yml` builds the **Tauri** app for macOS. A pushed `v*` tag would draft a release of the
  wrong app. Its `core` and `perchd` jobs are still right.
- No root `README.md`. Version is `0.0.1`; 1,168 commits since `v0.0.1-beta.1`.
- `docs/PRODUCT-STRATEGY.md` is 821 lines, over the 800-line docs limit.

## Plan (after the owner's signing answer)

1. **Bundle once, two uses.** Give the reinstall script a stage-only mode (for example `--stage <dir>`) that builds,
   stages and signs the bundle (adding `--timestamp` there) and stops before touching `/Applications`. Ladder: reuse the script's staging, no
   second copy of the bundle layout.
2. **Notarize and package** in a small `scripts/release-native-macos.sh`: stage with the Developer ID identity,
   `ditto -c -k` the app, `xcrun notarytool submit --wait --keychain-profile <profile>`, `xcrun stapler staple`,
   `hdiutil create` a DMG, notarize and staple the DMG, `spctl -a -vv` both. The profile name comes from the owner;
   no credential enters the repo or a log.
3. **CI.** Either switch `release.yml`'s macOS desktop job to the native script (needs signing secrets in GitHub) or
   remove the macOS desktop job and attach the locally built DMG to the draft release. Owner picks; default is the
   local build, since signing secrets in CI are a new trust step.
4. **README.md** per the release plan's phase 7: pitch, GIF (recorded by the owner or from an offscreen capture),
   install, requirements (macOS 12+, agent CLIs), first run, what Perch is and is not, phone access (LAN, Tailscale,
   own relay), docs links, GPL-3.0-only, a privacy line verified against what leaves the machine.
5. **Docs truth.** ROADMAP's native section and "Still Tauri-only" list against the installed app; trim
   PRODUCT-STRATEGY under 800 lines by moving the research sources (§25) into `plans/reports/` or folding §6.
6. **Release notes** from `git log v0.0.1-beta.1..HEAD` grouped by conventional type and area; version bump to the
   owner's number; local tag only.
7. **Clean-account install (owner).** Creating and logging into a second macOS account takes focus and needs admin:
   the owner does it with a checklist the lead writes (first launch, Gatekeeper message, permission prompts, start
   Claude on haiku, pair a phone). The lead records the results.

## Success criteria

`spctl` accepts the stapled app and DMG; the clean account installs, launches and pairs a phone; README matches what
it saw; release notes and a local tag exist; nothing pushed.

## Risks

- Signing change resets the owner's privacy grants once. Say so before the first Developer ID reinstall.
- The hardened runtime itself is proven: the installed build is already signed `--options runtime`
  (`scripts/reinstall-desktop-native.sh:99-101`) with only the Apple Events entitlement, and runs. What is new is
  notarization: every nested executable needs a secure timestamp (`codesign --timestamp` in release mode) and the
  quickjs JIT dependency (`vendor/gpui-kit/crates/shell/Cargo.toml:30`) must be confirmed off on desktop or given
  `com.apple.security.cs.allow-jit`. Read the notary log; add only the entitlement a failure names.
  <!-- Updated: red team - hardened runtime already proven; timestamp and JIT checks -->
