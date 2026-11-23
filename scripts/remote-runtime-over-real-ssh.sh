#!/bin/sh
# Remote-owned runtimes over real OpenSSH: a hub core reaches a remote core through its own `ssh -L`
# tunnel to a throwaway user-mode sshd on a free 127.0.0.1 port (key login only), then drives the
# opt-in test crates/perch-core/tests/remote_runtime_ssh.rs (docs/TESTING.md "Remote runtimes over
# real ssh"). Both ends get a temp $HOME, and the remote's tmux its own server, so nothing touches
# your ~/.perch, ~/.ssh or tmux. Stops sshd and everything started under it on success, failure or
# interrupt. Both ends are this machine: this proves the SSH plumbing, not a real Linux host.
set -eu
ROOT=$(cd "$(dirname "$0")/.." && pwd)
# Short path: ssh control sockets and tmux's socket must fit macOS's ~104-byte sun_path.
D=$(mktemp -d /tmp/pr.XXXXXX)
cleanup() {
  set +e
  # Hub cores the test started (it stops them itself unless it was interrupted).
  [ -f "$D/hub.pids" ] && for p in $(cat "$D/hub.pids"); do
    case "$(ps -o command= -p "$p" 2>/dev/null)" in *perch-core*) kill "$p" ;; esac
  done
  # The remote core runs in the remote's own tmux server.
  TMUX_TMPDIR="$D/tmux" tmux kill-server 2>/dev/null
  # Each core's perchd runs as a launchd job on macOS whose plist sits in its daemon folder.
  for plist in $(find "$D" -name 'dev.hwii.perch.perchd.*.plist' 2>/dev/null); do
    launchctl bootout "gui/$(id -u)/$(basename "$plist" .plist)" 2>/dev/null
  done
  # Whatever is left that runs from or names $D: the remote core and both daemons, the hub's
  # tunnels and ssh control master (they read $D/ssh_config).
  pkill -f "$D/" 2>/dev/null
  # A tunnel's remote command (`cat` on its stdin) left by a failed run; the forced command
  # recorded its pid.
  [ -f "$D/remote.pids" ] && for p in $(cat "$D/remote.pids"); do
    [ "$(ps -o command= -p "$p" 2>/dev/null)" = "cat" ] && kill "$p"
  done
  [ -f "$D/sshd.pid" ] && kill "$(cat "$D/sshd.pid")" 2>/dev/null
  rm -rf "$D"
}
trap cleanup EXIT
trap 'exit 130' INT TERM
command -v tmux >/dev/null || { echo "needs tmux: the hub starts the remote core with it" >&2; exit 1; }
mkdir -p "$D/home/.local/bin" "$D/localhome" "$D/tmux"
chmod 700 "$D/tmux"
PORT=$(python3 -c 'import socket;s=socket.socket();s.bind(("127.0.0.1",0));print(s.getsockname()[1])') || exit 1
cd "$D" || exit 1
ssh-keygen -q -t ed25519 -N '' -f hostkey
ssh-keygen -q -t ed25519 -N '' -f userkey
cp userkey.pub authorized_keys
# Every remote command runs with the temp $HOME and its own tmux server, and leaves its pid for cleanup.
cat > remote-shell <<SH
#!/bin/sh
echo \$\$ >> $D/remote.pids
export HOME=$D/home TMUX_TMPDIR=$D/tmux PATH=$(dirname "$(command -v tmux)"):/usr/bin:/bin:/usr/sbin:/sbin
exec /bin/sh -c "\$SSH_ORIGINAL_COMMAND"
SH
chmod 755 remote-shell
cat > sshd_config <<CFG
Port $PORT
ListenAddress 127.0.0.1
HostKey $D/hostkey
PidFile $D/sshd.pid
AuthorizedKeysFile $D/authorized_keys
PasswordAuthentication no
KbdInteractiveAuthentication no
UsePAM no
StrictModes no
ForceCommand $D/remote-shell
CFG
cat > ssh_config <<CFG
Host box
  HostName 127.0.0.1
  Port $PORT
  IdentityFile $D/userkey
  IdentitiesOnly yes
  StrictHostKeyChecking no
  UserKnownHostsFile /dev/null
  LogLevel ERROR
CFG
# The hub's ssh. A tunnel (`-L`) records its pid so the test can drop it.
cat > ssh-wrapper <<SH
#!/bin/sh
for a; do [ "\$a" = -L ] && echo \$\$ >> $D/tunnel.pids; done
exec ssh -F $D/ssh_config "\$@"
SH
chmod 755 ssh-wrapper
/usr/sbin/sshd -f sshd_config -E "$D/sshd.log" || { cat "$D/sshd.log" >&2; exit 1; }
sleep 1
(cd "$ROOT" && cargo test -p perch-core --test remote_runtime_ssh --no-run --message-format=json > "$D/build.json") || exit 1
artifact() {
  python3 -c 'import sys,json
for l in sys.stdin:
    try: m=json.loads(l)
    except ValueError: continue
    if m.get("executable") and m.get("target",{}).get("name")==sys.argv[1]: print(m["executable"])' "$1" < "$D/build.json" | tail -1
}
BIN=$(artifact remote_runtime_ssh)
CORE=$(artifact perch-core)
[ -x "$BIN" ] && [ -x "$CORE" ] || { echo "could not build the probe" >&2; exit 1; }
# The remote's install: the same build, where the hub's auto-start looks for it.
cp "$CORE" "$D/home/.local/bin/perch-core"
PERCH_PROBE_DIR="$D" "$BIN" --ignored --nocapture || {
  echo "--- hub log" >&2; tail -40 "$D/hub.log" >&2
  echo "--- remote core" >&2; TMUX_TMPDIR="$D/tmux" tmux capture-pane -pt perch-core -S -20 >&2
  exit 1
}
# Every tunnel the run dropped, restarted or stopped must have ended its remote command with it,
# and every other remote command has ended too.
sleep 2
LEFT=""
for p in $(cat "$D/remote.pids"); do
  c=$(ps -o command= -p "$p" 2>/dev/null) && LEFT="$LEFT $p:$c"
done
[ -z "$LEFT" ] || { echo "remote commands outlived their ssh sessions:$LEFT" >&2; exit 1; }
echo "no remote command outlived its ssh session ($(wc -l < "$D/remote.pids" | tr -d ' ') ran)"
