//! Spike: the checks every harness applies to a picture made from agent text. Shared by the
//! pipeline (`bin/pipeline.rs`) and the QuickJS bench (`../../qjs`); the including crate declares
//! `refuse_images` at its root.

use crate::refuse_images::refuse_images;

/// The longest side the native client decodes (`crates/perch-native/src/files/media.rs` `MAX_SIDE`).
pub const MAX_SIDE: f32 = 16_384.;

/// Pixels darker than light grey: zero for an empty picture.
pub const MIN_INK: usize = 500;

/// Draws the SVG with no fonts at all and with image references refused, as a client with nothing to
/// offer would. Returns the pixels and the scale they were drawn at.
pub fn draw_without_fonts(svg: &str) -> Result<(resvg::tiny_skia::Pixmap, f32), String> {
    let mut options = usvg::Options::default(); // no fonts at all
    refuse_images(&mut options);
    let tree = usvg::Tree::from_str(svg, &options).map_err(|e| e.to_string())?;
    if tree.size().width() > MAX_SIDE || tree.size().height() > MAX_SIDE {
        return Err(format!(
            "too large to draw: {} x {}",
            tree.size().width(),
            tree.size().height()
        ));
    }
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

pub fn is_ink(p: &resvg::tiny_skia::PremultipliedColorU8) -> bool {
    p.red() < 200 || p.green() < 200 || p.blue() < 200
}

pub fn ink(pixmap: &resvg::tiny_skia::Pixmap) -> usize {
    pixmap.pixels().iter().filter(|p| is_ink(p)).count()
}

/// What a picture made from agent text must never carry. Returns the first offence found.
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
