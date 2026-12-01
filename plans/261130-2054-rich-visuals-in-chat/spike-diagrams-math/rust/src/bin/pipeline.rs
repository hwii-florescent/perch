//! Spike: the "one place" a closed mermaid fence or a TeX block becomes a picture, as perch-core
//! would run it, and what that costs.
//!
//! 1. merman lays the diagram out, measuring text with one pinned font (rustybuzz) and naming that
//!    font in the SVG, so the boxes fit the glyphs that will be drawn.
//! 2. latex-rust typesets TeX straight to glyph paths.
//! 3. usvg parses the result with a font database holding only that font and an image resolver that
//!    refuses everything, then writes it back with text turned into paths. What comes out is only
//!    groups, paths, clip paths and gradients: no script, link, foreign object, image or font is left,
//!    whatever the source said.
//! 4. The flattened SVG is drawn by resvg with an EMPTY font database, as a client with no fonts
//!    would, to show the picture needs nothing from the client.
//!
//! It exits non-zero if any picture it made carries script, a link, a foreign object, an image, a
//! style sheet or a reference outside itself, or if a diagram or formula of the plain corpus fails
//! to convert. The hostile inputs may fail to convert (the source is shown instead); they may not
//! come out unsafe.
//!
//! Usage: cargo run --release --bin pipeline -- <corpus dir> <out dir> [font family]

use std::collections::HashMap;
use std::path::Path;
use std::sync::{Arc, Mutex};
use std::time::Instant;

use merman::svg::{
    DeterministicTextMeasurer, MeasurementProfileId, TextMeasurementPolicy, TextMeasurementProfile,
    TextMeasurementProfileIdentity, TextStyle,
};
use merman::{
    MermaidEngine, OperationControl, RenderOutput, RenderRequest, Renderer,
    SourcePresentationConfig, SvgEnvironment, SvgRequest,
};

#[path = "../count.rs"]
mod count;
#[path = "../refuse_images.rs"]
mod refuse_images;

struct Font {
    family: String,
    data: Arc<[u8]>,
    index: u32,
}

fn pick_font(wanted: &[&str]) -> Font {
    let mut db = usvg::fontdb::Database::new();
    db.load_system_fonts();
    for name in wanted {
        let face = db.faces().find(|f| {
            f.families.iter().any(|(n, _)| n == name)
                && f.weight == usvg::fontdb::Weight::NORMAL
                && f.style == usvg::fontdb::Style::Normal
        });
        if let Some(face) = face {
            let (data, index) = db
                .with_face_data(face.id, |d, i| (Arc::<[u8]>::from(d), i))
                .unwrap();
            return Font {
                family: name.to_string(),
                data,
                index,
            };
        }
    }
    panic!("none of {wanted:?} is installed");
}

struct Widths {
    font: Arc<[u8]>,
    index: u32,
    cache: Mutex<HashMap<String, f64>>,
}

impl Widths {
    fn measure(&self, text: &str, style: &TextStyle) -> f64 {
        let em = *self
            .cache
            .lock()
            .unwrap()
            .entry(text.to_string())
            .or_insert_with(|| {
                let face = rustybuzz::Face::from_slice(&self.font, self.index).unwrap();
                let mut buffer = rustybuzz::UnicodeBuffer::new();
                buffer.push_str(text);
                let shaped = rustybuzz::shape(&face, &[], buffer);
                let advance: i64 = shaped
                    .glyph_positions()
                    .iter()
                    .map(|g| i64::from(g.x_advance))
                    .sum();
                advance as f64 / f64::from(face.units_per_em())
            });
        em * style.font_size.max(1.0)
    }
}

struct Pipeline {
    renderer: Renderer,
    request: SvgRequest,
    math_font: latex_rust::MathFont,
    flatten: usvg::Options<'static>,
}

impl Pipeline {
    fn new(font: &Font) -> Self {
        let widths = Arc::new(Widths {
            font: font.data.clone(),
            index: font.index,
            cache: Mutex::default(),
        });
        let measurer = DeterministicTextMeasurer::default()
            .with_width_callback(move |t, s| widths.measure(t, s));
        let identity = TextMeasurementProfileIdentity::new(
            MeasurementProfileId::new("perch.spike.pinned").unwrap(),
            format!("1:{}", font.family),
        )
        .unwrap();
        let policy =
            TextMeasurementPolicy::uniform(TextMeasurementProfile::new(identity, measurer));
        let config = SourcePresentationConfig::from_value(serde_json::json!({
            "theme": "base",
            "fontFamily": format!("\"{}\"", font.family),
        }));
        let renderer = Renderer::new()
            .with_presentation_engine(MermaidEngine::new().with_site_config(config))
            .with_parse_options(merman::ParseOptions::strict());
        let request = SvgRequest {
            environment: SvgEnvironment::deterministic().with_text_measurement_policy(policy),
            pipeline: Some(merman::svg::SvgPipeline::resvg_safe()),
            ..Default::default()
        };
        let mut flatten = usvg::Options::default();
        flatten.fontdb_mut().load_font_data(font.data.to_vec());
        flatten.font_family = font.family.clone();
        // Never read a file or decode an embedded picture named by the source.
        refuse_images::refuse_images(&mut flatten);
        Pipeline {
            renderer,
            request,
            math_font: latex_rust::MathFont::stix_two_math().unwrap(),
            flatten,
        }
    }

    fn mermaid(&self, src: &str) -> Result<String, String> {
        let request = RenderRequest::svg(src, OperationControl::new(), self.request.clone());
        match self.renderer.render(request) {
            Ok(RenderOutput::Svg(Some(svg))) => self.flatten(svg.svg()),
            Ok(_) => Err("no diagram detected".into()),
            Err(e) => Err(e.to_string()),
        }
    }

    fn tex(&self, tex: &str) -> Result<String, String> {
        let svg = latex_rust::latex_to_svg(tex, &self.math_font, &latex_rust::SvgOptions::new())
            .map_err(|e| e.to_string())?;
        self.flatten(&svg)
    }

    fn flatten(&self, svg: &str) -> Result<String, String> {
        let tree = usvg::Tree::from_str(svg, &self.flatten).map_err(|e| e.to_string())?;
        let size = tree.size();
        if size.width() > MAX_SIDE || size.height() > MAX_SIDE {
            return Err(format!(
                "too large to draw: {} x {}",
                size.width(),
                size.height()
            ));
        }
        // Three decimals is a thousandth of a pixel at 1x; the default eight only adds bytes.
        let write = usvg::WriteOptions {
            coordinates_precision: 3,
            transforms_precision: 3,
            ..Default::default()
        };
        Ok(tree.to_string(&write))
    }
}

/// The longest side the native client decodes (`crates/perch-native/src/files/media.rs` `MAX_SIDE`).
const MAX_SIDE: f32 = 16_384.;

/// Pixels darker than light grey: zero for an empty picture.
const MIN_INK: usize = 500;

/// Draws the SVG with no fonts at all and with image references refused, as a client with nothing to
/// offer would. Returns the pixels and the scale they were drawn at.
fn draw_without_fonts(svg: &str) -> Result<(resvg::tiny_skia::Pixmap, f32), String> {
    let mut options = usvg::Options::default(); // no fonts at all
    refuse_images::refuse_images(&mut options);
    let tree = usvg::Tree::from_str(svg, &options).map_err(|e| e.to_string())?;
    let size = tree.size().to_int_size();
    let scale = if size.width() < 200 { 4.0 } else { 1.0 };
    let (w, h) = (
        (size.width() as f32 * scale) as u32,
        (size.height() as f32 * scale) as u32,
    );
    let mut pixmap =
        resvg::tiny_skia::Pixmap::new(w.clamp(1, 4096), h.clamp(1, 4096)).ok_or("empty")?;
    pixmap.fill(resvg::tiny_skia::Color::WHITE);
    resvg::render(
        &tree,
        resvg::tiny_skia::Transform::from_scale(scale, scale),
        &mut pixmap.as_mut(),
    );
    Ok((pixmap, scale))
}

fn is_ink(p: &resvg::tiny_skia::PremultipliedColorU8) -> bool {
    p.red() < 200 || p.green() < 200 || p.blue() < 200
}

fn ink(pixmap: &resvg::tiny_skia::Pixmap) -> usize {
    pixmap.pixels().iter().filter(|p| is_ink(p)).count()
}

/// What a picture made from agent text must never carry. Returns the first offence found.
fn offence(svg: &str) -> Option<String> {
    let lower = svg.to_ascii_lowercase();
    for needle in [
        "<script",
        "<a ",
        "<a>",
        "<foreignobject",
        "<image",
        "<iframe",
        "<img",
        "javascript:",
        "@import",
        "<style",
    ] {
        if lower.contains(needle) {
            return Some(needle.to_string());
        }
    }
    // A reference may only point inside the picture (href="#id", url(#id)).
    for (i, _) in lower.match_indices("href=") {
        if !lower[i + 5..]
            .trim_start_matches(['"', '\''])
            .starts_with('#')
        {
            return Some(lower[i..].chars().take(60).collect());
        }
    }
    for (i, _) in lower.match_indices("url(") {
        if !lower[i + 4..]
            .trim_start_matches(['"', '\'', ' '])
            .starts_with('#')
        {
            return Some(lower[i..].chars().take(60).collect());
        }
    }
    let bytes = lower.as_bytes();
    lower.match_indices(" on").find_map(|(i, _)| {
        let name = bytes[i + 3..]
            .iter()
            .take_while(|b| b.is_ascii_alphabetic())
            .count();
        (name > 0 && bytes.get(i + 3 + name) == Some(&b'='))
            .then(|| lower[i..].chars().take(40).collect())
    })
}

fn median(mut v: Vec<f64>) -> f64 {
    v.sort_by(|a, b| a.partial_cmp(b).unwrap());
    v[v.len() / 2]
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let corpus = Path::new(&args[1]);
    let out = Path::new(&args[2]).join("pipeline");
    std::fs::create_dir_all(&out).unwrap();
    let wanted: Vec<&str> = match args.get(3) {
        Some(f) => vec![f.as_str()],
        None => vec![
            "Inter",
            "Helvetica Neue",
            "Helvetica",
            "Arial",
            "DejaVu Sans",
            "Liberation Sans",
        ],
    };
    let started = Instant::now();
    let font = pick_font(&wanted);
    let pipeline = Pipeline::new(&font);
    let setup_ms = started.elapsed().as_secs_f64() * 1000.;

    let mut inputs: Vec<(String, bool, String)> = vec![];
    let mut files: Vec<_> = std::fs::read_dir(corpus)
        .unwrap()
        .filter_map(|e| e.ok())
        .map(|e| e.path())
        .filter(|p| p.extension().is_some_and(|x| x == "mmd"))
        .collect();
    files.sort();
    for p in files {
        inputs.push((
            p.file_stem().unwrap().to_string_lossy().into_owned(),
            true,
            std::fs::read_to_string(&p).unwrap(),
        ));
    }
    for (name, prefix) in [
        ("math.json", "math-"),
        ("math-hostile.json", "hostile-math-"),
    ] {
        let list: Vec<String> =
            serde_json::from_str(&std::fs::read_to_string(corpus.join(name)).unwrap()).unwrap();
        for (i, t) in list.into_iter().enumerate() {
            inputs.push((format!("{prefix}{:02}", i + 1), false, t));
        }
    }

    let run = |mermaid: bool, src: &str| {
        if mermaid {
            pipeline.mermaid(src)
        } else {
            pipeline.tex(src)
        }
    };
    let started = Instant::now();
    let _ = run(true, &inputs[0].2);
    let first_ms = started.elapsed().as_secs_f64() * 1000.;
    let mut rows = vec![];
    let mut failures = vec![];
    for (id, mermaid, src) in &inputs {
        let result = run(*mermaid, src);
        let mut row = serde_json::json!({ "id": id });
        match result {
            Ok(svg) => {
                // Unsafe output is neither written nor drawn.
                if let Some(found) = offence(&svg) {
                    failures.push(format!("{id}: unsafe output: {found}"));
                    row["unsafe"] = found.into();
                    rows.push(row);
                    continue;
                }
                let times: Vec<f64> = (0..10)
                    .map(|_| {
                        let t = Instant::now();
                        let _ = run(*mermaid, src);
                        t.elapsed().as_secs_f64() * 1000.
                    })
                    .collect();
                std::fs::write(out.join(format!("{id}.svg")), &svg).unwrap();
                row["ok"] = true.into();
                row["median_ms"] = median(times).into();
                row["svg_bytes"] = svg.len().into();
                match draw_without_fonts(&svg) {
                    Ok((pixmap, _)) => {
                        pixmap.save_png(out.join(format!("{id}.png"))).unwrap();
                        let ink = ink(&pixmap);
                        row["ink_pixels"] = ink.into();
                        if ink < MIN_INK && !id.starts_with("hostile") {
                            failures.push(format!("{id}: drew almost nothing ({ink} pixels)"));
                        }
                    }
                    Err(e) => {
                        if !id.starts_with("hostile") {
                            failures.push(format!("{id}: did not draw: {e}"));
                        }
                        row["draw_error"] = e.into();
                    }
                }
            }
            Err(e) => {
                if !id.starts_with("hostile") {
                    failures.push(format!("{id}: did not convert: {e}"));
                }
                row["ok"] = false.into();
                row["error"] = e.chars().take(160).collect::<String>().into();
            }
        }
        rows.push(row);
    }
    let ten: Vec<&(String, bool, String)> = inputs
        .iter()
        .filter(|(id, m, _)| *m && !id.starts_with("hostile"))
        .collect();
    // Ten diagrams from a new pipeline (its fonts, renderer and label cache included), then the
    // same ten again on the warmed one: what a session pays first, and what each later chat pays.
    let (fresh_peak, fresh_retained, fresh) = count::measure(|| {
        let p = Pipeline::new(&font);
        let svgs: Vec<_> = ten.iter().map(|(_, _, s)| p.mermaid(s)).collect();
        drop(p);
        svgs
    });
    drop(fresh);
    let (peak, retained, kept) =
        count::measure(|| ten.iter().map(|(_, m, s)| run(*m, s)).collect::<Vec<_>>());
    let ten_bytes: usize = kept
        .iter()
        .filter_map(|r| r.as_ref().ok())
        .map(String::len)
        .sum();
    let report = serde_json::json!({
        "font": font.family, "setup_ms": setup_ms, "first_call_ms": first_ms,
        "ten_diagrams_fresh_pipeline_peak_bytes": fresh_peak,
        "ten_diagrams_fresh_pipeline_retained_bytes": fresh_retained,
        "ten_diagrams_peak_bytes": peak, "ten_diagrams_retained_bytes": retained, "ten_diagrams_svg_bytes": ten_bytes,
        "rows": rows,
    });
    std::fs::write(
        out.join("pipeline-results.json"),
        serde_json::to_string_pretty(&report).unwrap(),
    )
    .unwrap();
    println!("{}", serde_json::to_string_pretty(&report).unwrap());
    if !failures.is_empty() {
        eprintln!("{}", failures.join("\n"));
        std::process::exit(1);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const HOSTILE: &str = include_str!("../../../corpus/hostile-quoted.mmd");
    const FLOWCHART: &str = include_str!("../../../corpus/01-flowchart.mmd");

    fn test_pipeline() -> Pipeline {
        Pipeline::new(&pick_font(&[
            "Helvetica Neue",
            "Helvetica",
            "Arial",
            "DejaVu Sans",
            "Liberation Sans",
        ]))
    }

    /// merman's SVG before the rewrite.
    fn raw(pipeline: &Pipeline, source: &str) -> String {
        let request = RenderRequest::svg(source, OperationControl::new(), pipeline.request.clone());
        match pipeline.renderer.render(request) {
            Ok(RenderOutput::Svg(Some(svg))) => svg.svg().to_string(),
            other => panic!("merman did not draw it: {:?}", other.err()),
        }
    }

    /// Where each label is drawn, in the picture's own coordinates.
    fn label_boxes(svg: &str, options: &usvg::Options) -> Vec<usvg::Rect> {
        fn walk(group: &usvg::Group, out: &mut Vec<usvg::Rect>) {
            for node in group.children() {
                match node {
                    usvg::Node::Group(g) => walk(g, out),
                    usvg::Node::Text(t) if t.abs_bounding_box().width() > 1. => {
                        out.push(t.abs_bounding_box())
                    }
                    _ => {}
                }
            }
        }
        let mut out = vec![];
        walk(usvg::Tree::from_str(svg, options).unwrap().root(), &mut out);
        out
    }

    fn ink_in(pixmap: &resvg::tiny_skia::Pixmap, scale: f32, rect: &usvg::Rect) -> usize {
        let (x0, y0) = ((rect.x() * scale) as u32, (rect.y() * scale) as u32);
        let (x1, y1) = (
            (rect.right() * scale) as u32,
            (rect.bottom() * scale) as u32,
        );
        (y0..y1.min(pixmap.height()))
            .flat_map(|y| (x0..x1.min(pixmap.width())).map(move |x| (x, y)))
            .filter(|&(x, y)| is_ink(&pixmap.pixel(x, y).unwrap()))
            .count()
    }

    #[test]
    fn offence_finds_what_a_picture_must_not_carry() {
        for bad in [
            r#"<svg><a href="https://x"><path/></a></svg>"#,
            r#"<svg><g onclick="alert(1)"/></svg>"#,
            r#"<svg><image href="/etc/hosts"/></svg>"#,
            r#"<svg><path fill="url(https://x/y.svg#p)"/></svg>"#,
            r#"<svg><script>alert(1)</script></svg>"#,
        ] {
            assert!(offence(bad).is_some(), "{bad}");
        }
        assert_eq!(
            offence(r##"<svg><path fill="url(#g)"/><use href="#a"/></svg>"##),
            None
        );
    }

    #[test]
    fn flattening_is_what_makes_a_hostile_diagram_safe() {
        let pipeline = test_pipeline();
        assert!(
            offence(&raw(&pipeline, HOSTILE)).is_some(),
            "merman alone keeps the click link"
        );
        let flat = pipeline.mermaid(HOSTILE).unwrap();
        assert_eq!(offence(&flat), None);
        // Safe because it still draws the diagram, not because it draws nothing.
        assert!(ink(&draw_without_fonts(&flat).unwrap().0) >= MIN_INK);
    }

    #[test]
    fn every_label_survives_as_ink_inside_its_box() {
        let pipeline = test_pipeline();
        let raw = raw(&pipeline, FLOWCHART);
        let boxes = label_boxes(&raw, &pipeline.flatten);
        // Eleven nodes and six edge labels; a label that wraps gives a box per line (23 in all).
        assert!(boxes.len() >= 17, "found {} labels", boxes.len());
        let flat = pipeline.flatten(&raw).unwrap();
        assert!(!flat.contains("<text"), "labels must be paths, not text");
        let (pixmap, scale) = draw_without_fonts(&flat).unwrap();
        for b in &boxes {
            assert!(
                ink_in(&pixmap, scale, b) >= 10,
                "the label at {b:?} drew nothing"
            );
        }
        // The check notices lost labels: rewritten with no font, the labels are dropped.
        let mut no_fonts = usvg::Options::default();
        refuse_images::refuse_images(&mut no_fonts);
        let lost = usvg::Tree::from_str(&raw, &no_fonts)
            .unwrap()
            .to_string(&usvg::WriteOptions::default());
        let (pixmap, scale) = draw_without_fonts(&lost).unwrap();
        assert!(boxes.iter().all(|b| ink_in(&pixmap, scale, b) < 10));
    }

    #[test]
    fn a_formula_draws_without_fonts_and_an_empty_picture_is_caught() {
        let pipeline = test_pipeline();
        let formula = pipeline
            .tex(r"x = \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}")
            .unwrap();
        assert!(!formula.contains("<text"));
        assert!(ink(&draw_without_fonts(&formula).unwrap().0) >= MIN_INK);
        let empty = r#"<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"/>"#;
        assert_eq!(ink(&draw_without_fonts(empty).unwrap().0), 0);
    }

    #[test]
    fn a_picture_too_large_to_draw_is_refused() {
        let pipeline = test_pipeline();
        assert!(pipeline.tex(r"\rule{100000em}{1em}").is_err());
    }
}
