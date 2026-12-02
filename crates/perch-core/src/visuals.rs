//! What an agent may put into its conversation with `perch show` (`server/visuals.rs`), and the copies the core keeps.
//!
//! The type comes from the bytes, never the name: PNG, JPEG, GIF, WebP, or SVG (an XML document whose root is
//! `<svg`). An SVG may not name anything on this computer: every `href` is a fragment, a `data:` URL or a web
//! address, which neither client loads (a browser draws an SVG `<img>` without its subresources; the native client
//! reads only files, through usvg). A copy is taken at show time under `<data dir>/visuals/<session>/<id>` with its
//! SHA-256, so what the person sees is what the agent showed, and is served only if it still matches.
//!
//! Caps: a picture [`crate::uploads::MAX_PICTURE_BYTES`], an SVG [`MAX_SVG_BYTES`], an HTML page [`MAX_HTML_BYTES`],
//! a title [`MAX_TITLE_CHARS`], and per session [`MAX_PER_SESSION`] visuals or [`MAX_SESSION_BYTES`]
//! (`db/visuals.rs` checks them as it records). Deleting the session deletes its rows and its folder
//! (`HistoryDb::delete_session`).
//!
//! An HTML page (kind `html`, DECISIONS 2026-12-01) is UTF-8 text that starts `<!doctype html>` or `<html>`. It runs
//! only where a client opens it, in an opaque-origin sandbox with no network: [`HTML_CSP`], sent as a header by the
//! core (`server/visuals.rs`), never by the page. What a client is served is [`served_page`]: the page with Perch's
//! [bootstrap](BOOTSTRAP) put before its markup (after any doctype), the same bytes for every client, and each
//! `<script src="perch:<name>"></script>` replaced by Perch's own copy of that library ([`LIBRARIES`]), since a page
//! fetches nothing. A page that loads a script or stylesheet from anywhere else is refused when it is shown, with a
//! reason the agent can act on.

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
/// The largest HTML page shown (Orca's `NATIVE_CHAT_VISUAL_MAX_BYTES`): its own markup, scripts and data. Perch's
/// libraries, which the page names, are not counted.
pub const MAX_HTML_BYTES: u64 = 512 * 1024;

/// What a client shows in a page's place when the page is gone (its session deleted, say).
pub const MISSING_PAGE: &str =
    "<!doctype html><p style=\"font:13px -apple-system,system-ui,sans-serif;color:#888;\
text-align:center\">This page is no longer available.</p>";

/// What an HTML page may do, as the core sends it with the page: its own inline scripts and styles in an opaque-origin
/// sandbox (scripts only: no forms, popups, top navigation or same-origin access), pictures and fonts only from
/// `data:` or `blob:`, and no network at all (`webrtc 'block'` where a browser knows it; the [bootstrap](BOOTSTRAP)
/// takes WebRTC away where it does not, and the native view turns it off). Framed only by Perch's own page.
pub const HTML_CSP: &str = "sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline'; \
style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src 'none'; connect-src 'none'; frame-src 'none'; \
child-src 'none'; worker-src 'none'; object-src 'none'; manifest-src 'none'; form-action 'none'; base-uri 'none'; \
webrtc 'block'; frame-ancestors 'self'";

/// Perch's bootstrap, before a page's own markup: the policy again, as a `<meta>` (for a client that frames a `blob:`
/// copy, the phone through the relay, where no header arrives; a meta policy only adds to a header's, and cannot carry
/// `sandbox` or `frame-ancestors`, so the client's frame sets the sandbox), Perch's theme as CSS variables (dark,
/// and light where the client's frame asks for a light colour scheme), and a script that reports the page's height
/// (`{perch: "size", height}`) and asks for a pressed https link to another host to be opened (`{perch: "link",
/// href}`), to the client's frame (`top.postMessage`) or the native view (`window.ipc`). Any other link does nothing:
/// a page never navigates. The client trusts neither message: it clamps the height and opens a link only after a press,
/// once. Before any byte of the page, the script also takes WebRTC's constructors out of the page's window for good
/// (no policy governs WebRTC: neither browser knows `webrtc 'block'` yet), and removes every frame, object or embed
/// the page adds, in its document or in any shadow root it attaches, before the frame can load (a `srcdoc` frame is a
/// fresh window with constructors of its own, which no frame policy stops). Its watch uses the DOM's methods as they
/// were before the page ran; the parsers that would attach a shadow root it cannot see (`document.write`,
/// `setHTMLUnsafe` and the like) are gone, and [`served_page`] unspells the page's own declarative ones. DNS
/// prefetching is off.
pub const BOOTSTRAP: &str = concat!(
    r#"<meta http-equiv="Content-Security-Policy" content=""#,
    "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; \
media-src 'none'; connect-src 'none'; frame-src 'none'; child-src 'none'; worker-src 'none'; object-src 'none'; \
manifest-src 'none'; form-action 'none'; base-uri 'none'; webrtc 'block'",
    r#""><meta http-equiv="x-dns-prefetch-control" content="off">"#,
    "<style>:root{--background:#161616;--surface:#262626;--surface-2:#333333;--border:#3a3a3a;--foreground:#d8d8d8;\
--muted:#9b9b9b;--accent:#c8c8c8;--red:#df8c8c;--green:#7fb685;--yellow:#d3b46a;--blue:#7aa2d7;--mauve:#a993c9;\
--teal:#7fb8b8;--peach:#d39a6a;--font-sans:-apple-system,BlinkMacSystemFont,\"Segoe UI\",system-ui,sans-serif;\
--font-mono:ui-monospace,SFMono-Regular,\"SF Mono\",Menlo,Consolas,monospace}\
@media (prefers-color-scheme:light){:root{--background:#ffffff;--surface:#f3f3f3;--surface-2:#e8e8e8;\
--border:#d4d4d4;--foreground:#1f1f1f;--muted:#666666;--accent:#3d6fb6;--red:#b3261e;--green:#2e7d32;\
--yellow:#8a6d00;--blue:#1f5fbf;--mauve:#7b4fa8;--teal:#00796b;--peach:#b5541b}}</style>",
    "<script>(()=>{\"use strict\";\
for(const k of[\"RTCPeerConnection\",\"webkitRTCPeerConnection\",\"mozRTCPeerConnection\",\"RTCDataChannel\",\
\"RTCRtpSender\",\"RTCRtpReceiver\",\"RTCRtpTransceiver\",\"RTCIceCandidate\",\"RTCIceTransport\",\"RTCDtlsTransport\",\
\"RTCSctpTransport\",\"RTCSessionDescription\",\"RTCCertificate\",\"RTCDTMFSender\",\"RTCRtpScriptTransform\",\
\"RTCEncodedAudioFrame\",\"RTCEncodedVideoFrame\"])\
try{Object.defineProperty(window,k,{value:undefined,writable:false,enumerable:false,configurable:false})}catch(e){}\
const get=(p,k)=>Object.getOwnPropertyDescriptor(p,k).get,ap=Reflect.apply,blank=()=>Object.create(null),\
added=get(MutationRecord.prototype,\"addedNodes\"),len=get(NodeList.prototype,\"length\"),item=NodeList.prototype.item,\
typ=get(Node.prototype,\"nodeType\"),nm=get(Node.prototype,\"nodeName\"),rm=Element.prototype.remove,\
qsa=Element.prototype.querySelectorAll,watch=MutationObserver.prototype.observe,shadow=Element.prototype.attachShadow;\
const drop=(n)=>{if(ap(typ,n,[])!==1)return;const m=ap(nm,n,[]);\
if(m===\"IFRAME\"||m===\"FRAME\"||m===\"OBJECT\"||m===\"EMBED\")return ap(rm,n,[]);\
const l=ap(qsa,n,[\"iframe,frame,object,embed\"]);for(let i=ap(len,l,[])-1;i>=0;i--)ap(rm,ap(item,l,[i]),[])};\
const all=blank();all.childList=true;all.subtree=true;\
const frames=new MutationObserver((rs)=>{for(let i=0;i<rs.length;i++){const a=ap(added,rs[i],[]);\
for(let j=0;j<ap(len,a,[]);j++)drop(ap(item,a,[j]))}});ap(watch,frames,[document,all]);\
Object.defineProperty(Element.prototype,\"attachShadow\",{value:function attachShadow(o){const i=blank();\
i.mode=o&&o.mode;i.delegatesFocus=!!(o&&o.delegatesFocus);i.slotAssignment=o&&o.slotAssignment;\
const s=ap(shadow,this,[i]);ap(watch,frames,[s,all]);return s},writable:false,enumerable:true,configurable:false});\
for(const[p,k]of[[Element.prototype,\"setHTMLUnsafe\"],[Element.prototype,\"setHTML\"],[ShadowRoot.prototype,\"setHTMLUnsafe\"],\
[ShadowRoot.prototype,\"setHTML\"],[Document,\"parseHTMLUnsafe\"],[Document,\"parseHTML\"],[Document.prototype,\"write\"],\
[Document.prototype,\"writeln\"],[URL,\"createObjectURL\"]])delete p[k];\
const post=(m)=>{try{const ipc=window.ipc;if(ipc&&typeof ipc.postMessage===\"function\")\
ipc.postMessage(JSON.stringify(m));else if(window.top!==window)window.top.postMessage(m,\"*\")}catch(e){}};\
let last=0;const size=()=>{const h=Math.ceil(document.documentElement.scrollHeight);\
if(h!==last){last=h;post({perch:\"size\",height:h})}};\
try{new ResizeObserver(size).observe(document.documentElement)}catch(e){}\
addEventListener(\"load\",size);\
addEventListener(\"click\",(e)=>{if(e.button!==0)return;\
const a=e.composedPath().find((n)=>n instanceof Element&&n.matches(\"a[*|href],area[href]\"));if(!a)return;let u;\
try{u=new URL(a.getAttribute(\"href\")??a.getAttributeNS(\"http://www.w3.org/1999/xlink\",\"href\"),document.baseURI)}catch(x){return}\
const here=u.href.split(\"#\")[0]===location.href.split(\"#\")[0];if(here&&u.hash)return;e.preventDefault();\
if(!here&&u.host!==location.host&&u.protocol===\"https:\")\
post({perch:\"link\",href:u.href})},true)})();</script>",
);

/// Perch's libraries a page may name, `<script src="perch:<name>"></script>`, each put in its place when the page is
/// served: Chart.js, Mermaid (its tiny build: no mindmap or architecture diagrams, no math in labels, so a page that
/// uses it stays within the memory budget) and KaTeX (with its auto-render and its stylesheet, fonts inline). Versions and licences:
/// `assets/visual-libs/` (`scripts/vendor-visual-libs.mjs` refreshes them).
pub const LIBRARIES: [&str; 3] = ["chart.js", "mermaid.js", "katex.js"];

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
    if let Some(page) = html(bytes) {
        return page;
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
    "only PNG, JPEG, GIF, WebP and SVG pictures, and HTML pages that start with <!doctype html>, \
can be shown; make the chart as one of those";

/// The UTF-8 text of `bytes` with no byte order mark, if it is that.
fn utf8(bytes: &[u8]) -> Option<&str> {
    std::str::from_utf8(bytes.strip_prefix(b"\xEF\xBB\xBF").unwrap_or(bytes)).ok()
}

/// `text` past leading white space and comments.
fn past_comments(mut text: &str) -> &str {
    loop {
        text = text.trim_start();
        match text
            .strip_prefix("<!--")
            .and_then(|after| after.split_once("-->"))
        {
            Some((_, after)) => text = after,
            None => return text,
        }
    }
}

/// Whether `text` starts with `word` in any case, followed by white space, `>` or `/`.
fn opens(text: &str, word: &str) -> bool {
    text.get(..word.len())
        .is_some_and(|start| start.eq_ignore_ascii_case(word))
        && text[word.len()..].starts_with(|c: char| c.is_ascii_whitespace() || c == '>' || c == '/')
}

/// An HTML page's kind, or why it cannot be shown; None for bytes that are no HTML page.
fn html(bytes: &[u8]) -> Option<Result<Sniffed, String>> {
    let head = &bytes[..bytes.len().min(MAX_HTML_BYTES as usize)];
    // The start decides (a page's worth, which may end inside a character): `<!doctype html` or `<html` after comments,
    // however long they are.
    let start = String::from_utf8_lossy(head.strip_prefix(b"\xEF\xBB\xBF").unwrap_or(head));
    let start = past_comments(&start);
    if !opens(start, "<!doctype html") && !opens(start, "<html") {
        return None;
    }
    if bytes.len() as u64 > MAX_HTML_BYTES {
        return Some(Err(format!(
            "an HTML page is limited to {} KiB of its own; inline only small data, and name Perch's own libraries \
(<script src=\"perch:chart.js\"></script>, perch:mermaid.js, perch:katex.js) instead of copying them in",
            MAX_HTML_BYTES / 1024
        )));
    }
    let Some(text) = utf8(bytes) else {
        return Some(Err("an HTML page must be UTF-8 text".into()));
    };
    Some(loads_nothing(text).map(|()| Sniffed {
        kind: "html",
        mime: "text/html; charset=utf-8",
        width: None,
        height: None,
    }))
}

/// What is not markup, as a browser reads it: an HTML comment, or the text of an inline script, a style, a textarea
/// or a title (a tag written there, `"<!--"` in a script, is not the page's).
const NOT_MARKUP: &str = r#"(<!--(?:-?>|.*?--!?>)|<script\b[^>]*>.*?</script[\s/>]|<style\b[^>]*>.*?</style[\s/>]|<textarea\b[^>]*>.*?</textarea[\s/>]|<title\b[^>]*>.*?</title[\s/>])"#;

/// A character of a tag, a quoted value (which may hold a `>`) taken whole when it closes.
const TAG: &str = r#"(?:"[^"]*"|'[^']*'|[^>])"#;

/// `<script src=...>` (or an SVG script's `href` or `xlink:href`), with the address and whether the tag is a whole
/// `<script src="..."></script>` with nothing else in it (the one form Perch replaces); or what is
/// [not markup](NOT_MARKUP) (group 5).
/// ponytail: these scanners are regular expressions over the text, not an HTML tokenizer. A tag they misread is still
/// held by the page policy (no network), so a miss costs only the agent's reason; a tokenizer is the upgrade if one
/// misreads pages in practice.
fn script_sources() -> &'static regex::Regex {
    static SOURCES: std::sync::OnceLock<regex::Regex> = std::sync::OnceLock::new();
    SOURCES.get_or_init(|| {
        regex::Regex::new(&format!(
            r#"(?is)<script\b{TAG}*?[\s/](?:src|(?:xlink:)?href)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)){TAG}*>(\s*</script\s*>)?|{NOT_MARKUP}"#
        ))
        .expect("a valid pattern")
    })
}

/// A tag's `rel` value, if it has one.
fn rel_value(tag: &str) -> Option<&str> {
    static REL: std::sync::OnceLock<regex::Regex> = std::sync::OnceLock::new();
    let rel = REL.get_or_init(|| {
        regex::Regex::new(r#"(?is)[\s/]rel\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))"#)
            .expect("a valid pattern")
    });
    let found = rel.captures(tag)?;
    found
        .iter()
        .skip(1)
        .flatten()
        .next()
        .map(|value| value.as_str())
}

/// `<link ... href=...>` of a stylesheet, with its address; or what is [not markup](NOT_MARKUP) (group 4).
fn stylesheets() -> &'static regex::Regex {
    static SHEETS: std::sync::OnceLock<regex::Regex> = std::sync::OnceLock::new();
    SHEETS.get_or_init(|| {
        regex::Regex::new(&format!(
            r#"(?is)<link\b{TAG}*?[\s/]href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)){TAG}*>|{NOT_MARKUP}"#
        ))
        .expect("a valid pattern")
    })
}

fn address<'a>(found: &regex::Captures<'a>) -> &'a str {
    (1..=3)
        .find_map(|at| found.get(at))
        .map_or("", |m| m.as_str())
        .trim()
}

/// Whether a page names only what it can have: Perch's libraries by name, and no script or stylesheet from anywhere
/// else, since a page reaches no network. An actionable reason otherwise.
fn loads_nothing(text: &str) -> Result<(), String> {
    let offline = "a page shown in the chat has no network: put the script or stylesheet inline, or name one of \
Perch's libraries, <script src=\"perch:chart.js\"></script> (or perch:mermaid.js, perch:katex.js)";
    for found in script_sources().captures_iter(text) {
        if found.get(5).is_some() {
            continue; // not markup
        }
        let src = address(&found);
        let shown: String = src.chars().take(80).collect();
        match src.strip_prefix("perch:") {
            Some(name) if !LIBRARIES.contains(&name) => {
                return Err(format!(
                    "{shown:?} is not one of Perch's libraries; they are {}",
                    LIBRARIES.map(|name| format!("perch:{name}")).join(", ")
                ))
            }
            Some(_) if found.get(4).is_none() => {
                return Err(format!(
                    "write Perch's library as <script src={shown:?}></script>, with nothing else in the tag"
                ))
            }
            Some(_) => {}
            None => return Err(format!("this page loads the script {shown:?}; {offline}")),
        }
    }
    for found in stylesheets().captures_iter(text) {
        if found.get(4).is_some() {
            continue; // not markup
        }
        let tag = found.get(0).map_or("", |m| m.as_str()).to_ascii_lowercase();
        let sheet = rel_value(&tag).is_some_and(|rel| {
            rel.split_ascii_whitespace()
                .any(|kind| kind == "stylesheet")
        });
        if sheet && !address(&found).to_ascii_lowercase().starts_with("data:") {
            let shown: String = address(&found).chars().take(80).collect();
            return Err(format!(
                "this page loads the stylesheet {shown:?}; {offline}"
            ));
        }
    }
    Ok(())
}

/// Library `name`'s text, inflated once from the copy built into the core.
fn library(name: &str) -> Option<&'static str> {
    use std::sync::OnceLock;
    fn inflate(cell: &'static OnceLock<String>, gzipped: &[u8]) -> &'static str {
        cell.get_or_init(|| {
            let mut text = String::new();
            flate2::read::GzDecoder::new(gzipped)
                .read_to_string(&mut text)
                .expect("a library built into the core inflates");
            text
        })
    }
    static CHART: OnceLock<String> = OnceLock::new();
    static MERMAID: OnceLock<String> = OnceLock::new();
    static KATEX: OnceLock<String> = OnceLock::new();
    static KATEX_CSS: OnceLock<String> = OnceLock::new();
    Some(match name {
        "chart.js" => inflate(&CHART, include_bytes!("../assets/visual-libs/chart.js.gz")),
        "mermaid.js" => inflate(
            &MERMAID,
            include_bytes!("../assets/visual-libs/mermaid.js.gz"),
        ),
        "katex.js" => inflate(&KATEX, include_bytes!("../assets/visual-libs/katex.js.gz")),
        "katex.css" => inflate(
            &KATEX_CSS,
            include_bytes!("../assets/visual-libs/katex.css.gz"),
        ),
        _ => return None,
    })
}

/// What a client is served for HTML page `page` (as kept): a doctype and Perch's [`BOOTSTRAP`] before anything of the
/// page's (its policy then holds from the first byte the browser parses, however the page opens: an `<!-->` comment
/// ends where a browser ends it, not where a scan of ours would), then the page with each
/// `<script src="perch:<name>"></script>` replaced by that library. Each library goes in once, so a page that names
/// one again and again is served at most its own size and the libraries' once; a later tag is an empty script. A
/// doctype of the page's own, now after the bootstrap, is ignored, and a page without one is in standards mode too.
pub fn served_page(page: &[u8]) -> Vec<u8> {
    let text = String::from_utf8_lossy(page.strip_prefix(b"\xEF\xBB\xBF").unwrap_or(page));
    let text = unspelled(&text);
    let mut inlined = std::collections::HashSet::new();
    let markup = script_sources().replace_all(&text, |found: &regex::Captures| {
        let whole = found.get(0).map_or("", |m| m.as_str()).to_string();
        // A comment or a script's text stays as it is: a tag in it is not the page's, and its library goes where the
        // page names it.
        let Some(name) = address(found)
            .strip_prefix("perch:")
            .filter(|_| found.get(5).is_none())
        else {
            return whole;
        };
        match (found.get(4), library(name)) {
            (Some(_), Some(_)) if !inlined.insert(name.to_string()) => "<script></script>".into(),
            (Some(_), Some(code)) if name == "katex.js" => format!(
                "<style>{}</style><script>{code}</script>",
                library("katex.css").unwrap_or_default()
            ),
            (Some(_), Some(code)) => format!("<script>{code}</script>"),
            _ => whole,
        }
    });
    ["<!DOCTYPE html>", BOOTSTRAP, &markup]
        .concat()
        .into_bytes()
}

/// `page` with an invisible mark (U+200C, zero-width non-joiner) inside each word that would hide markup from the
/// bootstrap's watch or reach the network: a declarative shadow root's `shadowrootmode` (an attribute name, which no
/// character reference can spell, so the page's markup attaches none), and the connection hints `preconnect` and
/// `dns-prefetch`, which WebKit acts on whatever the page policy says. The mark may stand inside a script's name, so
/// `const shadowRootMode` stays one name (the same everywhere in the page) and the page's scripts still run; only a
/// DOM property of that name reads as unset. The libraries go in after, as they are.
/// ponytail: a scan of the whole text, not an HTML tokenizer (a script's foreign-content markup would slip past one
/// that skipped scripts). The hints are only the plain spelling a page means no harm by: one spelt with a character
/// reference, or built by a script, still connects on WebKit's web clients (accepted, DECISIONS 2026-12-01); the
/// native views turn WebKit's hints off instead.
fn unspelled(page: &str) -> std::borrow::Cow<'_, str> {
    static WORDS: std::sync::OnceLock<regex::Regex> = std::sync::OnceLock::new();
    let words = WORDS.get_or_init(|| {
        regex::Regex::new(r"(?i-u)shadowrootmode|preconnect|dns-prefetch").expect("a valid pattern")
    });
    words.replace_all(page, |found: &regex::Captures| {
        let word = &found[0];
        let cut = match word.len() {
            14 => 10,
            10 => 3,
            _ => 7,
        };
        format!("{}\u{200C}{}", &word[..cut], &word[cut..])
    })
}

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

        // HTML named .svg or .png is a page, never a picture: the bytes decide.
        for bytes in [
            &b"<!doctype html><html><svg></svg></html>"[..],
            b"\xEF\xBB\xBF <!-- made --> <HTML lang=en><body>hi</body></html>",
        ] {
            let page = sniff(bytes).unwrap();
            assert_eq!((page.kind, page.mime), ("html", "text/html; charset=utf-8"));
        }
        // Text, markup that is no whole page, an svg-looking name: none is shown.
        for bytes in [
            &b"<body>hi</body>"[..],
            b"<htmlx>",
            b"<!doctype htmlx>",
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

    /// A page of `len` bytes.
    fn page_of(len: usize) -> Vec<u8> {
        let mut page = b"<!doctype html><p>".to_vec();
        page.resize(len, b'x');
        page
    }

    #[test]
    fn refuses_html_over_512_kib() {
        assert_eq!(
            sniff(&page_of(MAX_HTML_BYTES as usize)).unwrap().kind,
            "html"
        );
        let error = sniff(&page_of(MAX_HTML_BYTES as usize + 1)).unwrap_err();
        assert!(
            error.contains("512 KiB") && error.contains("perch:chart.js"),
            "{error}"
        );
        let error = sniff(b"<!doctype html><p>\xff\xfe</p>").unwrap_err();
        assert!(error.contains("UTF-8"), "{error}");
    }

    #[test]
    fn puts_the_bootstrap_before_the_page_and_keeps_its_doctype() {
        let served = |page: &str| String::from_utf8(served_page(page.as_bytes())).unwrap();
        let page = "<!-- a chart -->\n<!DOCTYPE html>\n<html lang=\"en\"><head><title>t</title></head><body>hi</body></html>";
        assert_eq!(served(page), format!("<!DOCTYPE html>{BOOTSTRAP}{page}"));
        // No doctype: the same; a byte order mark is dropped (the header names UTF-8).
        assert_eq!(
            served("\u{FEFF}<html><p>x</p></html>"),
            format!("<!DOCTYPE html>{BOOTSTRAP}<html><p>x</p></html>")
        );
        // A comment a browser ends early (`<!-->`, `--!>`) leaves nothing of the page before the policy, so a copy served
        // without the header (the relay's `blob:`) has it before its first tag.
        for page in [
            "<!--><img src=\"http://127.0.0.1:9/x\">--><!doctype html><p>x</p>",
            "<!-- a --!><img src=\"http://127.0.0.1:9/x\"> -->\n<html><p>x</p></html>",
        ] {
            let out = served(page);
            assert!(
                out.starts_with(&format!("<!DOCTYPE html>{BOOTSTRAP}")),
                "{out}"
            );
            assert_eq!(
                out.find("<img"),
                Some("<!DOCTYPE html>".len() + BOOTSTRAP.len() + page.find("<img").unwrap())
            );
        }
        // The page's markup cannot come before the policy: it starts the document.
        assert!(BOOTSTRAP.starts_with("<meta http-equiv=\"Content-Security-Policy\""));
        // The meta policy is the header's, less what only a header can say.
        let meta = HTML_CSP
            .strip_prefix("sandbox allow-scripts; ")
            .and_then(|rest| rest.strip_suffix("; frame-ancestors 'self'"))
            .unwrap();
        assert!(
            BOOTSTRAP.contains(&format!("content=\"{meta}\">")),
            "{BOOTSTRAP}"
        );
        for word in [
            "connect-src 'none'",
            "form-action 'none'",
            "default-src 'none'",
        ] {
            assert!(HTML_CSP.contains(word));
        }
        assert!(!HTML_CSP.contains("allow-same-origin") && !HTML_CSP.contains("allow-forms"));
        // Theme variables, the size report and link requests, and nothing that navigates.
        for word in [
            "--background:",
            "--foreground:",
            "prefers-color-scheme:light",
            "perch:\"size\"",
            "perch:\"link\"",
            "window.ipc",
            // Links of any kind, before a handler of the page's can stop the click and let the frame navigate.
            "a[*|href],area[href]",
            // In the page's shadow roots too, and an SVG link's `xlink:href` (as Mermaid writes them).
            "e.composedPath().find(",
            "a.getAttributeNS(\"http://www.w3.org/1999/xlink\",\"href\")",
            // No `blob:` address of the page's own, which a relayed copy's frame may load.
            "[URL,\"createObjectURL\"]",
            "},true)",
            // A link to this page (`#`, `""`) or another of its host's is never asked for; only another host's is.
            "if(here&&u.hash)return",
            "if(!here&&u.host!==location.host&&u.protocol===\"https:\")",
            // No WebRTC for the page, for good, and no DNS prefetching.
            "Object.defineProperty(window,k,{value:undefined,writable:false,enumerable:false,configurable:false})",
            "\"RTCPeerConnection\",\"webkitRTCPeerConnection\"",
            "<meta http-equiv=\"x-dns-prefetch-control\" content=\"off\">",
            // Every frame the page adds goes before it loads, in a shadow root too; no parser that would hide one.
            "if(m===\"IFRAME\"||m===\"FRAME\"||m===\"OBJECT\"||m===\"EMBED\")return ap(rm,n,[])",
            "ap(watch,frames,[document,all])",
            "const s=ap(shadow,this,[i]);ap(watch,frames,[s,all]);return s",
            "[Document.prototype,\"write\"]",
            "[Element.prototype,\"setHTMLUnsafe\"]",
        ] {
            assert!(BOOTSTRAP.contains(word), "{word}");
        }
    }

    /// The web frames a relayed copy only if it starts as a page the core serves (`PAGE_START` in VisualFrame.tsx).
    #[test]
    fn the_web_knows_how_a_served_page_starts() {
        let web = include_str!("../../../packages/web/src/views/nativeChat/VisualFrame.tsx");
        let literal = web
            .split("export const PAGE_START = ")
            .nth(1)
            .and_then(|rest| rest.split(";\n").next())
            .expect("VisualFrame.tsx names PAGE_START");
        let start: String = serde_json::from_str(literal).expect("a plain string");
        assert!(start.contains("Content-Security-Policy"), "{start}");
        let served = String::from_utf8(served_page(b"<p>x</p>")).unwrap();
        assert!(served.starts_with(&start), "{served}");
    }

    /// A page's markup attaches no declarative shadow root (a tree the bootstrap's frame watch cannot see into) and
    /// names no connection hint, however it cases them; the libraries keep their words.
    #[test]
    fn a_page_spells_no_shadow_root_or_connection_hint() {
        let page = "<div><template ShadowRootMode=\"closed\"><iframe srcdoc=\"x\"></iframe></template></div>\
<link rel=\"PreConnect\" href=\"https://fonts.example\"><link rel=dns-prefetch href=//x.example>\
<script src=\"perch:mermaid.js\"></script><script>const shadowRootMode = 1; function onPreconnect() {}</script>";
        let out = String::from_utf8(served_page(page.as_bytes())).unwrap();
        for word in [
            "<template ShadowRoot\u{200C}Mode=\"closed\">",
            "rel=\"Pre\u{200C}Connect\"",
            "rel=dns-pre\u{200C}fetch",
            // A script's names keep working: the mark is a character a name may hold.
            "const shadowRoot\u{200C}Mode = 1; function onPre\u{200C}connect() {}",
        ] {
            assert!(out.contains(word), "{word}");
        }
        let page_part = &out[out.find("<div>").unwrap()..];
        let page_part = &page_part[..page_part.find("<script>").unwrap()];
        assert!(!page_part.to_ascii_lowercase().contains("shadowrootmode"));
        assert!(!page_part.to_ascii_lowercase().contains("preconnect"));
        // Mermaid names the attribute in its own code, which goes in unchanged.
        assert!(library("mermaid.js").unwrap().contains("shadowrootmode"));
        assert!(out.contains(library("mermaid.js").unwrap()));
    }

    /// A tag in a comment is not the page's: neither refused nor given the library; the page's own tag is. A script
    /// tag with `/` before `src` is a tag too, and a long comment before the doctype still opens a page.
    #[test]
    fn tags_in_comments_are_not_the_pages() {
        let page = "<!doctype html><!-- <script src=\"perch:chart.js\"></script> <script src=\"https://cdn.example/x.js\"></script> -->\
<script src=\"perch:chart.js\"></script><script>new Chart()</script>";
        assert_eq!(sniff(page.as_bytes()).unwrap().kind, "html");
        let out = String::from_utf8(served_page(page.as_bytes())).unwrap();
        assert!(
            out.contains("<!-- <script src=\"perch:chart.js\"></script>"),
            "the comment is as it was"
        );
        assert!(out.ends_with(&format!(
            "--><script>{}</script><script>new Chart()</script>",
            library("chart.js").unwrap()
        )));
        // A comment a browser ends at once (`<!-->`) hides nothing after it.
        let early = "<!doctype html><!--><script src=\"https://cdn.example/x.js\"></script>-->";
        assert!(sniff(early.as_bytes())
            .unwrap_err()
            .contains("loads the script"));
        let slash = "<!doctype html><script/src=\"https://cdn.example/x.js\"></script>";
        assert!(sniff(slash.as_bytes())
            .unwrap_err()
            .contains("loads the script"));
        // An inline script's text is not markup: `"<!--"` in it starts no comment, and a tag written in a string is
        // neither refused nor given a library.
        let scripted = "<!doctype html><script>const open = \"<!--\";</script><script src=\"perch:chart.js\"></script>\
<script>const s = '<script src=\"https://cdn.example/x.js\">'; const l = '<link rel=stylesheet href=x.css>'; const shut = \"-->\";</script>";
        assert_eq!(sniff(scripted.as_bytes()).unwrap().kind, "html");
        let out = String::from_utf8(served_page(scripted.as_bytes())).unwrap();
        assert!(out.contains(&format!(
            "const open = \"<!--\";</script><script>{}</script>",
            library("chart.js").unwrap()
        )));
        assert!(out.ends_with("const shut = \"-->\";</script>"));
        let banner = format!(
            "<!-- {} -->\n<!doctype html><p>x</p>",
            "licence ".repeat(1000)
        );
        assert_eq!(sniff(banner.as_bytes()).unwrap().kind, "html");
    }

    /// A page names Mermaid (3 MB) ten thousand times within its 512 KiB: it is served the library once.
    #[test]
    fn a_library_named_again_and_again_is_served_once() {
        let page = format!(
            "<!doctype html>{}",
            "<script src=\"perch:mermaid.js\"></script>".repeat(10_000)
        );
        assert!(page.len() as u64 <= MAX_HTML_BYTES);
        assert_eq!(sniff(page.as_bytes()).unwrap().kind, "html");
        let out = String::from_utf8(served_page(page.as_bytes())).unwrap();
        let mermaid = library("mermaid.js").unwrap();
        assert!(
            out.len() < page.len() + BOOTSTRAP.len() + mermaid.len() + 64,
            "{} bytes",
            out.len()
        );
        assert_eq!(out.matches(mermaid).count(), 1);
    }

    #[test]
    fn inlines_perch_libraries_and_refuses_other_scripts() {
        let page = "<!doctype html><script src=\"perch:chart.js\"></script><SCRIPT src='perch:katex.js' ></SCRIPT>\
<script>new Chart()</script>";
        assert_eq!(sniff(page.as_bytes()).unwrap().kind, "html");
        let out = String::from_utf8(served_page(page.as_bytes())).unwrap();
        assert!(
            !out.contains("perch:chart.js") && !out.contains("perch:katex.js"),
            "the libraries replace their tags"
        );
        assert!(out.contains(library("chart.js").unwrap()));
        assert!(out.contains(&format!(
            "<style>{}</style><script>{}</script>",
            library("katex.css").unwrap(),
            library("katex.js").unwrap()
        )));
        assert!(out.ends_with("<script>new Chart()</script>"));
        // A link that is not a stylesheet is not refused for naming the word.
        for page in [
            "<!doctype html><link rel=\"icon\" href=\"/stylesheets/icon.png\">",
            "<!doctype html><link rel=icon title='stylesheet demo' href=x.png>",
        ] {
            assert_eq!(sniff(page.as_bytes()).unwrap().kind, "html", "{page}");
        }
        // A `>` in a quoted value does not end the tag.
        let quoted = String::from_utf8(served_page(
            b"<!doctype html><script data-x=\"1>0\" src=\"perch:chart.js\"></script>",
        ))
        .unwrap();
        assert!(quoted.contains(library("chart.js").unwrap()));
        for (page, words) in [
            (
                "<!doctype html><script src=\"https://cdn.jsdelivr.net/npm/chart.js\"></script>",
                "no network",
            ),
            (
                "<!doctype html><script data-x=1 src=//cdn.example/x.js></script>",
                "no network",
            ),
            (
                "<!doctype html><svg><script href=\"https://cdn.example/d3.js\"></script></svg>",
                "no network",
            ),
            (
                "<!doctype html><svg><script xlink:href='//cdn.example/d3.js'/></svg>",
                "no network",
            ),
            (
                "<!doctype html><script data-note=\"a>b\" src=\"https://cdn.example/chart.js\"></script>",
                "no network",
            ),
            (
                "<!doctype html><link title='a>b' rel=stylesheet href=https://cdn.example/k.css>",
                "stylesheet",
            ),
            (
                "<!doctype html><link rel=\"stylesheet\" href=\"https://cdn.example/k.css\">",
                "stylesheet",
            ),
            (
                "<!doctype html><script src=\"perch:d3.js\"></script>",
                "not one of Perch's libraries",
            ),
            (
                "<!doctype html><script src=\"perch:chart.js\">alert(1)</script>",
                "nothing else in the tag",
            ),
        ] {
            let error = sniff(page.as_bytes()).unwrap_err();
            assert!(error.contains(words), "{page}: {error}");
        }
        // An icon or an inline stylesheet loads nothing to refuse; a data-src is no src.
        for page in [
            "<!doctype html><link rel=\"icon\" href=\"x.png\"><style>p{}</style>",
            "<!doctype html><link rel=stylesheet href=\"data:text/css,p{}\">",
            "<!doctype html><script data-src=\"https://x\">1</script>",
        ] {
            assert!(sniff(page.as_bytes()).is_ok(), "{page}");
        }
    }

    /// Each library can sit inside a `<script>` (or `<style>`) element as it is: it never closes the element, and any
    /// `<!--` in it is closed by `-->` before a `<script`, so the parser never stops reading it as one script.
    #[test]
    fn perch_libraries_are_safe_inside_their_element() {
        for name in LIBRARIES.iter().copied().chain(["katex.css"]) {
            let text = library(name).unwrap();
            let lower = text.to_ascii_lowercase();
            assert!(text.len() > 10_000, "{name}");
            assert!(
                !lower.contains("</script") && !lower.contains("</style"),
                "{name}"
            );
            let mut rest = lower.as_str();
            while let Some(at) = rest.find("<!--") {
                rest = &rest[at + 4..];
                let closed = rest.find("-->").unwrap_or(usize::MAX);
                let script = rest.find("<script").unwrap_or(usize::MAX);
                assert!(closed < script, "{name}: an open <!-- before <script");
            }
        }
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
