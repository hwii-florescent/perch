//! Spike: links what the converter needs (see Cargo.toml) so the release binary's size shows its
//! cost; without the `converter` feature it is the baseline.

fn main() {
    let source = std::env::args()
        .nth(1)
        .unwrap_or_else(|| "flowchart LR\n A --> B".into());
    println!("{}", serde_json::json!({ "bytes": convert(&source) }));
}

#[cfg(feature = "converter")]
fn convert(source: &str) -> usize {
    use merman::{OperationControl, RenderOutput, RenderRequest, Renderer, SvgRequest};
    let request = RenderRequest::svg(source, OperationControl::new(), SvgRequest::default());
    let Ok(RenderOutput::Svg(Some(svg))) = Renderer::new().render(request) else {
        return 0;
    };
    let font = latex_rust::MathFont::stix_two_math().unwrap();
    let tex = latex_rust::latex_to_svg("x^2", &font, &latex_rust::SvgOptions::new()).unwrap();
    let options = usvg::Options::default();
    let face = rustybuzz::Face::from_slice(&[], 0).is_none();
    [svg.svg(), tex.as_str()]
        .iter()
        .filter_map(|s| usvg::Tree::from_str(s, &options).ok())
        .map(|t| t.to_string(&usvg::WriteOptions::default()).len())
        .sum::<usize>()
        + usize::from(face)
}

#[cfg(not(feature = "converter"))]
fn convert(source: &str) -> usize {
    source.len()
}
