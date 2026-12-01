//! Spike: a release binary with only serde_json, the baseline for size_pipeline.
fn main() {
    println!("{}", serde_json::json!({ "ok": std::env::args().count() }));
}
