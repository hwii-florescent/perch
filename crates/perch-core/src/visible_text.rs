//! Text a person approves must show every character it holds. A control character, or an invisible
//! formatting one (bidi overrides and isolates, zero-width marks, the BOM, tag characters), can make
//! a command, an argument or a folder read in another order or as other words than the ones that
//! are used. Run refuses them in a command (`server::terminal::check_run_command`), and a
//! confirmation shows any that a name holds as `\u{…}` instead (`visible`). The web's
//! `visibleText.ts` is the same rule.

/// A control character, or one that formats text without showing itself.
pub fn is_hidden(c: char) -> bool {
    c.is_control()
        || matches!(
            c,
            '\u{00AD}'
                | '\u{034F}'
                | '\u{061C}'
                | '\u{115F}'
                | '\u{1160}'
                | '\u{17B4}'
                | '\u{17B5}'
                | '\u{180B}'..='\u{180F}'
                | '\u{200B}'..='\u{200F}'
                | '\u{2028}'..='\u{202E}'
                | '\u{2060}'..='\u{206F}'
                | '\u{3164}'
                | '\u{FE00}'..='\u{FE0F}'
                | '\u{FEFF}'
                | '\u{FFA0}'
                | '\u{FFF0}'..='\u{FFFB}'
                | '\u{E0000}'..='\u{E0FFF}'
        )
}

/// `text` with each hidden character written as `\u{XXXX}`, so what is shown is what is used.
pub fn visible(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for c in text.chars() {
        if is_hidden(c) {
            out.push_str(&format!("\\u{{{:04X}}}", c as u32));
        } else {
            out.push(c);
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::{is_hidden, visible};

    #[test]
    fn bidi_and_zero_width_characters_are_shown_not_applied() {
        // "rm -rf ~/ #" read backwards from a right-to-left override.
        assert_eq!(visible("ls\u{202E}fr- mr"), "ls\\u{202E}fr- mr");
        assert_eq!(
            visible("a\u{2066}b\u{2069}\u{200B}\u{FEFF}\t"),
            "a\\u{2066}b\\u{2069}\\u{200B}\\u{FEFF}\\u{0009}"
        );
        assert_eq!(visible("/Users/me/项目 café"), "/Users/me/项目 café");
        assert!(!is_hidden(' ') && !is_hidden('é') && is_hidden('\u{E0041}'));
    }
}
