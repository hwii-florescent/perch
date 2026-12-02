//! A Markdown file's rendered preview: the `markdown` engine kind behind the native `MarkdownPreview`.
//!
//! The screen side (the scrolling region, its test id, the size notice, the web's `.file-markdown` box) is
//! `MarkdownPreview` in `@perch/sdk`; the document itself is drawn here by gpui-base's `TextView`, which parses on a
//! background thread, lays out only the blocks in view and wraps text with its inline code, links and emphasis. The
//! runtime's own elements could not: it has no inline formatting (a sentence with a `code` span became a row that
//! never wraps), and a long document was thousands of React elements, lexed and described in script past its time
//! budget.
//!
//! The web's sanitiser rules (`renderFilePreview` in `packages/web/src/markdown.ts`) hold: nothing is fetched (every
//! image source is refused, and a Markdown image is drawn as the web's text placeholder `[image: alt] url`), and a
//! link opens only on a click and only for an absolute http(s) address (`link.open`).
//!
//! `perch-markdown`: `show(key, text)` gives key `key` its document; `release(key)` forgets it.

use crate::mods::ModHost;
use gpui::{
    div, prelude::*, px, AnyElement, App, Hsla, ImageCacheError, ImageSource, SharedString, Window,
};
use gpui_base::text::{TextView, TextViewStyle};
use gpui_shell::{HostModule, HostValue};
use std::cell::RefCell;
use std::collections::HashMap;
use std::sync::Arc;

/// The app's line height (`body` in the web's `base.css`).
const LINE_HEIGHT: f32 = 1.3;

const DECLARATIONS: &str = "export function show(key: string, text: string): void;
export function release(key: string): void;";

thread_local! {
    /// The document of each key, as drawn (images already placeholders).
    static DOCUMENTS: RefCell<HashMap<String, SharedString>> = RefCell::new(HashMap::new());
}

/// Every document held now (for tests: what the previews on screen draw).
pub fn documents() -> Vec<String> {
    DOCUMENTS.with(|d| d.borrow().values().map(ToString::to_string).collect())
}

/// The web's text for an image it does not load (`placeholder` in `markdown.ts`): `[image: alt] url`.
fn placeholder(alt: &str, url: &str) -> String {
    let shown = if url.starts_with("data:") {
        "data URL".to_string()
    } else if url.chars().count() > 200 {
        format!("{}…", url.chars().take(200).collect::<String>())
    } else {
        url.to_string()
    };
    let mut text = String::from("[image");
    if !alt.is_empty() {
        text.push_str(": ");
        text.push_str(alt);
    }
    text.push(']');
    if !shown.is_empty() {
        text.push(' ');
        text.push_str(&shown);
    }
    text
}

/// `text` with every inline image `![alt](url "title")` outside code replaced by its placeholder, as an inline code
/// span (the web's dashed placeholder box, drawn in the preview's code style).
/// ponytail: a line scan, not a parse: a reference image (`![alt][ref]`) or one split over lines keeps its Markdown
/// and draws nothing (no source loads); a full parse on the background thread would place those too.
pub fn with_placeholders(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut fence: Option<(char, usize)> = None;
    for line in text.split_inclusive('\n') {
        let trimmed = line.trim_start_matches(' ');
        let indent = line.len() - trimmed.len();
        let run = |c: char| trimmed.chars().take_while(|&x| x == c).count();
        let mark = ['`', '~']
            .into_iter()
            .map(|c| (c, run(c)))
            .find(|&(_, n)| n >= 3 && indent <= 3);
        match (fence, mark) {
            (None, Some(open)) => {
                fence = Some(open);
                out.push_str(line);
                continue;
            }
            (Some((c, n)), Some((m, k))) if c == m && k >= n && trimmed[k..].trim().is_empty() => {
                fence = None;
                out.push_str(line);
                continue;
            }
            (Some(_), _) => {
                out.push_str(line);
                continue;
            }
            _ => {}
        }
        if indent >= 4 || !line.contains("![") {
            out.push_str(line);
            continue;
        }
        out.push_str(&line_placeholders(line));
    }
    out
}

/// One line's images replaced, skipping code spans.
fn line_placeholders(line: &str) -> String {
    let bytes = line.as_bytes();
    let mut out = String::with_capacity(line.len());
    let mut i = 0;
    while i < bytes.len() {
        // A code span: copied as it is, up to the closing run of the same length.
        if bytes[i] == b'`' {
            let n = bytes[i..].iter().take_while(|&&b| b == b'`').count();
            let fence = &line[i..i + n];
            match line[i + n..].find(fence) {
                Some(end) => {
                    let to = i + n + end + n;
                    out.push_str(&line[i..to]);
                    i = to;
                }
                None => {
                    out.push_str(fence);
                    i += n;
                }
            }
            continue;
        }
        if bytes[i] == b'\\' && i + 1 < bytes.len() {
            let next = line[i + 1..].chars().next().unwrap();
            out.push('\\');
            out.push(next);
            i += 1 + next.len_utf8();
            continue;
        }
        if line[i..].starts_with("![") {
            if let Some((alt, url, len)) = image_at(&line[i..]) {
                let text = placeholder(alt, url);
                let ticks = "`".repeat(text.split('`').count().max(1));
                let pad = if text.starts_with('`') || text.ends_with('`') {
                    " "
                } else {
                    ""
                };
                out.push_str(&format!("{ticks}{pad}{text}{pad}{ticks}"));
                i += len;
                continue;
            }
        }
        let c = line[i..].chars().next().unwrap();
        out.push(c);
        i += c.len_utf8();
    }
    out
}

/// `![alt](url "title")` at the start of `s`: its alt, its url and its length.
fn image_at(s: &str) -> Option<(&str, &str, usize)> {
    let mut depth = 0;
    let mut close = None;
    for (at, c) in s.char_indices().skip(2) {
        match c {
            '[' => depth += 1,
            ']' if depth == 0 => {
                close = Some(at);
                break;
            }
            ']' => depth -= 1,
            _ => {}
        }
    }
    let close = close?;
    let rest = s[close + 1..].strip_prefix('(')?;
    let end = rest.find(')')?;
    let inside = rest[..end].trim();
    let url = inside
        .strip_prefix('<')
        .and_then(|u| u.split_once('>'))
        .map_or_else(
            || inside.split_whitespace().next().unwrap_or(""),
            |(u, _)| u,
        );
    Some((&s[2..close], url, close + 2 + end + 1))
}

/// The style of the web's `.message__markdown.file-markdown` (`chat.css`) at `size`, the preview's text size, in the
/// window's colours.
fn style(
    size: f32,
    rems: f32,
    line_height: f32,
    zoom: f32,
    chat: bool,
    scale: f32,
    cx: &App,
) -> TextViewStyle {
    let theme = gpui_base::Theme::global(cx).clone();
    let colors = &theme.tokens.colors;
    // `--surface-0` is the theme's `secondary`, `--overlay-0` its `border` (`mods::theme::apply`).
    let surface: Hsla = colors.secondary;
    // `pre`: padding 0.6rem 0.75rem, `--radius` (8px), no border; `pre code` 0.85em in the monospace stack, each of
    // its lines as tall as the `pre`'s own line (the strut of the text size around it, taller than the code's).
    let rem = size / rems;
    let mut code = gpui::StyleRefinement::default();
    let (vertical, horizontal) = (px(0.6 * rem), px(0.75 * rem));
    code.padding = gpui::EdgesRefinement {
        top: Some(vertical.into()),
        bottom: Some(vertical.into()),
        left: Some(horizontal.into()),
        right: Some(horizontal.into()),
    };
    code.border_widths = gpui::EdgesRefinement {
        top: Some(px(0.).into()),
        bottom: Some(px(0.).into()),
        left: Some(px(0.).into()),
        right: Some(px(0.).into()),
    };
    let radius = px(8. * zoom);
    code.corner_radii = gpui::CornersRefinement {
        top_left: Some(radius.into()),
        top_right: Some(radius.into()),
        bottom_left: Some(radius.into()),
        bottom_right: Some(radius.into()),
    };
    code.text.font_size = Some(px(size * 0.85).into());
    code.text.line_height = Some(px(size * line_height).into());
    if cfg!(target_os = "macos") {
        code.text.font_family = Some(".AppleSystemUIFontMonospaced".into());
    }
    // `.file-markdown table`: 0.92em on `--surface-0`; header cells on `--surface-1` in `--subtext-0`, weight 600.
    // A file preview's table fills the column, its columns shared out by content; a chat message's is as wide as its
    // content (below).
    let table_size = size * 0.92;
    let mut table = gpui::StyleRefinement::default();
    table.text.font_size = Some(px(table_size).into());
    table.background = Some(surface.into());
    let head = gpui::StyleRefinement {
        background: Some(colors.accent.into()),
        text: gpui::TextStyleRefinement {
            color: Some(colors.muted_foreground),
            font_weight: Some(gpui::FontWeight::SEMIBOLD),
            ..Default::default()
        },
        ..Default::default()
    };
    let style = TextViewStyle::from_theme(&theme);
    // A chat message's code is a card (`CodeBlock.tsx`): a `--surface-1` bar, padded 0.1rem 0.4rem 0.1rem
    // 0.75rem, with the language in 0.75em `--subtext-0` and a 24 px copy button; its tables are `display: block`
    // (`chat.css`): as wide as their content on a `--surface-0` card, cells padded 0.35em 0.75em and ruled in
    // `--surface-1`, no frame or column lines.
    let style = if chat {
        let bar_pad = |r: f32| Some(px(r * rem).into());
        let bar = gpui::StyleRefinement {
            background: Some(colors.accent.into()),
            padding: gpui::EdgesRefinement {
                top: bar_pad(0.1),
                bottom: bar_pad(0.1),
                left: bar_pad(0.75),
                right: bar_pad(0.4),
            },
            text: gpui::TextStyleRefinement {
                font_size: Some(px(size * 0.75).into()),
                font_family: Some(theme.tokens.typography.sans.clone()),
                ..Default::default()
            },
            ..Default::default()
        };
        table.border_widths = gpui::EdgesRefinement {
            top: Some(px(0.).into()),
            bottom: Some(px(0.).into()),
            left: Some(px(0.).into()),
            right: Some(px(0.).into()),
        };
        table.corner_radii = code.corner_radii.clone();
        let mut cell = gpui::StyleRefinement::default();
        // WebKit lays a row out in 1/64 px, GPUI each padding and line in device pixels: the cell's padding is what
        // brings the row (padding, line, padding) to the device pixel nearest the web's, so rows do not drift.
        let snap = |v: f32| (v * scale).round() / scale;
        let line = table_size * line_height;
        let pad = snap(2. * 0.35 * table_size + line) - snap(line);
        // Each half a whole number of device pixels, as GPUI lays them out.
        let cell_top = (pad / 2. * scale).floor() / scale;
        let (cell_top, cell_bottom) = (px(cell_top), px(pad - cell_top));
        let cell_x = px(0.75 * table_size);
        cell.padding = gpui::EdgesRefinement {
            top: Some(cell_top.into()),
            bottom: Some(cell_bottom.into()),
            left: Some(cell_x.into()),
            right: Some(cell_x.into()),
        };
        cell.border_color = Some(colors.accent);
        style
            .with_code_block_bar(bar)
            .with_table_fit(true)
            .with_table_cell(cell)
            // `li { margin-bottom: 0.2em }`.
            .with_list_item_gap(0.2)
    } else {
        style
    };
    style
        // A page's list draws a disc, not the `•` glyph.
        .with_list_bullets(true)
        .with_table(table)
        .with_table_head(head)
        .with_code_block(code)
        .with_code_background(surface)
        .with_inline_code(gpui::HighlightStyle {
            background_color: Some(surface),
            ..Default::default()
        })
        // `p { margin: 0 0 0.5em }` and `> * + * { margin-top: 0.5em }`, which collapse: 0.5em of the text size.
        .with_paragraph_gap(gpui::rems(0.5 * rems * zoom))
        // `h1` 1.25em, `h2` 1.12em, `h3` and `h4` 1em (`h5`, `h6` the browser's), line height 1.25.
        .with_heading(move |level| {
            let scale = match level {
                1 => 1.25,
                2 => 1.12,
                3 | 4 => 1.,
                5 => 0.83,
                _ => 0.67,
            };
            let mut style = gpui::StyleRefinement::default();
            style.text.font_size = Some(px(size * scale).into());
            style.text.line_height = Some(px(size * scale * 1.25).into());
            style.text.font_weight = Some(gpui::FontWeight::BOLD);
            style
        })
}

/// A chat code card's copy button (`CopyButton` in the web's chat): 24 px, two overlapping squares in
/// `--subtext-0`, `--surface-1` under the pointer; a press copies the block's code.
fn copy_button(code: String, zoom: f32, cx: &App) -> AnyElement {
    let colors = &gpui_base::Theme::global(cx).tokens.colors;
    let (muted, hover) = (colors.muted_foreground, colors.accent);
    let square = |x: f32, y: f32| {
        div()
            .absolute()
            .left(px(x * zoom))
            .top(px(y * zoom))
            .size(px(8. * zoom))
            .border_1()
            .border_color(muted)
            .rounded(px(2. * zoom))
    };
    div()
        .id("copy-code")
        .flex_none()
        .relative()
        .size(px(24. * zoom))
        .rounded(px(4. * zoom))
        .cursor_pointer()
        .hover(move |s| s.bg(hover))
        .on_click(move |_, _, cx| {
            cx.write_to_clipboard(gpui::ClipboardItem::new_string(code.clone()))
        })
        .child(square(9., 6.))
        .child(square(6., 9.))
        .into_any_element()
}

/// What a link click's keys say to the window: `(shift, command)`, Shift for the other place, Cmd or Ctrl for the
/// system's browser.
fn link_keys(keys: gpui::Modifiers) -> (bool, bool) {
    (keys.shift, keys.platform || keys.control)
}

/// A click on a web link: Perch's window routes it (Settings > General > Browser; Shift held, the other place; Cmd or
/// Ctrl, the system's browser). In a
/// window that is not Perch's workspace, the system's browser.
fn open_link(url: &SharedString, shift: bool, command: bool, window: &mut Window, cx: &mut App) {
    if !(url.starts_with("http://") || url.starts_with("https://")) {
        return;
    }
    if let Some(Some(workspace)) = window.root::<crate::workspace::Workspace>() {
        return workspace.update(cx, |workspace, cx| {
            workspace.open_web_link(url, shift, command, cx)
        });
    }
    if let Err(error) = crate::handoff::open_link(url) {
        eprintln!("perch-native: could not open {url}: {error:#}");
    }
}

/// The preview of `key`: its document in the web's text size (0.8rem, by the window's zoom), filling its box. A key
/// with no document draws an empty box.
pub fn element(key: &str, window: &mut Window, cx: &mut App) -> AnyElement {
    drawn(key, 0.8, LINE_HEIGHT, true, window, cx)
}

/// Document `key` at `rems` (by the window's zoom): `scrolls` fills its box and scrolls inside it (a file's preview);
/// else it is as tall as its text (a chat message, in the transcript that scrolls).
fn drawn(
    key: &str,
    rems: f32,
    line_height: f32,
    scrolls: bool,
    window: &mut Window,
    cx: &mut App,
) -> AnyElement {
    let Some(text) = DOCUMENTS.with(|d| d.borrow().get(key).cloned()) else {
        return div().size_full().into_any_element();
    };
    let zoom = cx
        .try_global::<crate::mods::WindowMods>()
        .map_or(1., |mods| mods.editors.zoom());
    let size = rems * window.rem_size().to_f64() as f32 * zoom;
    // A chat message (not a file's preview) draws the chat's code cards and tables (`CodeBlock.tsx`, `chat.css`).
    let chat = !scrolls;
    let view = TextView::markdown(SharedString::from(format!("perch-markdown-{key}")), text)
        .style(style(
            size,
            rems,
            line_height,
            zoom,
            chat,
            window.scale_factor(),
            cx,
        ))
        .selectable(true)
        // A preview scrolls itself and lays out only the blocks in view: a long document is never laid out whole.
        .scrollable(scrolls)
        .image_source(|_| {
            ImageSource::Custom(Arc::new(|_, _| {
                Some(Err(ImageCacheError::Other(Arc::new(anyhow::anyhow!(
                    "a preview fetches nothing"
                )))))
            }))
        })
        .on_link_click(|url, click, window, cx| {
            let (shift, command) = link_keys(click.modifiers());
            open_link(url, shift, command, window, cx)
        })
        // A preview's code is a plain `pre` (no label); a chat message's has a copy button in its bar.
        .code_block_actions(move |block, _, cx| {
            if chat {
                copy_button(block.code().to_string(), zoom, cx)
            } else {
                gpui::Empty.into_any_element()
            }
        });
    if scrolls {
        div().size_full()
    } else {
        div().w_full()
    }
    .text_size(px(size))
    .line_height(gpui::relative(line_height))
    .child(view)
    .into_any_element()
}

/// `text` drawn as an assistant message's Markdown (the `chat-markdown` look) under `key`: what an engine that falls
/// back to text draws (a diagram the core could not draw, as its code). [`forget`] lets it go.
pub(crate) fn chat_text(key: &str, text: &str, window: &mut Window, cx: &mut App) -> AnyElement {
    DOCUMENTS.with(|d| {
        let mut documents = d.borrow_mut();
        if documents.get(key).map(|t| t.as_ref()) != Some(text) {
            documents.insert(key.to_string(), text.to_string().into());
        }
    });
    drawn(key, 0.95, 1.6, false, window, cx)
}

/// Lets go of what [`chat_text`] drew under `key`.
pub(crate) fn forget(key: &str) {
    DOCUMENTS.with(|d| d.borrow_mut().remove(key));
}

/// The `markdown` engine kind: `data-perch-engine="markdown"` draws [`element`] for its key.
pub struct MarkdownEngine;

impl crate::mods::engines::EngineKind for MarkdownEngine {
    fn draw(&self, key: &str, window: &mut Window, cx: &mut App) -> AnyElement {
        element(key, window, cx)
    }

    fn release(&self, key: &str, _: &mut App) {
        DOCUMENTS.with(|d| d.borrow_mut().remove(key));
    }
}

/// The `chat-markdown` engine kind: an assistant message of the chat (`Markdown` in `@perch/sdk`), in the chat's
/// text size and line height (`MESSAGE` in the stock chat's `look.ts`: 0.95rem, `leading-[1.6]`) and as tall as its text.
pub struct ChatMarkdownEngine;

impl crate::mods::engines::EngineKind for ChatMarkdownEngine {
    fn draw(&self, key: &str, window: &mut Window, cx: &mut App) -> AnyElement {
        drawn(key, 0.95, 1.6, false, window, cx)
    }

    fn release(&self, key: &str, _: &mut App) {
        DOCUMENTS.with(|d| d.borrow_mut().remove(key));
    }
}

/// Lends `perch-markdown` to every mod `host` loads, and places its documents as the `markdown` and
/// `chat-markdown` engines.
pub fn register(host: &ModHost) {
    host.engines().register("markdown", MarkdownEngine);
    host.engines().register("chat-markdown", ChatMarkdownEngine);
    host.register_module(|_| module());
}

fn module() -> HostModule {
    HostModule::new("perch-markdown")
        .declarations(DECLARATIONS)
        .function("show", |args| {
            let key = args.string(0)?.to_string();
            let text = with_placeholders(args.string(1)?);
            DOCUMENTS.with(|d| {
                let mut documents = d.borrow_mut();
                if documents.get(&key).map(|t| t.as_ref()) != Some(text.as_str()) {
                    documents.insert(key, text.into());
                }
            });
            // The engine slot is drawn by the view that called; it draws again after this turn.
            gpui_shell::with_current(|window, _| window.refresh());
            Ok(HostValue::Null)
        })
        .function("release", |args| {
            let key = args.string(0)?.to_string();
            DOCUMENTS.with(|d| d.borrow_mut().remove(&key));
            Ok(HostValue::Null)
        })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_links_click_sends_shift_and_cmd_or_ctrl_on() {
        let held = |shift, platform, control, alt| gpui::Modifiers {
            shift,
            platform,
            control,
            alt,
            ..Default::default()
        };
        assert_eq!(link_keys(held(false, false, false, false)), (false, false));
        assert_eq!(link_keys(held(true, false, false, false)), (true, false));
        assert_eq!(link_keys(held(false, true, false, false)), (false, true));
        assert_eq!(link_keys(held(false, false, true, false)), (false, true));
        assert_eq!(link_keys(held(false, false, false, true)), (false, false));
    }

    #[test]
    fn images_become_the_webs_placeholders_outside_code() {
        let text = "A ![logo](https://x.dev/a.png \"t\") and `![kept](b.png)`.\n\
                    ```\n![fenced](c.png)\n```\n\
                    ![](data:image/png;base64,AAA)\n    ![indented](d.png)\n";
        assert_eq!(
            with_placeholders(text),
            "A `[image: logo] https://x.dev/a.png` and `![kept](b.png)`.\n\
             ```\n![fenced](c.png)\n```\n\
             `[image] data URL`\n    ![indented](d.png)\n"
        );
    }

    /// Adversarial documents: no image is ever fetched (each becomes text), and a link a document
    /// names reaches the system only when it is a plain https address. The renderer runs no script.
    #[test]
    fn hostile_images_stay_text_and_hostile_links_never_open() {
        let text = "![x](file:///etc/passwd) ![y](data:image/svg+xml,<svg onload=a()>) ![z](http://evil.test/t.png)";
        let shown = with_placeholders(text);
        assert!(!shown.contains("!["), "{shown}");
        assert!(shown.contains("[image: x] file:///etc/passwd"), "{shown}");
        for href in [
            "javascript:alert(1)",
            "JaVaScRiPt:alert(1)",
            "vbscript:msgbox(1)",
            "data:text/html,<script>a()</script>",
            "file:///Applications/Calculator.app",
            "perch://open?place=files",
            "https://a b",
            "https://a\n-oProxyCommand=x",
            "-a Terminal",
        ] {
            let refused = crate::handoff::open_link(href).expect_err(href);
            assert_eq!(refused.kind(), std::io::ErrorKind::InvalidInput, "{href}");
        }
    }

    #[test]
    fn a_long_address_is_cut_as_the_web_cuts_it() {
        let url = format!("https://x.dev/{}", "a".repeat(300));
        let shown = placeholder("", &url);
        assert_eq!(shown.chars().count(), "[image] ".len() + 200 + 1);
        assert!(shown.ends_with('…'));
    }

    /// A list's bullet is the page's disc, not the engine's `•` glyph in the muted colour (the web draws it full size in
    /// the text colour): every Markdown view in the app sets it.
    #[gpui::test]
    fn the_preview_draws_a_pages_bullets(cx: &mut gpui::TestAppContext) {
        cx.update(|cx| {
            gpui_base::init(cx);
            for chat in [false, true] {
                assert!(
                    style(15.2, 15.2, 1.6, 1., chat, 2., cx).list_bullets(),
                    "chat: {chat}"
                );
            }
        });
    }
}
