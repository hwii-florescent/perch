#!/bin/sh
# Build the native GPUI client from this checkout and install it as a CLONE of the Perch app that runs
# beside the real one: /Applications/perch-bots.app, bundle id dev.hwii.perch.clone, its own data folder
# (~/.perch-clone), its own core ports and terminal daemon, and tokens kept in a 0600 file instead of the
# login Keychain. /Applications/perch.app, its core (port 47788), its database and its Keychain entries
# are never touched, so the working app stays as it is while a branch such as nm/bots-merge is tried
# with real accounts. A sibling of scripts/reinstall-desktop-native.sh, which replaces the real app.
#
# How the clone stays apart: the bundle's main executable is a small launcher that exports PERCH_DB,
# PERCH_SETTINGS, PERCH_HOSTS and PERCHD_DIR (all under the data folder), PERCH_PORT, PERCH_PHONE_PORT
# and PERCH_SECRETS=file, then runs the real window (perch-native-bin). The window starts the bundled
# core with that environment, so core, daemon and secrets follow. HOME is unchanged: agent logins
# (claude, codex) work as usual, and ~/.perch/worktrees, uploads and bot-files are shared with the real app.
#
# It has its own bundle id, so macOS asks for its permissions once more, and it does not register the
# perch:// link, so links keep opening the real app. The window (perch-native-bin) is signed with the bundle's id,
# so the clone's core takes its consent answers (it checks the window's signature against the bundle's
# requirement); an ad-hoc clone answers no consent card.
#
# Usage:  sh scripts/install-desktop-native-clone.sh          build, install, open without taking focus
#         sh scripts/install-desktop-native-clone.sh --quit   stop the clone's window and core only
# Remove it: --quit, then rm -rf the app and the data folder (the clone's tokens are in the folder).
# Settings (environment): PERCH_CLONE_NAME (perch-bots), PERCH_CLONE_DIR (/Applications), PERCH_CLONE_STATE
# (~/.perch-clone), PERCH_CLONE_PORT (47790), PERCH_CLONE_PHONE_PORT (47791), ZIG.
#
# Needs Zig 0.16.x (ZIG=..., else Homebrew's zig@0.16), the ghostty submodule and, for the same signing
# identity as the real app, the gitignored crates/perch-desktop/tauri.macos.conf.json (else ad-hoc).
set -eu
cd "$(dirname "$0")/.."

NAME="${PERCH_CLONE_NAME:-perch-bots}"
APP="${PERCH_CLONE_DIR:-/Applications}/$NAME.app"
STATE="${PERCH_CLONE_STATE:-$HOME/.perch-clone}"
CORE_PORT="${PERCH_CLONE_PORT:-47790}"
PHONE_PORT="${PERCH_CLONE_PHONE_PORT:-47791}"
ID=dev.hwii.perch.clone

# Never the real app, its data or its ports.
[ "$APP" != /Applications/perch.app ] || { echo "Refusing: that is the real Perch app." >&2; exit 1; }
[ "$STATE" != "$HOME/.perch" ] || { echo "Refusing: that is the real Perch data folder." >&2; exit 1; }
case "$CORE_PORT $PHONE_PORT" in *47788*|*47789*) echo "Refusing: 47788 and 47789 are the real app's ports." >&2; exit 1;; esac

# Exact argv of this clone's own processes only (the real app's are other paths).
window_pids() { pgrep -fx "$APP/Contents/MacOS/perch-native-bin" || true; }
core_pids() { pgrep -fx "$APP/Contents/MacOS/perch-core" || true; }
gone() { # command-name seconds
  i=0
  while [ -n "$("$1")" ] && [ "$i" -lt "$(($2 * 2))" ]; do sleep 0.5; i=$((i + 1)); done
  [ -z "$("$1")" ]
}
stop() { # command-name
  [ -n "$("$1")" ] || return 0
  kill $("$1") 2>/dev/null || true
  gone "$1" 5 || { kill -9 $("$1") 2>/dev/null || true; gone "$1" 2; }
}
if [ "${1:-}" = --quit ]; then
  stop window_pids
  stop core_pids
  echo "$NAME is not running (its terminal daemon, if any, keeps running)."
  exit 0
fi

[ -e third_party/ghostty/build.zig ] || git submodule update --init third_party/ghostty
if [ -z "${ZIG:-}" ] && [ -x /opt/homebrew/opt/zig@0.16/bin/zig ]; then
  ZIG=/opt/homebrew/opt/zig@0.16/bin/zig
fi
export ZIG="${ZIG:-zig}"

npm run build
cargo build --release -p perch-native -p perch-core
cargo build --release -p perchd --bin perch

identity="$(sed -n 's/.*"signingIdentity": *"\([^"]*\)".*/\1/p' crates/perch-desktop/tauri.macos.conf.json 2>/dev/null || true)"
identity="${identity:--}"

stage="$(mktemp -d)/$NAME.app"
mkdir -p "$stage/Contents/MacOS" "$stage/Contents/Resources"
cp target/release/perch-native "$stage/Contents/MacOS/perch-native-bin"
cp target/release/perch-core target/release/perch "$stage/Contents/MacOS/"
cp crates/perch-desktop/icons/icon.icns "$stage/Contents/Resources/icon.icns"
ditto packages/web/dist "$stage/Contents/Resources/web-dist"

# The launcher. Values are fixed at build time; the quotes keep a path with spaces in one piece.
cat > "$stage/Contents/MacOS/perch-native" <<EOF
#!/bin/sh
export PERCH_DB="$STATE/history.sqlite"
export PERCH_SETTINGS="$STATE/settings.json"
export PERCH_HOSTS="$STATE/hosts.json"
export PERCHD_DIR="$STATE/daemon"
export PERCH_PORT="$CORE_PORT"
export PERCH_PHONE_PORT="$PHONE_PORT"
export PERCH_SECRETS=file
exec "\$(dirname "\$0")/perch-native-bin" "\$@"
EOF
chmod 755 "$stage/Contents/MacOS/perch-native"

version="$(sed -n 's/^version = "\(.*\)"/\1/p' Cargo.toml | head -1)"
cat > "$stage/Contents/Info.plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleExecutable</key><string>perch-native</string>
  <key>CFBundleIdentifier</key><string>$ID</string>
  <key>CFBundleName</key><string>$NAME</string>
  <key>CFBundleDisplayName</key><string>$NAME</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleVersion</key><string>$version</string>
  <key>CFBundleShortVersionString</key><string>$version</string>
  <key>CFBundleIconFile</key><string>icon.icns</string>
  <key>LSApplicationCategoryType</key><string>public.app-category.developer-tools</string>
  <key>LSMinimumSystemVersion</key><string>12.0</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSAppleEventsUsageDescription</key><string>$NAME lets tools you run automate other apps when you allow it.</string>
  <key>NSDesktopFolderUsageDescription</key><string>$NAME terminals and agents need your permission to work with files on your Desktop.</string>
  <key>NSDocumentsFolderUsageDescription</key><string>$NAME terminals and agents need your permission to work with files in Documents.</string>
  <key>NSDownloadsFolderUsageDescription</key><string>$NAME terminals and agents need your permission to work with files in Downloads.</string>
</dict></plist>
EOF

# Inner executables first, then the bundle, with the hardened runtime as the real app has. The window gets the
# bundle's id: the core answers consent only to a process that meets the bundle's designated requirement.
codesign --force --options runtime --sign "$identity" --identifier "$ID" "$stage/Contents/MacOS/perch-native-bin"
for exe in perch-core perch; do
  codesign --force --options runtime --sign "$identity" "$stage/Contents/MacOS/$exe"
done
codesign --force --options runtime --entitlements crates/perch-desktop/Entitlements.plist \
  --sign "$identity" --identifier "$ID" "$stage"

stop window_pids
stop core_pids

# Move an older clone aside rather than overwrite it (a daemon may still run from it); keep only the last one.
mkdir -p "$STATE/daemon" "$STATE/replaced-apps"
chmod 700 "$STATE"
if [ -d "$APP" ]; then
  rm -rf "$STATE/replaced-apps"/*
  mv "$APP" "$STATE/replaced-apps/"
fi
ditto "$stage" "$APP"
rm -rf "$(dirname "$stage")"

# Opened in the background so it never takes focus, and without a Perch terminal's identity.
env -u PERCH_SESSION -u PERCH_TOKEN -u PERCH_SHELL open -g "$APP"
echo "Installed and opened $APP (core port $CORE_PORT; data in $STATE; the real Perch app is untouched)"
