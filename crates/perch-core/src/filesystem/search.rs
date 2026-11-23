//! Quick Open: filename ranking and .gitignore matching. Pure functions, no I/O;
//! `FileService::search_ranked` does the bounded walk and calls these.

/// Rank `path` for the lowercase `query`: `None` when the query is not a subsequence of the
/// path. A match in the file name outranks one in a folder, a name that is, starts with or
/// contains the query outranks a scattered match, and contiguous runs beat gaps.
pub(super) fn rank(query: &str, path: &str) -> Option<i32> {
    let scattered = fuzzy(query, path)?;
    let name = path.rsplit('/').next().unwrap_or(path);
    let lname = name.to_lowercase();
    let tier = if lname == query {
        20_000
    } else if lname.starts_with(query) {
        8_000
    } else if lname.contains(query) {
        6_000
    } else if fuzzy(query, name).is_some() {
        4_000
    } else if path.to_lowercase().contains(query) {
        2_000
    } else {
        0
    };
    Some(tier + scattered)
}

const NONE: i32 = -1_000_000_000;

/// fzy's scoring (integers, x1000): consecutive and word-start matches add, gaps subtract.
fn fuzzy(query: &str, text: &str) -> Option<i32> {
    let lower = |c: char| c.to_lowercase().next().unwrap_or(c);
    let q: Vec<char> = query.chars().map(lower).collect();
    let t: Vec<char> = text.chars().collect();
    let l: Vec<char> = t.iter().map(|&c| lower(c)).collect();
    let (m, n) = (q.len(), l.len());
    if m == 0 || m > n {
        return None;
    }
    let mut next = 0;
    for &c in &l {
        if next < m && c == q[next] {
            next += 1;
        }
    }
    if next < m {
        return None;
    }
    // ponytail: the O(query x path) table is for queries up to 64 chars; a longer one that is
    // already a subsequence keeps just that, which no real file query reaches.
    if m > 64 {
        return Some(0);
    }
    let bonus = |j: usize| match if j == 0 { '/' } else { t[j - 1] } {
        '/' => 900,
        '-' | '_' | ' ' => 800,
        '.' => 600,
        p if p.is_lowercase() && t[j].is_uppercase() => 700,
        _ => 0,
    };
    let (mut d_prev, mut m_prev) = (vec![NONE; n], vec![NONE; n]);
    for (i, &qc) in q.iter().enumerate() {
        let gap = if i == m - 1 { -5 } else { -10 };
        let (mut d, mut best) = (vec![NONE; n], vec![NONE; n]);
        let mut run = NONE;
        for j in 0..n {
            if qc == l[j] {
                let score = if i == 0 {
                    -5 * j as i32 + bonus(j)
                } else if j > 0 {
                    (m_prev[j - 1] + bonus(j)).max(d_prev[j - 1] + 1_000)
                } else {
                    NONE
                };
                d[j] = score;
                run = score.max(run + gap);
            } else {
                run += gap;
            }
            best[j] = run;
        }
        (d_prev, m_prev) = (d, best);
    }
    Some(m_prev[n - 1])
}

/// One rule of a .gitignore.
struct Rule {
    negated: bool,
    dir_only: bool,
    /// Has a slash: matches the path under the file's folder, not any name at any depth.
    anchored: bool,
    pattern: Vec<char>,
}

/// The rules of one ignore file and the folder they apply under ("" or "a/b/").
pub(super) struct IgnoreFile {
    base: String,
    rules: Vec<Rule>,
}

impl IgnoreFile {
    /// `base` is the workspace-relative folder of the file ("" for the root and for
    /// `.git/info/exclude`).
    pub(super) fn parse(base: &str, text: &str) -> Self {
        let mut rules = Vec::new();
        for line in text.lines() {
            let line = line.trim_end_matches(' ');
            if line.starts_with('#') {
                continue;
            }
            let (negated, line) = match line.strip_prefix('!') {
                Some(rest) => (true, rest),
                None => (false, line),
            };
            let line = if line.starts_with("\\#") || line.starts_with("\\!") {
                &line[1..]
            } else {
                line
            };
            let (line, dir_only) = match line.strip_suffix('/') {
                Some(rest) => (rest, true),
                None => (line, false),
            };
            let anchored = line.contains('/');
            let line = line.strip_prefix('/').unwrap_or(line);
            if line.is_empty() {
                continue;
            }
            rules.push(Rule {
                negated,
                dir_only,
                anchored,
                pattern: line.chars().collect(),
            });
        }
        Self {
            base: base.to_string(),
            rules,
        }
    }

    /// `Some(true)` ignored, `Some(false)` re-included by a `!` rule, `None` no rule applies.
    /// The last matching rule wins.
    fn verdict(&self, path: &str, is_dir: bool) -> Option<bool> {
        let rel = path.strip_prefix(self.base.as_str())?;
        let name = rel.rsplit('/').next().unwrap_or(rel);
        let rel: Vec<char> = rel.chars().collect();
        let name: Vec<char> = name.chars().collect();
        self.rules
            .iter()
            .rev()
            .find(|rule| {
                (!rule.dir_only || is_dir)
                    && glob(&rule.pattern, if rule.anchored { &rel } else { &name })
            })
            .map(|rule| !rule.negated)
    }
}

/// Whether the ignore files (root first, deeper ones later) hide `path`: a deeper file's
/// verdict beats a shallower one's.
pub(super) fn ignored(files: &[std::rc::Rc<IgnoreFile>], path: &str, is_dir: bool) -> bool {
    files
        .iter()
        .rev()
        .find_map(|file| file.verdict(path, is_dir))
        .unwrap_or(false)
}

/// Gitignore globbing: `*` and `?` stay inside a name, `**` crosses folders, `[a-z]` and `[!a]`
/// are classes, a backslash escapes.
fn glob(p: &[char], t: &[char]) -> bool {
    match p.first() {
        None => t.is_empty(),
        Some('*') if p.get(1) == Some(&'*') => {
            let rest = &p[2..];
            match rest.first() {
                None => true,
                Some('/') => {
                    let rest = &rest[1..];
                    glob(rest, t) || (0..t.len()).any(|i| t[i] == '/' && glob(rest, &t[i + 1..]))
                }
                Some(_) => (0..=t.len()).any(|i| glob(rest, &t[i..])),
            }
        }
        Some('*') => {
            let mut i = 0;
            loop {
                if glob(&p[1..], &t[i..]) {
                    return true;
                }
                if i < t.len() && t[i] != '/' {
                    i += 1;
                } else {
                    return false;
                }
            }
        }
        Some('?') => t.first().is_some_and(|&c| c != '/') && glob(&p[1..], &t[1..]),
        Some('[') => match class(&p[1..]) {
            Some((body, negated, used)) => {
                t.first()
                    .is_some_and(|&c| c != '/' && in_class(body, c) != negated)
                    && glob(&p[used + 1..], &t[1..])
            }
            None => t.first() == Some(&'[') && glob(&p[1..], &t[1..]),
        },
        Some('\\') if p.len() > 1 => t.first() == Some(&p[1]) && glob(&p[2..], &t[1..]),
        Some(&c) => t.first() == Some(&c) && glob(&p[1..], &t[1..]),
    }
}

/// `[...]` after its opening bracket: its body, whether it is negated, and how many pattern
/// chars it used (through the closing bracket). `None` when it never closes.
fn class(p: &[char]) -> Option<(&[char], bool, usize)> {
    let negated = matches!(p.first(), Some('!' | '^'));
    let start = usize::from(negated);
    let close = (start + 1..p.len()).find(|&i| p[i] == ']')?;
    Some((&p[start..close], negated, close + 1))
}

fn in_class(body: &[char], c: char) -> bool {
    let mut i = 0;
    while i < body.len() {
        if i + 2 < body.len() && body[i + 1] == '-' {
            if body[i] <= c && c <= body[i + 2] {
                return true;
            }
            i += 3;
        } else {
            if body[i] == c {
                return true;
            }
            i += 1;
        }
    }
    false
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::rc::Rc;

    fn ordered(query: &str, paths: &[&str]) -> Vec<String> {
        let mut hits: Vec<_> = paths
            .iter()
            .filter_map(|p| Some((rank(query, p)?, *p)))
            .collect();
        hits.sort_by(|a, b| b.0.cmp(&a.0).then(a.1.cmp(b.1)));
        hits.into_iter().map(|(_, p)| p.to_string()).collect()
    }

    #[test]
    fn names_and_contiguous_runs_outrank_scattered_and_folder_matches() {
        let paths = [
            "docs/nav/gator.md",
            "src/Navigator.tsx",
            "src/components/Navigator.test.tsx",
            "n/a/v/i/gator.rs",
            "README.md",
        ];
        assert_eq!(
            ordered("navigator", &paths),
            [
                "src/Navigator.tsx",
                "src/components/Navigator.test.tsx",
                "n/a/v/i/gator.rs"
            ]
        );
        // A file named like the query beats a longer name that contains it, which beats a folder match.
        assert_eq!(
            ordered(
                "nav",
                &[
                    "nav/readme.md",
                    "src/xnavx.rs",
                    "src/nav.rs",
                    "src/n_a_v.rs"
                ]
            ),
            [
                "src/nav.rs",
                "src/xnavx.rs",
                "src/n_a_v.rs",
                "nav/readme.md"
            ]
        );
        // Not a subsequence: no hit.
        assert!(rank("zzz", "src/main.rs").is_none());
        // Fuzzy: word starts.
        assert_eq!(
            ordered("fs", &["crates/xfxsx.rs", "crates/file_service.rs"])[0],
            "crates/file_service.rs"
        );
    }

    fn files(spec: &[(&str, &str)]) -> Vec<Rc<IgnoreFile>> {
        spec.iter()
            .map(|(base, text)| Rc::new(IgnoreFile::parse(base, text)))
            .collect()
    }

    #[test]
    fn gitignore_patterns_follow_git() {
        let root = files(&[(
            "",
            "# c\n*.log\n/build\ntmp/\ndocs/**/gen\n!keep.log\n\\#hash\nsrc/*.o\n[ab]x\n",
        )]);
        let hid = |p: &str, dir: bool| ignored(&root, p, dir);
        assert!(hid("a.log", false) && hid("deep/er/a.log", false));
        assert!(!hid("keep.log", false) && !hid("deep/keep.log", false));
        assert!(hid("build", true) && !hid("sub/build", true));
        assert!(hid("tmp", true) && hid("a/tmp", true) && !hid("tmp", false));
        assert!(hid("docs/gen", true) && hid("docs/a/b/gen", true) && !hid("other/gen", true));
        assert!(hid("#hash", false));
        assert!(hid("src/a.o", false) && !hid("src/x/a.o", false) && !hid("a.o", false));
        assert!(hid("ax", false) && hid("d/bx", false) && !hid("cx", false));
        assert!(!hid("main.rs", false));
    }

    #[test]
    fn nested_ignore_files_apply_below_their_folder_and_override_the_parent() {
        let chain = files(&[("", "*.gen\nvendor.txt\n"), ("pkg/", "!a.gen\n/local\n")]);
        assert!(ignored(&chain, "x.gen", false) && ignored(&chain, "pkg/b.gen", false));
        assert!(!ignored(&chain, "pkg/a.gen", false));
        assert!(ignored(&chain, "pkg/local", true) && !ignored(&chain, "pkg/sub/local", true));
        assert!(!ignored(&chain, "other/local", true));
        assert!(ignored(&chain, "pkg/vendor.txt", false));
    }
}
