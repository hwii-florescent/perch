//! Spike: pele (T3's Mermaid renderer) and MathJax 3 in the native client's QuickJS interpreter.
//!
//! For each bundle: the time to load it, the first call, the median and slowest of six calls per
//! corpus file, and the QuickJS heap after a full collection, empty and with ten diagrams' SVG kept.
//! Every call runs under the mod engine's deadlines (`vendor/gpui-kit/crates/shell/src/engine/
//! quickjs/sandbox.rs` `Budgets`): 5 s to load a module, 500 ms for an event or task. A call past
//! its deadline is interrupted and counted. The counts of calls over 50 ms (a render's budget) and of
//! MathJax error pictures (`merror`, an SVG that is not the formula) and of pictures usvg cannot
//! draw or that are too large are reported apart from successes. For TeX it also checks that a
//! definition in one block does not change how a later block draws.

use rquickjs::{Context, Function, Runtime};
use std::path::Path;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

const LOAD_BUDGET: Duration = Duration::from_secs(5);
const TASK_BUDGET: Duration = Duration::from_millis(500);
const RENDER_BUDGET_MS: f64 = 50.;
/// The longest side the native client decodes (`crates/perch-native/src/files/media.rs` `MAX_SIDE`).
const MAX_SIDE: f32 = 16_384.;

/// Whether the native client could draw this picture: usvg reads it (image references refused) and
/// neither side is longer than the client decodes.
fn drawable(svg: &str) -> Result<(f32, f32), String> {
    let options = usvg::Options {
        image_href_resolver: usvg::ImageHrefResolver {
            resolve_data: Box::new(|_, _, _| None),
            resolve_string: Box::new(|_, _| None),
        },
        ..Default::default()
    };
    let size = usvg::Tree::from_str(svg, &options)
        .map_err(|e| e.to_string())?
        .size();
    if size.width() > MAX_SIDE || size.height() > MAX_SIDE {
        return Err(format!("too large: {} x {}", size.width(), size.height()));
    }
    Ok((size.width(), size.height()))
}

const PRELUDE: &str = r#"
globalThis.console = { log() {}, warn() {}, error() {}, info() {}, debug() {} };
globalThis.self = globalThis;
"#;

fn median(mut v: Vec<f64>) -> f64 {
    v.sort_by(|a, b| a.partial_cmp(b).unwrap());
    v[v.len() / 2]
}

fn inputs(corpus: &Path, kind: &str) -> Vec<(String, String)> {
    if kind == "mermaid" {
        let mut files: Vec<_> = std::fs::read_dir(corpus)
            .unwrap()
            .filter_map(|e| e.ok())
            .map(|e| e.path())
            .filter(|p| p.extension().is_some_and(|x| x == "mmd"))
            .collect();
        files.sort();
        files
            .iter()
            .map(|p| {
                (
                    p.file_stem().unwrap().to_string_lossy().into_owned(),
                    std::fs::read_to_string(p).unwrap(),
                )
            })
            .collect()
    } else {
        let mut all = vec![];
        for (name, prefix) in [
            ("math.json", "math-"),
            ("math-hostile.json", "hostile-math-"),
        ] {
            let list: Vec<String> =
                serde_json::from_str(&std::fs::read_to_string(corpus.join(name)).unwrap()).unwrap();
            all.extend(
                list.into_iter()
                    .enumerate()
                    .map(|(i, t)| (format!("{prefix}{:02}", i + 1), t)),
            );
        }
        all
    }
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let (bundles, corpus, out) = (
        Path::new(&args[1]),
        Path::new(&args[2]),
        Path::new(&args[3]),
    );
    let mut report = vec![];
    for (name, kind) in [("pele", "mermaid"), ("mathjax", "math")] {
        let dir = out.join(format!("qjs-{name}"));
        std::fs::create_dir_all(&dir).unwrap();
        let source = std::fs::read_to_string(bundles.join(format!("{name}.js"))).unwrap();
        let runtime = Runtime::new().unwrap();
        // The deadline of the call now running; the handler interrupts the script past it.
        let deadline = Arc::new(Mutex::new(Instant::now() + LOAD_BUDGET));
        let watched = deadline.clone();
        runtime.set_interrupt_handler(Some(Box::new(move || {
            Instant::now() > *watched.lock().unwrap()
        })));
        let arm = |budget: Duration| *deadline.lock().unwrap() = Instant::now() + budget;
        let context = Context::full(&runtime).unwrap();
        let entry = context.with(|ctx| {
            ctx.eval::<(), _>(PRELUDE).unwrap();
            // The deadline must really stop a script, or "none interrupted" would mean nothing.
            arm(TASK_BUDGET);
            let spin = Instant::now();
            assert!(ctx.eval::<(), _>("for (;;) {}").is_err());
            let _ = ctx.catch();
            assert!(
                spin.elapsed() < TASK_BUDGET * 2,
                "the task deadline did not interrupt a loop"
            );
            let started = Instant::now();
            arm(LOAD_BUDGET);
            if let Err(e) = ctx.eval::<(), _>(source.as_str()) {
                let caught = ctx.catch();
                panic!("{name} did not load: {e} {caught:?}");
            }
            let load_ms = started.elapsed().as_secs_f64() * 1000.;
            let render: Function = ctx.globals().get("spikeRender").unwrap();
            if kind == "math" {
                // A block's definitions stay in that block: \x draws the same before and after a
                // block that defines it (MathJax numbers its glyph ids per document, so those are
                // set aside).
                arm(TASK_BUDGET);
                let same: bool = ctx
                    .eval(
                        r"(() => {
                            const strip = (s) => s.replace(/MJX-\d+-/g, 'MJX-');
                            const before = spikeRender('\\x');
                            spikeRender('\\def\\x{1}\\x');
                            return strip(before) === strip(spikeRender('\\x'));
                        })()",
                    )
                    .unwrap();
                assert!(same, "a definition leaked from one block into the next");
            }
            let mut first_ms = None;
            let mut rows = vec![];
            let mut slowest = 0f64;
            let (mut over_render_budget, mut interrupted) = (0, 0);
            for (id, src) in inputs(corpus, kind) {
                let mut times = vec![];
                let mut outcome = None;
                for _ in 0..6 {
                    arm(TASK_BUDGET);
                    let t = Instant::now();
                    let result: rquickjs::Result<String> = render.call((src.as_str(),));
                    let ms = t.elapsed().as_secs_f64() * 1000.;
                    times.push(ms);
                    slowest = slowest.max(ms);
                    over_render_budget += usize::from(ms > RENDER_BUDGET_MS);
                    let result = result.map_err(|_| {
                        let caught = ctx.catch();
                        caught
                            .as_exception()
                            .and_then(|e| e.message())
                            .unwrap_or_else(|| format!("{caught:?}"))
                    });
                    if let Err(message) = &result {
                        interrupted += usize::from(message.contains("interrupted"));
                    }
                    outcome.get_or_insert(result);
                }
                if first_ms.is_none() {
                    first_ms = Some(times[0]);
                }
                let max_ms = times.iter().cloned().fold(0., f64::max);
                match outcome.unwrap() {
                    Ok(svg) => {
                        std::fs::write(dir.join(format!("{id}.svg")), &svg).unwrap();
                        let error_picture = svg.contains("data-mml-node=\"merror\"");
                        let drawn = drawable(&svg);
                        rows.push(serde_json::json!({
                            "id": id, "ok": !error_picture && drawn.is_ok(), "error_picture": error_picture,
                            "drawable": match &drawn {
                                Ok((w, h)) => format!("{w} x {h}"),
                                Err(e) => format!("no: {e}"),
                            },
                            "median_ms": median(times), "max_ms": max_ms, "svg_bytes": svg.len(),
                        }));
                    }
                    Err(message) => rows.push(serde_json::json!({
                        "id": id, "ok": false, "max_ms": max_ms,
                        "error": message.chars().take(160).collect::<String>(),
                    })),
                }
            }
            let calls = serde_json::json!({
                "slowest_call_ms": slowest,
                "calls_over_render_budget": over_render_budget,
                "calls_interrupted_at_task_budget": interrupted,
            });
            (load_ms, first_ms, rows, calls)
        });
        runtime.run_gc();
        let empty = runtime.memory_usage();
        let ten = inputs(corpus, kind)
            .into_iter()
            .filter(|(id, _)| !id.starts_with("hostile"))
            .take(10)
            .collect::<Vec<_>>();
        context.with(|ctx| {
            ctx.eval::<(), _>("globalThis.kept = []").unwrap();
            let keep: Function = ctx
                .eval("(src) => { kept.push(spikeRender(src)); }")
                .unwrap();
            arm(LOAD_BUDGET);
            for (_, src) in &ten {
                let _: rquickjs::Result<()> = keep.call((src.as_str(),));
            }
        });
        runtime.run_gc();
        let kept = runtime.memory_usage();
        report.push(serde_json::json!({
            "bundle": name,
            "bundle_bytes": source.len(),
            "load_ms": entry.0,
            "first_call_ms": entry.1,
            "heap_after_load_bytes": empty.malloc_size,
            "heap_with_ten_kept_bytes": kept.malloc_size,
            "calls": entry.3,
            "rows": entry.2,
        }));
    }
    let text = serde_json::to_string_pretty(&report).unwrap();
    std::fs::write(out.join("qjs-results.json"), &text).unwrap();
    println!("{text}");
}
