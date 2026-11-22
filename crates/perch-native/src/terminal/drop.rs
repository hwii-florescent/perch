//! Files dropped on the terminal, or copied in the file manager, become shell words typed into
//! it, as the web's `agentFileDrop.ts`: each file is copied by the core first (its staging
//! folder, or over SCP to a terminal on another computer) and the path of the copy is quoted so
//! the shell reads it literally; the words are pasted once, separated by spaces, with no Enter.
//! The notices are the web's words.

/// No drop is taken: the terminal is not writable, or its computer cannot take files.
pub const UNAVAILABLE: &str = "File drops require a connected, writable terminal. Remote drops also require a configured SSH host and an updated Perch server.";
/// A terminal on another computer takes files only with Option held.
pub const HOLD_OPTION: &str =
    "Hold Option (Mac) or Alt while dropping to upload via SCP to this terminal's remote host.";
/// Only folders were dropped.
pub const NOT_FOLDERS: &str = "Drop files or images, not folders.";
/// The terminal stopped being writable while the files were on their way.
pub const INPUT_CHANGED: &str = "Terminal input changed during upload. No paths were inserted; drop again when the terminal is writable.";

/// What the pane says while `count` files are on their way.
pub fn uploading(count: usize, remote: bool) -> String {
    let label = if count == 1 {
        "file".to_string()
    } else {
        format!("{count} files")
    };
    format!(
        "Uploading {label}{}\u{2026}",
        if remote { " via SCP" } else { "" }
    )
}

/// `path` as one literal POSIX shell word. Single quotes by default (which also stop history
/// expansion), double quotes with the characters they would expand escaped when the setting asks.
/// A path holding a control character is refused: it could end the paste or type a command.
pub fn quote_path(path: &str, double_quotes: bool) -> Result<String, String> {
    if path.chars().any(|c| c.is_control()) {
        return Err("Upload returned an unsafe path".into());
    }
    if !double_quotes {
        return Ok(format!("'{}'", path.replace('\'', "'\\''")));
    }
    let mut word = String::from("\"");
    for c in path.chars() {
        match c {
            '\\' | '"' | '$' | '`' => {
                word.push('\\');
                word.push(c);
            }
            // Out of the double quotes, a literal bang inside single quotes, back in.
            '!' => word.push_str("\"'!'\""),
            c => word.push(c),
        }
    }
    word.push('"');
    Ok(word)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_path_is_one_literal_word_in_either_quoting() {
        assert_eq!(quote_path("/a b/c", false).unwrap(), "'/a b/c'");
        assert_eq!(quote_path("it's", false).unwrap(), r"'it'\''s'");
        assert_eq!(
            quote_path(r#"a"$b`c\d!"#, true).unwrap(),
            r#""a\"\$b\`c\\d"'!'"""#
        );
        assert!(quote_path("a\nb", false).is_err());
        assert!(quote_path("a\u{7f}b", true).is_err());
    }

    #[test]
    fn the_notice_counts_the_files_as_the_web_does() {
        assert_eq!(uploading(1, false), "Uploading file\u{2026}");
        assert_eq!(uploading(3, true), "Uploading 3 files via SCP\u{2026}");
    }
}
