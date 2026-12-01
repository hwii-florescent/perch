"""Memory and idle budgets of the native client (docs/TESTING.md), checked against the results file of
scripts/measure-native-memory.sh: one `app state value` line per measurement, MB medians of the
hidden window under `native-hidden1` (or, from an --offscreen run, `native-offscreen`), and
`native-hidden1-webcontent-gone h 1|0` for the closed pane. An offscreen run presents every frame into
GPU targets a hidden window does not hold, so its idle footprint is not judged against the idle budget:
only the growth over its own idle is.

Idle cost: in state a, with the window hidden or shown, the CPU (`cpu-<app>[-core] a`, seconds over
`span-<app> a`, the children each process reaped included, so the core's `ps` counts) and interrupt
wakeups a second (`wk-<app>[-core] a`) of the client and of the core. The offscreen harness wakes every
16 ms by design, so it is not judged.

    python3 -I scripts/native-memory-budgets.py <results.tsv>   prints the table, exits 1 when over
    python3 -I scripts/native-memory-budgets.py --self-test
"""
import sys

IDLE_MB = 120
OVER_IDLE_MB = {"t": ("files, 5,000 entries", 60), "e": ("10,000-line file open", 35),
                "f": ("review, 5,000 lines", 80), "g": ("one browser pane", 100)}
# The JavaScript of each view a stock mod screen adds (its module parsed and compiled again per view):
# budgeted apart from the state's own memory, so e's +35 MB is the editor's (highlighting, editor, store,
# gpui input). State -> the views its script adds.
PER_VIEW_JS_MB = 15
VIEWS_ADDED = {"e": 1}
CLOSED_PANE_MB = 40  # client plus the GPU and Networking helpers WebKit keeps for the app's life
# Measured on an M4 Pro, display awake: client 0.00 s/min and 0.3 wakeups/s, core 0.23 to 0.34 s/min (its `ps`
# included) and 15 to 16/s, where a heap check every 250 ms had the client at 0.7 to 1.6 s/min and a `ps` a second
# the core at 2.5 s/min. The core's wakeups are its periodic tasks (every 1, 2, 5 and 15 s), not judged closer.
IDLE_CPU_S_PER_MIN = {"client": 0.2, "core": 0.5}
IDLE_WAKEUPS_PER_S = {"client": 2, "core": 25}


def judge(rows):
    """rows: {(app, state): value} -> (table lines, every budget held)."""
    app = "native-hidden1" if any(a == "native-hidden1" for a, _ in rows) else "native-offscreen"
    get = lambda s: rows.get((app, s))
    idle, lines, ok_all = get("a"), [], True

    def check(label, measured, limit, ok):
        nonlocal ok_all
        ok_all &= ok
        lines.append(f"{label:30}{measured:>16}{limit:>22}  {'ok' if ok else 'OVER'}")

    if idle is not None and app == "native-offscreen":
        lines.append(f"{'a idle (offscreen, not judged)':30}{idle:>13.1f} MB")
    elif idle is not None:
        check("a idle", f"{idle:.1f} MB", f"{IDLE_MB} MB", idle <= IDLE_MB)
    for s, (name, budget) in OVER_IDLE_MB.items():
        if get(s) is None:
            continue
        if idle is None:
            raise ValueError(f"state {s} needs state a in the same run for its budget")
        views = VIEWS_ADDED.get(s, 0)
        limit = budget + views * PER_VIEW_JS_MB
        shown = f"+{budget} +{views}x{PER_VIEW_JS_MB} view JS" if views else f"+{budget} MB"
        check(f"{s} {name}", f"+{get(s) - idle:.1f} MB", shown, get(s) - idle <= limit)
    if get("h") is not None:
        if idle is None:
            raise ValueError("state h needs state a in the same run for its budget")
        gone = rows.get(("native-hidden1-webcontent-gone", "h")) == 1
        check("h pane closed: WebContent gone", "yes" if gone else "no", "within 5 s", gone)
        check("h pane closed: memory", f"+{get('h') - idle:.1f} MB", f"+{CLOSED_PANE_MB} MB",
              get("h") - idle <= CLOSED_PANE_MB)
    for mode, shown in (("native-hidden1", "hidden"), ("native-hidden0", "shown")):
        span = rows.get((f"span-{mode}", "a"))
        for part, suffix in (("client", ""), ("core", "-core")):
            cpu, wakeups = rows.get((f"cpu-{mode}{suffix}", "a")), rows.get((f"wk-{mode}{suffix}", "a"))
            if span and cpu is not None:
                per_min, limit = cpu / span * 60, IDLE_CPU_S_PER_MIN[part]
                check(f"a idle {shown}: {part} CPU", f"{per_min:.2f} s/min", f"{limit} s/min", per_min <= limit)
            if wakeups is not None:
                limit = IDLE_WAKEUPS_PER_S[part]
                check(f"a idle {shown}: {part} wakeups", f"{wakeups:.1f}/s", f"{limit}/s", wakeups <= limit)
    return lines, ok_all


def self_test():
    rows = lambda **kv: {(("native-hidden1-webcontent-gone" if k == "gone" else "native-hidden1"), "h" if k == "gone" else k): v for k, v in kv.items()}
    assert judge(rows(a=115, e=140, g=210, h=155, gone=1))[1]
    assert judge(rows(a=115, e=165))[1], "e: +35 editor, +15 for the file view's JavaScript"
    assert not judge(rows(a=115, e=165.1))[1], "e over +35 and one view's +15"
    assert not judge(rows(a=115, t=175.1))[1], "t adds no view beyond its budget"
    assert not judge(rows(a=120.1))[1], "idle over 120"
    assert not judge(rows(a=115, h=120, gone=0))[1], "WebContent left"
    assert not judge(rows(a=115, h=155.1, gone=1))[1], "closed pane kept memory"
    assert judge(rows(a=115, b=300))[1], "states without a budget are not judged"
    offscreen = lambda e: {("native-offscreen", "a"): 230.0, ("native-offscreen", "e"): e}
    assert judge(offscreen(280))[1], "an offscreen run's idle is not judged"
    assert not judge(offscreen(280.1))[1], "an offscreen run's growth is judged by the same budgets"
    try:
        judge(rows(e=140))
        raise AssertionError("a budget over idle needs idle")
    except ValueError:
        pass
    idle = lambda mode, cpu, wk, core_cpu=0.1, core_wk=1: {
        (f"span-{mode}", "a"): 60.0, (f"cpu-{mode}", "a"): cpu, (f"wk-{mode}", "a"): wk,
        (f"cpu-{mode}-core", "a"): core_cpu, (f"wk-{mode}-core", "a"): core_wk}
    assert judge(idle("native-hidden1", 0.2, 2, core_cpu=0.5, core_wk=25))[1], "idle at its budgets"
    assert not judge(idle("native-hidden0", 0.21, 1))[1], "a shown window's client CPU over budget"
    assert not judge(idle("native-hidden1", 0.1, 2.1))[1], "client wakeups over budget"
    assert not judge(idle("native-hidden1", 0.1, 1, core_cpu=0.51))[1], "core CPU (its ps included) over budget"
    assert not judge(idle("native-hidden1", 0.1, 1, core_wk=25.1))[1], "core wakeups over budget"
    assert not judge({**idle("native-hidden1", 0.15, 1), ("span-native-hidden1", "a"): 30.0})[1], "CPU is per minute"
    assert judge(idle("native-offscreen", 9, 60))[1], "the offscreen harness is not judged"
    print("native-memory-budgets self-test: ok")


def main(argv):
    if argv == ["--self-test"]:
        self_test()
        return 0
    if len(argv) != 1:
        print(__doc__, file=sys.stderr)
        return 2
    rows = {}
    for line in open(argv[0]):
        app, state, value = line.split()
        rows[(app, state)] = float(value)
    try:
        lines, ok = judge(rows)
    except ValueError as error:
        print(error, file=sys.stderr)
        return 1
    if lines:
        print("\nBudgets, native client, window hidden (median MB over state a of this run); idle CPU and wakeups")
        print(f"{'state':30}{'measured':>16}{'budget':>22}")
        print("\n".join(lines))
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
