//! `DiffView`: the review's diff drawn natively, as `review.tsx` draws its rows (header per file, header per
//! hunk, one row per line, kind tints, the hover `＋`, the selection, comment threads under their lines and the new
//! comment's field under the selection's last line), on
//! `gpui::list`: only rows on screen (and a margin) are laid out, each row's height
//! is measured once and cached, and a frame costs the same for 500 lines as for 20,000.
//!
//! The diff and its comments are the host store's ([`DiffView::set_data`]); the screen sends only view state
//! ([`DiffProps`]) and hears what the person did as [`DiffEvent`]s, so no line ever crosses into script. The file
//! header of the file at the top stays pinned there (CSS `sticky top-0`), pushed up by the next file's header; hunk
//! headers do not pin (the web's only stick to the left). Unwrapped, the lines of one file share one width (that
//! file's widest) and one horizontal offset, and each file scrolls sideways on its own, with a scrollbar of its own at
//! the bottom of its part of the view; wrapped, lines break at the view's width and the list measures them. A wheel or
//! trackpad gesture moves one axis only, the one its first step mostly moved.
//!
//! A line is drawn compactly: one number (the old line's for a deletion, else the new line's) and a colour bar on
//! the edge in place of a second number and a `+`/`−` column. A view at least [`SPLIT_WIDTH`] wide draws each change
//! as the old side beside the new side (`Row::Pair`); narrower, one line per row (`Layout` overrides either way).
//!
//! Keyboard: Up/Down move a row cursor over selectable lines, Enter or Space select (Shift extends), Tab leaves.
//! (The web makes every row a tab stop; 20,000 natively would be worse.)

use super::file_icon;
use super::rows::{self, file_path, file_path_for_side, Row, Rows};
use crate::editor::highlight::Span;
use crate::editor::theme::kind_name;
use crate::files::media::FetchSource;
use crate::git::store::DiffSnapshot;
use crate::mods::theme::Theme;
use gpui::{
    div, fill, list, point, prelude::*, px, size, AnyElement, App, Axis, Bounds, Context,
    DispatchPhase, EventEmitter, FocusHandle, Focusable, Hitbox, HitboxBehavior, Hsla,
    KeyDownEvent, ListAlignment, ListOffset, ListState, MouseButton, MouseDownEvent,
    MouseMoveEvent, MouseUpEvent, Pixels, Rgba, ScrollEvent, SharedString, TouchPhase, Window,
};
use gpui_base::input::HighlightStyleResolver as _;
use gpui_base::input::{InputEvent, Textarea, TextareaState};
use perch_core::review::{ReviewComment, ReviewSide, ReviewStatus};
use perch_core::source_control::{DiffFile, DiffFileStatus, DiffLine, DiffLineKind};
use std::cell::{Cell, RefCell};
use std::collections::{HashMap, HashSet};
use std::ops::Range;
use std::rc::Rc;
use std::sync::Arc;
use std::time::{Duration, Instant};

/// The web's root font size: `rem` in `review.tsx` is 16 px.
const REM: f32 = 16.;
const CODE_SIZE: f32 = 0.75 * REM;
const LINE_HEIGHT: f32 = CODE_SIZE * 1.5;
/// The web's `ui-monospace`: CoreText's monospaced system face (SF Mono), as the file editor draws.
const MONO: &str = ".AppleSystemUIFontMonospaced";
/// A view this wide or wider shows the old and new side of a change side by side.
const SPLIT_WIDTH: f32 = 1000.;
/// The change bar on a line's edge.
const BAR: f32 = 3.;
/// The `＋` button's own size, centred in that room and the line's height.
const PLUS_SIZE: f32 = 1. * REM;
/// A file's sideways scrollbar: its height, and the room left at the right for the vertical one.
const HBAR: f32 = 8.;
const HBAR_RIGHT: f32 = 14.;
/// A wheel step this long after the last one starts a new gesture, which latches its own axis (a mouse wheel and a
/// trackpad's momentum report no start).
const LATCH_GAP: Duration = Duration::from_millis(200);

/// How a change is laid out: by the view's width, or always one line per row, or always side by side.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub enum Layout {
    #[default]
    Auto,
    Unified,
    Split,
}

/// What the screen decides: which file, wrap, layout, the selected lines and the comment being edited.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct DiffProps {
    pub path: Option<String>,
    pub wrap: bool,
    pub layout: Layout,
    pub selection: Option<Selection>,
    pub editing: Option<Editing>,
    /// Whether to offer Ask agent on file headers (the host offers it).
    pub can_ask: bool,
    /// Whether to offer Open file on the headers of files that still exist (the screen opens Perch's file tab).
    pub can_open: bool,
    /// Whether a press on an "N unmodified lines" row asks the screen to show every line.
    pub can_expand: bool,
    /// Scroll to this file's header; a new number asks again for the same file.
    pub reveal: Option<(String, u64)>,
    /// The new comment's field, drawn under the selection's last line while lines are selected.
    pub composer: Option<Composer>,
    /// Files folded to their header.
    pub collapsed: Vec<String>,
    /// Files marked viewed; `None` offers no Viewed box.
    pub viewed: Option<Vec<String>>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Composer {
    pub body: String,
    /// Where the comment goes (the session chosen in the review header), shown beside the add button.
    pub target: Option<String>,
    /// Offer Ask agent about the selected lines.
    pub can_ask: bool,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Selection {
    pub path: String,
    pub side: ReviewSide,
    pub start: u32,
    pub end: u32,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Editing {
    pub comment: String,
    pub body: String,
}

/// What the person did, for the screen to act on.
#[derive(Clone, Debug, PartialEq)]
pub enum DiffEvent {
    SelectLine {
        path: String,
        side: ReviewSide,
        line: u32,
        extend: bool,
    },
    AddComment {
        path: String,
        side: ReviewSide,
        line: u32,
    },
    AskAgent {
        path: String,
    },
    /// A file header's Open file.
    OpenFile {
        path: String,
    },
    /// An "N unmodified lines" row was pressed.
    ShowAllLines,
    /// The reader scrolled another file to the top (a wheel or trackpad; not a `reveal`).
    TopFile {
        path: String,
    },
    /// A file listed without its patch came into view: read it (the host asks the Git store; no script runs).
    LoadFile {
        path: String,
    },
    /// A file's header was pressed: fold or unfold it.
    ToggleCollapsed {
        path: String,
    },
    ToggleViewed {
        path: String,
    },
    EditComment {
        comment: String,
    },
    EditBody {
        text: String,
    },
    SaveEdit {
        comment: String,
    },
    CancelEdit,
    /// The new comment's text changed.
    CommentBody {
        text: String,
    },
    SubmitComment,
    CancelComment,
    /// Ask agent about the selected lines.
    AskLines,
    Resolve {
        comment: String,
        resolved: bool,
    },
    Delete {
        comment: String,
    },
}

/// The theme's colours the diff draws with (`review.tsx`'s classes).
#[derive(Clone, Copy)]
struct Colors {
    panel: Hsla,
    text: Hsla,
    subtext: Hsla,
    overlay: Hsla,
    accent: Hsla,
    green: Hsla,
    red: Hsla,
    yellow: Hsla,
    blue: Hsla,
    peach: Hsla,
    mauve: Hsla,
    surface0: Hsla,
    surface1: Hsla,
    file_header: Hsla,
    hunk_header: Hsla,
}

fn color(hex: &str) -> Rgba {
    let v = u32::from_str_radix(hex.trim_start_matches('#'), 16).unwrap_or(0);
    gpui::rgb(v)
}

/// `color-mix(in srgb, a pct%, b)`.
fn mix(a: &str, pct: f32, b: &str) -> Hsla {
    let (a, b, t) = (color(a), color(b), pct / 100.);
    Rgba {
        r: a.r * t + b.r * (1. - t),
        g: a.g * t + b.g * (1. - t),
        b: a.b * t + b.b * (1. - t),
        a: 1.,
    }
    .into()
}

/// `color-mix(in srgb, c pct%, transparent)`.
fn alpha(hex: &str, pct: f32) -> Hsla {
    let mut c: Hsla = color(hex).into();
    c.a = pct / 100.;
    c
}

impl Colors {
    fn of(theme: &Theme) -> Self {
        let t = |k: &str| theme.token(k).unwrap_or("#000000").to_string();
        let c = |k: &str| Hsla::from(color(&t(k)));
        Self {
            panel: c("panel-bg"),
            text: c("text"),
            subtext: c("subtext-0"),
            overlay: c("overlay-0"),
            accent: c("accent"),
            green: c("green"),
            red: c("red"),
            yellow: c("yellow"),
            blue: c("blue"),
            peach: c("peach"),
            mauve: c("mauve"),
            surface0: c("surface-0"),
            surface1: c("surface-1"),
            file_header: mix(&t("surface-1"), 70., &t("panel-bg")),
            hunk_header: mix(&t("accent"), 8., &t("panel-bg")),
        }
    }
}

/// Row tints, kept apart from [`Colors`] because they are translucent over the panel.
#[derive(Clone, Copy)]
struct Tints {
    addition: Hsla,
    deletion: Hsla,
    /// The changed part of a paired line, over its line's tint.
    addition_span: Hsla,
    deletion_span: Hsla,
    hover_change: Hsla,
    hover_context: Hsla,
    selected: Hsla,
    /// The side of a split change that has no line.
    empty: Hsla,
}

impl Tints {
    fn of(theme: &Theme) -> Self {
        let t = |k: &str| theme.token(k).unwrap_or("#000000").to_string();
        Self {
            addition: alpha(&t("green"), 9.),
            deletion: alpha(&t("red"), 9.),
            addition_span: alpha(&t("green"), 25.),
            deletion_span: alpha(&t("red"), 25.),
            hover_change: alpha(&t("accent"), 15.),
            hover_context: alpha(&t("accent"), 12.),
            selected: alpha(&t("accent"), 12.),
            empty: alpha(&t("surface-1"), 45.),
        }
    }
}

/// A file's sideways scrollbar as last painted, in window coordinates.
#[derive(Clone, Debug, PartialEq)]
pub struct HBar {
    pub path: String,
    pub track: Bounds<Pixels>,
    pub thumb: Bounds<Pixels>,
    /// The file's largest offset: the thumb at the track's right end.
    pub max: f32,
}

/// A sideways scrollbar being dragged: the file, the pointer's x at the press, the offset then, and offset per
/// pixel of pointer travel.
struct HDrag {
    path: String,
    x: f32,
    offset: f32,
    scale: f32,
    max: f32,
}

/// The diff's vertical scrollbar over its rows. The list measures only the rows it has drawn, so its own height
/// grows as the reader scrolls; this bar instead counts every row as one line high, so the thumb's place and size
/// are the reader's place and share among all rows from the first frame, and a drag lands on the row it points at.
// ponytail: rows taller than a line (headers, threads) count as one line; a running mean of measured heights would
// track a thread-heavy diff more closely.
#[derive(Clone)]
struct RowBar(ListState);

impl gpui_base::ScrollbarHandle for RowBar {
    fn viewport_bounds(&self) -> Bounds<Pixels> {
        self.0.viewport_bounds()
    }
    fn offset(&self) -> gpui::Point<Pixels> {
        let top = self.0.logical_scroll_top();
        point(
            px(0.),
            -(px(LINE_HEIGHT) * top.item_ix as f32 + top.offset_in_item.min(px(LINE_HEIGHT))),
        )
    }
    fn set_offset(&self, offset: gpui::Point<Pixels>) {
        let y = f32::from(-offset.y).max(0.);
        let item_ix = ((y / LINE_HEIGHT) as usize).min(self.0.item_count().saturating_sub(1));
        self.0.scroll_to(ListOffset {
            item_ix,
            offset_in_item: px(y - item_ix as f32 * LINE_HEIGHT),
        });
    }
    fn content_size(&self) -> gpui::Size<Pixels> {
        let view = self.0.viewport_bounds().size;
        size(
            view.width,
            px(LINE_HEIGHT) * self.0.item_count() as f32 + view.height,
        )
    }
}

/// The reader's place by file: kept across a rebuild of the rows.
struct Anchor {
    path: String,
    rows_in: usize,
    offset_in_item: Pixels,
}

pub struct DiffView {
    focus: FocusHandle,
    list: ListState,
    diff: Option<Arc<DiffSnapshot>>,
    comments: Rc<Vec<ReviewComment>>,
    rows: Rc<Rows>,
    /// For each row, the index of its file's header row (for the pinned header).
    file_row: Rc<Vec<usize>>,
    /// Each row's place among the rows of its kind, for the parity probe's names (`git-diff-line@3`).
    ordinal: Rc<Vec<usize>>,
    props: DiffProps,
    colors: Colors,
    tints: Tints,
    /// Horizontal offset of each file's unwrapped lines, by file path (a file not here is at 0), so a new snapshot
    /// of the same comparison keeps each file where the reader left it.
    offsets: Rc<HashMap<String, f32>>,
    /// The view's width at the last paint.
    width: Rc<Cell<f32>>,
    /// The rows pair the two sides of a change (the view is at least [`SPLIT_WIDTH`] wide).
    split: bool,
    /// The keyboard's row (an index into rows), drawn with a ring while the view has focus.
    cursor: Option<usize>,
    /// The cursor's ring shows: the keyboard moved it (the web's `:focus-visible`), not a click.
    keyed: bool,
    /// The edit field of the comment being edited, made when editing starts.
    edit: Option<(String, gpui::Entity<TextareaState>)>,
    /// The file whose header was pinned at the last draw.
    pinned: Option<usize>,
    /// A wheel or trackpad scroll moved the list since the last draw (a `reveal`, the keyboard or the scrollbar do not).
    reader_scrolled: bool,
    /// The top file last reported with [`DiffEvent::TopFile`]; none after a reveal or a new diff, so the next scroll
    /// reports whatever file it reaches.
    top_reported: Option<usize>,
    /// The axis the wheel gesture under way moves (only that one), and when its last step came.
    latch: Option<(Axis, Instant)>,
    /// The sideways scrollbars at the last paint, one per file on screen that is wider than the view.
    hbars: Rc<RefCell<Vec<HBar>>>,
    hdrag: Option<HDrag>,
    /// A file asked for by `reveal` that the rows do not hold yet (its diff is on its way).
    reveal: Option<String>,
    /// The new comment's field while the composer is open, and the row it is drawn under.
    compose: Option<gpui::Entity<TextareaState>>,
    compose_row: Option<usize>,
    /// The next composer to open takes the keyboard (it was opened with a line's `＋`).
    focus_compose: bool,
    /// Counts row builds (tests read it: a scroll must build none).
    pub builds: u64,
    /// Each line's syntax colours for `diff` (by file, hunk and line), once its parse has finished; lines draw plain
    /// until then.
    syntax: Option<Rc<Syntax>>,
    /// The parse of the current diff; replacing it drops a stale parse's result.
    syntax_task: Option<gpui::Task<()>>,
    /// Where pictures' sides are read from (the window's core); none draws every picture as unavailable.
    fetch: Option<FetchSource>,
    /// Each picture side asked for in this comparison, and what it shows.
    images: Images,
    /// The deferred files already asked for in this snapshot.
    asked: Rc<RefCell<HashSet<String>>>,
}

/// One side of a changed picture: its path on that side, `old` or `new`, and its size (a new size is a new picture).
/// A picture's side: its path, `old` or `new`, and its version, so a picture changed again is read again.
type ImageKey = (String, &'static str, String);

/// The key of `path`'s `side` in `diff`: versioned by that side's revision, else the comparison's and its size.
fn picture_key(diff: &DiffSnapshot, path: &str, side: &'static str, size: Option<u64>) -> ImageKey {
    let version = diff
        .source_revisions
        .as_ref()
        .and_then(|revisions| revisions.get(&format!("{path}:{side}")).cloned())
        .unwrap_or_else(|| format!("{}:{size:?}", diff.source_revision.as_deref().unwrap_or("")));
    (path.to_string(), side, version)
}
type Images = Rc<RefCell<HashMap<ImageKey, Picture>>>;

/// The longest side a picture of the diff is decoded at: twice its box, for a Retina screen.
const PICTURE_SIDE: u32 = 512;
/// The most bytes read of one picture side (the core's own bound on `git-blob`).
const PICTURE_BYTES: u64 = 4 * 1024 * 1024;
/// A picture's box: its height, and its width at most.
const PICTURE_H: f32 = 8. * REM;

#[derive(Clone)]
enum Picture {
    Loading,
    Ready(Arc<gpui::RenderImage>, (f32, f32)),
    Failed,
}

/// Syntax spans by file, hunk and line ([`rows::syntax`]).
type Syntax = Vec<Vec<Vec<Box<[Span]>>>>;

impl EventEmitter<DiffEvent> for DiffView {}

impl Focusable for DiffView {
    fn focus_handle(&self, _: &App) -> FocusHandle {
        self.focus.clone()
    }
}

impl DiffView {
    pub fn new(theme: &Theme, cx: &mut Context<Self>) -> Self {
        let list = ListState::new(0, ListAlignment::Top, px(400.));
        // The list calls this for a wheel or trackpad scroll only (not `scroll_to`): the next draw reports the file.
        let view = cx.weak_entity();
        list.set_scroll_handler(move |_, _, cx| {
            view.update(cx, |view, _| view.reader_scrolled = true).ok();
        });
        Self {
            focus: cx.focus_handle(),
            list,
            diff: None,
            comments: Rc::default(),
            rows: Rc::default(),
            file_row: Rc::default(),
            ordinal: Rc::default(),
            props: DiffProps::default(),
            colors: Colors::of(theme),
            tints: Tints::of(theme),
            offsets: Rc::default(),
            width: Rc::new(Cell::new(0.)),
            split: false,
            cursor: None,
            keyed: false,
            edit: None,
            pinned: None,
            reader_scrolled: false,
            top_reported: None,
            latch: None,
            hbars: Rc::default(),
            hdrag: None,
            reveal: None,
            compose: None,
            compose_row: None,
            focus_compose: false,
            builds: 0,
            syntax: None,
            syntax_task: None,
            fetch: None,
            images: Rc::default(),
            asked: Rc::default(),
        }
    }

    pub fn rows(&self) -> &Rows {
        &self.rows
    }

    /// The file whose header is pinned at the top (as of the last draw).
    pub fn pinned_file(&self) -> Option<usize> {
        self.pinned
    }

    /// The view state the screen last sent.
    pub fn props(&self) -> &DiffProps {
        &self.props
    }

    pub fn list_state(&self) -> &ListState {
        &self.list
    }

    /// How far file `path`'s unwrapped lines are scrolled sideways.
    pub fn offset(&self, path: &str) -> f32 {
        self.offsets.get(path).copied().unwrap_or(0.)
    }

    /// The sideways scrollbars as last painted.
    pub fn hbars(&self) -> Vec<HBar> {
        self.hbars.borrow().clone()
    }

    /// Asks for the deferred files in `files` not yet asked for, and fetches the picture sides in `pictures`, each
    /// once, decoding off the UI thread. Called after the list laid out a frame; only a newly shown row costs anything.
    fn fetch_wanted(
        view: gpui::WeakEntity<Self>,
        (files, pictures): (Vec<String>, Vec<ImageKey>),
        cx: &mut App,
    ) {
        if files.is_empty() && pictures.is_empty() {
            return;
        }
        let Some(this) = view.upgrade() else {
            return;
        };
        let (asked, images, fetch, diff) = {
            let v = this.read(cx);
            (
                v.asked.clone(),
                v.images.clone(),
                v.fetch.clone(),
                v.diff.clone(),
            )
        };
        let new_files: Vec<String> = files
            .into_iter()
            .filter(|path| asked.borrow_mut().insert(path.clone()))
            .collect();
        if !new_files.is_empty() {
            let view = view.clone();
            cx.defer(move |cx| {
                view.update(cx, |_, cx| {
                    for path in new_files {
                        cx.emit(DiffEvent::LoadFile { path });
                    }
                })
                .ok();
            });
        }
        let (Some(diff), source) = (diff, fetch.and_then(|fetch| fetch(cx))) else {
            return;
        };
        let target = serde_json::to_string(&diff.target).unwrap_or_default();
        for key in pictures {
            images.borrow_mut().insert(key.clone(), Picture::Loading);
            let Some(source) = source.clone() else {
                images.borrow_mut().insert(key, Picture::Failed);
                continue;
            };
            let (workspace, target, (path, side)) = (
                diff.workspace_id.clone(),
                target.clone(),
                (key.0.clone(), key.1),
            );
            let decoded = cx.background_executor().spawn(async move {
                let bytes =
                    source.fetch_git_blob(&workspace, &target, &path, side, PICTURE_BYTES)?;
                crate::mods::chat_visuals::decode(&bytes, PICTURE_SIDE)
            });
            let (images, view) = (images.clone(), view.clone());
            cx.spawn(async move |cx| {
                let shown = match decoded.await {
                    Ok((image, size)) => Picture::Ready(image, size),
                    Err(_) => Picture::Failed,
                };
                cx.update(|cx| {
                    // A comparison changed meanwhile cleared the map: this picture is no longer wanted.
                    let mut images = images.borrow_mut();
                    if let Some(slot) = images.get_mut(&key) {
                        *slot = shown;
                        drop(images);
                        view.update(cx, |_, cx| cx.notify()).ok();
                    }
                });
            })
            .detach();
        }
    }

    /// Pictures' sides are read through `fetch`.
    pub fn set_fetch(&mut self, fetch: FetchSource) {
        self.fetch = Some(fetch);
    }

    pub fn set_theme(&mut self, theme: &Theme, cx: &mut Context<Self>) {
        self.colors = Colors::of(theme);
        self.tints = Tints::of(theme);
        cx.notify();
    }

    /// The store's diff and comments; rows are rebuilt only when either is a different value.
    pub fn set_data(
        &mut self,
        diff: Option<Arc<DiffSnapshot>>,
        comments: Rc<Vec<ReviewComment>>,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let same_diff = match (&self.diff, &diff) {
            (Some(a), Some(b)) => Arc::ptr_eq(a, b),
            (None, None) => true,
            _ => false,
        };
        if same_diff && Rc::ptr_eq(&self.comments, &comments) {
            return;
        }
        // A new snapshot of the same comparison (after a stage, a refresh or any action) keeps the reader's place;
        // another comparison starts at the top.
        let same_comparison = match (&self.diff, &diff) {
            (Some(a), Some(b)) => a.target == b.target,
            (None, None) => true,
            _ => false,
        };
        let anchor = self.top_anchor();
        self.diff = diff;
        self.comments = comments;
        if !same_diff {
            self.top_reported = None;
            self.asked.borrow_mut().clear();
            // ponytail: each file merged into a listed comparison parses the whole diff's syntax again; a parse per
            // file, kept across snapshots, would parse only the new file.
            self.parse_syntax(cx);
        }
        if !same_comparison {
            self.images.borrow_mut().clear();
        }
        self.rebuild(anchor.filter(|_| same_comparison), window, cx);
    }

    /// Colours the new diff's lines on a thread of its own (as the editor's highlighter: a headless test's executor
    /// runs "background" tasks inline), installed when done if the diff is still the same.
    fn parse_syntax(&mut self, cx: &mut Context<Self>) {
        // ponytail: the drawer's review and a review tab of the same diff each parse it on a thread of their own; a
        // parse cached in `Diffs` by snapshot would serve both.
        self.syntax = None;
        self.syntax_task = None;
        let Some(diff) = self.diff.clone() else {
            return;
        };
        let (send, receive) = futures::channel::oneshot::channel();
        let shared = diff.clone();
        let spawned = std::thread::Builder::new()
            .name("perch-diff-highlight".into())
            .spawn(move || {
                // Below the UI thread: colour can wait, a scroll cannot.
                #[cfg(target_os = "macos")]
                // SAFETY: sets this thread's own QoS class; no pointers.
                unsafe {
                    libc::pthread_set_qos_class_self_np(libc::qos_class_t::QOS_CLASS_UTILITY, 0);
                }
                // A new diff or a closed view drops the receiver: the parse stops.
                let syntax = rows::syntax(&shared.files, &|| !send.is_canceled());
                let _ = send.send(syntax);
            });
        if spawned.is_err() {
            return;
        }
        self.syntax_task = Some(cx.spawn(async move |this, cx| {
            let Ok(syntax) = receive.await else { return };
            this.update(cx, |view, cx| {
                if view.diff.as_ref().is_some_and(|d| Arc::ptr_eq(d, &diff)) {
                    view.syntax = Some(Rc::new(syntax));
                    cx.notify();
                }
            })
            .ok();
        }));
    }

    /// Opens, keeps or closes the new comment's field as the props say, and moves it under the selection's last line;
    /// the rows it leaves and joins are measured again.
    fn sync_composer(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let Some(composer) = self.props.composer.clone() else {
            self.compose = None;
            if let Some(row) = self.compose_row.take() {
                self.list.remeasure_items(row..row + 1);
            }
            return;
        };
        let field = match &self.compose {
            Some(field) => {
                if field.read(cx).value().as_ref() != composer.body {
                    field.update(cx, |f, cx| f.set_value(composer.body.clone(), window, cx));
                }
                field.clone()
            }
            None => {
                let field = cx.new(|cx| {
                    let mut state = TextareaState::new(window, cx).auto_grow(2, 12);
                    state.set_value(composer.body.clone(), window, cx);
                    state
                });
                cx.subscribe(&field, |_, field, event: &InputEvent, cx| {
                    if matches!(event, InputEvent::Change) {
                        let text = field.read(cx).value().to_string();
                        cx.emit(DiffEvent::CommentBody { text });
                    }
                })
                .detach();
                self.compose = Some(field.clone());
                field
            }
        };
        if std::mem::take(&mut self.focus_compose) {
            let handle = field.read(cx).focus_handle(cx);
            window.focus(&handle, cx);
        }
        let row = self.selection_end_row();
        if row != self.compose_row {
            for r in [self.compose_row, row].into_iter().flatten() {
                self.list.remeasure_items(r..r + 1);
            }
            self.compose_row = row;
        }
    }

    /// The row of the selection's last line (where the composer goes).
    fn selection_end_row(&self) -> Option<usize> {
        let diff = self.diff.as_deref()?;
        let sel = self.props.selection.as_ref()?;
        let on = |file: usize, hunk: usize, line: usize| {
            let f = &diff.files[file];
            let l = &f.hunks[hunk].lines[line];
            let side = rows::line_side(l);
            side == sel.side
                && rows::line_number(l, side) == Some(sel.end)
                && file_path_for_side(f, side) == sel.path
        };
        self.rows.rows.iter().position(|r| match *r {
            Row::Line {
                file, hunk, line, ..
            } => on(file, hunk, line),
            Row::Pair {
                file,
                hunk,
                left,
                right,
            } => [left, right]
                .into_iter()
                .flatten()
                .any(|line| on(file, hunk, line)),
            _ => false,
        })
    }

    /// Scrolls to the file `reveal` asked for, once the rows hold it.
    fn apply_reveal(&mut self) {
        let Some(diff) = self.diff.as_deref() else {
            return;
        };
        let Some(path) = &self.reveal else {
            return;
        };
        let header = self.rows.rows.iter().position(
            |r| matches!(r, Row::File { file } if file_path(&diff.files[*file]) == path.as_str()),
        );
        if let Some(item_ix) = header {
            self.list.scroll_to(ListOffset {
                item_ix,
                offset_in_item: px(0.),
            });
            self.reveal = None;
            self.top_reported = None;
        }
    }

    /// Where the reader is, by file rather than row: the top row's file path, how many rows into that file it is,
    /// and how far into that row.
    fn top_anchor(&self) -> Option<Anchor> {
        let diff = self.diff.as_deref()?;
        let top = self.list.logical_scroll_top();
        let header = *self.file_row.get(top.item_ix)?;
        let Row::File { file } = self.rows.rows.get(header)? else {
            return None;
        };
        Some(Anchor {
            path: file_path(diff.files.get(*file)?).to_string(),
            rows_in: top.item_ix - header,
            offset_in_item: top.offset_in_item,
        })
    }

    pub fn set_props(&mut self, props: DiffProps, window: &mut Window, cx: &mut Context<Self>) {
        if props == self.props {
            return;
        }
        let old = std::mem::replace(&mut self.props, props);
        if self.props.reveal != old.reveal {
            self.reveal = self.props.reveal.as_ref().map(|(path, _)| path.clone());
        }
        let editing_changed = old.editing.as_ref().map(|e| &e.comment)
            != self.props.editing.as_ref().map(|e| &e.comment);
        if old.path != self.props.path {
            self.rebuild(None, window, cx);
        } else if editing_changed || old.collapsed != self.props.collapsed {
            let anchor = self.top_anchor();
            self.rebuild(anchor, window, cx);
        } else if old.wrap != self.props.wrap {
            self.offsets = Rc::default();
            self.list.remeasure();
        }
        self.apply_reveal();
        self.sync_composer(window, cx);
        // A field that grew or shrank with its text changes its row's height.
        if old.composer.as_ref().map(|c| &c.body) != self.props.composer.as_ref().map(|c| &c.body) {
            if let Some(row) = self.compose_row {
                self.list.remeasure_items(row..row + 1);
            }
        }
        // The edit field follows the screen's body (another copy of the screen may have typed it).
        if let (Some(editing), Some((id, field))) = (&self.props.editing, &self.edit) {
            if *id == editing.comment && field.read(cx).value().as_ref() != editing.body {
                let body = editing.body.clone();
                field.update(cx, |f, cx| f.set_value(body, window, cx));
            }
        }
        cx.notify();
    }

    /// Rebuilds the rows. With `anchor` the reader stays where they were (that file, that many rows into it); without
    /// one the list and every file's sideways offset go back to the start.
    fn rebuild(&mut self, anchor: Option<Anchor>, window: &mut Window, cx: &mut Context<Self>) {
        self.builds += 1;
        if anchor.is_none() {
            self.offsets = Rc::default();
        }
        let mut rows = match &self.diff {
            Some(diff) => rows::build(diff, &self.comments, self.props.path.as_deref(), self.split),
            None => Rows::default(),
        };
        // A folded file keeps only its header.
        if let (Some(diff), false) = (&self.diff, self.props.collapsed.is_empty()) {
            let folded: Vec<bool> = diff
                .files
                .iter()
                .map(|f| self.props.collapsed.iter().any(|p| p == file_path(f)))
                .collect();
            rows.rows
                .retain(|r| matches!(r, Row::File { .. }) || !folded[r.file()]);
        }
        let mut file_row = Vec::with_capacity(rows.rows.len());
        let mut ordinal = Vec::with_capacity(rows.rows.len());
        let mut counts = [0usize; 5];
        let mut current = 0;
        for (i, row) in rows.rows.iter().enumerate() {
            if matches!(row, Row::File { .. }) {
                current = i;
            }
            file_row.push(current);
            let kind = probe_kind(row);
            ordinal.push(counts[kind]);
            counts[kind] += 1;
        }
        let top = self.list.logical_scroll_top();
        self.list.reset(rows.rows.len());
        if let Some(anchor) = anchor {
            // A change of layout moves every row of a file: its header goes to the top.
            let layout_changed = self.rows.split != rows.split;
            let place = self.diff.as_deref().and_then(|diff| {
                let header = rows.rows.iter().position(|r| {
                    matches!(r, Row::File { file } if file_path(&diff.files[*file]) == anchor.path)
                })?;
                let len = rows.rows[header + 1..]
                    .iter()
                    .position(|r| matches!(r, Row::File { .. }))
                    .map_or(rows.rows.len() - header, |n| n + 1);
                Some(if layout_changed {
                    ListOffset {
                        item_ix: header,
                        offset_in_item: px(0.),
                    }
                } else if anchor.rows_in < len {
                    ListOffset {
                        item_ix: header + anchor.rows_in,
                        offset_in_item: anchor.offset_in_item,
                    }
                } else {
                    ListOffset {
                        item_ix: header + len - 1,
                        offset_in_item: px(0.),
                    }
                })
            });
            match place {
                Some(place) => self.list.scroll_to(place),
                // The file left the diff: stay at the same row, as near as the new rows allow.
                None if !rows.rows.is_empty() => self.list.scroll_to(ListOffset {
                    item_ix: top.item_ix.min(rows.rows.len() - 1),
                    offset_in_item: px(0.),
                }),
                None => {}
            }
        }
        self.rows = Rc::new(rows);
        self.file_row = Rc::new(file_row);
        self.ordinal = Rc::new(ordinal);
        if self.cursor.is_some_and(|c| c >= self.rows.rows.len()) {
            self.cursor = None;
        }
        self.compose_row = None;
        self.sync_composer(window, cx);
        self.apply_reveal();
        self.edit = match &self.props.editing {
            Some(editing) => Some(match self.edit.take() {
                Some((id, field)) if id == editing.comment => (id, field),
                _ => {
                    let body = editing.body.clone();
                    let field = cx.new(|cx| {
                        let mut state = TextareaState::new(window, cx).auto_grow(3, 12);
                        state.set_value(body, window, cx);
                        state
                    });
                    cx.subscribe(&field, |_, field, event: &InputEvent, cx| {
                        if matches!(event, InputEvent::Change) {
                            let text = field.read(cx).value().to_string();
                            cx.emit(DiffEvent::EditBody { text });
                        }
                    })
                    .detach();
                    (editing.comment.clone(), field)
                }
            }),
            None => None,
        };
        cx.notify();
    }

    /// The line a click or key on `row` means. For a pair, `right` picks a half (a context line is the same line in
    /// both); none picks the new side's line, else the old side's.
    fn line_at(&self, row: usize, right: Option<bool>) -> Option<(String, ReviewSide, u32)> {
        let diff = self.diff.as_deref()?;
        let (file, hunk, line) = match self.rows.rows.get(row)? {
            Row::Line {
                file, hunk, line, ..
            } => (*file, *hunk, *line),
            Row::Pair {
                file,
                hunk,
                left,
                right: new,
            } => {
                // A click names its half and an empty half is nothing; a key takes whichever side has a line.
                let picked = match right {
                    Some(false) => *left,
                    Some(true) => *new,
                    None => new.or(*left),
                };
                (*file, *hunk, picked?)
            }
            _ => return None,
        };
        let file = &diff.files[file];
        let line = &file.hunks[hunk].lines[line];
        let side = rows::line_side(line);
        Some((
            file_path_for_side(file, side).to_string(),
            side,
            rows::line_number(line, side)?,
        ))
    }

    fn select_row(
        &mut self,
        row: usize,
        right: Option<bool>,
        extend: bool,
        cx: &mut Context<Self>,
    ) {
        if let Some((path, side, line)) = self.line_at(row, right) {
            self.cursor = Some(row);
            cx.emit(DiffEvent::SelectLine {
                path,
                side,
                line,
                extend,
            });
        }
    }

    fn move_cursor(&mut self, down: bool, cx: &mut Context<Self>) {
        let count = self.rows.rows.len();
        let start = self.cursor.unwrap_or(if down { usize::MAX } else { count });
        let mut at = start;
        loop {
            at = if down {
                at.wrapping_add(1)
            } else {
                at.wrapping_sub(1)
            };
            if at >= count {
                return;
            }
            if self.line_at(at, None).is_some() {
                break;
            }
        }
        self.cursor = Some(at);
        self.list.scroll_to_reveal_item(at);
        cx.notify();
    }

    fn on_key(&mut self, event: &KeyDownEvent, window: &mut Window, cx: &mut Context<Self>) {
        if self
            .edit
            .as_ref()
            .is_some_and(|(_, field)| field.read(cx).focus_handle(cx).contains_focused(window, cx))
        {
            return;
        }
        let shift = event.keystroke.modifiers.shift;
        self.keyed = true;
        match event.keystroke.key.as_str() {
            "down" => self.move_cursor(true, cx),
            "up" => self.move_cursor(false, cx),
            "enter" | "space" => match self.cursor {
                Some(row) => self.select_row(row, None, shift, cx),
                None => return,
            },
            _ => return,
        }
        cx.stop_propagation();
    }

    /// A wheel step over a row of `file`. A gesture moves one axis only, the one it mostly moved in its first step:
    /// down the list, or sideways through that file's lines (Shift turns a mouse wheel sideways).
    fn on_wheel(&mut self, file: usize, event: &ScrollEvent, cx: &mut Context<Self>) {
        let delta = event.delta.pixel_delta(px(LINE_HEIGHT));
        let (dx, dy) = if event.modifiers.shift && delta.x == px(0.) {
            (f32::from(delta.y), 0.)
        } else {
            (f32::from(delta.x), f32::from(delta.y))
        };
        if event.touch_phase == TouchPhase::Started {
            self.latch = None;
        }
        if dx == 0. && dy == 0. {
            return;
        }
        let path = self
            .diff
            .as_deref()
            .and_then(|d| d.files.get(file))
            .map(|f| file_path(f).to_string());
        let max = (self.content_width(file) - self.visible_width()).max(0.);
        // A file that cannot move sideways (wrapped, or no wider than the view) never holds a gesture sideways: it
        // goes to the list instead of doing nothing.
        let sideways = !self.props.wrap && max > 0. && path.is_some();
        let now = Instant::now();
        let axis = match self.latch {
            Some((axis, at))
                if now.duration_since(at) < LATCH_GAP && (axis == Axis::Vertical || sideways) =>
            {
                axis
            }
            _ if sideways && dx.abs() > dy.abs() => Axis::Horizontal,
            _ => Axis::Vertical,
        };
        self.latch = Some((axis, now));
        if axis == Axis::Vertical {
            // The list scrolls; the sideways part of the step is dropped.
            return;
        }
        // Sideways: the list must not take the vertical part.
        cx.stop_propagation();
        if let (Some(path), true) = (path, dx != 0.) {
            self.set_offset(path, self.offset_of(file) - dx, max, cx);
        }
    }

    fn offset_of(&self, file: usize) -> f32 {
        self.diff
            .as_deref()
            .and_then(|d| d.files.get(file))
            .map_or(0., |f| self.offset(file_path(f)))
    }

    fn set_offset(&mut self, path: String, offset: f32, max: f32, cx: &mut Context<Self>) {
        let next = offset.clamp(0., max);
        if self.offsets.get(&path).copied().unwrap_or(0.) != next {
            Rc::make_mut(&mut self.offsets).insert(path, next);
            cx.notify();
        }
    }

    /// A press on a file's sideways scrollbar: on the thumb it starts a drag; on the track the thumb's middle jumps
    /// there first.
    fn press_hbar(&mut self, bar: &HBar, x: f32, cx: &mut Context<Self>) {
        let room = f32::from(bar.track.size.width - bar.thumb.size.width).max(1.);
        let scale = bar.max / room;
        let mut offset = self.offset(&bar.path);
        if !(f32::from(bar.thumb.left())..=f32::from(bar.thumb.right())).contains(&x) {
            let left = x - f32::from(bar.track.left()) - f32::from(bar.thumb.size.width) / 2.;
            offset = (left * scale).clamp(0., bar.max);
            self.set_offset(bar.path.clone(), offset, bar.max, cx);
        }
        self.hdrag = Some(HDrag {
            path: bar.path.clone(),
            x,
            offset,
            scale,
            max: bar.max,
        });
    }

    fn drag_hbar(&mut self, x: f32, cx: &mut Context<Self>) {
        if let Some(d) = &self.hdrag {
            let (path, offset, max) = (d.path.clone(), d.offset + (x - d.x) * d.scale, d.max);
            self.set_offset(path, offset, max, cx);
        }
    }

    /// The width a line's cell shows: the view's, or half of it for each side of a split change.
    fn visible_width(&self) -> f32 {
        if self.rows.split {
            self.width.get() / 2.
        } else {
            self.width.get()
        }
    }

    /// The shared width of `file`'s unwrapped lines: the bar, the number and its widest code.
    fn content_width(&self, file: usize) -> f32 {
        let (number, bar) = gutters(&self.rows, file);
        // ponytail: SF Mono's advance is 0.6 em; a measured advance would replace this if the mono face changes.
        number + bar + self.rows.widest.get(file).copied().unwrap_or(0) as f32 * CODE_SIZE * 0.6
    }
}

/// `file`'s number column, as wide as its own largest number (a short file's code starts near the edge), and the
/// change bar's.
fn gutters(rows: &Rows, file: usize) -> (f32, f32) {
    let digits = rows
        .max_number
        .get(file)
        .copied()
        .unwrap_or(0)
        .to_string()
        .len()
        .max(2) as f32;
    (digits * CODE_SIZE * 0.6 + 0.9 * REM, BAR)
}

/// `color` as `#rrggbb`, for markup drawn in it.
fn hex(color: Hsla) -> String {
    let rgba = Rgba::from(color);
    format!(
        "#{:02x}{:02x}{:02x}",
        (rgba.r * 255.).round() as u8,
        (rgba.g * 255.).round() as u8,
        (rgba.b * 255.).round() as u8
    )
}

/// A file header's icons (Lucide's external-link, circle-check and message-square), drawn in `currentColor`.
const OPEN_ICON: &str = r#"<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg>"#;
const VIEWED_ICON: &str = r#"<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/></svg>"#;
const ASK_ICON: &str = r#"<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2z"/></svg>"#;

/// A file's Git letter and its colour, as `GitMarker` draws them in the rail.
fn status_letter(status: &DiffFileStatus, c: &Colors) -> (&'static str, Hsla) {
    match status {
        DiffFileStatus::Added => ("A", c.green),
        DiffFileStatus::Copied => ("C", c.green),
        DiffFileStatus::Deleted => ("D", c.red),
        DiffFileStatus::Modified => ("M", c.yellow),
        DiffFileStatus::Renamed => ("R", c.yellow),
        DiffFileStatus::TypeChanged => ("T", c.yellow),
        DiffFileStatus::Binary => ("M", c.yellow),
    }
}

fn capitalized(word: &str) -> String {
    let mut chars = word.chars();
    chars
        .next()
        .map(|c| c.to_uppercase().chain(chars).collect())
        .unwrap_or_default()
}

/// What one frame's rows need, cloned once per frame into the list's builder.
#[derive(Clone)]
struct Frame {
    ordinal: Rc<Vec<usize>>,
    view: gpui::WeakEntity<DiffView>,
    diff: Option<Arc<DiffSnapshot>>,
    comments: Rc<Vec<ReviewComment>>,
    rows: Rc<Rows>,
    props: Rc<DiffProps>,
    colors: Colors,
    tints: Tints,
    offsets: Rc<HashMap<String, f32>>,
    /// The view's width at the last paint (the web's `100cqi`).
    view_width: f32,
    /// The window's scale factor, the file icons are rasterised at.
    scale: f32,
    cursor: Option<usize>,
    focused: bool,
    edit: Option<(String, gpui::Entity<TextareaState>)>,
    /// The new comment's field and the row it is drawn under.
    compose: Option<(usize, gpui::Entity<TextareaState>)>,
    syntax: Option<Rc<Syntax>>,
    images: Images,
}

/// Bytes as a person reads them, as the web's `formatBytes`.
fn format_bytes(bytes: u64) -> String {
    if bytes < 1024 {
        format!("{bytes} B")
    } else if bytes < 1024 * 1024 {
        format!("{} KB", ((bytes as f64 / 1024.).round() as u64).max(1))
    } else {
        format!("{:.1} MB", bytes as f64 / (1024. * 1024.))
    }
}

/// A binary file's header label: "binary", and its sizes, old → new.
fn binary_label(file: &perch_core::source_control::DiffFile) -> String {
    let sizes = match (file.old_size, file.new_size) {
        (Some(old), Some(new)) => format!(" · {} → {}", format_bytes(old), format_bytes(new)),
        (Some(one), None) | (None, Some(one)) => format!(" · {}", format_bytes(one)),
        (None, None) => String::new(),
    };
    format!("binary{sizes}")
}

/// The row kinds the parity probe names, as an index: file header, hunk header, line, thread, other.
fn probe_kind(row: &Row) -> usize {
    match row {
        Row::File { .. } => 0,
        Row::Hunk { .. } => 1,
        Row::Line { .. } | Row::Pair { .. } => 2,
        Row::Thread { .. } => 3,
        Row::Note { .. } | Row::Images { .. } | Row::Gap { .. } => 4,
    }
}

/// `element` named `name` for the parity probe (`gpui_shell::probe`), with the colours the row draws, as a
/// script's `.id(...)` is; as it is when the probe is off.
fn probed(name: String, background: Option<Hsla>, text: Hsla, element: AnyElement) -> AnyElement {
    if !gpui_shell::probing() {
        return element;
    }
    let mut style = gpui::StyleRefinement::default();
    style.text.color = Some(text);
    style.background = background.map(Into::into);
    gpui_shell::probe_wrap(name.into(), style, element)
}

impl Frame {
    /// What the rows the list laid out in `viewport` (and a screen below it) still need: the deferred files to read,
    /// and the picture sides to fetch.
    fn wanted(&self, list: &ListState, viewport: Bounds<Pixels>) -> (Vec<String>, Vec<ImageKey>) {
        let (mut files, mut pictures) = (vec![], vec![]);
        let Some(diff) = self.diff.as_deref() else {
            return (files, pictures);
        };
        let below = viewport.bottom() + viewport.size.height;
        for ix in list.logical_scroll_top().item_ix..self.rows.rows.len() {
            let Some(b) = list.bounds_for_item(ix) else {
                break;
            };
            if b.top() >= below {
                break;
            }
            match &self.rows.rows[ix] {
                Row::Note {
                    file,
                    note: rows::Note::Loading,
                } => {
                    files.push(file_path(&diff.files[*file]).to_string());
                }
                Row::Images { file } => {
                    let f = &diff.files[*file];
                    for (path, side, size) in [
                        (&f.old_path, "old", f.old_size),
                        (&f.new_path, "new", f.new_size),
                    ] {
                        if let Some(path) = path {
                            let key = picture_key(diff, path, side, size);
                            if !self.images.borrow().contains_key(&key) {
                                pictures.push(key);
                            }
                        }
                    }
                }
                _ => {}
            }
        }
        (files, pictures)
    }

    /// The sideways scrollbars for the rows the list laid out in `viewport`: one per file on screen wider than the
    /// view, at the bottom of that file's part of the view (the view's bottom while the file runs past it).
    fn hbars(&self, list: &ListState, viewport: Bounds<Pixels>) -> Vec<HBar> {
        let Some(diff) = self.diff.as_deref() else {
            return vec![];
        };
        if self.props.wrap {
            return vec![];
        }
        let visible = if self.rows.split {
            self.view_width / 2.
        } else {
            self.view_width
        };
        // Each file's run of laid-out rows: (file, top, bottom).
        let mut spans: Vec<(usize, Pixels, Pixels)> = vec![];
        for ix in list.logical_scroll_top().item_ix..self.rows.rows.len() {
            let Some(b) = list.bounds_for_item(ix) else {
                break;
            };
            if b.top() >= viewport.bottom() {
                break;
            }
            let file = self.rows.rows[ix].file();
            match spans.last_mut() {
                Some(span) if span.0 == file => span.2 = b.bottom(),
                _ => spans.push((file, b.top(), b.bottom())),
            }
        }
        let width = viewport.size.width - px(HBAR_RIGHT);
        spans
            .into_iter()
            .filter_map(|(file, top, bottom)| {
                let content = self.content_width(file);
                let max = content - visible;
                let (top, bottom) = (top.max(viewport.top()), bottom.min(viewport.bottom()));
                if max <= 0. || bottom - top < px(3. * HBAR) || width <= px(0.) {
                    return None;
                }
                let path = file_path(diff.files.get(file)?).to_string();
                let offset = self.offsets.get(&path).copied().unwrap_or(0.);
                let track = Bounds::new(
                    point(viewport.left(), bottom - px(HBAR)),
                    size(width, px(HBAR)),
                );
                let thumb_w = (width * (visible / content)).max(px(24.)).min(width);
                let thumb_x = (width - thumb_w) * (offset / max).clamp(0., 1.);
                let thumb = Bounds::new(
                    point(track.left() + thumb_x, track.top()),
                    size(thumb_w, px(HBAR)),
                );
                Some(HBar {
                    path,
                    track,
                    thumb,
                    max,
                })
            })
            .collect()
    }

    /// The shared width of `file`'s unwrapped lines: the bar, the number and its widest code.
    fn content_width(&self, file: usize) -> f32 {
        let (number, bar) = gutters(&self.rows, file);
        // ponytail: SF Mono's advance is 0.6 em; a measured advance would replace this if the mono face changes.
        number + bar + self.rows.widest.get(file).copied().unwrap_or(0) as f32 * CODE_SIZE * 0.6
    }

    /// Row `ix` as the list draws it, under a wheel handler that scrolls its file sideways.
    fn named_row(&self, ix: usize, cx: &App) -> AnyElement {
        let file = self.rows.rows[ix].file();
        let view = self.view.clone();
        // The file's sideways scrollbar is drawn over the bottom of its last row: that row makes room for it.
        let last = self
            .rows
            .rows
            .get(ix + 1)
            .map_or(true, |next| next.file() != file);
        let visible = if self.rows.split {
            self.view_width / 2.
        } else {
            self.view_width
        };
        let reserve = last && !self.props.wrap && self.content_width(file) > visible;
        div()
            .w_full()
            .when(reserve, |d| d.pb(px(HBAR)))
            .on_scroll(move |event, window, cx| {
                let _ = window;
                view.update(cx, |view, cx| view.on_wheel(file, event, cx))
                    .ok();
            })
            .child(self.drawn_row(ix, cx))
            .into_any_element()
    }

    /// Row `ix` as the list draws it. A line carries the comment thread under it (the web draws the thread inside
    /// the line's grid, so the line's box holds both); the thread's own row is then empty. Each is named for the
    /// parity probe by its place among its kind (`git-diff-line@2`).
    fn drawn_row(&self, ix: usize, cx: &App) -> AnyElement {
        let rows = &self.rows.rows;
        let name = |base: &str, ix: usize| match self.ordinal.get(ix) {
            Some(0) | None => base.to_string(),
            Some(n) => format!("{base}@{n}"),
        };
        let c = self.colors;
        match &rows[ix] {
            Row::Thread { .. } => div().into_any_element(),
            Row::File { .. } => probed(
                name("git-file-header", ix),
                Some(c.file_header),
                c.text,
                self.row(ix, cx),
            ),
            Row::Hunk { .. } => probed(
                name("git-hunk-header", ix),
                Some(c.hunk_header),
                c.accent,
                self.row(ix, cx),
            ),
            Row::Line { .. } | Row::Pair { .. } => {
                let line = self.row(ix, cx);
                let tint = self.line_tint(ix);
                let thread = match rows.get(ix + 1) {
                    Some(Row::Thread { comments, .. }) => Some(probed(
                        name("git-line-comments", ix + 1),
                        None,
                        c.text,
                        self.thread(ix + 1, comments),
                    )),
                    _ => None,
                };
                let composer = self
                    .compose
                    .as_ref()
                    .filter(|(row, _)| *row == ix)
                    .map(|(_, field)| self.composer(ix, field));
                let line = match thread {
                    // The line's tint runs behind its thread too, as the web's grid does.
                    Some(thread) => div()
                        .flex()
                        .flex_col()
                        .w_full()
                        .when_some(tint, |d, tint| d.bg(tint))
                        .child(line)
                        .child(thread)
                        .into_any_element(),
                    None => line,
                };
                let line = probed(name("git-diff-line", ix), tint, c.text, line);
                // The new comment's field opens under the line (and its thread), as GitHub's does.
                match composer {
                    Some(composer) => div()
                        .flex()
                        .flex_col()
                        .w_full()
                        .child(line)
                        .child(composer)
                        .into_any_element(),
                    None => line,
                }
            }
            // Gap rows are the native diff's own (the web reference has none): not named.
            Row::Note { .. } => {
                probed(name("git-file-note", ix), None, c.subtext, self.row(ix, cx))
            }
            Row::Images { .. } => probed(
                name("git-image-pair", ix),
                None,
                c.subtext,
                self.row(ix, cx),
            ),
            Row::Gap { .. } => self.row(ix, cx),
        }
    }

    fn file_header(&self, file: usize, cx: &App) -> AnyElement {
        let Some(diff) = self.diff.as_deref() else {
            return div().into_any_element();
        };
        let f = &diff.files[file];
        let path = file_path(f).to_string();
        let cut = path.rfind('/').map_or(0, |i| i + 1);
        let (dir, name) = (
            path[..cut].trim_end_matches('/').to_string(),
            path[cut..].to_string(),
        );
        let c = self.colors;
        let (letter, tone) = status_letter(&f.status, &c);
        let (added, removed) = self.rows.counts.get(file).copied().unwrap_or_default();
        let viewed = self.props.viewed.as_ref().map(|v| v.contains(&path));
        let view = self.view.clone();
        let toggle = {
            let (view, path) = (view.clone(), path.clone());
            move |_: &gpui::ClickEvent, _: &mut Window, cx: &mut App| {
                let path = path.clone();
                view.update(cx, |_, cx| cx.emit(DiffEvent::ToggleCollapsed { path }))
                    .ok();
            }
        };
        // Ask agent, Open file and Viewed: quiet icons at the header's end, named by their tooltips.
        let icon_button = |id: &'static str,
                           label: &'static str,
                           markup: &'static str,
                           tone: Hsla,
                           event: DiffEvent,
                           disabled: bool| {
            let view = view.clone();
            let glyph = crate::mods::react_host::image(markup, &hex(tone), self.scale, cx).ok();
            div()
                .id((id, file))
                .flex_shrink_0()
                .size(px(20.))
                .flex()
                .items_center()
                .justify_center()
                .rounded(px(6.))
                .tooltip(gpui_shell::text_tooltip(label))
                .when(disabled, |d| d.opacity(0.45))
                .when(!disabled, |d| {
                    d.hover(|s| s.bg(c.surface1)).on_click(move |_, _, cx| {
                        let event = event.clone();
                        view.update(cx, |_, cx| cx.emit(event)).ok();
                    })
                })
                .children(glyph.map(|image| gpui::img(image).size(px(14.))))
        };
        let viewed = viewed.map(|on| {
            icon_button(
                "git-file-viewed",
                if on { "Viewed" } else { "Mark viewed" },
                VIEWED_ICON,
                if on { c.accent } else { c.subtext },
                DiffEvent::ToggleViewed { path: path.clone() },
                false,
            )
        });
        // A deleted file has nothing left to open.
        let open = (self.props.can_open && f.status != DiffFileStatus::Deleted).then(|| {
            icon_button(
                "git-open-file",
                "Open file",
                OPEN_ICON,
                c.subtext,
                DiffEvent::OpenFile { path: path.clone() },
                false,
            )
        });
        let ask = self.props.can_ask.then(|| {
            icon_button(
                "git-ask",
                "Ask agent",
                ASK_ICON,
                c.subtext,
                DiffEvent::AskAgent { path: path.clone() },
                f.is_binary || f.hunks.is_empty(),
            )
        });
        let (glyph, icon_tone) = file_icon::appearance(&name);
        let icon_color = match icon_tone {
            file_icon::Tone::Subtext => c.subtext,
            file_icon::Tone::Peach => c.peach,
            file_icon::Tone::Blue => c.blue,
            file_icon::Tone::Mauve => c.mauve,
            file_icon::Tone::Yellow => c.yellow,
            file_icon::Tone::Green => c.green,
        };
        let icon = div()
            .flex_shrink_0()
            .size(px(14.))
            .flex()
            .items_center()
            .justify_center()
            .text_color(icon_color);
        let icon = match glyph {
            file_icon::Glyph::Text(text) => icon
                .font_family(MONO)
                .text_size(px(8.))
                .font_weight(gpui::FontWeight::SEMIBOLD)
                .child(text),
            file_icon::Glyph::Markup(markup) => {
                match crate::mods::react_host::image(&markup, &hex(icon_color), self.scale, cx) {
                    Ok(image) => icon.child(gpui::img(image).size_full()),
                    Err(_) => icon,
                }
            }
        };
        div()
            .id(("git-file-header", file))
            .w_full()
            .flex()
            .items_center()
            .gap(px(8.))
            .bg(c.file_header)
            .px(px(0.7 * REM))
            .py(px(0.3 * REM))
            // The web's header is 30.8 px: its Viewed box's checkbox is 21.2 px tall.
            .min_h(px(30.8))
            .child(
                // The letter, the icon and the name fold the file (the pinned header too): the status
                // letter in Git's colours, the name in medium weight, its folder dimmed after it.
                div()
                    .id(("git-file-fold", file))
                    .flex()
                    .flex_1()
                    .min_w_0()
                    .items_center()
                    .gap(px(6.))
                    .overflow_hidden()
                    .whitespace_nowrap()
                    .text_size(px(0.78 * REM))
                    .on_click(toggle)
                    .child(
                        div()
                            .flex_shrink_0()
                            .font_family(MONO)
                            .text_size(px(10.5))
                            .text_color(tone)
                            .child(letter),
                    )
                    .child(icon)
                    .child(
                        div()
                            .min_w_0()
                            .flex_shrink(0.001)
                            .text_ellipsis()
                            .font_weight(gpui::FontWeight::MEDIUM)
                            .text_color(c.text)
                            .child(name),
                    )
                    .child(
                        div()
                            .min_w_0()
                            .text_ellipsis()
                            .text_color(c.subtext)
                            .child(dir),
                    )
                    .when(f.is_binary, |d| {
                        d.child(
                            div()
                                .flex_shrink_0()
                                .text_size(px(0.68 * REM))
                                .text_color(c.subtext)
                                .child(binary_label(f)),
                        )
                    }),
            )
            .child(
                div()
                    .flex_shrink_0()
                    .flex()
                    .gap(px(5.))
                    .font_family(MONO)
                    .text_size(px(0.68 * REM))
                    .when(added > 0, |d| {
                        d.child(div().text_color(c.green).child(format!("+{added}")))
                    })
                    .when(removed > 0, |d| {
                        d.child(div().text_color(c.red).child(format!("−{removed}")))
                    }),
            )
            .child(
                div()
                    .flex_shrink_0()
                    .flex()
                    .items_center()
                    .gap(px(2.))
                    .children(ask)
                    .children(open)
                    .children(viewed),
            )
            .into_any_element()
    }

    fn row(&self, ix: usize, cx: &App) -> AnyElement {
        let Some(diff) = self.diff.as_deref() else {
            return div().into_any_element();
        };
        let c = self.colors;
        match &self.rows.rows[ix] {
            Row::File { file } => self.file_header(*file, cx),
            Row::Hunk { file, hunk } => {
                let h = &diff.files[*file].hunks[*hunk];
                let header = if h.header.is_empty() {
                    format!(
                        "@@ -{},{} +{},{} @@",
                        h.old_start, h.old_count, h.new_start, h.new_count
                    )
                } else {
                    h.header.clone()
                };
                div()
                    .id(("git-hunk-header", ix))
                    .w_full()
                    .bg(c.hunk_header)
                    .px(px(0.7 * REM))
                    .py(px(2.))
                    .text_color(c.accent)
                    .font_family(MONO)
                    .text_size(px(0.68 * REM))
                    .whitespace_nowrap()
                    .overflow_hidden()
                    .child(header)
                    .into_any_element()
            }
            Row::Note { note, .. } => div()
                .id(("git-file-note", ix))
                .w_full()
                .px(px(0.7 * REM))
                .py(px(0.3 * REM))
                .text_size(px(0.7 * REM))
                .text_color(c.subtext)
                .child(note.text())
                .into_any_element(),
            Row::Images { file } => {
                let f = &diff.files[*file];
                let side = |label: &'static str,
                            path: Option<&String>,
                            which: &'static str,
                            bytes: Option<u64>| {
                    let shown = path.and_then(|p| {
                        self.images
                            .borrow()
                            .get(&picture_key(diff, p, which, bytes))
                            .cloned()
                    });
                    let width = (self.view_width - 2.8 * REM - 12.) / 2.;
                    let body = match shown {
                        Some(Picture::Ready(image, (w, h))) => {
                            let scale = (PICTURE_H / h.max(1.))
                                .min(width.max(1.) / w.max(1.))
                                .min(1.);
                            div().child(gpui::img(image).w(px(w * scale)).h(px(h * scale)))
                        }
                        Some(Picture::Loading) => div(),
                        Some(Picture::Failed) => {
                            div().text_color(c.subtext).child("Could not be shown")
                        }
                        None if path.is_none() => div().text_color(c.subtext).child("None"),
                        None => div(),
                    };
                    let caption = [Some(label.to_string()), bytes.map(format_bytes)]
                        .into_iter()
                        .flatten()
                        .collect::<Vec<_>>()
                        .join(" · ");
                    div()
                        .flex()
                        .flex_col()
                        .flex_1()
                        .min_w_0()
                        .gap(px(4.))
                        .child(
                            body.h(px(PICTURE_H))
                                .w_full()
                                .flex()
                                .items_center()
                                .justify_start()
                                .text_size(px(0.68 * REM)),
                        )
                        .child(
                            div()
                                .text_size(px(0.66 * REM))
                                .text_color(c.subtext)
                                .child(caption),
                        )
                };
                div()
                    .id(("git-image-pair", ix))
                    .w_full()
                    .flex()
                    .gap(px(12.))
                    .px(px(0.7 * REM))
                    .py(px(0.45 * REM))
                    .child(side("Before", f.old_path.as_ref(), "old", f.old_size))
                    .child(side("After", f.new_path.as_ref(), "new", f.new_size))
                    .into_any_element()
            }
            Row::Line {
                file, hunk, line, ..
            } => self.line_row(
                ix,
                &diff.files[*file],
                &diff.files[*file].hunks[*hunk].lines[*line],
                self.rows.emphasis.get(&(*file, *hunk, *line)),
                self.spans(*file, *hunk, *line),
            ),
            Row::Pair {
                file,
                hunk,
                left,
                right,
            } => self.pair_row(ix, *file, &diff.files[*file], *hunk, *left, *right),
            Row::Thread { comments, .. } => self.thread(ix, comments),
            Row::Gap { lines, .. } => {
                // A press shows every line (the screen asks for the whole files); without the screen's handler, or
                // with every line already asked for (a gap past the core's 1,000 context lines stays), it only says
                // how many lines are left out.
                let expand = self.props.can_expand.then(|| self.view.clone());
                let label = if *lines == 1 {
                    "1 unmodified line".to_string()
                } else {
                    format!("{lines} unmodified lines")
                };
                div()
                    .id(("git-gap", ix))
                    .w_full()
                    .flex()
                    .items_center()
                    .gap(px(6.))
                    .px(px(0.7 * REM))
                    .py(px(3.))
                    .bg(c.surface0)
                    .text_color(c.subtext)
                    .text_size(px(0.68 * REM))
                    .child(div().text_size(px(0.75 * REM)).child("↕"))
                    .child(label)
                    .when_some(expand, |d, view| {
                        d.cursor_pointer()
                            .hover(|s| s.text_color(c.accent))
                            .on_click(move |_, _, cx| {
                                view.update(cx, |_, cx| cx.emit(DiffEvent::ShowAllLines))
                                    .ok();
                            })
                    })
                    .into_any_element()
            }
        }
    }

    /// The background of line row `ix`: its kind's tint, or the selection's on a context line.
    fn line_tint(&self, ix: usize) -> Option<Hsla> {
        let diff = self.diff.as_deref()?;
        let Row::Line {
            file,
            hunk,
            line,
            side,
            number,
        } = &self.rows.rows[ix]
        else {
            return None;
        };
        let f = &diff.files[*file];
        let path = file_path_for_side(f, *side);
        let selected = number.is_some_and(|n| {
            self.props
                .selection
                .as_ref()
                .is_some_and(|s| s.path == path && s.side == *side && s.start <= n && n <= s.end)
        });
        match f.hunks[*hunk].lines[*line].kind {
            DiffLineKind::Addition => Some(self.tints.addition),
            DiffLineKind::Deletion => Some(self.tints.deletion),
            DiffLineKind::Context => selected.then_some(self.tints.selected),
        }
    }

    fn line_row(
        &self,
        ix: usize,
        file: &DiffFile,
        line: &DiffLine,
        span: Option<&Range<usize>>,
        syntax: &[Span],
    ) -> AnyElement {
        self.cell(
            ix,
            None,
            file,
            line,
            span,
            syntax,
            self.focused && self.cursor == Some(ix),
        )
    }

    /// The syntax colours of a line, none while the diff's parse runs.
    fn spans(&self, file: usize, hunk: usize, line: usize) -> &[Span] {
        self.syntax
            .as_deref()
            .and_then(|s| s.get(file)?.get(hunk)?.get(line))
            .map_or(&[], |spans| spans)
    }

    /// A split change: the old side's line beside the new side's, an empty half where a side has no line.
    fn pair_row(
        &self,
        ix: usize,
        file_ix: usize,
        file: &DiffFile,
        hunk: usize,
        left: Option<usize>,
        right: Option<usize>,
    ) -> AnyElement {
        let lines = &file.hunks[hunk].lines;
        let half = |side: bool, line: Option<usize>| match line {
            Some(line) => self.cell(
                ix,
                Some(side),
                file,
                &lines[line],
                self.rows.emphasis.get(&(file_ix, hunk, line)),
                self.spans(file_ix, hunk, line),
                false,
            ),
            None => div()
                .flex_1()
                .min_w_0()
                .bg(self.tints.empty)
                .into_any_element(),
        };
        let ring = self.focused && self.cursor == Some(ix);
        div()
            .relative()
            .w_full()
            .flex()
            .child(half(false, left))
            .child(
                div()
                    .flex_1()
                    .min_w_0()
                    .flex()
                    .border_l_1()
                    .border_color(self.colors.surface1)
                    .child(half(true, right)),
            )
            // The keyboard's ring is drawn over the row, so it never changes the row's height.
            .when(ring, |d| {
                d.child(
                    div()
                        .absolute()
                        .inset_0()
                        .border_1()
                        .border_color(self.colors.accent),
                )
            })
            .into_any_element()
    }

    /// One side of a line: the change bar, the number and the code, with the kind's tint, the hover `＋` and the
    /// selection. `half` is which side of a split change it is (none: the whole row).
    #[allow(clippy::too_many_arguments)]
    fn cell(
        &self,
        ix: usize,
        half: Option<bool>,
        file: &DiffFile,
        line: &DiffLine,
        span: Option<&Range<usize>>,
        syntax: &[Span],
        ring: bool,
    ) -> AnyElement {
        let (c, t) = (self.colors, self.tints);
        let side = rows::line_side(line);
        let number = rows::line_number(line, side);
        let path = file_path_for_side(file, side).to_string();
        let selected = number.is_some_and(|n| {
            self.props
                .selection
                .as_ref()
                .is_some_and(|s| s.path == path && s.side == side && s.start <= n && n <= s.end)
        });
        let (bg, hover, bar) = match line.kind {
            DiffLineKind::Addition => (Some(t.addition), t.hover_change, Some(c.green)),
            DiffLineKind::Deletion => (Some(t.deletion), t.hover_change, Some(c.red)),
            DiffLineKind::Context => (selected.then_some(t.selected), t.hover_context, None),
        };
        let (number_w, bar_w) = gutters(&self.rows, self.rows.rows[ix].file());
        let text: SharedString = if line.content.is_empty() {
            " ".into()
        } else {
            line.content.clone().into()
        };
        // The changed part of a paired line, tinted stronger than its line.
        let span_tint = match line.kind {
            DiffLineKind::Addition => t.addition_span,
            _ => t.deletion_span,
        };
        // Syntax colours the text; the changed part's tint goes over them.
        let colours = (!syntax.is_empty()).then(crate::editor::theme::colours);
        let coloured = colours.iter().flat_map(|colours| {
            syntax.iter().filter_map(|&(start, end, kind)| {
                Some((
                    start as usize..end as usize,
                    colours.style(kind_name(kind))?,
                ))
            })
        });
        let emphasis = span.map(|range| {
            (
                range.clone(),
                gpui::HighlightStyle {
                    background_color: Some(span_tint),
                    ..Default::default()
                },
            )
        });
        let text = gpui::StyledText::new(text)
            .with_highlights(gpui::combine_highlights(coloured, emphasis).collect::<Vec<_>>());
        let wrap = self.props.wrap;
        let file_ix = self.rows.rows[ix].file();
        let offset_x = self.offsets.get(file_path(file)).copied().unwrap_or(0.);
        let content_width = self.content_width(file_ix);
        // Unwrapped, the code slides under a clip that starts at the gutter's edge: the bar, the number and the `＋`
        // stay where they are while the file scrolls sideways.
        let code = if wrap {
            div().flex_1().min_w_0().child(text)
        } else {
            div().flex_1().min_w_0().overflow_hidden().child(
                div()
                    .w(px(content_width - number_w - bar_w))
                    .ml(px(-offset_x))
                    .whitespace_nowrap()
                    .child(text),
            )
        };
        let view = self.view.clone();
        // The `＋` lives in the gutter, which does not scroll sideways: a quiet ghost button (the icon-button tokens:
        // dim until the row is hovered, then the hover fill) at the number column's start; the number hides while the row is
        // hovered, so the column needs no room of its own for it.
        let plus = number.map(|n| {
            let (view, path) = (self.view.clone(), path.clone());
            div()
                .id(("git-comment-add", ix * 2 + usize::from(half == Some(true))))
                .absolute()
                .top(px((LINE_HEIGHT - PLUS_SIZE) / 2.))
                .left(px(bar_w + 0.15 * REM))
                .size(px(PLUS_SIZE))
                .rounded(px(6.))
                .flex()
                .items_center()
                .justify_center()
                .text_size(px(0.8 * REM))
                .line_height(px(PLUS_SIZE))
                .text_color(c.subtext)
                .opacity(0.)
                .group_hover("git-line", |s| s.opacity(1.))
                .hover(|s| s.bg(c.surface1).text_color(c.accent))
                .child("＋")
                .on_mouse_down(MouseButton::Left, move |_, _, cx| {
                    cx.stop_propagation();
                    let path = path.clone();
                    view.update(cx, |view, cx| {
                        view.cursor = Some(ix);
                        view.focus_compose = true;
                        cx.emit(DiffEvent::AddComment {
                            path,
                            side,
                            line: n,
                        });
                    })
                    .ok();
                })
        });
        let inner = div()
            .flex()
            .items_start()
            .font_family(MONO)
            .text_size(px(CODE_SIZE))
            .line_height(px(LINE_HEIGHT))
            .text_color(c.text)
            .w_full()
            .child(
                div()
                    .w(px(bar_w))
                    .flex_shrink_0()
                    .self_stretch()
                    .min_h(px(LINE_HEIGHT))
                    .when_some(bar, |d, bar| d.bg(bar)),
            )
            .child(
                div()
                    .w(px(number_w))
                    .flex_shrink_0()
                    .pr(px(0.5 * REM))
                    .flex()
                    .justify_end()
                    .text_color(c.overlay)
                    .when(plus.is_some(), |d| {
                        d.group_hover("git-line", |s| s.opacity(0.))
                    })
                    .child(
                        number
                            .map(|n| SharedString::from(n.to_string()))
                            .unwrap_or_default(),
                    ),
            )
            .child(code);
        div()
            .id(("git-diff-line", ix * 2 + usize::from(half == Some(true))))
            .group("git-line")
            .relative()
            .when(half.is_none(), |d| d.w_full())
            .when(half.is_some(), |d| d.flex_1().min_w_0())
            .overflow_hidden()
            .when_some(bg, |d, bg| d.bg(bg))
            .hover(move |s| s.bg(hover))
            .child(inner)
            .children(plus)
            .when(ring, |d| {
                d.child(div().absolute().inset_0().border_1().border_color(c.accent))
            })
            .on_mouse_down(MouseButton::Left, move |event, window, cx| {
                let extend = event.modifiers.shift;
                view.update(cx, |view, cx| {
                    window.focus(&view.focus, cx);
                    view.keyed = false;
                    view.select_row(ix, half, extend, cx);
                })
                .ok();
            })
            .into_any_element()
    }

    /// Where a comment thread and the composer start: at the code of row `ix`'s file (a split pair's left half).
    fn thread_left(&self, ix: usize) -> f32 {
        let (number, bar) = gutters(&self.rows, self.rows.rows.get(ix).map_or(0, Row::file));
        number + bar
    }

    fn thread(&self, ix: usize, comments: &[usize]) -> AnyElement {
        // Under the code, at the most 42rem wide and never past the view's edge, in the line's mono text at its 1.5
        // line height. A pair's thread spans the row, from the code of the left half.
        let left = self.thread_left(ix);
        let widest = (42. * REM).min(self.view_width - left - 0.8 * REM);
        div()
            .id(("git-line-comments", ix))
            .mt(px(0.2 * REM))
            .mr(px(0.7 * REM))
            .mb(px(0.35 * REM))
            .ml(px(left))
            .when(self.view_width > 0., |d| d.max_w(px(widest.max(0.))))
            .font_family(MONO)
            .text_size(px(CODE_SIZE))
            .line_height(gpui::relative(1.5))
            .children(comments.iter().map(|&i| self.card(&self.comments[i])))
            .into_any_element()
    }

    /// The new comment's field under the selection's last line: the field, Ask agent about lines, add and cancel.
    fn composer(&self, ix: usize, field: &gpui::Entity<TextareaState>) -> AnyElement {
        let c = self.colors;
        let Some(composer) = self.props.composer.as_ref() else {
            return div().into_any_element();
        };
        let selection = self.props.selection.as_ref();
        let range = selection.map_or(String::new(), |s| {
            if s.start == s.end {
                format!("{} line {}", s.side.label(), s.start)
            } else {
                format!("{} lines {}–{}", s.side.label(), s.start, s.end)
            }
        });
        let empty = composer.body.trim().is_empty();
        let action = |label: SharedString, key: &'static str, enabled: bool, event: DiffEvent| {
            let view = self.view.clone();
            div()
                .id(key)
                .rounded(px(8.))
                .px(px(8.))
                .py(px(0.3 * REM))
                .text_size(px(0.66 * REM))
                .text_color(c.accent)
                .when(!enabled, |d| d.opacity(0.45))
                .when(enabled, |d| {
                    d.hover(|s| s.bg(c.surface1)).on_click(move |_, _, cx| {
                        let event = event.clone();
                        view.update(cx, |_, cx| cx.emit(event)).ok();
                    })
                })
                .child(label)
        };
        let left = self.thread_left(ix);
        let widest = (42. * REM).min(self.view_width - left - 0.8 * REM);
        let body = div()
            .id("git-comment-composer")
            .line_height(gpui::relative(1.3))
            .mt(px(0.2 * REM))
            .mr(px(0.7 * REM))
            .mb(px(0.45 * REM))
            .ml(px(left))
            .when(self.view_width > 0., |d| d.max_w(px(widest.max(0.))))
            .rounded(px(8.))
            .bg(c.surface0)
            .p(px(0.65 * REM))
            .text_color(c.text)
            .child(
                div()
                    .flex()
                    .justify_between()
                    .gap(px(0.5 * REM))
                    .mb(px(0.4 * REM))
                    .text_size(px(0.68 * REM))
                    .text_color(c.subtext)
                    .child(
                        selection
                            .map(|s| format!("Comment on {}", s.path))
                            .unwrap_or_default(),
                    )
                    .child(range),
            )
            .child(
                div()
                    .id("git-comment-body")
                    .min_h(px(3.2 * REM))
                    .rounded(px(8.))
                    .bg(c.surface1)
                    .p(px(0.4 * REM))
                    .child(Textarea::new(field)),
            )
            .child(
                div()
                    .mt(px(0.4 * REM))
                    .flex()
                    .items_center()
                    .justify_end()
                    .gap(px(0.3 * REM))
                    .when_some(composer.target.clone(), |d, target| {
                        d.child(
                            div()
                                .min_w_0()
                                .mr_auto()
                                .text_ellipsis()
                                .whitespace_nowrap()
                                .text_size(px(0.66 * REM))
                                .text_color(c.subtext)
                                .child(format!("→ {target}")),
                        )
                    })
                    .when(composer.can_ask, |d| {
                        d.child(action(
                            "Ask agent about lines…".into(),
                            "git-comment-ask",
                            true,
                            DiffEvent::AskLines,
                        ))
                    })
                    .child(action(
                        "Add comment".into(),
                        "git-comment-submit",
                        !empty,
                        DiffEvent::SubmitComment,
                    ))
                    .child(action(
                        "Cancel".into(),
                        "git-comment-cancel-new",
                        true,
                        DiffEvent::CancelComment,
                    )),
            )
            .into_any_element();
        probed(
            "git-comment-composer".into(),
            Some(c.surface0),
            c.text,
            body,
        )
    }

    fn card(&self, comment: &ReviewComment) -> AnyElement {
        let c = self.colors;
        let range = if comment.range.start == comment.range.end {
            format!("Lines {}", comment.range.start)
        } else {
            format!("Lines {}–{}", comment.range.start, comment.range.end)
        };
        let status = match comment.status {
            ReviewStatus::Unresolved => "unresolved",
            ReviewStatus::Resolved => "resolved",
            ReviewStatus::Stale => "stale",
            ReviewStatus::Orphaned => "orphaned",
        };
        let pill_tone = match comment.status {
            ReviewStatus::Resolved => c.green,
            ReviewStatus::Unresolved => c.accent,
            _ => c.yellow,
        };
        let confidence = match comment.anchor_confidence {
            perch_core::review::AnchorConfidence::Exact => String::new(),
            other => format!(
                " · {} anchor",
                serde_json::to_value(other)
                    .ok()
                    .and_then(|v| v.as_str().map(str::to_string))
                    .unwrap_or_default()
            ),
        };
        let id = comment.id.clone();
        let link = |label: &'static str, key: &str, danger: bool, event: DiffEvent| {
            let view = self.view.clone();
            div()
                .id(SharedString::from(format!("{key}:{id}")))
                .px(px(0.3 * REM))
                .py(px(0.2 * REM))
                .text_size(px(0.66 * REM))
                .text_color(c.accent)
                .when(danger, |d| d.hover(|s| s.text_color(c.red)))
                .child(label)
                .on_click(move |_, _, cx| {
                    let event = event.clone();
                    view.update(cx, |_, cx| cx.emit(event)).ok();
                })
        };
        let actions = || div().flex().items_center().justify_end().gap(px(0.3 * REM));
        let editing = self
            .edit
            .as_ref()
            .filter(|(edit_id, _)| *edit_id == comment.id);
        let body = match editing {
            Some((_, field)) => div()
                .child(
                    div()
                        .id(SharedString::from(format!("git-comment-edit:{id}")))
                        .min_h(px(3.2 * REM))
                        .rounded(px(8.))
                        .bg(c.surface1)
                        .p(px(0.4 * REM))
                        .child(Textarea::new(field)),
                )
                .child(
                    actions()
                        .child(link(
                            "Save edit",
                            "git-comment-save",
                            false,
                            DiffEvent::SaveEdit {
                                comment: id.clone(),
                            },
                        ))
                        .child(link(
                            "Cancel",
                            "git-comment-cancel",
                            false,
                            DiffEvent::CancelEdit,
                        )),
                ),
            None => div()
                .child(div().my(px(0.28 * REM)).child(comment.body.clone()))
                .child(
                    actions()
                        .child(link(
                            "Edit",
                            "git-comment-edit",
                            false,
                            DiffEvent::EditComment {
                                comment: id.clone(),
                            },
                        ))
                        .child(link(
                            if comment.status == ReviewStatus::Resolved {
                                "Reopen"
                            } else {
                                "Resolve"
                            },
                            "git-comment-resolve",
                            false,
                            DiffEvent::Resolve {
                                comment: id.clone(),
                                resolved: comment.status != ReviewStatus::Resolved,
                            },
                        ))
                        .child(link(
                            "Delete",
                            "git-comment-delete",
                            true,
                            DiffEvent::Delete {
                                comment: id.clone(),
                            },
                        )),
                ),
        };
        div()
            .id(SharedString::from(format!(
                "git-inline-comment:{}",
                comment.id
            )))
            .mt(px(0.3 * REM))
            .rounded(px(8.))
            .bg(c.surface0)
            .px(px(0.55 * REM))
            .py(px(0.45 * REM))
            .text_color(c.text)
            .when(comment.status == ReviewStatus::Resolved, |d| {
                d.opacity(0.72)
            })
            .child(
                div()
                    .flex()
                    .items_center()
                    .justify_between()
                    .gap(px(0.5 * REM))
                    .text_size(px(0.66 * REM))
                    .text_color(c.subtext)
                    .child(range)
                    .child(
                        div()
                            .rounded_full()
                            .bg(c.surface1)
                            .px(px(0.3 * REM))
                            .py(px(0.1 * REM))
                            .text_color(pill_tone)
                            .child(format!("{}{confidence}", capitalized(status))),
                    ),
            )
            .child(body)
            .into_any_element()
    }
}

impl Render for DiffView {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        // Auto goes by last paint's width; a view that grew or shrank across the split width, or a changed layout
        // choice, rebuilds its rows once.
        let split = match self.props.layout {
            Layout::Auto => self.width.get() >= SPLIT_WIDTH,
            Layout::Unified => false,
            Layout::Split => true,
        };
        if split != self.split {
            self.split = split;
            let anchor = self.top_anchor();
            self.rebuild(anchor, window, cx);
            self.offsets = Rc::default();
        }
        let frame = Frame {
            ordinal: self.ordinal.clone(),
            view: cx.entity().downgrade(),
            diff: self.diff.clone(),
            comments: self.comments.clone(),
            rows: self.rows.clone(),
            props: Rc::new(self.props.clone()),
            colors: self.colors,
            tints: self.tints,
            offsets: self.offsets.clone(),
            view_width: self.width.get(),
            scale: window.scale_factor(),
            cursor: self.cursor.filter(|_| self.keyed),
            focused: self.focus.is_focused(window),
            edit: self.edit.clone(),
            compose: self.compose_row.zip(self.compose.clone()),
            syntax: self.syntax.clone(),
            images: self.images.clone(),
        };
        // The pinned header: the file of the row at the top, pushed up by the next file's header when it arrives.
        let top = self.list.logical_scroll_top();
        let pinned = self
            .file_row
            .get(top.item_ix)
            .copied()
            .filter(|_| !self.rows.rows.is_empty())
            .map(|header| {
                let Row::File { file } = self.rows.rows[header] else {
                    unreachable!("file_row names file rows")
                };
                let viewport = self.list.viewport_bounds();
                let next = self.rows.rows[top.item_ix + 1..]
                    .iter()
                    .position(|r| matches!(r, Row::File { .. }))
                    .map(|p| top.item_ix + 1 + p);
                let header_h = self
                    .list
                    .bounds_for_item(header)
                    .map(|b| b.size.height)
                    .unwrap_or(px(1.7 * REM));
                let push = next
                    .and_then(|n| self.list.bounds_for_item(n))
                    .map(|b| (b.origin.y - viewport.origin.y - header_h).min(px(0.)))
                    .unwrap_or(px(0.));
                (file, frame.file_header(file, cx), push)
            });
        self.pinned = pinned.as_ref().map(|(file, _, _)| *file);
        // A wheel or trackpad scroll that brings another file to the top tells the screen (its ← → and position),
        // once per file crossed and never per frame.
        if std::mem::take(&mut self.reader_scrolled) && self.pinned != self.top_reported {
            self.top_reported = self.pinned;
            if let (Some(file), Some(diff)) = (self.pinned, self.diff.as_deref()) {
                cx.emit(DiffEvent::TopFile {
                    path: file_path(&diff.files[file]).to_string(),
                });
            }
        }
        let rows = frame.clone();
        let width = self.width.clone();
        let (bars_list, bars_frame, painted) =
            (self.list.clone(), frame.clone(), self.hbars.clone());
        let bar_view = cx.entity().downgrade();
        let (track_color, thumb_color) = (
            Hsla {
                a: 0.35,
                ..self.colors.surface1
            },
            Hsla {
                a: 0.8,
                ..self.colors.overlay
            },
        );
        div()
            .id("git-diff")
            .key_context("DiffView")
            .track_focus(&self.focus)
            .relative()
            .size_full()
            .overflow_hidden()
            .on_key_down(cx.listener(Self::on_key))
            .child(
                gpui::canvas(
                    move |bounds: Bounds<Pixels>, _, _| width.set(f32::from(bounds.size.width)),
                    |_, _, _, _| {},
                )
                .absolute()
                .size_full(),
            )
            .child(list(self.list.clone(), move |ix, _, cx| rows.named_row(ix, cx)).size_full())
            // After the list laid out this frame's rows: the deferred files and pictures now in view are asked for.
            .child({
                let (list, frame, view) =
                    (self.list.clone(), frame.clone(), cx.entity().downgrade());
                gpui::canvas(
                    move |_, _, cx| {
                        let wanted = frame.wanted(&list, list.viewport_bounds());
                        Self::fetch_wanted(view, wanted, cx);
                    },
                    |_, _, _, _| {},
                )
                .absolute()
                .size_0()
            })
            // Where the reader is in the whole diff, and a thumb to drag there.
            .child(
                gpui_base::Scrollbar::vertical(&RowBar(self.list.clone()))
                    .id("git-diff-vbar")
                    .mode(gpui_base::ScrollbarMode::Always),
            )
            .children(pinned.map(|(_, header, push)| {
                // What the pinned header covers is not pressed through it.
                div()
                    .absolute()
                    .top(push)
                    .left_0()
                    .right_0()
                    .occlude()
                    .child(header)
            }))
            // Each file's sideways scrollbar, laid out after the list has laid out this frame's rows.
            .child(
                gpui::canvas(
                    move |_, window, _| {
                        let bars = bars_frame.hbars(&bars_list, bars_list.viewport_bounds());
                        let hitboxes: Vec<Hitbox> = bars
                            .iter()
                            .map(|bar| window.insert_hitbox(bar.track, HitboxBehavior::BlockMouse))
                            .collect();
                        *painted.borrow_mut() = bars.clone();
                        (bars, hitboxes)
                    },
                    move |_, (bars, hitboxes): (Vec<HBar>, Vec<Hitbox>), window, _| {
                        for bar in &bars {
                            window.paint_quad(fill(bar.track, track_color));
                            window.paint_quad(
                                fill(bar.thumb, thumb_color).corner_radii(px(HBAR / 2.)),
                            );
                        }
                        let view = bar_view.clone();
                        window.on_mouse_event(move |e: &MouseDownEvent, phase, window, cx| {
                            if phase != DispatchPhase::Bubble || e.button != MouseButton::Left {
                                return;
                            }
                            if let Some(bar) = bars
                                .iter()
                                .zip(&hitboxes)
                                .find(|(_, h)| h.is_hovered(window))
                                .map(|(b, _)| b)
                            {
                                cx.stop_propagation();
                                let x = f32::from(e.position.x);
                                view.update(cx, |view, cx| view.press_hbar(bar, x, cx)).ok();
                            }
                        });
                        let view = bar_view.clone();
                        window.on_mouse_event(move |e: &MouseMoveEvent, phase, _, cx| {
                            if phase != DispatchPhase::Bubble
                                || e.pressed_button != Some(MouseButton::Left)
                            {
                                return;
                            }
                            let x = f32::from(e.position.x);
                            view.update(cx, |view, cx| view.drag_hbar(x, cx)).ok();
                        });
                        let view = bar_view.clone();
                        window.on_mouse_event(move |_: &MouseUpEvent, phase, _, cx| {
                            if phase == DispatchPhase::Bubble {
                                view.update(cx, |view, _| view.hdrag = None).ok();
                            }
                        });
                    },
                )
                .absolute()
                .size_full(),
            )
    }
}
