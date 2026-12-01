//! The `chat-visual` engine: a picture or SVG an agent put into the chat (`perch show`), drawn where the stock chat's
//! `ChatVisual` (`@perch/sdk`) places `data-perch-engine="chat-visual" data-perch-key="<id>"`. The key is the
//! visual's id (`<id>#full` for the enlarged view, decoded on its own).
//!
//! The first draw of a key fetches the copy the core kept (`GET visual?id=`, nothing else: an SVG's own references
//! are never fetched) and decodes it off the UI thread at display size: a row's picture at most [`ROW_SIDE`] pixels on
//! its longest side, the enlarged one at most [`FULL_SIDE`], one picture at a time. SVG goes through
//! `files::media::sealed_svg`: usvg, which runs no script, reading no file or URL the SVG names. Releasing the key
//! (the row unmounted in every window) frees the image; an animated GIF keeps its frames within the pixel cap. A picture is drawn fitted, never larger than its own size, as the web draws it.
//! One that cannot be fetched or decoded says so, as the web's does, and is asked for again on a draw
//! [`RETRY_AFTER`] later.
//!
//! The `chat-diagram` engine ([`ChatDiagramEngine`]) draws a message's Mermaid diagrams and display math the same way:
//! the core's path-only picture (`GET diagram`), decoded through `sealed_svg` within [`DIAGRAM_PIXELS`].

use crate::files::media::FetchSource;
use gpui::{div, img, prelude::*, px, AnyElement, App, ObjectFit, RenderImage, Window};
use std::cell::RefCell;
use std::collections::{HashMap, HashSet};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

/// The longest side a row's picture is decoded at: twice the chat's largest box (480 points), for a Retina screen.
pub const ROW_SIDE: u32 = 1024;
/// The longest side of the enlarged view.
pub const FULL_SIDE: u32 = 4096;
/// A picture with more pixels than this is not decoded at all (a few bytes can claim a huge canvas): the core's own
/// cap, 16 megapixels, 64 MiB decoded.
const MAX_PIXELS: u64 = 4096 * 4096;
/// The most bytes fetched for one visual: the core's own cap on what `perch show` keeps.
const MAX_BYTES: u64 = 10 * 1024 * 1024;

#[derive(Clone)]
enum Shown {
    Loading,
    /// The picture and its size in points: it is drawn no larger, as the web draws it.
    Ready(Arc<RenderImage>, (f32, f32)),
    /// When it failed: a draw after [`RETRY_AFTER`] asks again.
    Failed(Instant),
}

/// How long a picture that could not be fetched or decoded waits before a draw asks for it again.
const RETRY_AFTER: Duration = Duration::from_secs(10);

thread_local! {
    static SHOWN: RefCell<HashMap<String, Shown>> = RefCell::default();
    /// How many windows draw each key: its picture is freed when the last lets it go.
    static HOLDERS: RefCell<HashMap<String, usize>> = RefCell::default();
}

/// Whether `key` has a decoded picture (for tests).
pub fn is_ready(key: &str) -> bool {
    SHOWN.with(|s| matches!(s.borrow().get(key), Some(Shown::Ready(..))))
}

/// How many keys hold a decoded picture (for tests and memory checks).
pub fn ready_count() -> usize {
    SHOWN.with(|s| {
        s.borrow()
            .values()
            .filter(|v| matches!(v, Shown::Ready(..)))
            .count()
    })
}

/// The longest side `key` is decoded at.
fn side_for(key: &str) -> u32 {
    if key.ends_with("#full") {
        FULL_SIDE
    } else {
        ROW_SIDE
    }
}

/// `bytes` decoded for the screen with its longest side at most `side`, with its size in points (an SVG is drawn at
/// twice its own), or why not. One decode runs at a time, so
/// a chat of many large pictures holds one full-size picture in memory at once, not one per row.
pub fn decode(bytes: &[u8], side: u32) -> anyhow::Result<(Arc<RenderImage>, (f32, f32))> {
    let _turn = one_at_a_time();
    let raster = image::ImageReader::new(std::io::Cursor::new(bytes)).with_guessed_format()?;
    if raster.format().is_none() {
        // Not a picture the image crate knows: an SVG (the core checked it is one), drawn at up to twice its size,
        // within `side`.
        let tree = crate::files::media::sealed_svg(bytes)?;
        let longest = tree.size().width().max(tree.size().height()).max(1.);
        let scale = (side as f32 / (2. * longest)).min(1.);
        let image = crate::files::media::rasterize_svg(&tree, 2. * scale)?;
        let size = image.size(0);
        return Ok((image, (size.width.0 as f32 / 2., size.height.0 as f32 / 2.)));
    }
    let format = raster.format();
    let (w, h) = raster.into_dimensions()?;
    anyhow::ensure!(
        (w as u64) * (h as u64) <= MAX_PIXELS,
        "a {w}x{h} picture is too large to draw"
    );
    if let Some(frames) = (format == Some(image::ImageFormat::Gif))
        .then(|| gif_frames(bytes, w, h))
        .flatten()
    {
        let frames: Vec<_> = frames
            .into_iter()
            .map(|frame| {
                let delay = frame.delay();
                let mut data = frame.into_buffer();
                if w.max(h) > side {
                    data = image::DynamicImage::ImageRgba8(data)
                        .resize(side, side, image::imageops::FilterType::Triangle)
                        .into_rgba8();
                }
                for pixel in data.chunks_exact_mut(4) {
                    pixel.swap(0, 2);
                }
                image::Frame::from_parts(data, 0, 0, delay)
            })
            .collect();
        let natural = (
            frames[0].buffer().width() as f32,
            frames[0].buffer().height() as f32,
        );
        return Ok((Arc::new(RenderImage::new(frames)), natural));
    }
    let mut picture = image::load_from_memory(bytes)?;
    if w.max(h) > side {
        picture = picture.resize(side, side, image::imageops::FilterType::Triangle);
    }
    let mut data = picture.into_rgba8();
    for pixel in data.chunks_exact_mut(4) {
        pixel.swap(0, 2);
    }
    let natural = (data.width() as f32, data.height() as f32);
    Ok((
        Arc::new(RenderImage::new(vec![image::Frame::new(data)])),
        natural,
    ))
}

/// The one decode running now, for every window and both engines (pictures and diagrams).
fn one_at_a_time() -> std::sync::MutexGuard<'static, ()> {
    // ponytail: one lock for every window, so pictures decode one after another and a waiting decode holds a
    // background thread. A small semaphore (two or three at once) or a dedicated decode queue would lift both.
    static ONE_AT_A_TIME: Mutex<()> = Mutex::new(());
    ONE_AT_A_TIME
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
}

/// An animated GIF of `w`×`h`, as its frames (each the whole canvas), when they fit in [`MAX_PIXELS`] together; else
/// None, and it is drawn still.
fn gif_frames(bytes: &[u8], w: u32, h: u32) -> Option<Vec<image::Frame>> {
    use image::AnimationDecoder;
    let most = (MAX_PIXELS / (w as u64 * h as u64).max(1)) as usize;
    let frames: Vec<_> = image::codecs::gif::GifDecoder::new(std::io::Cursor::new(bytes))
        .ok()?
        .into_frames()
        .take(most + 1)
        .collect::<Result<_, _>>()
        .ok()?;
    (frames.len() > 1 && frames.len() <= most).then_some(frames)
}

/// The engine kind of one window; bytes come through `source` (the window's core, or a test's).
pub struct ChatVisualEngine {
    source: FetchSource,
    /// The keys this window draws and has not let go.
    held: RefCell<HashSet<String>>,
}

impl ChatVisualEngine {
    /// This window draws `key`.
    fn hold(&self, key: &str) {
        if self.held.borrow_mut().insert(key.to_string()) {
            HOLDERS.with(|h| *h.borrow_mut().entry(key.to_string()).or_default() += 1);
        }
    }

    /// This window let `key` go; true when no other window draws it.
    fn let_go(&self, key: &str) -> bool {
        if !self.held.borrow_mut().remove(key) {
            return false;
        }
        HOLDERS.with(|h| {
            let mut holders = h.borrow_mut();
            let left = holders.get_mut(key).map_or(0, |n| {
                *n = n.saturating_sub(1);
                *n
            });
            if left == 0 {
                holders.remove(key);
            }
            left == 0
        })
    }

    fn start(&self, key: &str, cx: &mut App) {
        let id = key.split('#').next().unwrap_or_default().to_string();
        // No core attached yet: nothing is kept, so a later draw asks again.
        let Some(fetch) = (self.source)(cx) else {
            return;
        };
        SHOWN.with(|s| s.borrow_mut().insert(key.to_string(), Shown::Loading));
        let (side, key) = (side_for(key), key.to_string());
        let work = cx.background_executor().spawn(async move {
            let bytes = fetch.fetch_visual(&id, MAX_BYTES)?;
            decode(&bytes, side)
        });
        cx.spawn(async move |cx| {
            let decoded = work.await;
            cx.update(|cx| {
                let waiting = SHOWN.with(|s| matches!(s.borrow().get(&key), Some(Shown::Loading)));
                match decoded {
                    // Released while it loaded: nothing keeps it.
                    Ok((image, _)) if !waiting => cx.drop_image(image, None),
                    Ok((image, natural)) => {
                        SHOWN.with(|s| s.borrow_mut().insert(key, Shown::Ready(image, natural)));
                    }
                    Err(_) if waiting => {
                        SHOWN.with(|s| s.borrow_mut().insert(key, Shown::Failed(Instant::now())));
                    }
                    Err(_) => {}
                }
                cx.refresh_windows();
            });
        })
        .detach();
    }
}

impl crate::mods::engines::EngineKind for ChatVisualEngine {
    fn draw(&self, key: &str, _: &mut Window, cx: &mut App) -> AnyElement {
        self.hold(key);
        let shown = SHOWN.with(|s| s.borrow().get(key).cloned());
        match shown {
            // Fitted, never larger than its own size (the web's max-width / max-height), centred.
            Some(Shown::Ready(image, (w, h))) => div()
                .size_full()
                .flex()
                .items_center()
                .justify_center()
                .child(
                    img(image)
                        .object_fit(ObjectFit::Contain)
                        .size_full()
                        .max_w(px(w))
                        .max_h(px(h)),
                )
                .into_any_element(),
            Some(Shown::Failed(at)) if at.elapsed() < RETRY_AFTER => div()
                .size_full()
                .flex()
                .items_center()
                .justify_center()
                .text_xs()
                .child("This picture is no longer available.")
                .into_any_element(),
            None | Some(Shown::Failed(_)) => {
                self.start(key, cx);
                div().size_full().into_any_element()
            }
            Some(Shown::Loading) => div().size_full().into_any_element(),
        }
    }

    fn release(&self, key: &str, cx: &mut App) {
        // Another window still draws it: kept.
        if !self.let_go(key) {
            return;
        }
        if let Some(Shown::Ready(image, _)) = SHOWN.with(|s| s.borrow_mut().remove(key)) {
            cx.drop_image(image, None);
        }
    }
}

/// The most pixels a diagram is drawn with (8 MiB decoded): up to twice its size for a Retina screen, less for a large
/// one, which then draws a little soft rather than holding tens of megabytes per diagram.
const DIAGRAM_PIXELS: f32 = 2. * 1024. * 1024.;

/// A path-only SVG from the core (`GET diagram`) decoded for the screen through `files::media::sealed_svg`, at up to
/// twice its size within [`DIAGRAM_PIXELS`], with its size in points (its own, uncapped: the slot fits it to the
/// message's width).
pub fn decode_diagram(bytes: &[u8]) -> anyhow::Result<(Arc<RenderImage>, (f32, f32))> {
    let _turn = one_at_a_time();
    let tree = crate::files::media::sealed_svg(bytes)?;
    let (w, h) = (tree.size().width().max(1.), tree.size().height().max(1.));
    // The largest scale, at most 2, whose rounded sides stay within the cap: a side rounds up by at most half a pixel,
    // so it solves (w·s + ½)(h·s + ½) = DIAGRAM_PIXELS.
    let (a, b, cap) = (f64::from(w), f64::from(h), f64::from(DIAGRAM_PIXELS));
    let half = (a + b) / 2.;
    let fit = ((half * half + a * b * (4. * cap - 1.)).sqrt() - half) / (2. * a * b);
    let scale = 2f32.min(fit as f32);
    let image = crate::files::media::rasterize_svg(&tree, scale)?;
    Ok((image, (w, h)))
}

/// What a diagram slot shows for one side of the theme.
#[derive(Clone)]
enum Drawn {
    Loading,
    Ready(Arc<RenderImage>, (f32, f32)),
    /// The core said it cannot draw this source: its code is shown.
    Refused,
    /// It could not be fetched or decoded (a queue past the reply timeout included): its code is shown until
    /// [`RETRY_AFTER`] has passed, when the slot forgets it and every window draws again, which asks again.
    Failed,
}

thread_local! {
    /// Each key's picture for the light (true) or dark side of the theme.
    static DIAGRAMS: RefCell<HashMap<(String, bool), Drawn>> = RefCell::default();
    /// How many windows draw each diagram key.
    static DIAGRAM_HOLDERS: RefCell<HashMap<String, usize>> = RefCell::default();
}

/// Whether `key` has a decoded diagram (for tests).
pub fn diagram_ready(key: &str) -> bool {
    DIAGRAMS.with(|d| {
        d.borrow()
            .iter()
            .any(|((k, _), drawn)| k == key && matches!(drawn, Drawn::Ready(..)))
    })
}

/// The `chat-diagram` engine of one window: a Mermaid diagram or a display formula of an assistant message, placed
/// by the stock chat's `ChatDiagram` (`@perch/sdk`). The key is the block itself, `lang:source`, so windows showing the
/// same block share it and nothing is handed over before a draw. The first draw for the window theme's side fetches
/// the core's picture and decodes it off the UI thread; the picture fills the message's width, never larger than its
/// own size, and a formula is centred. A source the core refuses, one longer than it draws, or one that cannot be
/// fetched draws as the message's code card.
pub struct ChatDiagramEngine {
    source: FetchSource,
    held: RefCell<HashSet<String>>,
}

impl ChatDiagramEngine {
    fn start(&self, key: &str, light: bool, lang: String, text: String, cx: &mut App) {
        let Some(fetch) = (self.source)(cx) else {
            return;
        };
        let slot = (key.to_string(), light);
        DIAGRAMS.with(|d| d.borrow_mut().insert(slot.clone(), Drawn::Loading));
        let work = cx.background_executor().spawn(async move {
            let bytes = fetch.fetch_diagram(&lang, light, &text)?;
            decode_diagram(&bytes)
        });
        cx.spawn(async move |cx| {
            let decoded = work.await;
            cx.update(|cx| {
                let waiting =
                    DIAGRAMS.with(|d| matches!(d.borrow().get(&slot), Some(Drawn::Loading)));
                let drawn = match decoded {
                    Ok((image, _)) if !waiting => {
                        cx.drop_image(image, None);
                        return;
                    }
                    Ok((image, natural)) => Drawn::Ready(image, natural),
                    Err(_) if !waiting => return,
                    Err(error) if refused(&error) => Drawn::Refused,
                    Err(_) => Drawn::Failed,
                };
                let failed = matches!(drawn, Drawn::Failed);
                DIAGRAMS.with(|d| d.borrow_mut().insert(slot.clone(), drawn));
                cx.refresh_windows();
                if failed {
                    // Asked again by itself: nothing else need happen (a scroll, a theme change) for the retry.
                    cx.spawn(async move |cx| {
                        cx.background_executor().timer(RETRY_AFTER).await;
                        cx.update(|cx| {
                            DIAGRAMS.with(|d| {
                                let mut drawn = d.borrow_mut();
                                if matches!(drawn.get(&slot), Some(Drawn::Failed)) {
                                    drawn.remove(&slot);
                                }
                            });
                            cx.refresh_windows();
                        });
                    })
                    .detach();
                }
            });
        })
        .detach();
    }
}

/// Whether the core refused the request for good (`client::Core::get` ends its reason with the status), rather than the
/// fetch failing: any 4xx (422, it cannot draw the source; 414, the request line was too long for the server) but 408
/// and 429, which ask to try again. Only a refusal is final.
pub(crate) fn refused(error: &anyhow::Error) -> bool {
    let said = error.to_string();
    let status = said
        .strip_suffix(')')
        .and_then(|s| s.rsplit_once('('))
        .and_then(|(_, status)| status.parse::<u16>().ok());
    crate::client::is_refusal(error)
        && status.is_some_and(|s| (400..500).contains(&s) && s != 408 && s != 429)
}

/// `source` as a fenced code block of `lang`, behind a fence longer than any run of backticks in it.
fn as_code(lang: &str, source: &str) -> String {
    let longest = source.split(|c| c != '`').map(str::len).max().unwrap_or(0);
    let fence = "`".repeat(longest.max(2) + 1);
    format!("{fence}{lang}\n{source}\n{fence}")
}

impl crate::mods::engines::EngineKind for ChatDiagramEngine {
    fn draw(&self, key: &str, window: &mut Window, cx: &mut App) -> AnyElement {
        if self.held.borrow_mut().insert(key.to_string()) {
            DIAGRAM_HOLDERS.with(|h| *h.borrow_mut().entry(key.to_string()).or_default() += 1);
        }
        // The key is the block itself, `lang:source` (`ChatDiagram`).
        let Some((lang, text)) = key
            .split_once(':')
            .filter(|(lang, _)| matches!(*lang, "mermaid" | "math"))
        else {
            return div().w_full().into_any_element();
        };
        let light = gpui_base::Theme::global(cx).appearance == gpui_base::ThemeAppearance::Light;
        // A source longer than the core draws (or a request line may carry) is its code, never asked for.
        let drawn = if text.len() > perch_core::diagrams::MAX_SOURCE_BYTES {
            Some(Drawn::Refused)
        } else {
            DIAGRAMS.with(|d| d.borrow().get(&(key.to_string(), light)).cloned())
        };
        let code = |window: &mut Window, cx: &mut App| {
            crate::files::markdown::chat_text(
                &format!("{key}#code"),
                &as_code(lang, text),
                window,
                cx,
            )
        };
        match drawn {
            Some(Drawn::Ready(image, (w, h))) => div()
                .w_full()
                .flex()
                .when(lang == "math", |row| row.justify_center())
                .child(
                    div().w_full().max_w(px(w)).aspect_ratio(w / h).child(
                        img(image)
                            .size_full()
                            .object_fit(ObjectFit::Contain)
                            .debug_selector(|| "chat-diagram-picture".into()),
                    ),
                )
                .into_any_element(),
            Some(Drawn::Refused) => code(window, cx),
            Some(Drawn::Failed) => code(window, cx),
            Some(Drawn::Loading) => div().w_full().into_any_element(),
            None => {
                self.start(key, light, lang.to_string(), text.to_string(), cx);
                div().w_full().into_any_element()
            }
        }
    }

    fn release(&self, key: &str, cx: &mut App) {
        if !self.held.borrow_mut().remove(key) {
            return;
        }
        let last = DIAGRAM_HOLDERS.with(|h| {
            let mut holders = h.borrow_mut();
            let left = holders.get_mut(key).map_or(0, |n| {
                *n = n.saturating_sub(1);
                *n
            });
            if left == 0 {
                holders.remove(key);
            }
            left == 0
        });
        if !last {
            return;
        }
        crate::files::markdown::forget(&format!("{key}#code"));
        for light in [true, false] {
            if let Some(Drawn::Ready(image, _)) =
                DIAGRAMS.with(|d| d.borrow_mut().remove(&(key.to_string(), light)))
            {
                cx.drop_image(image, None);
            }
        }
    }
}

/// Places pictures as the `chat-visual` engine, and diagrams as the `chat-diagram` engine, for every mod `host`
/// loads.
pub fn register(host: &crate::mods::ModHost, source: FetchSource) {
    host.engines().register(
        "chat-visual",
        ChatVisualEngine {
            source: source.clone(),
            held: RefCell::default(),
        },
    );
    host.engines().register(
        "chat-diagram",
        ChatDiagramEngine {
            source,
            held: RefCell::default(),
        },
    );
}

#[cfg(test)]
mod tests {
    use super::*;

    fn png(w: u32, h: u32) -> Vec<u8> {
        let mut out = std::io::Cursor::new(Vec::new());
        image::RgbImage::from_pixel(w, h, image::Rgb([10, 200, 30]))
            .write_to(&mut out, image::ImageFormat::Png)
            .unwrap();
        out.into_inner()
    }

    #[test]
    fn pictures_are_decoded_at_display_size() {
        let size = |image: &RenderImage| {
            let s = image.size(0);
            (s.width.0 as u32, s.height.0 as u32)
        };
        // A large picture shrinks to the row's side, keeping its shape; a small one stays as it is.
        assert_eq!(
            size(&decode(&png(3000, 1500), ROW_SIDE).unwrap().0),
            (1024, 512)
        );
        assert_eq!(
            size(&decode(&png(3000, 1500), FULL_SIDE).unwrap().0),
            (3000, 1500)
        );
        assert_eq!(size(&decode(&png(40, 20), ROW_SIDE).unwrap().0), (40, 20));
        // An SVG with a script and a web picture in it draws, at twice its size within the side.
        let chart = br#"<svg xmlns="http://www.w3.org/2000/svg" width="300" height="150"><script>alert(1)</script><image href="http://127.0.0.1:9/x.png" width="10" height="10"/><rect width="300" height="150" fill="red"/></svg>"#;
        assert_eq!(size(&decode(chart, ROW_SIDE).unwrap().0), (600, 300));
        let wide = br#"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4000 1000"><rect width="4000" height="1000"/></svg>"#;
        assert_eq!(size(&decode(wide, ROW_SIDE).unwrap().0), (1024, 256));
        assert_eq!(
            decode(chart, FULL_SIDE).unwrap().1,
            (300., 150.),
            "an SVG's size in points"
        );
        assert_eq!(decode(&png(40, 20), FULL_SIDE).unwrap().1, (40., 20.));
        assert!(decode(b"<html>no</html>", ROW_SIDE).is_err());
        // Past 16 megapixels nothing is decoded.
        assert!(decode(&png(4097, 4096), ROW_SIDE).is_err());
        assert!(decode(&png(4096, 4096), ROW_SIDE).is_ok());
    }

    #[test]
    fn an_animated_gif_keeps_its_frames_within_the_pixel_cap() {
        let gif = |w: u32, h: u32, count: usize| {
            let mut out = vec![];
            let mut encoder = image::codecs::gif::GifEncoder::new(&mut out);
            for n in 0..count {
                let shade = (n * 40) as u8;
                let frame = image::RgbaImage::from_pixel(w, h, image::Rgba([shade, 0, 0, 255]));
                encoder.encode_frame(image::Frame::new(frame)).unwrap();
            }
            drop(encoder);
            out
        };
        assert_eq!(
            decode(&gif(30, 20, 3), ROW_SIDE).unwrap().0.frame_count(),
            3
        );
        assert_eq!(
            decode(&gif(30, 20, 1), ROW_SIDE).unwrap().0.frame_count(),
            1
        );
        // More frames than the cap holds: drawn still, its first frame.
        assert_eq!(
            decode(&gif(2048, 2048, 5), ROW_SIDE)
                .unwrap()
                .0
                .frame_count(),
            1
        );
    }

    #[test]
    fn a_picture_is_freed_only_when_its_last_window_lets_it_go() {
        let engine = || ChatVisualEngine {
            source: std::rc::Rc::new(|_: &App| None),
            held: RefCell::default(),
        };
        let (one, two) = (engine(), engine());
        one.hold("v9");
        one.hold("v9");
        two.hold("v9");
        assert!(!one.let_go("v9"), "the other window still draws it");
        assert!(!one.let_go("v9"), "let go once per window");
        assert!(two.let_go("v9"));
        assert!(!two.let_go("never"));
    }
    #[test]
    fn a_core_diagram_draws_without_a_font_through_the_sealed_path() {
        // What the core serves for a flowchart and a formula: paths only, so the client needs no font to draw them.
        for (lang, source) in [
            (
                perch_core::diagrams::Lang::Mermaid,
                "flowchart LR\n  A[Agent] --> B{Ready?}\n  B -->|yes| C[Picture]",
            ),
            (
                perch_core::diagrams::Lang::Math,
                r"x = \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}",
            ),
        ] {
            let svg =
                perch_core::diagrams::render(lang, perch_core::diagrams::Theme::Light, source)
                    .unwrap();
            let (image, (w, h)) = decode_diagram(svg.as_bytes()).unwrap();
            let size = image.size(0);
            // Drawn at twice its size for a Retina screen, its size in points its own.
            assert!(
                (size.width.0 as f32 / 2. - w).abs() <= 1.,
                "{source}: {size:?} for {w}"
            );
            assert!(
                (size.height.0 as f32 / 2. - h).abs() <= 1.,
                "{source}: {size:?} for {h}"
            );
            // Ink: the labels and glyphs are there with no font at all (BGRA, dark on transparent).
            let bytes = image.as_bytes(0).unwrap();
            let ink = bytes.chunks_exact(4).filter(|p| p[3] > 128).count();
            assert!(ink > 500, "{source} drew almost nothing ({ink} pixels)");
        }
    }

    #[test]
    fn a_large_diagram_is_decoded_within_its_pixel_cap() {
        let wide = br#"<svg xmlns="http://www.w3.org/2000/svg" width="4000" height="3000"><rect width="4000" height="3000" fill="red"/></svg>"#;
        let (image, natural) = decode_diagram(wide).unwrap();
        let size = image.size(0);
        assert_eq!(natural, (4000., 3000.), "its size in points stays its own");
        let pixels = size.width.0 as f32 * size.height.0 as f32;
        assert!(
            pixels <= DIAGRAM_PIXELS && pixels > DIAGRAM_PIXELS * 0.99,
            "{pixels} pixels"
        );
        // Rounding each side never takes a picture past the cap.
        for (w, h) in [
            (3002, 3000),
            (5000, 5000),
            (2049, 1025),
            (20000, 9),
            (1449, 1448),
        ] {
            let svg = format!(
                r#"<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}"><rect width="{w}" height="{h}"/></svg>"#
            );
            let size = decode_diagram(svg.as_bytes()).unwrap().0.size(0);
            let pixels = size.width.0 as f32 * size.height.0 as f32;
            assert!(pixels <= DIAGRAM_PIXELS, "{w}x{h}: {pixels} pixels");
        }
        // Nothing an SVG names is read: a file reference draws nothing, and the picture still draws.
        let named = br#"<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><image href="/etc/hosts" width="10" height="10"/></svg>"#;
        assert!(decode_diagram(named).is_ok());
    }

    #[test]
    fn a_refused_diagram_is_shown_as_its_code_behind_a_longer_fence() {
        assert_eq!(as_code("mermaid", "graph\nA"), "```mermaid\ngraph\nA\n```");
        assert_eq!(as_code("math", "x ``` y"), "````math\nx ``` y\n````");
    }
    /// A stand-in core that draws every formula, or refuses it as the core refuses a source, and counts the asks.
    struct Drawer {
        refuse: bool,
        /// How many asks fail before it draws (a core busy past the reply timeout, say).
        fails: usize,
        asked: std::sync::atomic::AtomicUsize,
    }

    impl crate::files::media::Fetch for Drawer {
        fn fetch(&self, _: &str, _: &str, _: u64) -> anyhow::Result<Vec<u8>> {
            anyhow::bail!("no files here")
        }
        fn fetch_diagram(&self, lang: &str, light: bool, source: &str) -> anyhow::Result<Vec<u8>> {
            if self.asked.fetch_add(1, std::sync::atomic::Ordering::SeqCst) < self.fails {
                anyhow::bail!("the core sent no answer");
            }
            if self.refuse {
                anyhow::bail!("the core refused the request: this block could not be drawn (422)");
            }
            assert_eq!(lang, "math");
            let theme = if light {
                perch_core::diagrams::Theme::Light
            } else {
                perch_core::diagrams::Theme::Dark
            };
            Ok(
                perch_core::diagrams::render(perch_core::diagrams::Lang::Math, theme, source)
                    .unwrap()
                    .as_bytes()
                    .to_vec(),
            )
        }
    }

    /// A window whose root draws one diagram slot in a 600 px wide message, and keeps where the slot was laid out.
    struct Slot {
        engine: std::rc::Rc<ChatDiagramEngine>,
        key: String,
        laid: std::rc::Rc<RefCell<Vec<gpui::Bounds<gpui::Pixels>>>>,
    }

    impl gpui::Render for Slot {
        fn render(
            &mut self,
            window: &mut Window,
            cx: &mut gpui::Context<Self>,
        ) -> impl IntoElement {
            use crate::mods::engines::EngineKind;
            let seen = self.laid.clone();
            div()
                .w(px(600.))
                .on_children_prepainted(move |bounds, _, _| *seen.borrow_mut() = bounds)
                .child(self.engine.draw(&self.key, window, cx))
        }
    }

    /// A slot draws the core's picture at its own size, or the formula's code when the core refuses it, never nothing;
    /// asks the core once either way; and lets go of all of it when its last holder does.
    #[gpui::test]
    fn a_diagram_slot_draws_the_cores_picture_or_its_code_and_asks_once(
        cx: &mut gpui::TestAppContext,
    ) {
        use crate::mods::engines::EngineKind;
        cx.update(gpui_base::init);
        for refuse in [false, true] {
            let drawer = Arc::new(Drawer {
                refuse,
                fails: 0,
                asked: Default::default(),
            });
            let core: Arc<dyn crate::files::media::Fetch> = drawer.clone();
            let engine = std::rc::Rc::new(ChatDiagramEngine {
                source: std::rc::Rc::new(move |_: &App| Some(core.clone())),
                held: RefCell::default(),
            });
            let formula = if refuse { "y^2" } else { "x^2" };
            let key = format!("math:{formula}");
            let laid = std::rc::Rc::new(RefCell::new(Vec::new()));
            let (_, window) = cx.add_window_view({
                let (engine, key, laid) = (engine.clone(), key.clone(), laid.clone());
                move |_, _| Slot { engine, key, laid }
            });
            for _ in 0..3 {
                window.update(|window, _| window.refresh());
                window.run_until_parked();
            }
            assert_eq!(drawer.asked.load(std::sync::atomic::Ordering::SeqCst), 1);
            assert_eq!(diagram_ready(&key), !refuse, "refused: {refuse}");
            let code = crate::files::markdown::documents()
                .iter()
                .any(|d| d == &format!("```math\n{formula}\n```"));
            assert_eq!(code, refuse, "a refused formula is shown as its code");
            let slot = laid
                .borrow()
                .first()
                .copied()
                .expect("the slot is laid out");
            let height = f32::from(slot.size.height);
            assert!(height > 8., "refused: {refuse}: {slot:?}");
            if !refuse {
                let natural = DIAGRAMS.with(|d| {
                    d.borrow().iter().find_map(|((k, _), drawn)| match drawn {
                        Drawn::Ready(_, natural) if *k == key => Some(*natural),
                        _ => None,
                    })
                });
                let (_, h) = natural.expect("a picture");
                assert!((height - h).abs() < 1., "drawn {height} px high for {h} pt");
                // The picture itself is painted at that size, not only a box kept for it.
                let picture = window
                    .debug_bounds("chat-diagram-picture")
                    .expect("the picture is painted");
                assert!(
                    (f32::from(picture.size.height) - h).abs() < 1.,
                    "{picture:?}"
                );
            } else {
                assert!(window.debug_bounds("chat-diagram-picture").is_none());
            }
            window.update(|_, cx| engine.release(&key, cx));
            assert!(!diagram_ready(&key));
            assert!(!crate::files::markdown::documents()
                .iter()
                .any(|d| d == &format!("```math\n{formula}\n```")));
        }
    }

    /// A stand-in core's engine for one window.
    fn engine_over(drawer: &Arc<Drawer>) -> std::rc::Rc<ChatDiagramEngine> {
        let core: Arc<dyn crate::files::media::Fetch> = drawer.clone();
        std::rc::Rc::new(ChatDiagramEngine {
            source: std::rc::Rc::new(move |_: &App| Some(core.clone())),
            held: RefCell::default(),
        })
    }

    type Laid = std::rc::Rc<RefCell<Vec<gpui::Bounds<gpui::Pixels>>>>;

    /// A window drawing one slot of `key`, and where the slot was laid out.
    fn slot_window(
        cx: &mut gpui::TestAppContext,
        engine: &std::rc::Rc<ChatDiagramEngine>,
        key: &str,
    ) -> (gpui::WindowHandle<Slot>, Laid) {
        let laid: Laid = Default::default();
        let (engine, key, seen) = (engine.clone(), key.to_string(), laid.clone());
        let window = cx.add_window(move |_, _| Slot {
            engine,
            key,
            laid: seen,
        });
        (window, laid)
    }

    /// Draws `window` until nothing is left to fetch.
    fn settle(cx: &mut gpui::TestAppContext, window: gpui::AnyWindowHandle) {
        for _ in 0..3 {
            cx.update_window(window, |_, window, _| window.refresh())
                .unwrap();
            cx.run_until_parked();
        }
    }

    /// When the last window drawing a block lets it go, another window showing the same block still draws it, from
    /// the key alone: nothing it needs went with the first window.
    #[gpui::test]
    fn a_block_one_window_lets_go_is_still_drawn_in_another(cx: &mut gpui::TestAppContext) {
        use crate::mods::engines::EngineKind;
        cx.update(gpui_base::init);
        let drawer = Arc::new(Drawer {
            refuse: false,
            fails: 0,
            asked: Default::default(),
        });
        let key = "math:a+b";
        let (first, second) = (engine_over(&drawer), engine_over(&drawer));
        let (a, _) = slot_window(cx, &first, key);
        settle(cx, a.into());
        assert!(diagram_ready(key));
        // The first window lets the block go (its message unmounted) and closes before the second draws.
        cx.update(|cx| first.release(key, cx));
        a.update(cx, |_, window, _| window.remove_window()).unwrap();
        cx.run_until_parked();
        let (b, laid) = slot_window(cx, &second, key);
        settle(cx, b.into());
        assert!(diagram_ready(key), "the second window draws the picture");
        let height = laid.borrow().first().map(|b| f32::from(b.size.height));
        assert!(height.is_some_and(|h| h > 8.), "{height:?}");
    }

    /// A fetch that failed (the core busy past the reply timeout, say) shows the code, then is asked for again by itself
    /// once RETRY_AFTER has passed: no other event redraws the window.
    #[gpui::test]
    fn a_failed_fetch_is_asked_again_by_itself_after_its_delay(cx: &mut gpui::TestAppContext) {
        cx.update(gpui_base::init);
        let drawer = Arc::new(Drawer {
            refuse: false,
            fails: 1,
            asked: Default::default(),
        });
        let key = "math:z^2";
        let (window, _) = slot_window(cx, &engine_over(&drawer), key);
        settle(cx, window.into());
        let asked = || drawer.asked.load(std::sync::atomic::Ordering::SeqCst);
        assert_eq!(asked(), 1);
        assert!(!diagram_ready(key), "its code, for now");
        cx.run_until_parked();
        assert_eq!(asked(), 1, "not before its time");
        cx.executor().advance_clock(RETRY_AFTER);
        cx.run_until_parked();
        assert_eq!(asked(), 2);
        assert!(diagram_ready(key));
    }

    /// A block longer than the core draws (its request line could not carry it either) is its code, never asked for.
    #[gpui::test]
    fn a_block_longer_than_the_core_draws_is_its_code_without_asking(
        cx: &mut gpui::TestAppContext,
    ) {
        cx.update(gpui_base::init);
        let drawer = Arc::new(Drawer {
            refuse: false,
            fails: 0,
            asked: Default::default(),
        });
        let key = format!(
            "math:{}",
            "x+".repeat(perch_core::diagrams::MAX_SOURCE_BYTES / 2 + 1)
        );
        let (window, laid) = slot_window(cx, &engine_over(&drawer), &key);
        settle(cx, window.into());
        assert_eq!(drawer.asked.load(std::sync::atomic::Ordering::SeqCst), 0);
        assert!(!diagram_ready(&key));
        let height = laid.borrow().first().map(|b| f32::from(b.size.height));
        assert!(height.is_some_and(|h| h > 8.), "the code card: {height:?}");
    }

    #[test]
    fn ten_diagrams_decode_within_their_pixel_caps() {
        let corpus = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../perch-core/tests/fixtures/diagrams");
        let (mut drawn, mut bytes) = (0, 0);
        for entry in std::fs::read_dir(&corpus).unwrap() {
            let path = entry.unwrap().path();
            let name = path.file_name().unwrap().to_string_lossy().into_owned();
            if !name.ends_with(".mmd") || name.starts_with("hostile") {
                continue;
            }
            let source = std::fs::read_to_string(&path).unwrap();
            let svg = perch_core::diagrams::render(
                perch_core::diagrams::Lang::Mermaid,
                perch_core::diagrams::Theme::Dark,
                &source,
            )
            .unwrap();
            let (image, (w, h)) = decode_diagram(svg.as_bytes()).unwrap();
            let size = image.size(0);
            let (pw, ph) = (size.width.0 as f32, size.height.0 as f32);
            assert!(
                pw * ph <= DIAGRAM_PIXELS * 1.01 && pw <= 2. * w + 1. && ph <= 2. * h + 1.,
                "{name}: {pw}x{ph} pixels for {w}x{h} points"
            );
            bytes += image.as_bytes(0).unwrap().len();
            drawn += 1;
        }
        assert_eq!(drawn, 10, "the ten corpus diagrams");
        println!("ten diagrams decoded: {:.1} MiB", bytes as f64 / 1048576.);
    }
}
