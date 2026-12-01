//! Spike: how fast, how heavy and how safe are the DOM-free Mermaid and TeX renderers in Rust?
//!
//! For each renderer and each corpus file it records the first call, the median of warm calls,
//! the bytes allocated at peak and kept for ten diagrams (a counting allocator), the SVG size,
//! whether usvg 0.46 (the native client's SVG engine) parses it with the system fonts, and what a
//! scan for script, links, foreign objects and external references finds. It writes each SVG and
//! a PNG drawn by resvg to <out>/<renderer>/ so a person can look at them. Image references are
//! refused when drawing. The SVGs it writes are raw renderer output from hostile input: open them
//! only as pictures (an `<img>`), never as documents in a browser.
//!
//! Usage: cargo run --release --bin bench -- <corpus dir> <out dir>

use std::path::Path;
use std::sync::Arc;
use std::time::Instant;

#[path = "../count.rs"]
mod count;
#[path = "../refuse_images.rs"]
mod refuse_images;

type Render = Box<dyn Fn(&str) -> Result<String, String>>;

fn mermaid_renderers() -> Vec<(&'static str, Render)> {
    vec![
        (
            "merman",
            Box::new(|src: &str| {
                use merman::{OperationControl, RenderOutput, RenderRequest, Renderer, SvgRequest};
                let request = SvgRequest {
                    pipeline: Some(merman::svg::SvgPipeline::resvg_safe()),
                    ..Default::default()
                };
                match Renderer::new().render(RenderRequest::svg(
                    src,
                    OperationControl::new(),
                    request,
                )) {
                    Ok(RenderOutput::Svg(Some(svg))) => Ok(svg.svg().to_string()),
                    Ok(_) => Err("no diagram detected".into()),
                    Err(e) => Err(e.to_string()),
                }
            }),
        ),
        (
            "mermaid-rs-renderer",
            Box::new(|src: &str| mermaid_rs_renderer::render(src).map_err(|e| e.to_string())),
        ),
        (
            "mermaid-svg",
            Box::new(|src: &str| mermaid_svg::render(src).map_err(|e| e.to_string())),
        ),
        (
            "ferrigura",
            Box::new(|src: &str| {
                ferrigura::render(src, &ferrigura::Value::default()).map_err(|e| e.to_string())
            }),
        ),
    ]
}

fn math_renderers() -> Vec<(&'static str, Render)> {
    let font = Arc::new(latex_rust::MathFont::stix_two_math().expect("STIX Two Math"));
    vec![
        (
            "latex-rust",
            Box::new(move |tex: &str| {
                latex_rust::latex_to_svg(tex, &font, &latex_rust::SvgOptions::new())
                    .map_err(|e| e.to_string())
            }),
        ),
        (
            "mathra",
            Box::new(|tex: &str| mathra::tex_to_svg(tex).map_err(|e| e.to_string())),
        ),
    ]
}

/// What an SVG drawn as a picture must never carry. Anything found is reported, not fixed.
fn scan(svg: &str) -> Vec<&'static str> {
    let lower = svg.to_ascii_lowercase();
    let mut found = vec![];
    for (needle, label) in [
        ("<script", "script"),
        ("javascript:", "javascript-url"),
        ("<foreignobject", "foreignObject"),
        ("<a ", "link"),
        ("href=", "href"),
        ("<image", "image"),
        ("<iframe", "iframe"),
        ("<img", "img"),
        ("http://", "http-url"),
        ("https://", "https-url"),
        ("@import", "css-import"),
        ("url(", "css-url"),
    ] {
        if lower.contains(needle) {
            found.push(label);
        }
    }
    let bytes = lower.as_bytes();
    // An event handler attribute: " on<letters>=".
    let has_handler = lower.match_indices(" on").any(|(i, _)| {
        let rest = &bytes[i + 3..];
        let name = rest.iter().take_while(|b| b.is_ascii_alphabetic()).count();
        name > 0 && rest.get(name) == Some(&b'=')
    });
    if has_handler {
        found.push("event-handler");
    }
    found
}

fn median(mut v: Vec<f64>) -> f64 {
    v.sort_by(|a, b| a.partial_cmp(b).unwrap());
    v[v.len() / 2]
}

struct Painter {
    options: usvg::Options<'static>,
}

impl Painter {
    fn new() -> Self {
        let mut options = usvg::Options::default();
        options.fontdb_mut().load_system_fonts();
        refuse_images::refuse_images(&mut options);
        Painter { options }
    }

    /// Parses with usvg (as the native client does) and draws a PNG; returns the parse time.
    fn paint(&self, svg: &str, png: &Path) -> Result<f64, String> {
        let started = Instant::now();
        let tree = usvg::Tree::from_str(svg, &self.options).map_err(|e| e.to_string())?;
        let parse_ms = started.elapsed().as_secs_f64() * 1000.;
        let size = tree.size().to_int_size();
        let (w, h) = (size.width().clamp(1, 4096), size.height().clamp(1, 4096));
        let mut pixmap = resvg::tiny_skia::Pixmap::new(w, h).ok_or("empty size")?;
        pixmap.fill(resvg::tiny_skia::Color::WHITE);
        let scale = (w as f32 / size.width() as f32).min(h as f32 / size.height() as f32);
        resvg::render(
            &tree,
            resvg::tiny_skia::Transform::from_scale(scale, scale),
            &mut pixmap.as_mut(),
        );
        pixmap.save_png(png).map_err(|e| e.to_string())?;
        Ok(parse_ms)
    }
}

fn run(
    kind: &str,
    renderers: Vec<(&'static str, Render)>,
    corpus: &[(String, String)],
    hostile: &[(String, String)],
    out: &Path,
    painter: &Painter,
) -> serde_json::Value {
    let mut results = vec![];
    for (name, render) in renderers {
        let dir = out.join(name);
        std::fs::create_dir_all(&dir).unwrap();
        // The first call pays for fonts, tables and caches.
        let started = Instant::now();
        let first = render(&corpus[0].1);
        let first_ms = started.elapsed().as_secs_f64() * 1000.;
        let mut rows = vec![];
        for (id, src) in corpus.iter().chain(hostile.iter()) {
            let result = render(src);
            let mut row = serde_json::json!({ "id": id });
            match &result {
                Ok(svg) => {
                    let mut times = vec![];
                    for _ in 0..15 {
                        let t = Instant::now();
                        let _ = render(src);
                        times.push(t.elapsed().as_secs_f64() * 1000.);
                    }
                    std::fs::write(dir.join(format!("{id}.svg")), svg).unwrap();
                    let paint = painter.paint(svg, &dir.join(format!("{id}.png")));
                    row["ok"] = true.into();
                    row["median_ms"] = median(times).into();
                    row["svg_bytes"] = svg.len().into();
                    row["scan"] = scan(svg).into();
                    match paint {
                        Ok(ms) => row["usvg_parse_ms"] = ms.into(),
                        Err(e) => row["usvg_error"] = e.into(),
                    }
                }
                Err(e) => {
                    row["ok"] = false.into();
                    row["error"] = e.chars().take(200).collect::<String>().into();
                }
            }
            rows.push(row);
        }
        // Ten diagrams kept, as a chat with ten would keep them.
        let (peak, retained, kept) = count::measure(|| {
            corpus
                .iter()
                .map(|(_, src)| render(src))
                .collect::<Vec<_>>()
        });
        let svg_total: usize = kept
            .iter()
            .filter_map(|r| r.as_ref().ok())
            .map(String::len)
            .sum();
        drop(kept);
        results.push(serde_json::json!({
            "kind": kind,
            "renderer": name,
            "first_call_ms": first_ms,
            "first_ok": first.is_ok(),
            "ten_peak_bytes": peak,
            "ten_retained_bytes": retained,
            "ten_svg_bytes": svg_total,
            "rows": rows,
        }));
    }
    serde_json::Value::Array(results)
}

fn read_mermaid(dir: &Path, hostile: bool) -> Vec<(String, String)> {
    let mut files: Vec<_> = std::fs::read_dir(dir)
        .unwrap()
        .filter_map(|e| e.ok())
        .map(|e| e.path())
        .filter(|p| p.extension().is_some_and(|x| x == "mmd"))
        .filter(|p| {
            p.file_name()
                .unwrap()
                .to_string_lossy()
                .starts_with("hostile")
                == hostile
        })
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
}

fn read_math(path: &Path, prefix: &str) -> Vec<(String, String)> {
    let list: Vec<String> = serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap();
    list.into_iter()
        .enumerate()
        .map(|(i, t)| (format!("{prefix}{:02}", i + 1), t))
        .collect()
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let corpus = Path::new(&args[1]);
    let out = Path::new(&args[2]);
    let painter = Painter::new();
    let mermaid = run(
        "mermaid",
        mermaid_renderers(),
        &read_mermaid(corpus, false),
        &read_mermaid(corpus, true),
        out,
        &painter,
    );
    let math = run(
        "math",
        math_renderers(),
        &read_math(&corpus.join("math.json"), "math-"),
        &read_math(&corpus.join("math-hostile.json"), "hostile-math-"),
        out,
        &painter,
    );
    let all = serde_json::json!({ "mermaid": mermaid, "math": math });
    std::fs::write(
        out.join("rust-results.json"),
        serde_json::to_string_pretty(&all).unwrap(),
    )
    .unwrap();
    println!("{}", serde_json::to_string_pretty(&all).unwrap());
}
