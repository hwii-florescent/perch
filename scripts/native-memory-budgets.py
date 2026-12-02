"""Memory and idle budgets of the native client (docs/TESTING.md), checked against the results file of
scripts/measure-native-memory.sh: one `app state value` line per measurement, MB medians of the
hidden window under `native-hidden1` (or, from an --offscreen run, `native-offscreen`), and
`native-hidden1-webcontent-gone h|w 1|0` for the closed pane and the closed page an agent showed, and
`native-hidden1-process w` for the client process alone once that page closed. An offscreen run presents every frame into
GPU targets a hidden window does not hold, so its idle footprint is not judged against the idle budget:
only the growth over its own idle is.

Idle cost: in state a, with the window hidden or shown, the CPU (`cpu-<app>[-core] a`, seconds over
`span-<app> a`, the children each process reaped included, so the core's `ps` counts) and interrupt
wakeups a second (`wk-<app>[-core] a`) of the client and of the core, in a run that sampled at least
IDLE_SPAN_S (the idle check; memory runs sample a few seconds and are judged on memory only). A reading that is missing,
negative or NaN (a process that could not be read), or a shown run whose window was not on screen with
the display awake (`shown-native-hidden0 a` not 1), is unmeasured, which fails. The offscreen harness
wakes every 16 ms by design, so it is not judged.

    python3 -I scripts/native-memory-budgets.py <results.tsv>   prints the table, exits 1 when over
    python3 -I scripts/native-memory-budgets.py --self-test
"""
import math
import sys

IDLE_MB = 120
OVER_IDLE_MB = {"t": ("files, 5,000 entries", 60), "e": ("10,000-line file open", 35),
                "f": ("review, 5,000 lines", 80), "g": ("one browser pane", 100),
                "v": ("one page an agent showed", 100)}
# The JavaScript of each view a stock mod screen adds (its module parsed and compiled again per view):
# budgeted apart from the state's own memory, so e's +35 MB is the editor's (highlighting, editor, store,
# gpui input). State -> the views its script adds.
PER_VIEW_JS_MB = 15
VIEWS_ADDED = {"e": 1}
CLOSED_PANE_MB = 40  # client plus the GPU and Networking helpers WebKit keeps for the app's life
CLOSED = {"h": "pane closed", "w": "page closed"}  # each judged as the closed browser pane is
CLOSED_CLIENT_MB = {"w": 10}  # and the client process alone (`<app>-process`) back within this of idle
# Measured on an M4 Pro, display awake: client 0.00 s/min and 0.3 wakeups/s, core 0.23 to 0.34 s/min (its `ps`
# included) and 15 to 16/s, where a heap check every 250 ms had the client at 0.7 to 1.6 s/min and a `ps` a second
# the core at 2.5 s/min. The core's wakeups are its periodic tasks (every 1, 2, 5 and 15 s), not judged closer.
IDLE_CPU_S_PER_MIN = {"client": 0.2, "core": 0.5}
IDLE_SPAN_S = 60  # idle cost is judged only in a run that sampled this long (the idle check): memory runs sample 4 s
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
    for s, name in CLOSED.items():
        if get(s) is None:
            continue
        if idle is None:
            raise ValueError(f"state {s} needs state a in the same run for its budget")
        gone = rows.get(("native-hidden1-webcontent-gone", s)) == 1
        check(f"{s} {name}: WebContent gone", "yes" if gone else "no", "within 5 s", gone)
        check(f"{s} {name}: memory", f"+{get(s) - idle:.1f} MB", f"+{CLOSED_PANE_MB} MB",
              get(s) - idle <= CLOSED_PANE_MB)
        if s in CLOSED_CLIENT_MB:
            own, limit = rows.get((f"{app}-process", s)), CLOSED_CLIENT_MB[s]
            check(f"{s} {name}: client", "unmeasured" if own is None else f"+{own - idle:.1f} MB", f"+{limit} MB",
                  own is not None and own - idle <= limit)
    def reading(key):  # a CPU, wakeup or span reading of state a, or None when it was not measured
        value = rows.get((key, "a"))
        return None if value is None or math.isnan(value) or value < 0 else value

    for mode, shown in (("native-hidden1", "hidden"), ("native-hidden0", "shown")):
        if idle is None or app != "native-hidden1" or (reading("span-native-hidden1") or 0) < IDLE_SPAN_S:
            break  # idle cost is judged in state a with a window, hidden and shown, in an idle run
        if mode == "native-hidden0" and rows.get(("shown-native-hidden0", "a")) != 1:
            check("a idle shown: window", "not on screen", "on screen, awake", False)
            continue
        span = reading(f"span-{mode}")
        for part, suffix in (("client", ""), ("core", "-core")):
            cpu, wakeups = reading(f"cpu-{mode}{suffix}"), reading(f"wk-{mode}{suffix}")
            limit = IDLE_CPU_S_PER_MIN[part]
            per_min = cpu / span * 60 if span and cpu is not None else None
            check(f"a idle {shown}: {part} CPU", "unmeasured" if per_min is None else f"{per_min:.2f} s/min",
                  f"{limit} s/min", per_min is not None and per_min <= limit)
            limit = IDLE_WAKEUPS_PER_S[part]
            check(f"a idle {shown}: {part} wakeups", "unmeasured" if wakeups is None else f"{wakeups:.1f}/s",
                  f"{limit}/s", wakeups is not None and wakeups <= limit)
    return lines, ok_all


def self_test():
    def idle(**over):  # state a's idle readings, hidden and shown, at what an idle app measures
        rows = {("shown-native-hidden0", "a"): 1.0}
        for mode in ("native-hidden1", "native-hidden0"):
            rows.update({(f"span-{mode}", "a"): 60.0, (f"cpu-{mode}", "a"): 0.0, (f"wk-{mode}", "a"): 0.3,
                         (f"cpu-{mode}-core", "a"): 0.3, (f"wk-{mode}-core", "a"): 15.0})
        rows.update({(k.replace("_", "-"), "a"): v for k, v in over.items()})
        return rows
    rows = lambda **kv: {**idle(), **{(("native-hidden1-webcontent-gone" if k == "gone" else "native-hidden1"), "h" if k == "gone" else k): v for k, v in kv.items()}}
    assert judge(rows(a=115, e=140, g=210, h=155, gone=1))[1]
    assert judge(rows(a=115, e=165))[1], "e: +35 editor, +15 for the file view's JavaScript"
    assert not judge(rows(a=115, e=165.1))[1], "e over +35 and one view's +15"
    assert not judge(rows(a=115, t=175.1))[1], "t adds no view beyond its budget"
    assert not judge(rows(a=120.1))[1], "idle over 120"
    assert not judge(rows(a=115, h=120, gone=0))[1], "WebContent left"
    assert not judge(rows(a=115, h=155.1, gone=1))[1], "closed pane kept memory"
    assert judge(rows(a=115, v=215))[1], "a page an agent showed: +100"
    assert not judge(rows(a=115, v=215.1))[1], "a page an agent showed over +100"
    page_closed = lambda mb, gone, own=125: {**rows(a=115, w=mb), ("native-hidden1-webcontent-gone", "w"): gone,
                                            ("native-hidden1-process", "w"): own}
    assert judge(page_closed(155, 1))[1]
    assert not judge(page_closed(150, 0))[1], "the page's WebContent left"
    assert not judge(page_closed(155.1, 1))[1], "the closed page kept memory"
    assert not judge(page_closed(130, 1, own=125.1))[1], "the client kept more than 10 MB of the page"
    no_client = page_closed(130, 1)
    del no_client[("native-hidden1-process", "w")]
    assert not judge(no_client)[1], "the client alone unmeasured is not passed"
    assert judge(rows(a=115, b=300))[1], "states without a budget are not judged"
    offscreen = lambda e: {("native-offscreen", "a"): 230.0, ("native-offscreen", "e"): e}
    assert judge(offscreen(280))[1], "an offscreen run's idle is not judged"
    assert not judge(offscreen(280.1))[1], "an offscreen run's growth is judged by the same budgets"
    try:
        judge(rows(e=140))
        raise AssertionError("a budget over idle needs idle")
    except ValueError:
        pass
    a = lambda **over: {**idle(**over), ("native-hidden1", "a"): 85.0}
    memory_run = a(span_native_hidden1=4.0, span_native_hidden0=4.0, cpu_native_hidden1=0.5, shown_native_hidden0=0)
    assert judge(memory_run)[1], "a memory run (4 s sampled) is judged on memory only"
    assert judge(a(cpu_native_hidden1=0.2, wk_native_hidden1=2, cpu_native_hidden0_core=0.5,
                   wk_native_hidden0_core=25))[1], "idle at its budgets"
    assert not judge(a(cpu_native_hidden0=0.21))[1], "a shown window's client CPU over budget"
    assert not judge(a(wk_native_hidden1=2.1))[1], "client wakeups over budget"
    assert not judge(a(cpu_native_hidden1_core=0.51))[1], "core CPU (its ps included) over budget"
    assert not judge(a(wk_native_hidden1_core=25.1))[1], "core wakeups over budget"
    assert judge(a(cpu_native_hidden1=0.25, span_native_hidden1=75.0))[1], "CPU is per minute: 0.25 s over 75 s"
    assert not judge(a(cpu_native_hidden1=0.25))[1], "0.25 s over 60 s is over"
    assert not judge(a(span_native_hidden0=float("nan")))[1], "the shown run's span not read is unmeasured"
    for key in ("cpu-native-hidden1", "wk-native-hidden0-core", "span-native-hidden0", "shown-native-hidden0"):
        rows_missing = a()
        del rows_missing[(key, "a")]
        assert not judge(rows_missing)[1], f"{key} missing is unmeasured, not passed"
    assert not judge(a(cpu_native_hidden1=-0.4))[1], "a negative reading is unmeasured"
    assert not judge(a(wk_native_hidden0_core=float("nan")))[1], "a process not read is unmeasured"
    assert not judge(a(shown_native_hidden0=0))[1], "a shown window off screen is unmeasured"
    offscreen = {("native-offscreen", "a"): 230.0, ("span-native-offscreen", "a"): 60.0,
                 ("cpu-native-offscreen", "a"): 9.0, ("wk-native-offscreen", "a"): 60.0}
    assert judge(offscreen)[1], "the offscreen harness is not judged"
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
