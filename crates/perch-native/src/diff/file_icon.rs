//! A file's icon by its name, as the web's `fileAppearance` and `FileIcon` (`components/fileDecorations.tsx`)
//! draw it: filename conventions only. A language file shows its short name (`TS`, `RS`) as text; the rest a line
//! icon on a 16-unit grid, drawn as SVG markup in the tone's colour.

/// The theme colour an icon is drawn in.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Tone {
    Subtext,
    Peach,
    Blue,
    Mauve,
    Yellow,
    Green,
}

/// What an icon shows: a language's short name, or SVG markup with `currentColor` strokes.
#[derive(Clone, Debug, PartialEq)]
pub enum Glyph {
    Text(&'static str),
    Markup(String),
}

const FILE: &str = "M9 2H3v12h10V6zM9 2v4h4";
const PACKAGE: &str = "m8 1 6 3.5v7L8 15l-6-3.5v-7zM2 4.5 8 8l6-3.5M8 8v7M5 2.75l6 3.5v3";
const STYLE: &str = "m6 2-2 12M12 2l-2 12M2 6h12M1 10h12";
const BOOK: &str = "M2 3h5l1 1 1-1h5v10H9l-1 1-1-1H2zM8 4v10";
const CODE: &str = "m5 5-3 3 3 3m6-6 3 3-3 3M9 3 7 13";
const CONFIG: &str = "M5 2H4a1 1 0 0 0-1 1v3L1 8l2 2v3a1 1 0 0 0 1 1h1M11 2h1a1 1 0 0 1 1 1v3l2 2-2 2v3a1 1 0 0 1-1 1h-1";

fn svg(body: &str) -> String {
    format!(
        r#"<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round">{body}</svg>"#
    )
}

fn path(d: &str) -> Glyph {
    Glyph::Markup(svg(&format!(r#"<path d="{d}"/>"#)))
}

/// The icon of file `name` (its last path segment).
pub fn appearance(name: &str) -> (Glyph, Tone) {
    let lower = name.to_ascii_lowercase();
    let ext = lower.rsplit_once('.').map_or("", |(_, e)| e);
    let any = |list: &[&str]| list.contains(&ext);
    let stem_is = |list: &[&str]| {
        list.iter()
            .any(|s| lower == *s || lower.starts_with(&format!("{s}.")))
    };
    if matches!(
        lower.as_str(),
        "package.json" | "cargo.toml" | "go.mod" | "pyproject.toml" | "gemfile" | "composer.json"
    ) {
        return (path(PACKAGE), Tone::Peach);
    }
    if stem_is(&["dockerfile", "containerfile"]) {
        return (path(PACKAGE), Tone::Blue);
    }
    if matches!(
        lower.as_str(),
        ".gitignore" | ".gitattributes" | ".gitmodules"
    ) {
        let body = r#"<path d="M4 4.5v7M4 9h4a4 4 0 0 0 4-4v-.5"/><circle cx="4" cy="3" r="1.5"/><circle cx="4" cy="13" r="1.5"/><circle cx="12" cy="3" r="1.5"/>"#;
        return (Glyph::Markup(svg(body)), Tone::Subtext);
    }
    if any(&["tsx", "jsx"]) {
        let e = r#"<ellipse cx="8" cy="8" rx="7" ry="2.5""#;
        let body = format!(
            r#"{e}/>{e} transform="rotate(60 8 8)"/>{e} transform="rotate(120 8 8)"/><circle cx="8" cy="8" r="1"/>"#
        );
        return (Glyph::Markup(svg(&body)), Tone::Blue);
    }
    if any(&["css", "scss", "sass", "less"]) {
        return (path(STYLE), Tone::Mauve);
    }
    if any(&["md", "mdx", "txt", "rst"]) || stem_is(&["readme", "license", "copying"]) {
        return (path(BOOK), Tone::Subtext);
    }
    if any(&[
        "json", "jsonc", "yaml", "yml", "toml", "lock", "ini", "conf",
    ]) || stem_is(&[".env"])
    {
        return (path(CONFIG), Tone::Yellow);
    }
    if any(&["png", "jpg", "jpeg", "gif", "webp", "svg", "ico", "avif"]) {
        let body =
            r#"<path d="M2 2h12v12H2zM2 11l4-4 3 3 2-2 3 3"/><circle cx="10.5" cy="5" r="1"/>"#;
        return (Glyph::Markup(svg(body)), Tone::Mauve);
    }
    let language = match ext {
        _ if !name.contains('.') => None,
        "ts" | "mts" | "cts" => Some(("TS", Tone::Blue)),
        "js" | "mjs" | "cjs" => Some(("JS", Tone::Yellow)),
        "rs" => Some(("RS", Tone::Peach)),
        "py" => Some(("PY", Tone::Blue)),
        "go" => Some(("GO", Tone::Blue)),
        "sh" | "bash" | "zsh" => Some(("SH", Tone::Green)),
        "c" | "h" => Some(("C", Tone::Blue)),
        "cpp" => Some(("C+", Tone::Blue)),
        "java" => Some(("J", Tone::Peach)),
        _ => None,
    };
    if let Some((text, tone)) = language {
        return (Glyph::Text(text), tone);
    }
    if any(&["html", "htm", "vue", "svelte"]) {
        return (path(CODE), Tone::Peach);
    }
    (path(FILE), Tone::Subtext)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_pick_the_web_icons() {
        assert_eq!(appearance("main.rs"), (Glyph::Text("RS"), Tone::Peach));
        assert_eq!(appearance("App.TSX").1, Tone::Blue);
        assert_eq!(appearance("Cargo.toml").1, Tone::Peach);
        assert_eq!(appearance("README.md").1, Tone::Subtext);
        assert_eq!(appearance(".env.local").1, Tone::Yellow);
        assert!(
            matches!(appearance("Makefile"), (Glyph::Markup(m), Tone::Subtext) if m.contains(FILE))
        );
        // A bare name that happens to be a language's extension is no language file.
        assert!(matches!(appearance("rs").0, Glyph::Markup(_)));
    }
}
