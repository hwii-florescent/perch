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
    pattern: Vec<Tok>,
}

/// One compiled glob step. `*`/`**` stay in place while they consume, so matching is a set of
/// positions walked once over the text: O(pattern x text), never backtracking.
enum Tok {
    Char(char),
    /// `?`: one char inside a name.
    One,
    Class {
        body: Vec<char>,
        negated: bool,
    },
    /// `*`: any run inside a name.
    Star,
    /// `**` not followed by a slash: any run, across folders.
    Any,
    /// `**/`: nothing, or any run that ends in a slash.
    AnyDir,
}

/// The longest rule, in chars, that is matched; git's own paths stop at 4096 bytes.
const MAX_RULE: usize = 4_096;

fn compile(p: &[char]) -> Vec<Tok> {
    let mut toks = Vec::new();
    let mut i = 0;
    while i < p.len() {
        let (tok, used) = match p[i] {
            '*' if p.get(i + 1) == Some(&'*') => match p.get(i + 2) {
                Some('/') => (Tok::AnyDir, 3),
                _ => (Tok::Any, 2),
            },
            '*' => (Tok::Star, 1),
            '?' => (Tok::One, 1),
            '[' => match class(&p[i + 1..]) {
                Some((body, negated, used)) => (
                    Tok::Class {
                        body: body.to_vec(),
                        negated,
                    },
                    used + 1,
                ),
                None => (Tok::Char('['), 1),
            },
            '\\' if i + 1 < p.len() => (Tok::Char(p[i + 1]), 2),
            c => (Tok::Char(c), 1),
        };
        toks.push(tok);
        i += used;
    }
    toks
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
            let pattern: Vec<char> = line.chars().collect();
            // ponytail: a rule longer than MAX_RULE is dropped (git would apply it), which
            // bounds one glob to MAX_RULE x path between budget checks.
            if pattern.is_empty() || pattern.len() > MAX_RULE {
                continue;
            }
            rules.push(Rule {
                negated,
                dir_only,
                anchored,
                pattern: compile(&pattern),
            });
        }
        Self {
            base: base.to_string(),
            rules,
        }
    }

    /// `Some(true)` ignored, `Some(false)` re-included by a `!` rule, `None` no rule applies.
    /// The last matching rule wins. `Err(Stopped)` once `stop` says so, checked per rule.
    fn verdict(
        &self,
        path: &str,
        is_dir: bool,
        stop: &dyn Fn() -> bool,
    ) -> Result<Option<bool>, Stopped> {
        let Some(rel) = path.strip_prefix(self.base.as_str()) else {
            return Ok(None);
        };
        let name = rel.rsplit('/').next().unwrap_or(rel);
        let rel: Vec<char> = rel.chars().collect();
        let name: Vec<char> = name.chars().collect();
        for rule in self.rules.iter().rev() {
            if stop() {
                return Err(Stopped);
            }
            if (!rule.dir_only || is_dir)
                && glob(&rule.pattern, if rule.anchored { &rel } else { &name })
            {
                return Ok(Some(!rule.negated));
            }
        }
        Ok(None)
    }
}

/// The search's budget or a newer search ended matching mid-entry.
#[derive(Debug)]
pub(super) struct Stopped;

/// Whether the ignore files (root first, deeper ones later) hide `path`: a deeper file's
/// verdict beats a shallower one's. `stop` is polled between rules.
pub(super) fn ignored(
    files: &[std::rc::Rc<IgnoreFile>],
    path: &str,
    is_dir: bool,
    stop: &dyn Fn() -> bool,
) -> Result<bool, Stopped> {
    for file in files.iter().rev() {
        if let Some(verdict) = file.verdict(path, is_dir, stop)? {
            return Ok(verdict);
        }
    }
    Ok(false)
}

/// Gitignore globbing: `*` and `?` stay inside a name, `**` crosses folders, `[a-z]` and `[!a]`
/// are classes, a backslash escapes. Walks the text once with the set of live pattern
/// positions, so a hostile pattern costs O(pattern x text), not exponential backtracking.
fn glob(p: &[Tok], t: &[char]) -> bool {
    let n = p.len();
    // Positions a `*`-like token can skip to without consuming.
    let close = |live: &mut [bool]| {
        for i in 0..n {
            if live[i] && matches!(p[i], Tok::Star | Tok::Any | Tok::AnyDir) {
                live[i + 1] = true;
            }
        }
    };
    let mut live = vec![false; n + 1];
    let mut next = vec![false; n + 1];
    live[0] = true;
    close(&mut live);
    for &c in t {
        next.fill(false);
        let mut any = false;
        for i in 0..n {
            if !live[i] {
                continue;
            }
            any = true;
            match &p[i] {
                Tok::Char(x) if *x == c => next[i + 1] = true,
                Tok::One if c != '/' => next[i + 1] = true,
                Tok::Class { body, negated } if c != '/' && in_class(body, c) != *negated => {
                    next[i + 1] = true
                }
                Tok::Star if c != '/' => next[i] = true,
                Tok::Any => next[i] = true,
                Tok::AnyDir => {
                    next[i] = true;
                    if c == '/' {
                        next[i + 1] = true;
                    }
                }
                _ => {}
            }
        }
        if !any {
            return false;
        }
        std::mem::swap(&mut live, &mut next);
        close(&mut live);
    }
    live[n]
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
        let hid = |p: &str, dir: bool| ignored(&root, p, dir, &|| false).unwrap();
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
    fn a_hostile_rule_matches_in_linear_time_and_the_search_can_stop_it() {
        // Backtracking took about a minute for 8 stars on 60 chars; this is 12 on 400.
        let hostile = files(&[("", &format!("{}**b", "**a".repeat(12)))]);
        let name = "a".repeat(400);
        let started = std::time::Instant::now();
        assert!(!ignored(&hostile, &name, false, &|| false).unwrap());
        assert!(ignored(&hostile, &format!("{name}b"), false, &|| false).unwrap());
        assert!(started.elapsed() < std::time::Duration::from_millis(500));
        assert!(ignored(&hostile, &name, false, &|| true).is_err());
    }

    #[test]
    fn nested_ignore_files_apply_below_their_folder_and_override_the_parent() {
        let chain = files(&[("", "*.gen\nvendor.txt\n"), ("pkg/", "!a.gen\n/local\n")]);
        let hid = |p: &str, dir: bool| ignored(&chain, p, dir, &|| false).unwrap();
        assert!(hid("x.gen", false) && hid("pkg/b.gen", false));
        assert!(!hid("pkg/a.gen", false));
        assert!(hid("pkg/local", true) && !hid("pkg/sub/local", true));
        assert!(!hid("other/local", true));
        assert!(hid("pkg/vendor.txt", false));
    }
}
