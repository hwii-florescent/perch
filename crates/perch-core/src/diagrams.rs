//! Diagrams and display math drawn as pictures (`GET {base}diagram`, `server/diagrams.rs`): a Mermaid source or a TeX
//! formula from an agent's message becomes an SVG that holds nothing but shapes, so every client draws it as a picture
//! (usvg on native, an `<img>` on the web) and no script, link, font or file is involved.
//!
//! - **Mermaid:** merman lays the diagram out, measuring every label with the one bundled font ([`FONT`], Inter,
//!   shaped by rustybuzz) and naming it, so the boxes fit the glyphs that will be drawn. Only the common diagram types
//!   are built in (Cargo features); any other comes back refused and the client shows its source.
//! - **Math:** latex-rust typesets a display formula straight to glyph outlines (STIX Two Math, built in). Unknown
//!   commands (`\href`, `\url`, `\includegraphics`, `\def`) are refused.
//! - **The rewrite, which is the sanitizer:** usvg parses either result with only that font and every image reference
//!   refused, and writes it back with text turned into paths. Its tree has no links, script, handlers, foreign objects,
//!   images or style sheets, so whatever the source said, the output is groups, paths, clip paths and gradients.
//!   [`offence`] checks the output again before it leaves; a picture that fails it is refused, never served.
//!
//! Limits: a source of at most [`MAX_SOURCE_BYTES`]; merman's own deadline ([`DEADLINE`]); a side over [`MAX_SIDE`] or an
//! output over [`crate::visuals::MAX_SVG_BYTES`] is refused. One conversion runs at a time, and its answer, a refusal
//! included, is kept in a small cache by a hash of language, theme and source ([`CACHE_ENTRIES`], [`CACHE_BYTES`]), so a
//! block that could not be drawn, even one that ran out of time, is not converted again while it is cached.

use std::collections::{HashMap, VecDeque};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};

use merman::svg::{
    DeterministicTextMeasurer, MeasurementProfileId, TextMeasurementPolicy, TextMeasurementProfile,
    TextMeasurementProfileIdentity, TextStyle,
};
use merman::{
    MermaidEngine, OperationControl, RenderOutput, RenderRequest, Renderer,
    SourcePresentationConfig, SvgEnvironment, SvgRequest,
};

/// The label font: Inter Regular, SIL Open Font License 1.1 (`assets/fonts/Inter-OFL.txt`).
pub const FONT: &[u8] = include_bytes!("../assets/fonts/Inter-Regular.ttf");
const FONT_FAMILY: &str = "Inter";
/// The longest source converted, in bytes.
pub const MAX_SOURCE_BYTES: usize = 16 * 1024;
/// How long merman may lay one diagram out.
pub const DEADLINE: Duration = Duration::from_secs(2);
/// What a diagram that ran out of [`DEADLINE`] is refused with. Unlike other refusals it is cached only for
/// [`TIMED_OUT_FOR`], since a busy machine may have caused it.
pub const TIMED_OUT: &str = "this diagram took too long to lay out";
/// How long a [`TIMED_OUT`] refusal is cached. ponytail: ten minutes is a guess at how long a busy machine stays busy;
/// a status the clients ask again on (503) would replace it.
pub const TIMED_OUT_FOR: Duration = Duration::from_secs(600);
/// The longest side a picture may have: what the native client decodes (`files/media.rs` `MAX_SIDE`).
pub const MAX_SIDE: f32 = 16_384.;
/// Answers kept (pictures and refusals), and their bytes.
pub const CACHE_ENTRIES: usize = 64;
pub const CACHE_BYTES: usize = 8 * 1024 * 1024;

/// What a block is written in.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum Lang {
    Mermaid,
    Math,
}

impl Lang {
    pub fn parse(value: &str) -> Option<Self> {
        match value {
            "mermaid" => Some(Self::Mermaid),
            "math" => Some(Self::Math),
            _ => None,
        }
    }
}

/// The side of the client's theme the picture is drawn for.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum Theme {
    Light,
    Dark,
}

impl Theme {
    pub fn parse(value: &str) -> Option<Self> {
        match value {
            "light" => Some(Self::Light),
            "dark" => Some(Self::Dark),
            _ => None,
        }
    }
}

/// What [`render`] answered for this source before, a picture or a refusal, if it is still cached: no conversion, no
/// wait.
pub fn cached(lang: Lang, theme: Theme, source: &str) -> Option<Result<Arc<str>, String>> {
    cache()
        .lock()
        .unwrap_or_else(|p| p.into_inner())
        .get(&cache_key(lang, theme, source))
}

fn cache_key(lang: Lang, theme: Theme, source: &str) -> String {
    crate::visuals::sha256_hex(format!("{lang:?}\n{theme:?}\n{source}").as_bytes())
}

/// The source as a path-only SVG, or why it cannot be drawn, in words for the person (the client shows the source).
/// Either answer is cached, so a source that failed, even by running out of [`DEADLINE`], is not converted again while
/// it is: a chat of slow blocks opened again does not hold the converter again.
pub fn render(lang: Lang, theme: Theme, source: &str) -> Result<Arc<str>, String> {
    if source.len() > MAX_SOURCE_BYTES {
        return Err(format!(
            "this block is longer than {} KiB",
            MAX_SOURCE_BYTES / 1024
        ));
    }
    if source.trim().is_empty() {
        return Err("this block is empty".into());
    }
    let key = cache_key(lang, theme, source);
    if let Some(answer) = cache().lock().unwrap_or_else(|p| p.into_inner()).get(&key) {
        return answer;
    }
    let answer = convert(lang, theme, source);
    cache()
        .lock()
        .unwrap_or_else(|p| p.into_inner())
        .put(key, answer.clone(), kept_until(&answer));
    answer
}

/// Until when an answer is cached: a [`TIMED_OUT`] refusal for [`TIMED_OUT_FOR`], anything else while it fits.
fn kept_until(answer: &Answer) -> Option<Instant> {
    matches!(answer, Err(why) if why == TIMED_OUT).then(|| Instant::now() + TIMED_OUT_FOR)
}

/// One conversion: merman or latex-rust, the rewrite, then [`offence`].
fn convert(lang: Lang, theme: Theme, source: &str) -> Result<Arc<str>, String> {
    #[cfg(test)]
    tests::CONVERSIONS.with(|n| n.set(n.get() + 1));
    // ponytail: one lock for every caller, so conversions run one after another and a slow diagram (up to DEADLINE)
    // holds up the next. A small pool of converters would lift it.
    let svg: Arc<str> = {
        let converter = converter().lock().unwrap_or_else(|p| p.into_inner());
        let raw = match lang {
            Lang::Mermaid => converter.mermaid(theme, source, DEADLINE)?,
            Lang::Math => converter.math(theme, source)?,
        };
        converter.rewrite(&raw)?.into()
    };
    if let Some(found) = offence(&svg) {
        tracing::error!(%found, "a diagram came out with something a picture must not carry");
        return Err("this block could not be drawn safely".into());
    }
    Ok(svg)
}

/// What a picture made from agent text must never carry, or None. A reference may only point inside the picture.
pub fn offence(svg: &str) -> Option<String> {
    let lower = svg.to_ascii_lowercase();
    for needle in [
        "<script",
        "<a ",
        "<a>",
        "<foreignobject",
        "<image",
        "<iframe",
        "<img",
        "<text",
        "<style",
        "javascript:",
        "@import",
    ] {
        if lower.contains(needle) {
            return Some(needle.to_string());
        }
    }
    let inside = |rest: &str| rest.trim_start_matches(['"', '\'', ' ']).starts_with('#');
    for (i, _) in lower.match_indices("href=") {
        if !inside(&lower[i + 5..]) {
            return Some(lower[i..].chars().take(60).collect());
        }
    }
    for (i, _) in lower.match_indices("url(") {
        if !inside(&lower[i + 4..]) {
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

fn converter() -> &'static Mutex<Converter> {
    static CONVERTER: OnceLock<Mutex<Converter>> = OnceLock::new();
    CONVERTER.get_or_init(|| Mutex::new(Converter::new()))
}

fn cache() -> &'static Mutex<Cache> {
    static CACHE: OnceLock<Mutex<Cache>> = OnceLock::new();
    CACHE.get_or_init(Mutex::default)
}

/// What [`render`] answers: a path-only SVG, or why it cannot be drawn.
type Answer = Result<Arc<str>, String>;

/// The most recent answers (pictures and refusals), oldest first, within [`CACHE_ENTRIES`] and [`CACHE_BYTES`], each
/// with when it stops being served ([`kept_until`]).
#[derive(Default)]
struct Cache {
    order: VecDeque<String>,
    answers: HashMap<String, (Answer, Option<Instant>)>,
    bytes: usize,
}

/// What an answer weighs in the cache.
fn weight(answer: &Answer) -> usize {
    match answer {
        Ok(svg) => svg.len(),
        Err(why) => why.len(),
    }
}

impl Cache {
    fn get(&mut self, key: &str) -> Option<Answer> {
        let (answer, until) = self.answers.get(key)?.clone();
        self.order.retain(|k| k != key);
        if until.is_some_and(|until| until <= Instant::now()) {
            self.answers.remove(key);
            self.bytes -= weight(&answer);
            return None;
        }
        self.order.push_back(key.to_string());
        Some(answer)
    }

    fn put(&mut self, key: String, answer: Answer, until: Option<Instant>) {
        let size = weight(&answer);
        if size > CACHE_BYTES || self.answers.contains_key(&key) {
            return;
        }
        self.bytes += size;
        self.answers.insert(key.clone(), (answer, until));
        self.order.push_back(key);
        while self.order.len() > CACHE_ENTRIES || self.bytes > CACHE_BYTES {
            let Some(old) = self.order.pop_front() else {
                break;
            };
            if let Some((gone, _)) = self.answers.remove(&old) {
                self.bytes -= weight(&gone);
            }
        }
    }
}

/// Label widths in ems of [`FONT`], shaped once per text.
#[derive(Default)]
struct Widths {
    cache: Mutex<HashMap<String, f64>>,
}

impl Widths {
    fn measure(&self, text: &str, style: &TextStyle) -> f64 {
        let mut cache = self.cache.lock().unwrap_or_else(|p| p.into_inner());
        // ponytail: the label cache grows with the labels of every diagram drawn in this process; it is emptied when
        // large rather than kept as an LRU.
        if cache.len() > 20_000 {
            cache.clear();
        }
        let em = *cache.entry(text.to_string()).or_insert_with(|| {
            let Some(face) = rustybuzz::Face::from_slice(FONT, 0) else {
                return 0.6 * text.chars().count() as f64;
            };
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

struct Converter {
    light: Renderer,
    dark: Renderer,
    request: SvgRequest,
    math_font: Option<latex_rust::MathFont>,
    rewrite: usvg::Options<'static>,
}

impl Converter {
    fn new() -> Self {
        let widths = Arc::new(Widths::default());
        let measurer = DeterministicTextMeasurer::default()
            .with_width_callback(move |text, style| widths.measure(text, style));
        let identity = TextMeasurementProfileIdentity::new(
            MeasurementProfileId::new("perch.inter").expect("a plain profile id"),
            format!("1:{FONT_FAMILY}"),
        )
        .expect("a plain profile identity");
        let policy =
            TextMeasurementPolicy::uniform(TextMeasurementProfile::new(identity, measurer));
        let renderer = |theme: &str| {
            let config = SourcePresentationConfig::from_value(serde_json::json!({
                "theme": theme,
                "fontFamily": format!("\"{FONT_FAMILY}\""),
            }));
            Renderer::new()
                .with_presentation_engine(MermaidEngine::new().with_site_config(config))
                .with_parse_options(merman::ParseOptions::strict())
        };
        let request = SvgRequest {
            environment: SvgEnvironment::deterministic().with_text_measurement_policy(policy),
            pipeline: Some(merman::svg::SvgPipeline::resvg_safe()),
            ..Default::default()
        };
        let mut rewrite = usvg::Options::default();
        rewrite.fontdb_mut().load_font_data(FONT.to_vec());
        rewrite.font_family = FONT_FAMILY.into();
        // Never read a file or decode a picture the source names.
        rewrite.image_href_resolver = usvg::ImageHrefResolver {
            resolve_data: Box::new(|_, _, _| None),
            resolve_string: Box::new(|_, _| None),
        };
        Converter {
            light: renderer("default"),
            dark: renderer("dark"),
            request,
            math_font: latex_rust::MathFont::stix_two_math().ok(),
            rewrite,
        }
    }

    fn mermaid(&self, theme: Theme, source: &str, deadline: Duration) -> Result<String, String> {
        let renderer = match theme {
            Theme::Light => &self.light,
            Theme::Dark => &self.dark,
        };
        let control = OperationControl::new().with_deadline(deadline);
        let request = RenderRequest::svg(source, control, self.request.clone());
        match renderer.render(request) {
            Ok(RenderOutput::Svg(Some(svg))) => Ok(svg.svg().to_string()),
            Ok(_) => Err("this is not a diagram Perch can draw".into()),
            Err(merman::RenderError::Cancelled(cancelled))
                if cancelled.reason == merman::CancelReason::DeadlineExceeded =>
            {
                Err(TIMED_OUT.into())
            }
            Err(error) => Err(first_line(&error.to_string())),
        }
    }

    fn math(&self, theme: Theme, source: &str) -> Result<String, String> {
        let font = self
            .math_font
            .as_ref()
            .ok_or("the math font could not be loaded")?;
        let mut options = latex_rust::SvgOptions::new();
        options.display = true;
        options.color = match theme {
            Theme::Light => latex_rust::Color::rgb(0x1f, 0x23, 0x28),
            Theme::Dark => latex_rust::Color::rgb(0xe6, 0xe9, 0xef),
        };
        latex_rust::latex_to_svg(source, font, &options)
            .map_err(|error| first_line(&error.to_string()))
    }

    /// `svg` written back by usvg with its text as paths, or refused when it is too large to draw.
    fn rewrite(&self, svg: &str) -> Result<String, String> {
        let tree = usvg::Tree::from_str(svg, &self.rewrite)
            .map_err(|error| format!("this picture could not be read ({error})"))?;
        // ponytail: one bundled font, so text in a script Inter lacks (CJK, emoji) is refused and shown as its code
        // rather than drawn as boxes. The upgrade is fontdb's system fonts for outline glyphs; emoji stays refused (its
        // glyphs are colour bitmaps or layers, not outlines).
        if let Ok(face) = rustybuzz::ttf_parser::Face::parse(FONT, 0) {
            if let Some(missing) = missing_glyph(tree.root(), &face) {
                return Err(format!(
                    "this block has text the diagram font cannot draw ({missing})"
                ));
            }
        }
        let size = tree.size();
        if size.width() > MAX_SIDE || size.height() > MAX_SIDE {
            return Err(format!(
                "this picture is too large to draw ({:.0} × {:.0})",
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
        let out = tree.to_string(&write);
        if out.len() as u64 > crate::visuals::MAX_SVG_BYTES {
            return Err(format!(
                "this picture is larger than {} MiB",
                crate::visuals::MAX_SVG_BYTES / 1024 / 1024
            ));
        }
        Ok(out)
    }
}

/// The first character of `group`'s text that `face` has no glyph for, if any (spaces and controls aside).
fn missing_glyph(group: &usvg::Group, face: &rustybuzz::ttf_parser::Face) -> Option<char> {
    group.children().iter().find_map(|node| match node {
        usvg::Node::Group(group) => missing_glyph(group, face),
        usvg::Node::Text(text) => text
            .chunks()
            .iter()
            .flat_map(|chunk| chunk.text().chars())
            .find(|&c| !c.is_whitespace() && !c.is_control() && face.glyph_index(c).is_none()),
        _ => None,
    })
}

/// An error's first line, at most 200 characters: what the person is told.
fn first_line(error: &str) -> String {
    error
        .lines()
        .next()
        .unwrap_or_default()
        .chars()
        .take(200)
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    thread_local! {
        /// Conversions run on this thread (`render` converts on its caller's).
        pub(super) static CONVERSIONS: std::cell::Cell<usize> = const { std::cell::Cell::new(0) };
    }

    #[test]
    fn a_label_the_font_cannot_draw_is_refused_not_drawn_as_boxes() {
        for label in ["开始", "launch 🚀"] {
            let source = format!("flowchart LR\n  A[{label}] --> B[end]");
            let why = render(Lang::Mermaid, Theme::Light, &source).unwrap_err();
            assert!(why.contains("font cannot draw"), "{label}: {why}");
        }
        // Inter's own scripts draw.
        assert!(render(
            Lang::Mermaid,
            Theme::Light,
            "flowchart LR\n  A[Café] --> B[Ωμέγα] --> C[Привет]"
        )
        .is_ok());
    }

    #[test]
    fn a_diagram_out_of_time_is_refused_for_a_while_only() {
        let converter = Converter::new();
        assert_eq!(
            converter.mermaid(Theme::Light, "flowchart LR\n  A --> B", Duration::ZERO),
            Err(TIMED_OUT.to_string())
        );
        let until = kept_until(&Err(TIMED_OUT.into())).expect("a timed-out refusal expires");
        assert!(until > Instant::now() + TIMED_OUT_FOR - Duration::from_secs(5));
        assert_eq!(kept_until(&Err("not a diagram".into())), None);
        assert_eq!(kept_until(&Ok(Arc::from("<svg/>"))), None);
        let mut cache = Cache::default();
        cache.put("slow".into(), Err(TIMED_OUT.into()), Some(Instant::now()));
        cache.put("wrong".into(), Err("not a diagram".into()), None);
        assert_eq!(
            cache.get("slow"),
            None,
            "served no longer once its time is up"
        );
        assert_eq!(cache.bytes, "not a diagram".len());
        assert_eq!(cache.order, ["wrong"]);
        assert_eq!(cache.get("wrong"), Some(Err("not a diagram".into())));
    }

    #[test]
    fn a_refused_source_is_remembered_and_not_converted_again() {
        let source = "this is prose, asked for twice";
        let before = CONVERSIONS.with(std::cell::Cell::get);
        let first = render(Lang::Mermaid, Theme::Dark, source).unwrap_err();
        let converted = CONVERSIONS.with(std::cell::Cell::get);
        assert_eq!(converted, before + 1);
        assert_eq!(
            render(Lang::Mermaid, Theme::Dark, source),
            Err(first.clone())
        );
        assert_eq!(cached(Lang::Mermaid, Theme::Dark, source), Some(Err(first)));
        assert_eq!(
            CONVERSIONS.with(std::cell::Cell::get),
            converted,
            "the refusal came from the cache"
        );
    }

    const CORPUS: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/tests/fixtures/diagrams");
    /// Pixels darker than light grey on white: an empty picture has none.
    const MIN_INK: usize = 500;

    fn corpus(name: &str) -> String {
        std::fs::read_to_string(format!("{CORPUS}/{name}")).unwrap()
    }

    fn formulas(name: &str) -> Vec<String> {
        serde_json::from_str(&corpus(name)).unwrap()
    }

    /// The plain corpus: ten diagram types an agent would write.
    fn diagrams() -> Vec<(String, String)> {
        let mut files: Vec<_> = std::fs::read_dir(CORPUS)
            .unwrap()
            .map(|e| e.unwrap().file_name().to_string_lossy().into_owned())
            .filter(|n| n.ends_with(".mmd") && !n.starts_with("hostile"))
            .collect();
        files.sort();
        files.into_iter().map(|n| (n.clone(), corpus(&n))).collect()
    }

    /// Drawn with no fonts at all and image references refused, as a client with nothing to offer would: the
    /// pixels, and the scale they were drawn at.
    fn draw_without_fonts(svg: &str) -> (resvg::tiny_skia::Pixmap, f32) {
        let options = usvg::Options {
            image_href_resolver: usvg::ImageHrefResolver {
                resolve_data: Box::new(|_, _, _| None),
                resolve_string: Box::new(|_, _| None),
            },
            ..Default::default()
        };
        let tree = usvg::Tree::from_str(svg, &options).unwrap();
        let size = tree.size().to_int_size();
        let scale = if size.width() < 200 { 4.0 } else { 1.0 };
        let (w, h) = (
            (size.width() as f32 * scale) as u32,
            (size.height() as f32 * scale) as u32,
        );
        let mut pixmap = resvg::tiny_skia::Pixmap::new(w.clamp(1, 4096), h.clamp(1, 4096)).unwrap();
        pixmap.fill(resvg::tiny_skia::Color::WHITE);
        resvg::render(
            &tree,
            resvg::tiny_skia::Transform::from_scale(scale, scale),
            &mut pixmap.as_mut(),
        );
        (pixmap, scale)
    }

    fn is_ink(p: &resvg::tiny_skia::PremultipliedColorU8) -> bool {
        p.red() < 200 || p.green() < 200 || p.blue() < 200
    }

    fn ink(pixmap: &resvg::tiny_skia::Pixmap) -> usize {
        pixmap.pixels().iter().filter(|p| is_ink(p)).count()
    }

    #[test]
    fn every_common_diagram_and_formula_draws_without_fonts() {
        let shown: Vec<(String, Lang, String)> = diagrams()
            .into_iter()
            .map(|(name, source)| (name, Lang::Mermaid, source))
            .chain(
                formulas("math.json")
                    .into_iter()
                    .enumerate()
                    .map(|(i, f)| (format!("formula {i}"), Lang::Math, f)),
            )
            .collect();
        assert_eq!(shown.len(), 20, "ten diagram types and ten formulas");
        for (name, lang, source) in &shown {
            let svg = render(*lang, Theme::Light, source).unwrap_or_else(|e| panic!("{name}: {e}"));
            assert_eq!(offence(&svg), None, "{name}");
            assert!(svg.starts_with("<svg"), "{name}");
            let drawn = ink(&draw_without_fonts(&svg).0);
            assert!(
                drawn >= MIN_INK,
                "{name} drew almost nothing ({drawn} pixels)"
            );
            // The dark side is its own picture, as safe.
            let dark = render(*lang, Theme::Dark, source).unwrap_or_else(|e| panic!("{name}: {e}"));
            assert_eq!(offence(&dark), None, "{name}");
            assert_ne!(*dark, *svg, "{name}: the theme changes the picture");
        }
    }

    #[test]
    fn hostile_sources_come_out_safe_or_refused() {
        let mut converted = 0;
        for name in [
            "hostile-init.mmd",
            "hostile-labels.mmd",
            "hostile-quoted.mmd",
            "hostile-style.mmd",
        ] {
            for theme in [Theme::Light, Theme::Dark] {
                if let Ok(svg) = render(Lang::Mermaid, theme, &corpus(name)) {
                    assert_eq!(offence(&svg), None, "{name}");
                    converted += 1;
                }
            }
        }
        assert!(
            converted > 0,
            "a hostile diagram is drawn safely, not only refused"
        );
        for formula in formulas("math-hostile.json") {
            match render(Lang::Math, Theme::Light, &formula) {
                Ok(svg) => assert_eq!(offence(&svg), None, "{formula}"),
                Err(why) => assert!(!why.is_empty()),
            }
        }
        // `\href`, `\url`, `\includegraphics`, `\def` and a rule 100,000 em square are refused outright.
        for formula in formulas("math-hostile.json") {
            if !formula.starts_with(r"\htmlClass") {
                assert!(
                    render(Lang::Math, Theme::Dark, &formula).is_err(),
                    "{formula}"
                );
            }
        }
    }

    /// merman's own SVG for the quoted hostile labels still carries a link; the rewrite removes it while the
    /// diagram is still drawn. Safe because of the rewrite, not because nothing is drawn.
    #[test]
    fn the_rewrite_is_what_makes_a_hostile_diagram_safe() {
        let converter = Converter::new();
        let source = corpus("hostile-quoted.mmd");
        let raw = converter.mermaid(Theme::Light, &source, DEADLINE).unwrap();
        assert!(offence(&raw).is_some(), "merman alone keeps the click link");
        let flat = converter.rewrite(&raw).unwrap();
        assert_eq!(offence(&flat), None);
        assert!(ink(&draw_without_fonts(&flat).0) >= MIN_INK);
    }

    #[test]
    fn every_label_survives_as_ink_inside_its_box() {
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
        let converter = Converter::new();
        let raw = converter
            .mermaid(Theme::Light, &corpus("01-flowchart.mmd"), DEADLINE)
            .unwrap();
        let mut boxes = vec![];
        walk(
            usvg::Tree::from_str(&raw, &converter.rewrite)
                .unwrap()
                .root(),
            &mut boxes,
        );
        // Eleven nodes and six edge labels; a label that wraps gives a box per line.
        assert!(boxes.len() >= 17, "found {} labels", boxes.len());
        let flat = converter.rewrite(&raw).unwrap();
        let (pixmap, scale) = draw_without_fonts(&flat);
        let ink_in = |rect: &usvg::Rect| {
            let (x0, y0) = ((rect.x() * scale) as u32, (rect.y() * scale) as u32);
            let (x1, y1) = (
                (rect.right() * scale) as u32,
                (rect.bottom() * scale) as u32,
            );
            (y0..y1.min(pixmap.height()))
                .flat_map(|y| (x0..x1.min(pixmap.width())).map(move |x| (x, y)))
                .filter(|&(x, y)| is_ink(&pixmap.pixel(x, y).unwrap()))
                .count()
        };
        for b in &boxes {
            assert!(ink_in(b) >= 10, "the label at {b:?} drew nothing");
        }
    }

    #[test]
    fn too_long_too_large_or_unknown_is_refused() {
        let long = format!(
            "flowchart LR\n{}",
            "  A --> B\n".repeat(MAX_SOURCE_BYTES / 10 + 1)
        );
        assert!(render(Lang::Mermaid, Theme::Light, &long)
            .unwrap_err()
            .contains("16 KiB"));
        // The clients ask for nothing longer (`displayMath.ts`).
        assert!(
            include_str!("../../../packages/web/src/views/nativeChat/displayMath.ts").contains(
                &format!(
                    "MAX_DIAGRAM_SOURCE_BYTES = {} * 1024;",
                    MAX_SOURCE_BYTES / 1024
                )
            )
        );
        assert!(render(Lang::Math, Theme::Light, "  \n").is_err());
        assert!(render(Lang::Mermaid, Theme::Light, "this is prose, not a diagram").is_err());
        // A diagram type left out of the build is refused, and its source shown by the client.
        assert!(render(Lang::Mermaid, Theme::Light, "sankey-beta\nA,B,10\n").is_err());
        let converter = Converter::new();
        let wide = |w: f32| {
            format!(
                r#"<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="10"><rect width="{w}" height="10"/></svg>"#
            )
        };
        assert!(converter
            .rewrite(&wide(MAX_SIDE + 1.))
            .unwrap_err()
            .contains("too large"));
        assert!(converter.rewrite(&wide(MAX_SIDE)).is_ok());
    }

    #[test]
    fn offence_finds_what_a_picture_must_not_carry() {
        for bad in [
            r#"<svg><a href="https://x"><path/></a></svg>"#,
            r#"<svg><g onclick="alert(1)"/></svg>"#,
            r#"<svg><image href="/etc/hosts"/></svg>"#,
            r#"<svg><path fill="url(https://x/y.svg#p)"/></svg>"#,
            r#"<svg><script>alert(1)</script></svg>"#,
            r#"<svg><text>label</text></svg>"#,
            r#"<svg><style>@import url(x.css)</style></svg>"#,
        ] {
            assert!(offence(bad).is_some(), "{bad}");
        }
        assert_eq!(
            offence(r##"<svg><path fill="url(#g)"/><use href="#a"/></svg>"##),
            None
        );
    }

    #[test]
    fn the_cache_keeps_the_most_recent_within_its_bounds() {
        let mut cache = Cache::default();
        for i in 0..CACHE_ENTRIES + 10 {
            cache.put(format!("k{i}"), Ok(Arc::from("x".repeat(100))), None);
        }
        assert_eq!(cache.answers.len(), CACHE_ENTRIES);
        assert!(cache.get("k0").is_none(), "the oldest went first");
        assert!(cache.get(&format!("k{}", CACHE_ENTRIES + 9)).is_some());
        let big = "y".repeat(CACHE_BYTES / 3);
        for i in 0..5 {
            cache.put(format!("big{i}"), Ok(Arc::from(big.as_str())), None);
        }
        assert!(cache.bytes <= CACHE_BYTES);
        assert_eq!(
            cache.bytes,
            cache
                .answers
                .values()
                .map(|(answer, _)| weight(answer))
                .sum::<usize>()
        );
        // A picture larger than the whole cache is not kept.
        cache.put(
            "huge".into(),
            Ok(Arc::from("z".repeat(CACHE_BYTES + 1))),
            None,
        );
        assert!(cache.get("huge").is_none());
    }
    /// `PERCH_DIAGRAM_SHOTS=<dir>` saves each corpus picture, both themes, drawn with no fonts on the theme's
    /// background, to look at; without it, nothing.
    #[test]
    fn saves_pictures_when_asked() {
        let Ok(dir) = std::env::var("PERCH_DIAGRAM_SHOTS") else {
            return;
        };
        std::fs::create_dir_all(&dir).unwrap();
        let shown = diagrams()
            .into_iter()
            .map(|(name, source)| (name, Lang::Mermaid, source))
            .chain(
                formulas("math.json")
                    .into_iter()
                    .enumerate()
                    .map(|(i, f)| (format!("formula-{i}"), Lang::Math, f)),
            );
        for (name, lang, source) in shown {
            for (theme, background) in
                [(Theme::Light, (255, 255, 255)), (Theme::Dark, (30, 30, 46))]
            {
                let svg = render(lang, theme, &source).unwrap();
                let tree = usvg::Tree::from_str(&svg, &usvg::Options::default()).unwrap();
                let size = tree.size().to_int_size();
                let mut pixmap =
                    resvg::tiny_skia::Pixmap::new(size.width() * 2, size.height() * 2).unwrap();
                pixmap.fill(resvg::tiny_skia::Color::from_rgba8(
                    background.0,
                    background.1,
                    background.2,
                    255,
                ));
                resvg::render(
                    &tree,
                    resvg::tiny_skia::Transform::from_scale(2., 2.),
                    &mut pixmap.as_mut(),
                );
                pixmap
                    .save_png(format!("{dir}/{name}-{theme:?}.png"))
                    .unwrap();
            }
        }
    }
}
