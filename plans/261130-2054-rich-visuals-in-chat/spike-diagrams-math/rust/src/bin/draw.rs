//! Spike: draws every SVG in a folder to PNG the way the native client would (usvg 0.46 with the
//! system fonts, no network), and reports which ones usvg cannot read. Unlike the native client today,
//! it refuses every image reference (see the findings' side note for phase 2).
//!
//! Usage: cargo run --release --bin draw -- <folder>

#[path = "../refuse_images.rs"]
mod refuse_images;

fn main() {
    let dir = std::path::PathBuf::from(std::env::args().nth(1).expect("folder"));
    let mut options = usvg::Options::default();
    options.fontdb_mut().load_system_fonts();
    refuse_images::refuse_images(&mut options);
    let mut entries: Vec<_> = std::fs::read_dir(&dir)
        .unwrap()
        .filter_map(|e| e.ok())
        .map(|e| e.path())
        .filter(|p| p.extension().is_some_and(|x| x == "svg"))
        .collect();
    entries.sort();
    for path in entries {
        let svg = std::fs::read_to_string(&path).unwrap();
        match usvg::Tree::from_str(&svg, &options) {
            Ok(tree) => {
                let size = tree.size().to_int_size();
                let scale = if size.width() < 200 { 4.0 } else { 1.0 };
                let (w, h) = (
                    (size.width() as f32 * scale) as u32,
                    (size.height() as f32 * scale) as u32,
                );
                let mut pixmap =
                    resvg::tiny_skia::Pixmap::new(w.clamp(1, 4096), h.clamp(1, 4096)).unwrap();
                pixmap.fill(resvg::tiny_skia::Color::WHITE);
                resvg::render(
                    &tree,
                    resvg::tiny_skia::Transform::from_scale(scale, scale),
                    &mut pixmap.as_mut(),
                );
                pixmap.save_png(path.with_extension("png")).unwrap();
                println!("{}: drawn", path.display());
            }
            Err(e) => println!("{}: usvg error: {e}", path.display()),
        }
    }
}
