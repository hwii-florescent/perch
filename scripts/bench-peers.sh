#!/usr/bin/env bash
# Memory and CPU of Perch's Electron peers in the states of scripts/measure-native-memory.sh, with the
# same workload, settle, samples and footprint method, so the two compare like for like.
#
#   scripts/bench-peers.sh [--apps orca,t3,paradev,emdash] [--states a,b,c,d] [--perch] [--out DIR]
#
# The apps are the builds installed in /Applications; nothing is downloaded or installed here. Each app
# and state starts fresh: a new scratch profile (Orca --user-data-dir, T3CODE_HOME, Paradev's home and
# --user-data-dir, EMDASH_USER_DATA_DIR), launched with `open -g -n`, measured, then stopped with SIGTERM
# on its own pids, its launchd jobs booted out and its terminals' processes stopped; the script checks
# that none remains. An app that is already running (the person's own) is skipped and left alone.
#
# States: a idle with the first window; b one terminal; c four terminals; d one full-screen TUI. Terminals
# are made only through the app's own CLI, so only Orca (`orca terminal send|split`) reaches b-d: T3 Code
# has no terminal command, Paradev needs a signed-in account before any workspace, Emdash has no CLI.
# Workload, as measure-native-memory.sh WORKLOAD=peers: in b and c every terminal repeats
# `date; ls -la /usr/bin | head -40; sleep 0.2`; d runs `top -s 1`.
#
# Counted: every process whose executable is in the app's bundle or whose command names the state's
# scratch directory (Orca's terminal daemon runs from its profile), found again at each sample. Their
# other descendants (shells, top, git, log) are listed, not counted, as Perch's shells are not.
# Footprint: `footprint`, summed; median of SAMPLES samples SAMPLE_GAP apart after SETTLE. CPU: the change
# in `ps -o time` of the counted processes over CPU_SECONDS from the first sample. Perch's rows come from
# measure-native-memory.sh, which also counts the children its processes reaped (the core's `ps` and `git`).
#
# Focus: Orca is launched with its own --orca-background-open (what `orca open` passes). T3 Code, Paradev
# and Emdash activate themselves when their window shows, so before launching one the script waits until
# keyboard and mouse have been idle IDLE_GATE seconds (HIDIdleTime), at most IDLE_WAIT, else skips it.
# The frontmost app is logged throughout. No key, mouse or AppleEvent is ever sent.
#
# --perch also runs scripts/measure-native-memory.sh --build --apps native with the same workload, timing
# and WINDOW (plus PERCH_ARGS, e.g. --offscreen), and adds its client, core and perchd rows to the table.
# A locked console draws no window: each row records whether it was locked, and the numbers to publish
# need it unlocked with the display awake (or Perch's --offscreen, which draws every frame regardless).
#
# Env: SETTLE (60) SAMPLES (3) SAMPLE_GAP (20) CPU_SECONDS (60) IDLE_GATE (20) IDLE_WAIT (1800)
# WINDOW (1512x949: Perch's window; the peers open at their own sizes) SHOTS=1 (a PNG of each window after
# settling; needs Screen Recording permission for the calling terminal).

set -u -o pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd -P)
APPS=orca,t3,paradev,emdash
STATES=a,b,c,d
PERCH=0
OUT=""
while [ $# -gt 0 ]; do
  case "$1" in
    --apps) APPS=$2; shift ;;
    --states) STATES=$2; shift ;;
    --perch) PERCH=1 ;;
    --out) OUT=$2; shift ;;
    -h | --help) sed -n '2,/^$/p' "$0"; exit 0 ;;
    *) echo "unknown argument: $1" >&2; exit 2 ;;
  esac
  shift
done

SETTLE=${SETTLE:-60}
SAMPLES=${SAMPLES:-3}
SAMPLE_GAP=${SAMPLE_GAP:-20}
CPU_SECONDS=${CPU_SECONDS:-60}
IDLE_GATE=${IDLE_GATE:-20}
IDLE_WAIT=${IDLE_WAIT:-1800}
WINDOW=${WINDOW:-1512x949}
SHOTS=${SHOTS:-0}
LOOP='while :; do date; ls -la /usr/bin | head -40; sleep 0.2; done'
ORCA_CLI=/Applications/Orca.app/Contents/Resources/bin/orca

OUT=${OUT:-$(mktemp -d "${TMPDIR:-/tmp}/bench-peers.XXXXXX")}
mkdir -p "$OUT" || exit 1
OUT=$(cd "$OUT" && pwd -P)
RESULTS=$OUT/results.tsv
RAW=$OUT/raw.log
FRONT=$OUT/frontmost.log
SEEN=$OUT/seen.pids
: > "$RESULTS"; : > "$SEEN"

log() { printf '%s\n' "$*" | tee -a "$RAW" >&2; }
has() { case ",$2," in *",$1,"*) return 0 ;; *) return 1 ;; esac; }
alive() { kill -0 "$1" 2> /dev/null; }
median() { python3 -I -c 'import sys, statistics; print(f"{statistics.median(float(x) for x in sys.argv[1:]):.1f}")' "$@"; }
record() { printf '%s\t%s\t%s\t%s\n' "$@" >> "$RESULTS"; }
wait_for() { # description, timeout seconds, command...
  local what=$1 limit=$2 end; shift 2
  end=$(( $(date +%s) + limit ))
  until "$@"; do
    [ "$(date +%s)" -ge "$end" ] && { log "timed out waiting for $what"; return 1; }
    sleep 1
  done
}

bundle_of() {
  case "$1" in
    orca) echo /Applications/Orca.app ;;
    t3) echo "/Applications/T3 Code (Beta).app" ;;
    paradev) echo /Applications/Paradev.app ;;
    emdash) echo /Applications/Emdash.app ;;
    *) return 1 ;;
  esac
}
states_of() { case "$1" in orca) echo a,b,c,d ;; *) echo a ;; esac; }
version_of() { defaults read "$(bundle_of "$1")/Contents/Info.plist" CFBundleShortVersionString 2> /dev/null; }

# ---- the app's processes ----------------------------------------------------------------------

procs() { # app dir -> "pid ppid tty counted|listed command", the app's processes and their descendants
  ps -axo pid=,ppid=,tty=,command= | B="$(bundle_of "$1")/" D="$2/" python3 -I -c '
import os, sys
bundle, scratch = os.environ["B"], os.environ["D"]
rows = [l.split(None, 3) for l in sys.stdin]
rows = [(int(r[0]), int(r[1]), r[2], r[3].rstrip("\n")) for r in rows if len(r) == 4]
own = {r[0] for r in rows if r[3].startswith(bundle) or scratch in r[3]}
every, grew = set(own), True
while grew:
    grew = False
    for r in rows:
        if r[1] in every and r[0] not in every:
            every.add(r[0]); grew = True
for r in rows:
    if r[0] in every:
        print(r[0], r[1], r[2], "counted" if r[0] in own else "listed", r[3])'
}
counted() { procs "$1" "$2" | awk '$4 == "counted" {print $1}' | tr '\n' ' '; }

remember() { procs "$1" "$2" | awk '{print $1, $5}' >> "$SEEN"; } # pid and executable, for the final check

footprint_of() { # pids -> "total pid:mb ...", MB of each live process and their sum
  local f pid
  f=$(mktemp "$OUT/fp.XXXXXX")
  # shellcheck disable=SC2046
  if ! footprint $(for pid in "$@"; do printf -- '-p %s ' "$pid"; done) -j "$f" > /dev/null 2>&1; then
    : > "$f.all"
    for pid in "$@"; do footprint -p "$pid" -j "$f" > /dev/null 2>&1 && cat "$f" >> "$f.all" && echo >> "$f.all"; done
    mv "$f.all" "$f"
  fi
  python3 -I - "$f" <<'PY'
import json, sys
text, procs, dec = open(sys.argv[1]).read(), [], json.JSONDecoder()
i = 0
while i < len(text):
    if text[i].isspace():
        i += 1; continue
    doc, i = dec.raw_decode(text, i)
    procs += doc.get("processes", [])
mb = {p["pid"]: p["footprint"] / 1048576 for p in procs}
print(f"{sum(mb.values()):.1f}", " ".join(f"{p}:{v:.1f}" for p, v in mb.items()))
PY
  rm -f "$f"
}

cpu_snapshot() { ps -o pid=,time= -p "$(echo $* | tr ' ' ',')" 2> /dev/null; } # "pid m:ss.ss" lines

cpu_delta() { # before-file after-file -> CPU seconds used between them (new processes count from 0)
  python3 -I - "$1" "$2" <<'PY'
import sys
def load(path):
    out = {}
    for line in open(path):
        f = line.split()
        if len(f) == 2:
            s = 0.0
            for part in f[1].split(":"):
                s = s * 60 + float(part)
            out[f[0]] = s
    return out
before, after = load(sys.argv[1]), load(sys.argv[2])
print(f"{sum(v - before.get(p, 0.0) for p, v in after.items()):.2f}")
PY
}

roles() { # pid:mb... -> one line per process: pid, MB, what it is
  local item pid cmd
  for item in "$@"; do
    pid=${item%%:*}
    cmd=$(ps -o command= -p "$pid" 2> /dev/null) || continue
    printf '    %-7s %8s MB  %s\n' "$pid" "${item#*:}" "$(echo "$cmd" | python3 -I -c '
import re, sys
c = sys.stdin.read().strip()
t = re.search(r"--type=(\S+)", c)
sub = re.search(r"--utility-sub-type=(\S+)", c)
js = re.search(r"(\S+\.(?:m?js|cjs))(?:\s|$)", c)
exe = c.split(" --")[0]
name = exe.split("/")[-1] if "/" in exe else exe
print(name + (" [" + (sub.group(1) if sub else t.group(1)) + "]" if t else "") + (" " + js.group(1).split("/")[-1] if js and not t else ""))')"
  done
}

main_window() { # pid -> "id WxH" of its largest on-screen window, nothing if none
  swift - "$1" 2> /dev/null <<'SWIFT'
import CoreGraphics
let pid = Int32(CommandLine.arguments[1]) ?? 0
let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as? [[String: Any]] ?? []
var best: (Int, Int, Int)? = nil
for w in list where (w[kCGWindowOwnerPID as String] as? Int32) == pid && (w[kCGWindowLayer as String] as? Int) == 0 {
    let b = w[kCGWindowBounds as String] as? [String: Any] ?? [:]
    let width = (b["Width"] as? Int) ?? 0, height = (b["Height"] as? Int) ?? 0
    if width > 300 && height > 200 && width * height > (best.map { $0.1 * $0.2 } ?? 0) {
        best = ((w[kCGWindowNumber as String] as? Int) ?? 0, width, height)
    }
}
if let b = best { print("\(b.0) \(b.1)x\(b.2)") }
SWIFT
}

main_pid() { procs "$1" "$2" | awk -v m="$(bundle_of "$1")/Contents/MacOS/" '$4 == "counted" && $2 == 1 && index($0, m) {print $1; exit}'; }
has_window() { [ -n "$(main_window "$(main_pid "$1" "$2")")" ]; }

# ---- launching, driving and stopping ----------------------------------------------------------

locked() { ioreg -n Root -d1 | grep -q 'IOConsoleLocked" = Yes' && echo 1 || echo 0; }
hid_idle() { ioreg -c IOHIDSystem | awk '/HIDIdleTime/ {print int($NF / 1000000000); exit}'; }
wait_idle() { # until keyboard and mouse have been idle IDLE_GATE s, at most IDLE_WAIT s
  local waited=0
  while [ "$(hid_idle)" -lt "$IDLE_GATE" ]; do
    [ "$waited" -ge "$IDLE_WAIT" ] && return 1
    sleep 2; waited=$((waited + 2))
  done
}

launch() { # app dir
  local b; b=$(bundle_of "$1")
  case "$1" in
    orca) open -g -n --stdout "$2/app.log" --stderr "$2/app.log" -a "$b" \
      --args --user-data-dir="$2/profile" --orca-background-open ;;
    t3) open -g -n --stdout "$2/app.log" --stderr "$2/app.log" --env T3CODE_HOME="$2/t3home" -a "$b" ;;
    paradev) open -g -n --stdout "$2/app.log" --stderr "$2/app.log" --env SUPERSET_HOME_DIR="$2/home" \
      --env PARADEV_HOME_DIR="$2/home" -a "$b" --args --user-data-dir="$2/profile" ;;
    emdash) open -g -n --stdout "$2/app.log" --stderr "$2/app.log" --env EMDASH_USER_DATA_DIR="$2/profile" -a "$b" ;;
  esac
}

orca() { env -i HOME="$HOME" PATH=/usr/bin:/bin:/usr/sbin:/sbin ORCA_USER_DATA_PATH="$1/profile" "$ORCA_CLI" "${@:2}" --json; }
json() { python3 -I -c "import json, sys; r = json.load(sys.stdin)['result']; $1"; } # expression on .result
orca_ready() { orca "$1" status 2> /dev/null | json 'sys.exit(0 if r["runtime"]["state"] == "ready" else 1)'; }
orca_terminals() { orca "$1" terminal list 2> /dev/null | json 'print(" ".join(t["handle"] for t in r["terminals"]))'; }
orca_first() { [ -n "$(orca_terminals "$1")" ]; }
orca_split() { # dir handle direction -> the new terminal's handle
  orca "$1" terminal split --terminal "$2" --direction "$3" --command "$LOOP" | json 'print(r["split"]["handle"])'
}

orca_state() { # dir state -> Orca's first terminal (its default "~" workspace) driven into the state
  local d=$1 h h2 n
  wait_for "Orca's runtime" 120 orca_ready "$d" || return 1
  wait_for "Orca's first terminal" 60 orca_first "$d" || return 1
  h=$(orca_terminals "$d" | awk '{print $1}')
  case "$2" in
    b) orca "$d" terminal send --terminal "$h" --text "$LOOP" --enter > /dev/null || return 1 ;;
    c) orca "$d" terminal send --terminal "$h" --text "$LOOP" --enter > /dev/null || return 1
       h2=$(orca_split "$d" "$h" vertical) || return 1
       orca_split "$d" "$h" horizontal > /dev/null || return 1
       orca_split "$d" "$h2" horizontal > /dev/null || return 1 ;;
    d) orca "$d" terminal send --terminal "$h" --text "top -s 1" --enter > /dev/null || return 1 ;;
  esac
  n=$(orca_terminals "$d" | wc -w | tr -d ' ')
  log "  orca terminals: $n"
}

stop_app() { # app dir -> SIGTERM the main process, boot out its launchd jobs, then the rest
  local app=$1 d=$2 pid label i left
  for pid in $(procs "$app" "$d" | awk -v m="$(bundle_of "$app")/Contents/MacOS/" '$4 == "counted" && $2 == 1 && index($0, m) {print $1}'); do
    log "  stop: TERM main $pid"; kill -TERM "$pid" 2> /dev/null
    for i in $(seq 1 75); do alive "$pid" || break; sleep 0.2; done
  done
  sleep 2
  for pid in $(counted "$app" "$d"); do
    label=$(launchctl list | awk -v p="$pid" '$1 == p {print $3}')
    if [ -n "$label" ] && [ "${label#application.}" = "$label" ]; then
      log "  stop: bootout $label ($pid)"; launchctl bootout "gui/$(id -u)/$label" 2> /dev/null
    else
      log "  stop: TERM $pid"; kill -TERM "$pid" 2> /dev/null
    fi
  done
  sleep 3
  for pid in $(procs "$app" "$d" | awk '{print $1}'); do log "  stop: TERM leftover $pid"; kill -TERM "$pid" 2> /dev/null; done
  sleep 3
  for pid in $(procs "$app" "$d" | awk '{print $1}'); do log "  stop: KILL $pid (ignored SIGTERM)"; kill -KILL "$pid" 2> /dev/null; done
  sleep 1
  # processes once seen under the app that outlived it (a shell reparented to launchd), same executable
  while read -r pid exe; do
    [ "$(ps -o command= -p "$pid" 2> /dev/null | awk '{print $1}')" = "$exe" ] || continue
    log "  stop: TERM reparented $pid $exe"; kill -TERM "$pid" 2> /dev/null
  done < <(sort -u "$SEEN")
  : > "$SEEN"
  left=$(procs "$app" "$d")
  if [ -n "$left" ]; then log "  STILL RUNNING:"; log "$left"; return 1; fi
  log "  stopped: none of its processes remain"
}

# ---- one app, one state -----------------------------------------------------------------------

measure() { # app state
  local app=$1 s=$2 d=$OUT/$1-$2 mp win i sample t0 elapsed mbs="" cpu
  mkdir -p "$d"
  if [ -n "$(procs "$app" "$d")" ] || pgrep -f "^$(bundle_of "$app")/Contents/MacOS/" > /dev/null; then
    log "$app $s: already running (not ours); skipped"; return 0
  fi
  if [ "$app" != orca ] && ! wait_idle; then
    log "$app $s: keyboard or mouse in use for $IDLE_WAIT s; skipped so the app does not take focus mid-typing"
    return 0
  fi
  log "== $app $(version_of "$app") state $s"
  echo "$(date +%T) launch $app $s" >> "$FRONT"
  launch "$app" "$d" || { log "  launch failed"; return 1; }
  wait_for "$app's window" 120 has_window "$app" "$d" || { stop_app "$app" "$d"; return 1; }
  if [ "$app" = orca ]; then orca_state "$d" "$s" || { log "  could not reach state $s"; stop_app "$app" "$d"; return 1; }; fi
  sleep "$SETTLE"
  mp=$(main_pid "$app" "$d"); win=$(main_window "$mp")
  log "  window: ${win#* } (main pid $mp)"
  [ "$SHOTS" = 1 ] && [ -n "$win" ] && screencapture -x -o -l "${win%% *}" "$OUT/$app-$s.png"
  remember "$app" "$d"
  log "  processes (counted are summed; listed are its terminals' and tools' processes):"
  procs "$app" "$d" | awk '{printf "    %s ppid=%s tty=%s %s %s\n", $1, $2, $3, $4, substr($0, index($0, $5), 150)}' | tee -a "$RAW" >&2
  t0=$(date +%s)
  record "$app" "$s" locked "$(locked)"
  # shellcheck disable=SC2046
  cpu_snapshot $(counted "$app" "$d") > "$d/cpu0"
  for i in $(seq 1 "$SAMPLES"); do
    # shellcheck disable=SC2046
    sample=$(footprint_of $(counted "$app" "$d"))
    mbs="$mbs ${sample%% *}"
    log "  sample $i: ${sample%% *} MB"
    # shellcheck disable=SC2086
    [ "$i" = 1 ] && roles ${sample#* } | tee -a "$RAW" >&2
    [ "$i" -lt "$SAMPLES" ] && sleep "$SAMPLE_GAP"
  done
  elapsed=$(( $(date +%s) - t0 ))
  [ "$elapsed" -lt "$CPU_SECONDS" ] && sleep $(( CPU_SECONDS - elapsed ))
  elapsed=$(( $(date +%s) - t0 ))
  # shellcheck disable=SC2046
  cpu_snapshot $(counted "$app" "$d") > "$d/cpu1"
  cpu=$(cpu_delta "$d/cpu0" "$d/cpu1")
  remember "$app" "$d"
  # shellcheck disable=SC2086
  record "$app" "$s" mb "$(median $mbs)"
  record "$app" "$s" cpu "$cpu"
  record "$app" "$s" cpu_window "$elapsed"
  record "$app" "$s" processes "$(counted "$app" "$d" | wc -w | tr -d ' ')"
  log "  samples:$mbs MB; CPU $cpu s over $elapsed s"
  stop_app "$app" "$d"
}

# ---- run --------------------------------------------------------------------------------------

front() { lsappinfo info -only name "$(lsappinfo front)" 2> /dev/null | head -1; }
watch_front() { local last="" cur; while :; do cur=$(front); [ "$cur" != "$last" ] && echo "$(date +%T) $cur" >> "$FRONT"; last=$cur; sleep 0.5; done; }
watch_front & WATCHER=$!
trap 'kill $WATCHER 2> /dev/null' EXIT

log "$(date) $(sysctl -n hw.model) $(sysctl -n machdep.cpu.brand_string), $(( $(sysctl -n hw.memsize) / 1073741824 )) GB, $(sw_vers -productName) $(sw_vers -productVersion) ($(sw_vers -buildVersion))"
log "display: $(system_profiler SPDisplaysDataType 2> /dev/null | sed -n 's/^ *Resolution: *//p' | head -1); console locked: $(ioreg -n Root -d1 | sed -n 's/.*IOConsoleLocked" = //p' | head -1)"
log "settle $SETTLE s, $SAMPLES samples $SAMPLE_GAP s apart, CPU over $CPU_SECONDS s; output in $OUT"

if [ "$PERCH" = 1 ]; then
  log "== perch: scripts/measure-native-memory.sh --build --apps native --states $STATES (WORKLOAD=peers, WINDOW=$WINDOW)"
  SETTLE=$SETTLE SAMPLES=$SAMPLES SAMPLE_GAP=$SAMPLE_GAP CPU_SECONDS=$CPU_SECONDS WORKLOAD=peers WINDOW=$WINDOW KEEP=1 \
    "$ROOT/scripts/measure-native-memory.sh" --build --apps native --states "$STATES" ${PERCH_ARGS:-} > "$OUT/perch.log" 2>&1
  log "  exit $? (1 can mean a memory budget was exceeded; see $OUT/perch.log)"
  scratch=$(sed -n 's/^scratch: //p' "$OUT/perch.log" | head -1)
  cp "$scratch/results.tsv" "$OUT/perch-results.tsv" 2> /dev/null || log "  no results from the Perch run"
fi

for app in $(echo "$APPS" | tr ',' ' '); do
  bundle_of "$app" > /dev/null || { log "unknown app $app"; continue; }
  [ -d "$(bundle_of "$app")" ] || { log "$app: $(bundle_of "$app") is not installed"; continue; }
  for s in a b c d; do
    has "$s" "$STATES" && has "$s" "$(states_of "$app")" || continue
    measure "$app" "$s" || log "$app $s: failed"
  done
done

python3 -I - "$RESULTS" "$OUT/perch-results.tsv" "$CPU_SECONDS" <<'PY'
import os, sys
names = {"a": "idle, first window", "b": "one terminal", "c": "four terminals", "d": "full-screen TUI"}
rows = {}
for line in open(sys.argv[1]):
    app, state, metric, value = line.rstrip("\n").split("\t")
    rows.setdefault((app, state), {})[metric] = float(value)
perch = {}
if os.path.exists(sys.argv[2]):
    for line in open(sys.argv[2]):
        app, state, value = line.split()
        perch[(app, state)] = float(value)
print(f"\nPhysical footprint (MB, median) and CPU (seconds used over about {sys.argv[3]} s;"
      " Perch's also counts the children it reaped, the peers' does not)")
print(f"{'app':34}{'state':22}{'MB':>9}{'CPU s':>8}{'procs':>7}  locked")
for s in "abcd":
    a = next((x for x in ("native-hidden0", "native-offscreen") if (x + "-core", s) in perch), None)
    if a:
        mb = [perch[(x, s)] for x in (a, a + "-core", a + "-daemon")]
        cpu = [perch[("cpu-" + x, s)] for x in (a, a + "-core", a + "-daemon")]
        print(f"{'perch (client + core + perchd)':34}{names[s]:22}{sum(mb):9.1f}{sum(cpu):8.2f}{3:7d}  -  ({a}; see perch.log)")
        print(f"{'  client / core / perchd':34}{'':22}" + " / ".join(f"{v:.1f}" for v in mb) + "  CPU " + " / ".join(f"{v:.2f}" for v in cpu))
    for (app, state), m in sorted(rows.items()):
        if state == s:
            print(f"{app:34}{names[s]:22}{m['mb']:9.1f}{m['cpu']:8.2f}{int(m['processes']):7d}  {'yes' if m.get('locked') else 'no'}")
PY
log "frontmost app log: $FRONT"
log "raw samples and process lists: $RAW"
