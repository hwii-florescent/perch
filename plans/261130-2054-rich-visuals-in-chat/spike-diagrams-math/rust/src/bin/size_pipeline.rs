//! Spike: a release binary that links merman (all diagram types), latex-rust and usvg's writer,
//! to see what the converter would add to perch-core. Compare with size_baseline.
fn main() {
    let src = std::env::args()
        .nth(1)
        .unwrap_or_else(|| "flowchart LR\n A --> B".into());
    let out = merman::Renderer::new().render(merman::RenderRequest::svg(
        &src,
        merman::OperationControl::new(),
        merman::SvgRequest::default(),
    ));
    let font = latex_rust::MathFont::stix_two_math().unwrap();
    let tex = latex_rust::latex_to_svg("x^2", &font, &latex_rust::SvgOptions::new()).unwrap();
    let tree = usvg::Tree::from_str(&tex, &usvg::Options::default()).unwrap();
    println!(
        "{}",
        serde_json::json!({ "ok": out.is_ok(), "len": tree.to_string(&usvg::WriteOptions::default()).len() })
    );
}
