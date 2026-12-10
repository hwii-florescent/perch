# Testing the Tauri desktop app (`crates/perch-desktop`)

Part of [TESTING](TESTING.md). The Tauri desktop app is to be removed ([DECISIONS](DECISIONS.md) 2026-12-01), so these
macOS checks, which run its example probes and the web tests of its notification and key routing, move with it. The native
client's checks are in TESTING, "Native client".

## Notification regression (macOS)

`npm run test -w @perch/web -- src/notifications.test.ts src/store.test.ts src/components/SettingsPage.test.tsx`
checks native permission routing, explicit-only consent, browser fallbacks,
asynchronous delivery failure and independent sound. After `npm run build`,
`cd e2e && npx playwright test -c provider-config.config.ts notifications.spec.ts`
checks desktop/mobile Settings in Chromium and WebKit with a fake IPC seam:
no real permission prompts, System Settings launch, notifications or paid turns.

The read-only native probe needs its own bundle identity (unbundled execution
is deliberately refused). From the repository root:

```sh
cargo build -p perch-desktop --example notification_probe
python3 - <<'PY'
import pathlib, tempfile, shutil, plistlib, subprocess
with tempfile.TemporaryDirectory(prefix="perch-notification-probe-") as root:
    app = pathlib.Path(root) / "Perch Notification Probe.app"
    contents = app / "Contents"
    binary = contents / "MacOS" / "notification_probe"
    binary.parent.mkdir(parents=True)
    shutil.copy2("target/debug/examples/notification_probe", binary)
    with (contents / "Info.plist").open("wb") as out:
        plistlib.dump({"CFBundleIdentifier": "dev.perch.notification-probe",
                      "CFBundleName": "Perch Notification Probe",
                      "CFBundleExecutable": "notification_probe",
                      "CFBundlePackageType": "APPL", "LSUIElement": True}, out)
    subprocess.run(["codesign", "--force", "--sign", "-", str(app)], check=True)
    subprocess.run([str(binary)], check=True, timeout=35)
PY
```

This exercises the production delegate, real native settings callback and
rejection of unauthorized sends, with no window, core, daemon, live consent or
alert. It does **not** prove banner presentation, click navigation or the
installed app’s permission state. For that, rebuild the bundled app, use Settings
→ Notifications → Allow notifications / Send test, then verify a banner and
click-to-open with another session selected. Do not automate changes to the
installed app’s permissions. Focus and notification summaries require manual
inspection; authorization alone does not certify visible banners.

## Native shortcut regression (macOS)

`cargo run -p perch-desktop --example close_shortcut_probe` uses the production
app menu, real hidden main/child WKWebViews and main-only IPC permissions. It
checks every Settings-derived native binding (including leader/resize follow-ups),
focus-once routing for queued tab cycles, unknown-key pass-through, Close Tab rebinding,
disabling, reloads, invalid/stale updates and duplicate menu entries/events,
including whether an old key is still consumed. Uninterrupted sequences use the
production hide/show/focus/close paths without repairing focus before the next
key, including return to a main DOM input that was already focused while the
browser remains visible in a split. Input, textarea, contenteditable and
same-origin nested-frame selections survive native focus round trips; typing
then reaches the original caret, while
main-view typing never reaches hidden pages. Showing/resizing a page and closing
a background page must not steal focus. It starts
only a temporary loopback HTML server on a free port: no core, daemon, shells,
installed app state or external sites. Its windows cannot activate. The web
suite's `keybinds.close.test.tsx` covers the mounted listener, every registered
global command, effective native wire fixtures, tab cycling, all existing close
targets/guards, Settings recording and native/DOM ownership.

Native leader/resize modes are resolved and expire entirely in Rust from
the Settings-derived table (JS only receives resolved actions), so there is no
native active-mode hint. macOS menu keys (Quit, Hide, Minimize, Fullscreen,
standard editing) cannot be claimed and are refused by the recorder.

The native probe invokes the installed event-monitor handler and AppKit menu
matching with native events, not hardware keystrokes. It does not certify global
OS dispatch, monitor delivery by the OS event pump or non-US keyboard layouts.

## Window chrome regression (macOS)

`cargo run -p perch-desktop --example window_chrome_probe` builds the main window with the app's
own options (overlay title bar, hidden title, transparent) but hidden, unfocused and with the
app's activation policy prohibited, then drives it through the production capability file:
it measures the real AppKit close/minimise/zoom buttons (default spot, a layout's
`trafficLights`, reset), toggles maximise and minimise, takes a WKWebView snapshot
(`api.screenshot()` in the app) and checks that `plugin:window|destroy` stays refused before
closing the window. No core, daemon, shells, installed app or external network. It does not
show how the lights look to a person (colours, hover glyphs) or the vibrancy behind them.

For a real key press in a windowed run (isolated `PERCH_DB`/`PERCH_HOSTS`/`PERCHD_DIR`/`PERCH_SETTINGS`, a
mod that writes a file from `api.command`, and a `keys.json` binding to it), post the key to your
own pid with `CGEvent.postToPid` rather than a global keystroke, which lands in whichever app is
frontmost (often the installed Perch). Capture only your window with `screencapture -x -o -l <id>`.

## Settings-resolved command regression

`npm run test -w @perch/web -- src/keybinds.scopes.test.tsx src/keybinds.test.ts src/editorKeymap.test.ts src/keybinds.close.test.tsx`
checks the effective registry on both platforms, recording/conflict scopes,
leader/resize overrides and cancellation, mounted CodeMirror save/find and global
key ownership, Navigator, folder confirmation and dynamic hints. Ordinary editing,
typing, Enter/Tab/arrows, Escape and terminal input remain native interactions.
