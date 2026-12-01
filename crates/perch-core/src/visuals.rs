//! What an agent may put into its conversation with `perch show` (`server/visuals.rs`), and the copies the core keeps.
//!
//! The type comes from the bytes, never the name: PNG, JPEG, GIF, WebP, or SVG (an XML document whose root is
//! `<svg`). An SVG may not name anything on this computer: every `href` is a fragment, a `data:` URL or a web
//! address, which neither client loads (a browser draws an SVG `<img>` without its subresources; the native client
//! reads only files, through usvg). A copy is taken at show time under `<data dir>/visuals/<session>/<id>` with its
//! SHA-256, so what the person sees is what the agent showed, and is served only if it still matches.
//!
//! Caps: a picture [`crate::uploads::MAX_PICTURE_BYTES`], an SVG [`MAX_SVG_BYTES`], a title [`MAX_TITLE_CHARS`],
//! and per session [`MAX_PER_SESSION`] visuals or [`MAX_SESSION_BYTES`] (`db/visuals.rs` checks them as it
//! records). Deleting the session deletes its rows and its folder (`HistoryDb::delete_session`).

use sha2::{Digest, Sha256};
use std::io::{self, Read};
use std::path::{Path, PathBuf};

pub use crate::uploads::MAX_PICTURE_BYTES;
/// The largest SVG shown.
pub const MAX_SVG_BYTES: u64 = 2 * 1024 * 1024;
/// The longest title, in characters.
pub const MAX_TITLE_CHARS: usize = 120;
/// Visuals one session keeps.
pub const MAX_PER_SESSION: u32 = 100;
/// Bytes one session keeps.
pub const MAX_SESSION_BYTES: u64 = 200 * 1024 * 1024;
/// The most pixels a picture may have (4096 × 4096): what a client decodes at once, at 4 bytes a pixel.
pub const MAX_PIXELS: u64 = 4096 * 4096;

/// What the bytes are.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Sniffed {
    /// `picture` or `svg`.
    pub kind: &'static str,
    pub mime: &'static str,
    pub width: Option<u32>,
    pub height: Option<u32>,
}

/// What `bytes` are, or why they cannot be shown, in words an agent can act on.
pub fn sniff(bytes: &[u8]) -> Result<Sniffed, String> {
    let picture = |mime, size: Option<(u32, u32)>, whole: bool| {
        // A file still being written (or damaged) would be kept and drawn as a broken picture: refused instead.
        let Some((w, h)) = size.filter(|_| whole) else {
            return Err(
                "this picture is cut short or damaged; show it once it is written in full".into(),
            );
        };
        if w as u64 * h as u64 > MAX_PIXELS {
            return Err(format!(
                "a {w} × {h} picture is too large; a picture is limited to 16 megapixels (4096 × 4096), so scale it down"
            ));
        }
        Ok(Sniffed {
            kind: "picture",
            mime,
            width: size.map(|s| s.0),
            height: size.map(|s| s.1),
        })
    };
    if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        return picture(
            "image/png",
            png_size(bytes),
            bytes.windows(8).any(|w| w == b"IEND\xAE\x42\x60\x82"),
        );
    }
    if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        // The main image's coded data, found by walking its segments (an embedded thumbnail is inside one), ends with
        // EOI, which never occurs inside coded data; an encoder may append anything after it.
        let scan = jpeg_segment(bytes, |marker| marker == 0xDA);
        let whole = scan.is_some_and(|at| bytes[at..].windows(2).any(|w| w == [0xFF, 0xD9]));
        return picture("image/jpeg", jpeg_size(bytes), whole);
    }
    if bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a") {
        return picture("image/gif", gif_size(bytes), gif_whole(bytes));
    }
    if bytes.len() >= 12 && &bytes[..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        let riff = u32::from_le_bytes(bytes[4..8].try_into().unwrap_or_default()) as usize;
        return picture("image/webp", webp_size(bytes), riff + 8 <= bytes.len());
    }
    let size = svg(bytes)?;
    Ok(Sniffed {
        kind: "svg",
        mime: "image/svg+xml",
        width: size.map(|s| s.0),
        height: size.map(|s| s.1),
    })
}

const NOT_SHOWN: &str =
    "only PNG, JPEG, GIF, WebP and SVG pictures can be shown; make the chart as one of those";

/// An SVG document's natural size, if its root says one; an error for anything that is not a whole SVG document or
/// that names something outside itself.
fn svg(bytes: &[u8]) -> Result<Option<(u32, u32)>, String> {
    let text = std::str::from_utf8(bytes.strip_prefix(b"\xEF\xBB\xBF").unwrap_or(bytes))
        .map_err(|_| NOT_SHOWN.to_string())?;
    // The prolog: the XML declaration, comments, processing instructions and a doctype with no internal subset
    // (one with entities is refused: they can expand without bound or hide an href).
    let mut rest = text.trim_start();
    loop {
        if let Some(after) = rest.strip_prefix("<?") {
            rest = after.split_once("?>").ok_or(NOT_SHOWN)?.1.trim_start();
        } else if let Some(after) = rest.strip_prefix("<!--") {
            rest = after.split_once("-->").ok_or(NOT_SHOWN)?.1.trim_start();
        } else if let Some(after) = rest.strip_prefix("<!DOCTYPE") {
            let (doctype, after) = after.split_once('>').ok_or(NOT_SHOWN)?;
            if doctype.contains('[') {
                return Err(
                    "an SVG with its own entities (a DOCTYPE with [...]) cannot be shown".into(),
                );
            }
            rest = after.trim_start();
        } else {
            break;
        }
    }
    let root = rest.strip_prefix("<svg").ok_or(NOT_SHOWN)?;
    if !root.starts_with(|c: char| c.is_whitespace() || c == '>' || c == '/') {
        return Err(NOT_SHOWN.into());
    }
    // Before the parse: a larger document is not read through only to be refused.
    if bytes.len() as u64 > MAX_SVG_BYTES {
        return Err(format!(
            "an SVG is limited to {} MiB",
            MAX_SVG_BYTES / 1024 / 1024
        ));
    }
    // The whole document, as the clients will read it: a truncated or malformed file is refused here rather than
    // shown as a blank box.
    let options = roxmltree::ParsingOptions {
        allow_dtd: true,
        ..Default::default()
    };
    let document = roxmltree::Document::parse_with_options(text, options).map_err(|error| {
        format!(
            "this SVG is not a complete XML document ({error}); write it out in full, then show it"
        )
    })?;
    let svg = document.root_element();
    if svg.tag_name().namespace() != Some(SVG_NS) {
        return Err(format!(
            "an SVG needs xmlns=\"{SVG_NS}\" on its <svg> element to be drawn"
        ));
    }
    let named = document
        .descendants()
        .flat_map(|node| node.attributes())
        .filter(|attribute| attribute.name() == "href")
        .map(|attribute| attribute.value())
        .find(|href| !inert(href));
    if let Some(href) = named {
        let shown: String = href.chars().take(80).collect();
        return Err(format!(
            "an SVG shown in the chat cannot name files ({shown:?}); embed pictures as data: URLs"
        ));
    }
    Ok(svg_size(&svg))
}

const SVG_NS: &str = "http://www.w3.org/2000/svg";

/// Whether an `href` names nothing a client would read: a fragment, inline data, or a web address (neither client
/// fetches one for a picture).
fn inert(href: &str) -> bool {
    let lower = href.trim().to_ascii_lowercase();
    ["#", "data:", "http://", "https://"]
        .iter()
        .any(|prefix| lower.starts_with(prefix))
}

/// The root's `width` and `height` in pixels (plain numbers or `px`), else its `viewBox`'s.
fn svg_size(svg: &roxmltree::Node) -> Option<(u32, u32)> {
    let pixels = |value: &str| {
        let value = value.trim();
        let number: f64 = value
            .strip_suffix("px")
            .unwrap_or(value)
            .trim()
            .parse()
            .ok()?;
        (number.is_finite() && number >= 1.).then(|| number.round().min(u32::MAX as f64) as u32)
    };
    let size = |w: Option<&str>, h: Option<&str>| pixels(w?).zip(pixels(h?));
    if let Some(size) = size(svg.attribute("width"), svg.attribute("height")) {
        return Some(size);
    }
    let view: Vec<&str> = svg
        .attribute("viewBox")?
        .split(|c: char| c.is_whitespace() || c == ',')
        .filter(|part| !part.is_empty())
        .collect();
    let [_, _, w, h] = view[..] else { return None };
    size(Some(w), Some(h))
}

fn be16(bytes: &[u8], at: usize) -> Option<u32> {
    Some(u16::from_be_bytes(bytes.get(at..at + 2)?.try_into().ok()?) as u32)
}

fn le16(bytes: &[u8], at: usize) -> Option<u32> {
    Some(u16::from_le_bytes(bytes.get(at..at + 2)?.try_into().ok()?) as u32)
}

fn le24(bytes: &[u8], at: usize) -> Option<u32> {
    let b = bytes.get(at..at + 3)?;
    Some(b[0] as u32 | (b[1] as u32) << 8 | (b[2] as u32) << 16)
}

fn png_size(bytes: &[u8]) -> Option<(u32, u32)> {
    (bytes.get(12..16)? == b"IHDR").then_some(())?;
    let word = |at: usize| Some(u32::from_be_bytes(bytes.get(at..at + 4)?.try_into().ok()?));
    Some((word(16)?, word(20)?))
}

fn gif_size(bytes: &[u8]) -> Option<(u32, u32)> {
    Some((le16(bytes, 6)?, le16(bytes, 8)?))
}

fn webp_size(bytes: &[u8]) -> Option<(u32, u32)> {
    match bytes.get(12..16)? {
        b"VP8 " => Some((le16(bytes, 26)? & 0x3FFF, le16(bytes, 28)? & 0x3FFF)),
        b"VP8L" => {
            let b = bytes.get(21..25)?;
            let (b0, b1, b2, b3) = (b[0] as u32, b[1] as u32, b[2] as u32, b[3] as u32);
            Some((
                1 + (b0 | (b1 & 0x3F) << 8),
                1 + (b1 >> 6 | b2 << 2 | (b3 & 0x0F) << 10),
            ))
        }
        b"VP8X" => Some((1 + le24(bytes, 24)?, 1 + le24(bytes, 27)?)),
        _ => None,
    }
}

fn jpeg_size(bytes: &[u8]) -> Option<(u32, u32)> {
    let frame = |marker| matches!(marker, 0xC0..=0xCF) && !matches!(marker, 0xC4 | 0xC8 | 0xCC);
    let at = jpeg_segment(bytes, frame)?;
    Some((be16(bytes, at + 5)?, be16(bytes, at + 3)?))
}

/// Where the first JPEG segment whose marker `wanted` accepts starts (just past the marker), walking from the start.
fn jpeg_segment(bytes: &[u8], wanted: impl Fn(u8) -> bool) -> Option<usize> {
    let mut at = 2;
    loop {
        while *bytes.get(at)? != 0xFF {
            at += 1;
        }
        while *bytes.get(at)? == 0xFF {
            at += 1;
        }
        let marker = *bytes.get(at)?;
        at += 1;
        if wanted(marker) {
            return Some(at);
        }
        if !matches!(marker, 0xD0..=0xD9 | 0x01) {
            at += (be16(bytes, at)? as usize).max(2);
        }
    }
}

/// Whether a GIF's blocks run, whole, to its trailer (`;`); what follows the trailer does not matter.
fn gif_whole(bytes: &[u8]) -> bool {
    let table = |flags: u8| {
        if flags & 0x80 == 0 {
            0
        } else {
            3usize << ((flags & 7) + 1)
        }
    };
    // Past the sub-blocks starting at `at`: each is a size byte and that many bytes, a zero size the last.
    let sub_blocks = |mut at: usize| -> Option<usize> {
        loop {
            let size = *bytes.get(at)? as usize;
            at += 1 + size;
            if size == 0 {
                return Some(at);
            }
        }
    };
    let walk = || -> Option<()> {
        let mut at = 13 + table(*bytes.get(10)?);
        loop {
            at = match *bytes.get(at)? {
                0x3B => return Some(()),
                // An extension: its label, then sub-blocks.
                0x21 => sub_blocks(at + 2)?,
                // An image: a 10-byte descriptor, its colour table, the LZW code size, then sub-blocks.
                0x2C => sub_blocks(at + 11 + table(*bytes.get(at + 9)?))?,
                _ => return None,
            };
        }
    };
    walk().is_some()
}

/// The title as it is kept: the agent's, trimmed, else the file's name; at most [`MAX_TITLE_CHARS`], any control or
/// formatting character written out (`crate::visible_text`).
pub fn title(given: Option<&str>, file_name: &str) -> Result<String, String> {
    use crate::visible_text::visible;
    match given.map(str::trim).filter(|t| !t.is_empty()) {
        // Counted as kept: a control character counts as its written-out form.
        Some(title) if visible(title).chars().count() > MAX_TITLE_CHARS => Err(format!(
            "a title is at most {MAX_TITLE_CHARS} characters, a control character counting as its written-out form"
        )),
        Some(title) => Ok(visible(title)),
        None => Ok(visible(file_name).chars().take(MAX_TITLE_CHARS).collect()),
    }
}

/// The bytes of the regular file `relative` under `root`, at most [`MAX_PICTURE_BYTES`]. It is opened by walking
/// down from `root` with no link followed at any step (`FileService`), so a folder swapped for a link after the path
/// was checked is refused, not read.
pub fn read_source(root: &Path, relative: &str) -> Result<Vec<u8>, String> {
    use crate::filesystem::{FileService, FsError};
    let unreadable = || format!("{relative} cannot be read");
    let (file, metadata) = FileService::new(root)
        .and_then(|files| files.open_content(relative))
        .map_err(|error| match error {
            FsError::NotRegularFile { .. } => format!("{relative} is not a file"),
            _ => unreadable(),
        })?;
    let too_large = || {
        format!(
            "a picture is limited to {} MiB",
            MAX_PICTURE_BYTES / 1024 / 1024
        )
    };
    if metadata.size > MAX_PICTURE_BYTES {
        return Err(too_large());
    }
    let mut bytes = Vec::new();
    file.take(MAX_PICTURE_BYTES + 1)
        .read_to_end(&mut bytes)
        .map_err(|_| unreadable())?;
    if bytes.len() as u64 > MAX_PICTURE_BYTES {
        return Err(too_large());
    }
    Ok(bytes)
}

pub fn sha256_hex(bytes: &[u8]) -> String {
    Sha256::digest(bytes)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

/// A session's folder of copies under `root` (`<data dir>/visuals`). None for an id that is not a plain name.
pub fn session_dir(root: &Path, session: &str) -> Option<PathBuf> {
    let plain = |name: &str| {
        !name.is_empty()
            && name.len() <= 128
            && name
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_'))
    };
    plain(session).then(|| root.join(session))
}

/// Keeps `bytes` as visual `id` of `session`, private to this user, never over an earlier copy.
pub fn write_copy(root: &Path, session: &str, id: &str, bytes: &[u8]) -> io::Result<PathBuf> {
    use std::io::Write;
    use std::os::unix::fs::{DirBuilderExt, OpenOptionsExt};
    let invalid = || io::Error::new(io::ErrorKind::InvalidInput, "not a plain id");
    let dir = session_dir(root, session).ok_or_else(invalid)?;
    let path = session_dir(&dir, id).ok_or_else(invalid)?;
    std::fs::DirBuilder::new()
        .recursive(true)
        .mode(0o700)
        .create(&dir)?;
    let mut file = std::fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .mode(0o600)
        .open(&path)?;
    // A copy that could not be written whole is not left behind with no row naming it.
    if let Err(error) = file.write_all(bytes).and_then(|()| file.sync_all()) {
        let _ = std::fs::remove_file(&path);
        return Err(error);
    }
    Ok(path)
}

/// The copy of visual `id`, if it is still exactly what was shown (`sha256`).
pub fn read_copy(root: &Path, session: &str, id: &str, sha256: &str) -> Option<Vec<u8>> {
    let dir = session_dir(root, session)?;
    session_dir(&dir, id)?;
    let bytes = read_source(&dir, id).ok()?;
    (sha256_hex(&bytes) == sha256).then_some(bytes)
}

/// Removes a session's copies. A missing folder is not an error.
pub fn remove_session(root: &Path, session: &str) {
    if let Some(dir) = session_dir(root, session) {
        let _ = std::fs::remove_dir_all(dir);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const PNG: &[u8] = b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR\0\0\x02\x80\0\0\x01\xe0\x08\x06\0\0\0\0\0\0\0IEND\xAE\x42\x60\x82";

    #[test]
    fn sniffs_the_type_and_refuses_renamed_html() {
        let png = sniff(PNG).unwrap();
        assert_eq!(
            (png.kind, png.mime, png.width, png.height),
            ("picture", "image/png", Some(640), Some(480))
        );
        assert_eq!(
            sniff(b"GIF89a\x10\0\x20\0\0\0\0\x2C\0\0\0\0\x10\0\x20\0\0\x02\x02\x44\x01\0;")
                .unwrap()
                .width,
            Some(16)
        );
        let jpeg = [
            0xFF, 0xD8, 0xFF, 0xE0, 0, 4, 0, 0, 0xFF, 0xC0, 0, 11, 8, 0, 30, 0, 40, 1, 1, 0x11, 0,
            0xFF, 0xDA, 0, 2, 0x12, 0xFF, 0xD9,
        ];
        let jpeg_bytes = jpeg;
        let jpeg = sniff(&jpeg_bytes).unwrap();
        assert_eq!(
            (jpeg.mime, jpeg.width, jpeg.height),
            ("image/jpeg", Some(40), Some(30))
        );
        let mut webp = b"RIFF\0\0\0\0WEBPVP8X\0\0\0\0\0\0\0\0".to_vec();
        webp.extend([99, 0, 0, 49, 0, 0]);
        assert_eq!(sniff(&webp).unwrap().width, Some(100));
        assert_eq!(sniff(&webp).unwrap().height, Some(50));
        // Bytes an encoder appended after the end marker are no harm.
        for bytes in [
            [PNG, b"trailer"].concat(),
            [&jpeg_bytes[..], &[0xFF, 0, 7]].concat(),
            // A motion photo: a video after EOI, holding a scan marker with no EOI after it.
            [
                &jpeg_bytes[..],
                &[0, 0, 0x18, b'f', b't', b'y', b'p', 0xFF, 0xDA, 1, 2],
            ]
            .concat(),
            b"GIF89a\x10\0\x20\0\0\0\0\x2C\0\0\0\0\x10\0\x20\0\0\x02\x02\x44\x01\0;\n#meta"
                .to_vec(),
        ] {
            assert!(sniff(&bytes).is_ok(), "{bytes:?}");
        }
        // A picture cut short (still being written) or whose size cannot be read is refused.
        for bytes in [
            &PNG[..PNG.len() - 12],
            &PNG[..8],
            &jpeg_bytes[..jpeg_bytes.len() - 2],
            b"GIF89a\x10\0\x20\0",
            // Cut inside its image data, at a byte that happens to be the trailer's.
            b"GIF89a\x10\0\x20\0\0\0\0\x2C\0\0\0\0\x10\0\x20\0\0\x02\x02\x44;",
            b"GIF89a\x10\0\x20\0\0\0\0\x2C\0\0\0\0\x10\0\x20\0\0\x02\x02\x44\x01\0",
            b"RIFF\xE8\x03\0\0WEBPVP8X\0\0\0\0\0\0\0\0c\0\x001\0\0",
        ] {
            let error = sniff(bytes).unwrap_err();
            assert!(error.contains("cut short"), "{error}");
        }

        let svg = sniff(
            b"\xEF\xBB\xBF<?xml version=\"1.0\"?>\n<!-- made by hand -->\n<!DOCTYPE svg PUBLIC \"-//W3C//DTD SVG 1.1//EN\" \"http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd\">\n<svg xmlns=\"http://www.w3.org/2000/svg\" xmlns:xlink=\"http://www.w3.org/1999/xlink\" viewBox=\"0 0 300 150\"><script>alert(1)</script><image href=\"http://example.com/x.png\"/><use xlink:href=\"#a\"/><image href=\"data:image/png;base64,AA==\"/></svg>",
        )
        .unwrap();
        assert_eq!(
            (svg.kind, svg.mime, svg.width, svg.height),
            ("svg", "image/svg+xml", Some(300), Some(150))
        );
        assert_eq!(
            sniff(b"<svg xmlns='http://www.w3.org/2000/svg' width='64px' height=\"32\" viewBox=\"0 0 1 1\"/>")
                .unwrap()
                .width,
            Some(64)
        );

        // HTML named .svg or .png, text, a renamed page with an svg inside: the bytes decide, and they are no picture.
        for bytes in [
            &b"<!doctype html><html><svg></svg></html>"[..],
            b"<html><body>hi</body></html>",
            b"<svgx/>",
            b"hello",
            b"",
            b"\xff\xfe<\0s\0v\0g\0",
        ] {
            let error = sniff(bytes).unwrap_err();
            assert!(error.contains("PNG, JPEG, GIF, WebP and SVG"), "{error}");
        }
        // An SVG that names a file on this computer, however it is written, or brings its own entities.
        let named = |inner: &str| {
            format!("<svg xmlns='http://www.w3.org/2000/svg' xmlns:x='http://www.w3.org/1999/xlink'>{inner}</svg>")
        };
        for inner in [
            "<image href=\"/etc/hosts.png\"/>",
            "<image x:href = 'file:///Users/me/x.png'/>",
            "<image href=\"&#47;Users/me/x.png\"/>",
            "<g><image href=\"secret.png\"/></g>",
            "<feImage xmlns:other='urn:x' other:href='/Users/me/x.png'/>",
        ] {
            let error = sniff(named(inner).as_bytes()).unwrap_err();
            assert!(error.contains("cannot name files"), "{inner}: {error}");
        }
        assert!(sniff(b"<!DOCTYPE svg [<!ENTITY a \"/etc\">]><svg/>").is_err());
        // Not a whole SVG document: cut short, malformed, or an svg element in no SVG namespace.
        for (bytes, words) in [
            (
                &b"<svg xmlns='http://www.w3.org/2000/svg'><rect"[..],
                "not a complete XML document",
            ),
            (
                b"<svg xmlns='http://www.w3.org/2000/svg'>",
                "not a complete XML document",
            ),
            (
                b"<svg xmlns='http://www.w3.org/2000/svg'><g></svg>",
                "not a complete XML document",
            ),
            (b"<svg viewBox='0 0 1 1'/>", "xmlns"),
            (b"<svg xmlns='urn:other'/>", "xmlns"),
        ] {
            let error = sniff(bytes).unwrap_err();
            assert!(
                error.contains(words),
                "{}: {error}",
                String::from_utf8_lossy(bytes)
            );
        }
    }

    #[test]
    fn refuses_past_the_size_and_title_caps() {
        let svg_of = |len: usize| {
            let (head, tail) = (
                b"<svg xmlns=\"http://www.w3.org/2000/svg\">".to_vec(),
                b"</svg>",
            );
            let mut svg = head;
            svg.resize(len - tail.len(), b' ');
            svg.extend(tail);
            svg
        };
        assert!(sniff(&svg_of(MAX_SVG_BYTES as usize + 1))
            .unwrap_err()
            .contains("2 MiB"));
        assert!(sniff(&svg_of(MAX_SVG_BYTES as usize)).is_ok());
        // A picture past 16 megapixels, which a client would hold at 4 bytes a pixel.
        let mut huge = PNG.to_vec();
        huge[16..24].copy_from_slice(&[0, 0, 0x13, 0x88, 0, 0, 0x13, 0x88]);
        assert!(sniff(&huge).unwrap_err().contains("5000 × 5000"));
        huge[16..24].copy_from_slice(&[0, 0, 0x10, 0, 0, 0, 0x10, 0]);
        assert!(sniff(&huge).is_ok());

        let dir = std::env::temp_dir().join(format!("perch-visual-read-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let file = dir.join("big.png");
        std::fs::File::create(&file)
            .unwrap()
            .set_len(MAX_PICTURE_BYTES + 1)
            .unwrap();
        assert!(read_source(&dir, "big.png").unwrap_err().contains("10 MiB"));
        std::fs::File::create(&file)
            .unwrap()
            .set_len(MAX_PICTURE_BYTES)
            .unwrap();
        assert_eq!(
            read_source(&dir, "big.png").unwrap().len() as u64,
            MAX_PICTURE_BYTES
        );
        std::fs::create_dir(dir.join("sub")).unwrap();
        assert!(read_source(&dir, "sub").unwrap_err().contains("not a file"));
        std::os::unix::fs::symlink(&file, dir.join("link.png")).unwrap();
        assert!(
            read_source(&dir, "link.png").is_err(),
            "a link is not followed"
        );
        // Nor a folder on the way that is a link (one swapped in after the path was checked reads nothing).
        std::os::unix::fs::symlink(&dir, dir.join("sub/away")).unwrap();
        assert!(read_source(&dir, "sub/away/big.png").is_err());
        let _ = std::fs::remove_dir_all(&dir);

        assert_eq!(title(None, "chart.png").unwrap(), "chart.png");
        assert_eq!(title(Some("  "), "chart.png").unwrap(), "chart.png");
        assert_eq!(
            title(Some("Latency\u{202E}by region\n"), "x").unwrap(),
            "Latency\\u{202E}by region"
        );
        assert!(title(Some(&"é".repeat(MAX_TITLE_CHARS)), "x").is_ok());
        assert!(title(Some(&"é".repeat(MAX_TITLE_CHARS + 1)), "x").is_err());
        assert!(title(Some(&"\u{202E}".repeat(MAX_TITLE_CHARS)), "x").is_err());
        assert_eq!(
            title(None, &"\u{202E}".repeat(MAX_TITLE_CHARS))
                .unwrap()
                .chars()
                .count(),
            MAX_TITLE_CHARS
        );
        assert_eq!(
            title(None, &"n".repeat(200)).unwrap().chars().count(),
            MAX_TITLE_CHARS
        );
    }

    #[test]
    fn a_copy_is_served_only_while_it_matches_what_was_shown() {
        let root = std::env::temp_dir().join(format!("perch-visual-copy-{}", uuid::Uuid::new_v4()));
        let sha = sha256_hex(PNG);
        let path = write_copy(&root, "s1", "v1", PNG).unwrap();
        assert!(
            write_copy(&root, "s1", "v1", PNG).is_err(),
            "never over an earlier copy"
        );
        assert!(write_copy(&root, "../s2", "v1", PNG).is_err());
        assert!(write_copy(&root, "s1", "../v2", PNG).is_err());
        assert_eq!(read_copy(&root, "s1", "v1", &sha).as_deref(), Some(PNG));
        std::fs::write(&path, b"changed").unwrap();
        assert_eq!(read_copy(&root, "s1", "v1", &sha), None);
        remove_session(&root, "s1");
        assert!(!root.join("s1").exists());
        let _ = std::fs::remove_dir_all(&root);
    }
}
