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
    // ponytail: one lock for every window, so pictures decode one after another and a waiting decode holds a
    // background thread. A small semaphore (two or three at once) or a dedicated decode queue would lift both.
    static ONE_AT_A_TIME: Mutex<()> = Mutex::new(());
    let _turn = ONE_AT_A_TIME
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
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

/// Places pictures as the `chat-visual` engine for every mod `host` loads.
pub fn register(host: &crate::mods::ModHost, source: FetchSource) {
    host.engines().register(
        "chat-visual",
        ChatVisualEngine {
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
}
