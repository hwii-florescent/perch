//! The review diff as rows, with no GPUI: what `review.tsx` maps to elements (a header per file, a header per
//! hunk, a row per line, a note for a binary file, and under each line the comments whose range covers it), in
//! the order the web draws them. Built once per diff, comments, file filter or edit, never per frame.
//!
//! Which comments sit on a line is the web's rule (`commentMatchesDiff`, `isCommentOnLine`): every coordinate the
//! server anchored the comment to (path, side, target, revision, range) must still describe the diff on show. A
//! comment over several lines is drawn under each of them, as the web does.

use crate::editor::highlight::{self, Span};
use crate::git::store::DiffSnapshot;
use perch_core::review::{AnchorConfidence, ReviewComment, ReviewSide, ReviewStatus};
use perch_core::source_control::{DiffFile, DiffHunk, DiffLine, DiffLineKind, DiffTarget};
use std::collections::HashMap;
use std::ops::Range;

/// Why a file shows no lines.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Note {
    /// Listed without its patch (the comparison was too large to read whole); it is read as it comes into view.
    Loading,
    /// Its own patch is past the core's bound.
    TooLarge,
    /// Its own read failed.
    Unreadable,
}

impl Note {
    pub fn text(self) -> &'static str {
        match self {
            Note::Loading => "Loading…",
            Note::TooLarge => "Too large to show",
            Note::Unreadable => "Could not be read",
        }
    }
}

/// Whether `path` is a picture the review shows before and after (PNG, JPEG, GIF, WebP, SVG).
pub fn is_image(path: &str) -> bool {
    perch_core::source_control::image_type(path).is_some()
}

/// A binary file that is not a picture: one line (its header) at the end of the diff.
pub fn binary_row(file: &DiffFile) -> bool {
    file.is_binary && !is_image(file_path(file))
}

#[derive(Clone, Debug, PartialEq)]
pub enum Row {
    /// File `file`'s header (path, status, Ask agent).
    File { file: usize },
    /// Hunk `hunk` of file `file`'s header.
    Hunk { file: usize, hunk: usize },
    /// Line `line` of hunk `hunk` of file `file`; `number` is the line on `side` (none for a line with no number
    /// there, which cannot be selected or commented).
    Line {
        file: usize,
        hunk: usize,
        line: usize,
        side: ReviewSide,
        number: Option<u32>,
    },
    /// Split layout: the old side and the new side of one change side by side. `left` and `right` are lines of
    /// hunk `hunk` (`None` where one side has no line). A context line is on both sides, as the same line; it is
    /// the new side's line (a selection or comment on either half is the new line's).
    Pair {
        file: usize,
        hunk: usize,
        left: Option<usize>,
        right: Option<usize>,
    },
    /// The comments (indexes into the comment list) on the line just above.
    Thread {
        file: usize,
        side: ReviewSide,
        number: u32,
        comments: Vec<usize>,
    },
    /// File `file` has no lines to show: one quiet line says why.
    Note { file: usize, note: Note },
    /// File `file` is a picture: its before and after, side by side.
    Images { file: usize },
    /// "N unmodified lines": the lines of file `file` the diff leaves out before the hunk that follows.
    Gap { file: usize, lines: u32 },
}

impl Row {
    /// The index of the file this row belongs to.
    pub fn file(&self) -> usize {
        match self {
            Row::File { file }
            | Row::Hunk { file, .. }
            | Row::Line { file, .. }
            | Row::Pair { file, .. }
            | Row::Thread { file, .. }
            | Row::Note { file, .. }
            | Row::Images { file }
            | Row::Gap { file, .. } => *file,
        }
    }
}

/// The diff's rows, the widest line of each file in characters (the shared width of that file's unwrapped lines;
/// each file scrolls sideways on its own) and each file's largest line number (its number column's width).
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Rows {
    pub rows: Vec<Row>,
    pub widest: Vec<usize>,
    pub max_number: Vec<u32>,
    /// Built as [`Row::Pair`]s rather than one [`Row::Line`] per line.
    pub split: bool,
    /// Each shown file's added and removed lines (its header's `+N −M`).
    pub counts: Vec<(u32, u32)>,
    /// The changed part of a paired deletion or addition (file, hunk, line), as a byte range of its text.
    pub emphasis: HashMap<(usize, usize, usize), Range<usize>>,
}

/// Syntax colours of every line of `files`, by file, hunk and line. Each side is read in order as one text (the old: its
/// context and deletions; the new: its context and additions), so a line is coloured in its own side's context; a
/// context line takes the new side's. A binary file, or one no grammar knows, has none.
/// ponytail: the lines between hunks are not in the diff, so each side reads as if its hunks were contiguous; a block
/// comment or string opened in a gap colours the next hunk wrongly until it closes. Reading both revisions whole would
/// fix it. A parse `live` gives up on stops early (its result is then partial).
pub fn syntax(files: &[DiffFile], live: &dyn Fn() -> bool) -> Vec<Vec<Vec<Box<[Span]>>>> {
    files
        .iter()
        .map(|file| {
            let mut out: Vec<Vec<Box<[Span]>>> = file
                .hunks
                .iter()
                .map(|hunk| vec![Box::default(); hunk.lines.len()])
                .collect();
            if file.is_binary {
                return out;
            }
            for old in [true, false] {
                let side: Vec<(usize, usize)> = file
                    .hunks
                    .iter()
                    .enumerate()
                    .flat_map(|(h, hunk)| {
                        hunk.lines.iter().enumerate().filter_map(move |(i, line)| {
                            let on = match line.kind {
                                DiffLineKind::Context => true,
                                DiffLineKind::Deletion => old,
                                DiffLineKind::Addition => !old,
                            };
                            on.then_some((h, i))
                        })
                    })
                    .collect();
                let text: Vec<&str> = side
                    .iter()
                    .map(|&(h, i)| file.hunks[h].lines[i].content.as_str())
                    .collect();
                let name = file_path_for_side(
                    file,
                    if old {
                        ReviewSide::Old
                    } else {
                        ReviewSide::New
                    },
                );
                // No grammar for this side's name (a rename from `notes.txt`), too long, or stopped: the other side
                // still gets its turn (a stopped parse ends on its first line).
                let Some(spans) = highlight::spans_of_lines(name, &text, live) else {
                    continue;
                };
                for ((h, i), spans) in side.into_iter().zip(spans) {
                    out[h][i] = spans;
                }
            }
            out
        })
        .collect()
}

/// The lines before hunk `h` on one side: its start is the line after which it begins when it has no lines there.
fn before(start: u32, count: u32) -> u32 {
    if count == 0 {
        start
    } else {
        start.saturating_sub(1)
    }
}

/// How many unchanged lines the diff leaves out before `hunk` (after `previous`, or from the file's start). An added
/// or deleted file has lines on one side only, so the larger side's count is the gap.
pub fn gap_before(previous: Option<&DiffHunk>, hunk: &DiffHunk) -> u32 {
    let side = |start: u32, count: u32, prev: Option<(u32, u32)>| {
        let end = prev.map_or(0, |(s, c)| before(s, c) + c);
        before(start, count).saturating_sub(end)
    };
    side(
        hunk.old_start,
        hunk.old_count,
        previous.map(|p| (p.old_start, p.old_count)),
    )
    .max(side(
        hunk.new_start,
        hunk.new_count,
        previous.map(|p| (p.new_start, p.new_count)),
    ))
}

/// The changed middle of `old` against `new`, as a byte range of each: what is left after their common prefix and
/// suffix. None for identical lines, or lines that share nothing but blanks (rewritten whole: the line's tint says it).
/// ponytail: one span per line, so several separate edits in a line read as one span; a token diff would tell them
/// apart.
pub fn changed_span(old: &str, new: &str) -> Option<(Range<usize>, Range<usize>)> {
    if old == new {
        return None;
    }
    let common = |a: &mut dyn Iterator<Item = char>, b: &mut dyn Iterator<Item = char>| {
        let mut bytes = 0;
        let mut words = false;
        for (x, y) in a.zip(b) {
            if x != y {
                break;
            }
            bytes += x.len_utf8();
            words |= !x.is_whitespace();
        }
        (bytes, words)
    };
    let (prefix, words_before) = common(&mut old.chars(), &mut new.chars());
    let (suffix, words_after) = common(
        &mut old[prefix..].chars().rev(),
        &mut new[prefix..].chars().rev(),
    );
    (words_before || words_after).then(|| (prefix..old.len() - suffix, prefix..new.len() - suffix))
}

/// Pairs each deletion of a run with the addition at the same place in the run after it (`split`: as many as both
/// runs have; unified: only runs of the same length) and records the changed span of both.
fn emphasise(lines: &[DiffLine], split: bool, mut put: impl FnMut(usize, Range<usize>)) {
    let mut i = 0;
    while i < lines.len() {
        if lines[i].kind != DiffLineKind::Deletion {
            i += 1;
            continue;
        }
        let first = i;
        while i < lines.len() && lines[i].kind == DiffLineKind::Deletion {
            i += 1;
        }
        let middle = i;
        while i < lines.len() && lines[i].kind == DiffLineKind::Addition {
            i += 1;
        }
        let (deleted, added) = (middle - first, i - middle);
        if !split && deleted != added {
            continue;
        }
        for k in 0..deleted.min(added) {
            let (old, new) = (first + k, middle + k);
            if let Some((a, b)) = changed_span(&lines[old].content, &lines[new].content) {
                if !a.is_empty() {
                    put(old, a);
                }
                if !b.is_empty() {
                    put(new, b);
                }
            }
        }
    }
}

/// `review.tsx` `filePath`: the new path, else the old one.
pub fn file_path(file: &DiffFile) -> &str {
    file.new_path
        .as_deref()
        .or(file.old_path.as_deref())
        .unwrap_or("(unknown file)")
}

/// `filePathForSide`.
pub fn file_path_for_side(file: &DiffFile, side: ReviewSide) -> &str {
    let (first, second) = match side {
        ReviewSide::Old => (&file.old_path, &file.new_path),
        _ => (&file.new_path, &file.old_path),
    };
    first
        .as_deref()
        .or(second.as_deref())
        .unwrap_or("(unknown file)")
}

/// `lineSide`: a deletion is on the old side, anything else on the new.
pub fn line_side(line: &DiffLine) -> ReviewSide {
    if line.kind == DiffLineKind::Deletion {
        ReviewSide::Old
    } else {
        ReviewSide::New
    }
}

/// `lineNumber`.
pub fn line_number(line: &DiffLine, side: ReviewSide) -> Option<u32> {
    match side {
        ReviewSide::Old => line.old_line,
        ReviewSide::New => line.new_line,
        ReviewSide::File => line.new_line.or(line.old_line),
    }
}

fn same_target(a: &DiffTarget, b: &DiffTarget) -> bool {
    a == b
}

/// `review.tsx` `sourceRevisionFor`: a per-source key, else the scalar.
fn source_revision<'a>(diff: &'a DiffSnapshot, path: &str, side: ReviewSide) -> Option<&'a str> {
    let side = side.label();
    diff.source_revisions
        .as_ref()
        .and_then(|map| {
            map.get(&format!("{path}:{side}"))
                .or_else(|| map.get(&format!("{side}:{path}")))
                .or_else(|| map.get(path))
        })
        .map(String::as_str)
        .or(diff.source_revision.as_deref())
}

/// `commentMatchesDiff`: every server-owned anchor coordinate still describes this diff.
pub fn comment_matches_diff(comment: &ReviewComment, diff: &DiffSnapshot) -> bool {
    if matches!(comment.status, ReviewStatus::Stale | ReviewStatus::Orphaned)
        || comment.anchor_confidence == AnchorConfidence::None
        || comment.side == ReviewSide::File
    {
        return false;
    }
    let anchor = &comment.anchor;
    let anchored = anchor.path == comment.path
        && anchor.side == comment.side
        && same_target(&anchor.base, &comment.base)
        && anchor.base_revision == comment.base_revision
        && anchor.range == comment.range;
    if !same_target(&comment.base, &diff.target) || !anchored {
        return false;
    }
    source_revision(diff, &comment.path, comment.side) == Some(comment.base_revision.as_str())
}

/// The rows of `diff` (only file `path` when given) with `comments` placed under their lines; `split` pairs the
/// old and new side of each change instead of listing every line once.
pub fn build(
    diff: &DiffSnapshot,
    comments: &[ReviewComment],
    path: Option<&str>,
    split: bool,
) -> Rows {
    let placeable: Vec<usize> = (0..comments.len())
        .filter(|&i| comment_matches_diff(&comments[i], diff))
        .collect();
    let shown = path.filter(|p| diff.files.iter().any(|f| file_path(f) == *p));
    let mut out = Rows {
        split,
        widest: vec![0; diff.files.len()],
        max_number: vec![0; diff.files.len()],
        counts: vec![(0, 0); diff.files.len()],
        ..Rows::default()
    };
    // Binaries that are not pictures go last, as one line each.
    let order = (0..diff.files.len())
        .filter(|&fi| !binary_row(&diff.files[fi]))
        .chain((0..diff.files.len()).filter(|&fi| binary_row(&diff.files[fi])));
    for fi in order {
        let file = &diff.files[fi];
        if shown.is_some_and(|p| file_path(file) != p) {
            continue;
        }
        out.rows.push(Row::File { file: fi });
        if binary_row(file) {
            continue;
        }
        let note = if diff.unreadable.iter().any(|p| p == file_path(file)) {
            Some(Note::Unreadable)
        } else if file.deferred {
            Some(Note::Loading)
        } else if file.too_large {
            Some(Note::TooLarge)
        } else {
            None
        };
        if let Some(note) = note {
            out.rows.push(Row::Note { file: fi, note });
            continue;
        }
        if is_image(file_path(file)) {
            out.rows.push(Row::Images { file: fi });
        }
        // The comments on `line`, which `side` of the file it is on.
        let on = |line: &DiffLine| -> Vec<usize> {
            let side = line_side(line);
            let Some(number) = line_number(line, side) else {
                return vec![];
            };
            let line_path = file_path_for_side(file, side);
            placeable
                .iter()
                .copied()
                .filter(|&i| {
                    let c = &comments[i];
                    c.path == line_path
                        && c.side == side
                        && c.range.start <= number
                        && number <= c.range.end
                })
                .collect()
        };
        for (hi, hunk) in file.hunks.iter().enumerate() {
            let lines = gap_before(hi.checked_sub(1).map(|p| &file.hunks[p]), hunk);
            if lines > 0 {
                out.rows.push(Row::Gap { file: fi, lines });
            }
            out.rows.push(Row::Hunk { file: fi, hunk: hi });
            emphasise(&hunk.lines, split, |line, span| {
                out.emphasis.insert((fi, hi, line), span);
            });
            for line in &hunk.lines {
                out.widest[fi] = out.widest[fi].max(line.content.chars().count());
                match line.kind {
                    DiffLineKind::Addition => out.counts[fi].0 += 1,
                    DiffLineKind::Deletion => out.counts[fi].1 += 1,
                    DiffLineKind::Context => {}
                }
                out.max_number[fi] = out.max_number[fi]
                    .max(line.old_line.unwrap_or(0))
                    .max(line.new_line.unwrap_or(0));
            }
            let lines = &hunk.lines;
            if !split {
                for (li, line) in lines.iter().enumerate() {
                    let side = line_side(line);
                    let number = line_number(line, side);
                    out.rows.push(Row::Line {
                        file: fi,
                        hunk: hi,
                        line: li,
                        side,
                        number,
                    });
                    let on_line = on(line);
                    if let (Some(number), false) = (number, on_line.is_empty()) {
                        out.rows.push(Row::Thread {
                            file: fi,
                            side,
                            number,
                            comments: on_line,
                        });
                    }
                }
                continue;
            }
            // Split: a run of deletions and the additions after it sit side by side, line for line.
            let mut li = 0;
            while li < lines.len() {
                let (deleted, added) = if lines[li].kind == DiffLineKind::Context {
                    li += 1;
                    (li - 1..li, li - 1..li)
                } else {
                    let first = li;
                    while li < lines.len() && lines[li].kind == DiffLineKind::Deletion {
                        li += 1;
                    }
                    let middle = li;
                    while li < lines.len() && lines[li].kind == DiffLineKind::Addition {
                        li += 1;
                    }
                    (first..middle, middle..li)
                };
                for k in 0..deleted.len().max(added.len()) {
                    let left = (k < deleted.len()).then(|| deleted.start + k);
                    let right = (k < added.len()).then(|| added.start + k);
                    out.rows.push(Row::Pair {
                        file: fi,
                        hunk: hi,
                        left,
                        right,
                    });
                    // Both halves' comments sit under the pair once; a context line's are the new line's.
                    let mut on_pair: Vec<usize> = Vec::new();
                    for &line in [left, right].iter().flatten() {
                        for i in on(&lines[line]) {
                            if !on_pair.contains(&i) {
                                on_pair.push(i);
                            }
                        }
                    }
                    let anchor = right.or(left).map(|l| &lines[l]);
                    let number = anchor.and_then(|l| line_number(l, line_side(l)));
                    if let (Some(number), false) = (number, on_pair.is_empty()) {
                        out.rows.push(Row::Thread {
                            file: fi,
                            side: anchor.map_or(ReviewSide::New, line_side),
                            number,
                            comments: on_pair,
                        });
                    }
                }
            }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use perch_core::review::{LineRange, ReviewAnchor};
    use perch_core::source_control::{DiffFileStatus, DiffHunk};

    fn line(kind: DiffLineKind, old: Option<u32>, new: Option<u32>, text: &str) -> DiffLine {
        DiffLine {
            kind,
            content: text.into(),
            old_line: old,
            new_line: new,
        }
    }

    fn file(path: &str, binary: bool) -> DiffFile {
        DiffFile {
            old_path: Some(path.into()),
            new_path: Some(path.into()),
            status: DiffFileStatus::Modified,
            is_binary: binary,
            deferred: false,
            too_large: false,
            old_size: None,
            new_size: None,
            hunks: if binary {
                vec![]
            } else {
                vec![DiffHunk {
                    old_start: 1,
                    old_count: 2,
                    new_start: 1,
                    new_count: 2,
                    header: "@@ -1,2 +1,2 @@".into(),
                    lines: vec![
                        line(DiffLineKind::Context, Some(1), Some(1), "fn main() {"),
                        line(DiffLineKind::Deletion, Some(2), None, "    old();"),
                        line(
                            DiffLineKind::Addition,
                            None,
                            Some(2),
                            "    a_much_longer_new_line();",
                        ),
                    ],
                }]
            },
        }
    }

    fn diff(files: Vec<DiffFile>) -> DiffSnapshot {
        DiffSnapshot {
            workspace_id: "w".into(),
            target: DiffTarget::WorkingTree,
            files,
            hunk_count: 1,
            truncated: false,
            source_revision: Some("rev".into()),
            source_revisions: None,
            unreadable: vec![],
        }
    }

    fn comment(id: &str, path: &str, side: ReviewSide, start: u32, end: u32) -> ReviewComment {
        let range = LineRange { start, end };
        ReviewComment {
            id: id.into(),
            workspace_id: "w".into(),
            session_id: None,
            agent_id: None,
            path: path.into(),
            base: DiffTarget::WorkingTree,
            base_revision: "rev".into(),
            side,
            range,
            body: "note".into(),
            anchor: ReviewAnchor {
                path: path.into(),
                side,
                base: DiffTarget::WorkingTree,
                base_revision: "rev".into(),
                range,
                before: vec![],
                selected: vec![],
                after: vec![],
            },
            status: ReviewStatus::Unresolved,
            anchor_confidence: AnchorConfidence::Exact,
            created_at: 0,
            updated_at: 0,
            version: 1,
        }
    }

    #[test]
    fn rows_follow_files_hunks_and_lines() {
        let rows = build(
            &diff(vec![file("a.rs", false), file("b.rs", false)]),
            &[],
            None,
            false,
        )
        .rows;
        assert_eq!(rows.len(), 2 * (1 + 1 + 3));
        assert_eq!(rows[0], Row::File { file: 0 });
        assert_eq!(rows[1], Row::Hunk { file: 0, hunk: 0 });
        assert_eq!(
            rows[3],
            Row::Line {
                file: 0,
                hunk: 0,
                line: 1,
                side: ReviewSide::Old,
                number: Some(2)
            }
        );
        assert_eq!(
            rows[4],
            Row::Line {
                file: 0,
                hunk: 0,
                line: 2,
                side: ReviewSide::New,
                number: Some(2)
            }
        );
        assert_eq!(rows[5], Row::File { file: 1 });
    }

    #[test]
    fn pictures_show_both_sides_and_other_binaries_are_one_line_at_the_end() {
        let rows = build(
            &diff(vec![
                file("font.woff", true),
                file("a.rs", false),
                file("img.png", true),
            ]),
            &[],
            None,
            false,
        )
        .rows;
        let files: Vec<&Row> = rows
            .iter()
            .filter(|r| matches!(r, Row::File { .. } | Row::Images { .. }))
            .collect();
        assert_eq!(
            files,
            [
                &Row::File { file: 1 },
                &Row::File { file: 2 },
                &Row::Images { file: 2 },
                &Row::File { file: 0 },
            ]
        );
        assert_eq!(
            rows.last(),
            Some(&Row::File { file: 0 }),
            "the binary is its header alone, last"
        );
    }

    #[test]
    fn a_file_without_its_lines_says_why_in_one_row() {
        let mut later = file("later.rs", false);
        later.hunks.clear();
        later.deferred = true;
        let mut huge = file("huge.rs", false);
        huge.hunks.clear();
        huge.too_large = true;
        let mut lost = file("lost.rs", false);
        lost.hunks.clear();
        let mut d = diff(vec![later, huge, lost]);
        d.unreadable = vec!["lost.rs".into()];
        let rows = build(&d, &[], None, false).rows;
        assert_eq!(
            rows,
            vec![
                Row::File { file: 0 },
                Row::Note {
                    file: 0,
                    note: Note::Loading
                },
                Row::File { file: 1 },
                Row::Note {
                    file: 1,
                    note: Note::TooLarge
                },
                Row::File { file: 2 },
                Row::Note {
                    file: 2,
                    note: Note::Unreadable
                },
            ]
        );
    }

    #[test]
    fn thread_rows_follow_every_line_in_range() {
        let d = diff(vec![file("a.rs", false)]);
        let rows = build(
            &d,
            &[comment("c", "a.rs", ReviewSide::New, 1, 2)],
            None,
            false,
        )
        .rows;
        let threads: Vec<_> = rows
            .iter()
            .filter(|r| matches!(r, Row::Thread { .. }))
            .collect();
        assert_eq!(
            threads.len(),
            2,
            "under new line 1 and new line 2, as the web draws it"
        );
        assert!(
            matches!(rows[3], Row::Thread { number: 1, .. }),
            "right after its line"
        );
    }

    #[test]
    fn stale_or_other_target_comment_is_not_placed() {
        let d = diff(vec![file("a.rs", false)]);
        let mut stale = comment("s", "a.rs", ReviewSide::New, 1, 1);
        stale.status = ReviewStatus::Stale;
        let mut staged = comment("t", "a.rs", ReviewSide::New, 1, 1);
        staged.base = DiffTarget::Staged;
        staged.anchor.base = DiffTarget::Staged;
        let mut moved = comment("r", "a.rs", ReviewSide::New, 1, 1);
        moved.base_revision = "older".into();
        moved.anchor.base_revision = "older".into();
        let mut drifted = comment("d", "a.rs", ReviewSide::New, 1, 1);
        drifted.anchor.range = LineRange { start: 2, end: 2 };
        let rows = build(&d, &[stale, staged, moved, drifted], None, false).rows;
        assert!(rows.iter().all(|r| !matches!(r, Row::Thread { .. })));
    }

    #[test]
    fn path_filter_keeps_one_file() {
        let d = diff(vec![file("a.rs", false), file("b.rs", false)]);
        let rows = build(&d, &[], Some("b.rs"), false).rows;
        assert_eq!(rows[0], Row::File { file: 1 });
        assert_eq!(rows.len(), 5);
        assert_eq!(
            build(&d, &[], Some("gone.rs"), false).rows.len(),
            10,
            "an unknown path shows every file"
        );
    }

    fn hunk(old: (u32, u32), new: (u32, u32), lines: Vec<DiffLine>) -> DiffHunk {
        DiffHunk {
            old_start: old.0,
            old_count: old.1,
            new_start: new.0,
            new_count: new.1,
            header: String::new(),
            lines,
        }
    }

    #[test]
    fn each_side_is_coloured_in_its_own_context() {
        // A deletion that closes a block comment on the old side; on the new side the comment never opened.
        let mut f = file("lib.rs", false);
        f.hunks[0].lines = vec![
            line(DiffLineKind::Deletion, Some(1), None, "/* old"),
            line(DiffLineKind::Addition, None, Some(1), "// new"),
            line(DiffLineKind::Context, Some(2), Some(2), "fn main() {}"),
            line(DiffLineKind::Deletion, Some(3), None, "still comment */"),
            line(DiffLineKind::Addition, None, Some(3), "let s = \"x\";"),
        ];
        let spans = &syntax(&[f], &|| true)[0][0];
        let kind = |line: usize, at: u32| {
            spans[line]
                .iter()
                .find(|(s, e, _)| *s <= at && at < *e)
                .map(|(_, _, k)| crate::editor::theme::kind_name(*k))
        };
        assert_eq!(kind(0, 0), Some("comment"));
        assert_eq!(kind(1, 0), Some("comment"));
        // The old side is still inside "/* old" when it reaches its last line; the new side reads a string.
        assert_eq!(
            kind(3, 0),
            Some("comment"),
            "a deletion is coloured from the old text"
        );
        assert_eq!(kind(4, 8), Some("string"), "an addition from the new text");
        assert_eq!(kind(2, 0), Some("keyword"), "context: {:?}", spans[2]);
        // TypeScript reads with the JavaScript grammar; no grammar, no colour; spans stay inside their line.
        let mut ts = file("a.ts", false);
        ts.hunks[0].lines = vec![line(DiffLineKind::Addition, None, Some(1), "const a = 1;")];
        assert!(!syntax(&[ts], &|| true)[0][0][0].is_empty());
        let mut plain = file("notes.unknown-ext", false);
        plain.hunks[0].lines = vec![line(DiffLineKind::Addition, None, Some(1), "const a = 1;")];
        assert!(syntax(&[plain], &|| true)[0][0][0].is_empty());
        // A rename into a language colours its new side though the old name has no grammar.
        let mut renamed = file("a.rs", false);
        renamed.old_path = Some("a.txt".into());
        renamed.hunks[0].lines = vec![
            line(DiffLineKind::Deletion, Some(1), None, "fn old() {}"),
            line(DiffLineKind::Addition, None, Some(1), "fn new() {}"),
        ];
        let colours = &syntax(&[renamed], &|| true)[0][0];
        assert!(
            colours[0].is_empty() && !colours[1].is_empty(),
            "{colours:?}"
        );
        // A parse nobody waits for any more stops: no colours.
        let mut gone = file("lib.rs", false);
        gone.hunks[0].lines = vec![line(DiffLineKind::Addition, None, Some(1), "fn main() {}")];
        assert!(syntax(&[gone], &|| false)[0][0][0].is_empty());
        for line in spans.iter() {
            assert!(line.iter().all(|(s, e, _)| s < e));
        }
    }

    #[test]
    fn gaps_count_the_unchanged_lines_between_hunks() {
        let a = hunk((10, 5), (10, 6), vec![]);
        let b = hunk((40, 3), (41, 3), vec![]);
        // Before the first hunk: lines 1 to 9.
        assert_eq!(gap_before(None, &a), 9);
        // Between: old 15..39 (25 lines), new 16..40.
        assert_eq!(gap_before(Some(&a), &b), 25);
        // Adjacent hunks leave nothing out; a hunk at line 1 has nothing before it.
        assert_eq!(gap_before(Some(&a), &hunk((15, 2), (16, 2), vec![])), 0);
        assert_eq!(gap_before(None, &hunk((1, 2), (1, 2), vec![])), 0);
        // An insertion after line 5 (`-5,0`): five lines before it. An added file has none.
        assert_eq!(gap_before(None, &hunk((5, 0), (6, 2), vec![])), 5);
        assert_eq!(gap_before(None, &hunk((0, 0), (1, 2), vec![])), 0);
    }

    #[test]
    fn gap_rows_sit_before_their_hunk() {
        let mut f = file("a.rs", false);
        f.hunks[0].old_start = 8;
        f.hunks[0].new_start = 8;
        let rows = build(&diff(vec![f]), &[], None, false).rows;
        assert_eq!(rows[1], Row::Gap { file: 0, lines: 7 });
        assert_eq!(rows[2], Row::Hunk { file: 0, hunk: 0 });
    }

    #[test]
    fn changed_span_keeps_the_common_ends_plain() {
        // One edit inside the line.
        assert_eq!(
            changed_span("return all.sort(byName);", "return all.sort(byHot);"),
            Some((18..22, 18..21))
        );
        // Insert only: nothing to mark on the old side.
        assert_eq!(changed_span("f(a)", "f(a, b)"), Some((3..3, 3..6)));
        // Delete only.
        assert_eq!(changed_span("f(a, b)", "f(a)"), Some((3..6, 3..3)));
        assert_eq!(changed_span("same", "same"), None);
        // Nothing but blanks in common: the whole line changed.
        assert_eq!(
            changed_span("    old();", "    new_thing();"),
            Some((4..7, 4..13))
        );
        assert_eq!(changed_span("  a", "  b"), None);
        // Multibyte: ranges fall on character boundaries.
        let (old, new) = changed_span("héllo wörld", "héllo wérld").unwrap();
        assert_eq!(&"héllo wörld"[old], "ö");
        assert_eq!(&"héllo wérld"[new], "é");
    }

    #[test]
    fn emphasis_pairs_runs_in_split_and_equal_runs_in_unified() {
        let lines = vec![
            line(DiffLineKind::Deletion, Some(1), None, "let a = 1;"),
            line(DiffLineKind::Deletion, Some(2), None, "let b = 2;"),
            line(DiffLineKind::Addition, None, Some(1), "let a = 10;"),
        ];
        let collect = |split: bool| {
            let mut spans = vec![];
            emphasise(&lines, split, |line, span| spans.push((line, span)));
            spans
        };
        // "1;" became "10;": only the new side has a changed part, the inserted "0".
        assert_eq!(collect(true), vec![(2, 9..10)]);
        assert!(
            collect(false).is_empty(),
            "unified pairs only runs of equal length"
        );
    }

    #[test]
    fn counts_each_files_added_and_removed_lines() {
        let rows = build(
            &diff(vec![file("a.rs", false), file("b.png", true)]),
            &[],
            None,
            false,
        );
        assert_eq!(rows.counts, vec![(1, 1), (0, 0)]);
    }

    #[test]
    fn widest_line_counts_characters() {
        let mut f = file("a.rs", false);
        f.hunks[0].lines[0].content = "ééé".repeat(20);
        assert_eq!(build(&diff(vec![f]), &[], None, false).widest[0], 60);
    }

    #[test]
    fn split_pairs_a_deletion_with_the_addition_after_it() {
        let rows = build(&diff(vec![file("a.rs", false)]), &[], None, true);
        assert_eq!(rows.max_number, vec![2]);
        assert_eq!(
            rows.rows[2..],
            [
                Row::Pair {
                    file: 0,
                    hunk: 0,
                    left: Some(0),
                    right: Some(0)
                },
                Row::Pair {
                    file: 0,
                    hunk: 0,
                    left: Some(1),
                    right: Some(2)
                },
            ],
            "the context line is on both sides; the deletion sits beside the addition"
        );
    }

    #[test]
    fn split_leaves_the_other_side_empty_and_keeps_one_thread_per_pair() {
        let mut f = file("a.rs", false);
        f.hunks[0]
            .lines
            .push(line(DiffLineKind::Addition, None, Some(3), "extra();"));
        let d = diff(vec![f]);
        let comments = [
            comment("old", "a.rs", ReviewSide::Old, 2, 2),
            comment("new", "a.rs", ReviewSide::New, 2, 3),
        ];
        let rows = build(&d, &comments, None, true).rows;
        assert_eq!(
            rows[3],
            Row::Pair {
                file: 0,
                hunk: 0,
                left: Some(1),
                right: Some(2)
            }
        );
        assert!(matches!(&rows[4], Row::Thread { comments, .. } if comments == &[0, 1]));
        assert_eq!(
            rows[5],
            Row::Pair {
                file: 0,
                hunk: 0,
                left: None,
                right: Some(3)
            },
            "an addition with no deletion has an empty old side"
        );
        assert!(matches!(&rows[6], Row::Thread { comments, .. } if comments == &[1]));
    }
}
