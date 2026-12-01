//! Spike: pele (T3's Mermaid renderer) and MathJax 3 in the native client's QuickJS interpreter.
//!
//! For each bundle: the time to load it (the mod engine allows 5 s), the first call, the median of
//! warm calls per corpus file (an event or task gets 500 ms, a render 50 ms), and the QuickJS heap
//! after a full collection, empty and with ten diagrams' SVG kept.

use rquickjs::{Context, Function, Runtime};
use std::path::Path;
use std::time::Instant;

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
        let context = Context::full(&runtime).unwrap();
        let entry = context.with(|ctx| {
            ctx.eval::<(), _>(PRELUDE).unwrap();
            let started = Instant::now();
            if let Err(e) = ctx.eval::<(), _>(source.as_str()) {
                let caught = ctx.catch();
                panic!("{name} did not load: {e} {caught:?}");
            }
            let load_ms = started.elapsed().as_secs_f64() * 1000.;
            let render: Function = ctx.globals().get("spikeRender").unwrap();
            let mut first_ms = None;
            let mut rows = vec![];
            for (id, src) in inputs(corpus, kind) {
                let t0 = Instant::now();
                let result: rquickjs::Result<String> = render.call((src.as_str(),));
                if first_ms.is_none() {
                    first_ms = Some(t0.elapsed().as_secs_f64() * 1000.);
                }
                match result {
                    Ok(svg) => {
                        let times: Vec<f64> = (0..5).map(|_| {
                            let t = Instant::now();
                            let _: rquickjs::Result<String> = render.call((src.as_str(),));
                            t.elapsed().as_secs_f64() * 1000.
                        }).collect();
                        std::fs::write(dir.join(format!("{id}.svg")), &svg).unwrap();
                        rows.push(serde_json::json!({ "id": id, "ok": true, "median_ms": median(times), "svg_bytes": svg.len() }));
                    }
                    Err(_) => {
                        let caught = ctx.catch();
                        let message = caught.as_exception().and_then(|e| e.message()).unwrap_or_else(|| format!("{caught:?}"));
                        rows.push(serde_json::json!({ "id": id, "ok": false, "error": message.chars().take(160).collect::<String>() }));
                    }
                }
            }
            (load_ms, first_ms, rows)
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
            "rows": entry.2,
        }));
    }
    let text = serde_json::to_string_pretty(&report).unwrap();
    std::fs::write(out.join("qjs-results.json"), &text).unwrap();
    println!("{text}");
}
