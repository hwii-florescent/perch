# iOS app that wraps the native client, not the web build (feasibility, read-only)

Owner (2026-11-18): the phone should be an app installed through TestFlight. The existing `ios/` app wraps the web build in a
WKWebView; the owner wants it to wrap the NATIVE client instead, because the web build will go out of date and be removed.
No paid Apple Developer account yet: plan for simulator and a cabled device (free personal team) first, TestFlight later.

Read: `AGENTS.md`, `docs/NATIVE.md`, `crates/perch-native/AGENTS.md`, `ios/` (project.yml, Perch/), `plans/261118-1429-mobile-route/plan.md`
and `scout.md`, `relay/README.md` (the relay serves the web build today), `crates/ghostty-sys`.
Questions to answer with evidence (file:line, upstream docs, versions):
1. Can perch-native's UI run on iOS? GPUI's platform layers (the pinned version in Cargo.lock): is there an iOS/UIKit backend
   upstream or in a maintained fork, how mature, what is missing (text input/IME, touch, safe areas, keyboard accessory, Metal)?
2. Which parts of perch-native are UI-free and portable as a library to iOS: the core client (client.rs), the mod/stock-screen
   engine and its JS runtime (which engine? JIT is barred on iOS), the Ghostty Vt (Ghostty itself ships an iOS app on libghostty),
   protocol. Cost to build them for aarch64-apple-ios and link from Swift.
3. Options, each with size, risk and what the phone loses or gains: (a) GPUI on iOS running the same stock screens;
   (b) Rust client + mod engine as a library, rendered by a thin native iOS layer (SwiftUI/UIKit) that draws the stock screens'
   output; (c) native terminal (libghostty or SwiftTerm) + SwiftUI screens talking to the core protocol directly; (d) keep the
   web build alive only as the phone's renderer.
4. What happens to the relay and LAN phone access if packages/web is removed (they serve the web build).
Recommend one option and a phased path to a TestFlight build. Write `task-6-ios-research.md` in this folder; no source edits,
no commits except that file. Report via perch report with the recommendation and Status.
