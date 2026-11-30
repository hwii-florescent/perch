//! Storage: the coding leftovers on this computer that can be rebuilt, found by fixed rules, measured,
//! and deleted only when a person approves (`storage.*`, capability `storage.v1`; the job and the
//! wire are `server/storage.rs`, the popup is the stock screen `storage`).
//!
//! Safety rules every finder and [`recheck`] keep:
//! - Fixed rules and locations only. A client names an item by the id of the latest scan, never by a
//!   path. An id hashes the path with its device and inode numbers, so a folder swapped for another
//!   gets a new id.
//! - Each rule names what rebuilds its items: a Rust `target/` must hold cargo's `CACHEDIR.TAG`;
//!   `node_modules`, `.next`, `.turbo`, `dist`, `build` and `.gradle` count only inside a Git
//!   checkout that ignores them; caches are their tools' to download again; Perch's own leftovers
//!   are Perch's. Terminal history is offered only for sessions perchd says have exited and no
//!   session of this core can reach, and only perchd removes it.
//! - Symlinks are never followed and never items. The home walk stays on the home folder's volume,
//!   skips `~/Library`, `~/.Trash` and dot-folders other than `~/.perch`, never descends into an
//!   item it found, and stops at depth 10. The protected folders (Desktop, Documents, Downloads,
//!   Pictures, Movies, Music) are read only when Full Disk Access is already granted, else listed
//!   as not scanned: a scan never makes macOS ask for consent.
//! - Anything in use is locked, with the reason, and is not deleted: a cargo build holding
//!   `.cargo-lock`, a program running from it, the app or tool that owns it, a booted simulator,
//!   an open file. A check that cannot be made locks too: unknown is not idle. A running Perch
//!   session inside the project only warns ([`Item::warning`]): its agent may or may not use the
//!   folder, and the person decides.
//! - Just before deleting, [`recheck`] reads each item again: the same `(dev, ino)`, no symlink
//!   anywhere in its path, inside the folder it was found in, and its lock check run again.
//! - Sizes are on disk (`st_blocks * 512`, as `du` counts), hard links counted once per scan.
//!
//! No network or UI code here. Tool commands run with fixed arguments.

use serde::Serialize;
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, HashMap, HashSet};
use std::fs;
use std::io::Write;
use std::os::unix::ffi::OsStrExt;
use std::os::unix::fs::MetadataExt;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicI64, AtomicU64, AtomicUsize, Ordering};
use std::sync::Mutex;

/// cargo's `CACHEDIR.TAG` begins with this (the Cache Directory Tagging Specification).
const CACHEDIR_SIGNATURE: &[u8] = b"Signature: 8a477f597d28d172789f06886806bc55";
const MAX_DEPTH: usize = 10;
/// Build folders that count only inside a Git checkout that ignores them.
const BUILD_NAMES: &[&str] = &[
    "node_modules",
    ".next",
    ".turbo",
    "dist",
    "build",
    ".gradle",
];
/// Home folders macOS protects: reading inside one without Full Disk Access asks the person.
const PROTECTED: &[&str] = &[
    "Desktop",
    "Documents",
    "Downloads",
    "Pictures",
    "Movies",
    "Music",
];
const DAY_MS: i64 = 24 * 3600 * 1000;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Category {
    /// Build output in projects.
    Build,
    /// Leftover copies apps made of themselves.
    Apps,
    /// Xcode's derived data, device support and simulators.
    Xcode,
    /// Package managers' caches.
    Caches,
    /// Perch's own leftovers.
    Perch,
}

impl Category {
    pub fn as_str(self) -> &'static str {
        match self {
            Category::Build => "build",
            Category::Apps => "apps",
            Category::Xcode => "xcode",
            Category::Caches => "caches",
            Category::Perch => "perch",
        }
    }
}

/// How an item goes.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Removal {
    /// Each part deleted outright (`remove_dir_all`, which never follows a symlink).
    Delete,
    /// The tool that owns it, with fixed arguments.
    Tool { argv: Vec<String> },
    /// perchd's own removal of an exited session's history, by each part's `daemon_id`.
    Daemon,
}

/// One folder or file of an item, as the scan found it.
#[derive(Debug, Clone)]
pub struct Part {
    pub path: PathBuf,
    dev: u64,
    ino: u64,
    /// The perchd session this history belongs to (`Removal::Daemon`).
    pub daemon_id: Option<String>,
}

/// What makes an item busy.
#[derive(Debug, Clone)]
enum Lock {
    None,
    /// A cargo `target/`: its `.cargo-lock` files. Running sessions inside `project` warn.
    Cargo {
        project: PathBuf,
    },
    /// Nothing locks; running sessions inside `project` warn.
    Project {
        project: PathBuf,
    },
    /// `folder` must still have no `.git` entry; running sessions inside it warn.
    NoGit {
        folder: PathBuf,
    },
    /// While an app with this bundle id runs.
    App {
        bundle: String,
    },
    /// While a process of one of these names runs.
    Tools {
        names: &'static [&'static str],
    },
    /// While a process runs from inside it (a Playwright browser).
    Executing,
    /// While a simulator of this runtime is booted; `identifier` must still be installed.
    Booted {
        runtime: String,
        identifier: String,
    },
    /// Parts a process holds open are left out, at the scan and again before deleting.
    OpenFiles,
}

#[derive(Debug, Clone)]
pub struct Item {
    pub id: String,
    pub category: Category,
    pub label: String,
    pub path: PathBuf,
    pub bytes: u64,
    pub modified_ms: i64,
    pub lock: Option<String>,
    /// Running Perch sessions work in its project: it can still be ticked, with this said.
    pub warning: Option<String>,
    pub remove: Removal,
    pub parts: Vec<Part>,
    /// The folder the rule looks in: every part must stay strictly inside it.
    root: PathBuf,
    check: Lock,
}

/// A place the scan did not read, and why.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Note {
    pub path: String,
    pub reason: String,
}

#[derive(Debug, Default)]
pub struct Scan {
    pub items: Vec<Item>,
    pub not_scanned: Vec<Note>,
}

/// Where the scan is: `done` of `total` steps, `root` the one it is in.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Progress {
    pub root: String,
    pub done: usize,
    pub total: Option<usize>,
}

/// What a scan or a clean may read and what is in use, gathered by the caller.
#[derive(Debug, Clone, Default)]
pub struct Context {
    pub home: PathBuf,
    /// `$TMPDIR`, where `perch-*` test folders are left.
    pub temp: PathBuf,
    /// `<DARWIN_USER_TEMP_DIR>/../X`, where apps leave `*.code_sign_clone` copies.
    pub app_clones: Option<PathBuf>,
    pub full_disk_access: bool,
    /// The folders running Perch sessions work in.
    pub live_cwds: Vec<PathBuf>,
    /// Every folder a Perch session, workspace or this core's own state uses: never offered.
    pub used_paths: Vec<PathBuf>,
    pub daemon: Option<DaemonHistory>,
    /// Run macOS and package tools (`ps`, `lsof`, `lsappinfo`, `xcrun`, `brew`, `pnpm`). Off in
    /// tests, which then see nothing running. Git always runs.
    pub tools: bool,
    pub now_ms: i64,
}

/// perchd's history folder and the sessions in it that are exited and that no session of the core
/// can reach.
#[derive(Debug, Clone, Default)]
pub struct DaemonHistory {
    pub dir: PathBuf,
    pub orphans: HashSet<String>,
}

pub fn now_ms() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or_default()
}

/// `confstr(_CS_DARWIN_USER_TEMP_DIR)`: the per-user temp folder `X` sits beside.
#[cfg(target_os = "macos")]
pub fn darwin_user_temp_dir() -> Option<PathBuf> {
    let mut buffer = vec![0u8; 1024];
    // SAFETY: confstr writes at most `len` bytes, NUL included, into the buffer we own.
    let len = unsafe {
        libc::confstr(
            libc::_CS_DARWIN_USER_TEMP_DIR,
            buffer.as_mut_ptr().cast(),
            buffer.len(),
        )
    };
    if len == 0 || len > buffer.len() {
        return None;
    }
    buffer.truncate(len - 1);
    Some(PathBuf::from(std::ffi::OsStr::from_bytes(&buffer)))
}

#[cfg(not(target_os = "macos"))]
pub fn darwin_user_temp_dir() -> Option<PathBuf> {
    None
}

/// Whether this process already has Full Disk Access (perchd's non-prompting check).
pub fn full_disk_access() -> bool {
    perchd::permissions::full_disk_access() == perchd::permissions::PermissionState::Granted
}

fn canonical(path: &Path) -> PathBuf {
    fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf())
}

fn display(path: &Path) -> String {
    path.to_string_lossy().into_owned()
}

fn modified_ms(meta: &fs::Metadata) -> i64 {
    meta.mtime() * 1000 + meta.mtime_nsec() / 1_000_000
}

impl Part {
    /// `path` as it is now, unless it is a symlink or gone.
    fn of(path: PathBuf) -> Option<Part> {
        let meta = fs::symlink_metadata(&path).ok()?;
        if meta.file_type().is_symlink() {
            return None;
        }
        Some(Part {
            path,
            dev: meta.dev(),
            ino: meta.ino(),
            daemon_id: None,
        })
    }
}

fn id_of(kind: &str, parts: &[Part], extra: &str) -> String {
    let mut hash = Sha256::new();
    hash.update(kind.as_bytes());
    hash.update([0]);
    hash.update(extra.as_bytes());
    for part in parts {
        hash.update([0]);
        hash.update(part.path.as_os_str().as_bytes());
        hash.update(part.dev.to_le_bytes());
        hash.update(part.ino.to_le_bytes());
    }
    hash.finalize()[..12]
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

/// On-disk bytes and newest change under each of `roots`, not following symlinks or leaving each
/// root's volume. A file with more than one link counts once per scan (`seen`). Folders are
/// shared out to a few threads as they are found, so one big tree is not read by one thread alone.
/// `tick(done, total)` hears how many roots are finished, about every 200 ms.
fn measure_all(
    roots: &[PathBuf],
    seen: &Mutex<HashSet<(u64, u64)>>,
    cancel: &AtomicBool,
    tick: &mut dyn FnMut(usize, usize),
) -> Vec<(u64, i64)> {
    struct Tally {
        bytes: AtomicU64,
        newest: AtomicI64,
        /// Folders of this root still to read.
        open: AtomicUsize,
    }
    let tallies: Vec<Tally> = roots
        .iter()
        .map(|_| Tally {
            bytes: AtomicU64::new(0),
            newest: AtomicI64::new(0),
            open: AtomicUsize::new(0),
        })
        .collect();
    let counted = |dev: u64, meta: &fs::Metadata| {
        meta.is_dir() || meta.nlink() <= 1 || seen.lock().unwrap().insert((dev, meta.ino()))
    };
    let queue: Mutex<Vec<(usize, PathBuf, u64)>> = Mutex::new(Vec::new());
    let pending = AtomicUsize::new(0);
    let finished = AtomicUsize::new(0);
    for (index, root) in roots.iter().enumerate() {
        let Ok(meta) = fs::symlink_metadata(root) else {
            finished.fetch_add(1, Ordering::SeqCst);
            continue;
        };
        let tally = &tallies[index];
        tally.newest.store(modified_ms(&meta), Ordering::SeqCst);
        if counted(meta.dev(), &meta) {
            tally.bytes.store(meta.blocks() * 512, Ordering::SeqCst);
        }
        if meta.is_dir() {
            tally.open.store(1, Ordering::SeqCst);
            pending.fetch_add(1, Ordering::SeqCst);
            queue
                .lock()
                .unwrap()
                .push((index, root.clone(), meta.dev()));
        } else {
            finished.fetch_add(1, Ordering::SeqCst);
        }
    }
    let workers = std::thread::available_parallelism()
        .map(|n| n.get())
        .unwrap_or(4)
        .clamp(2, 8);
    let alive = AtomicUsize::new(workers);
    std::thread::scope(|scope| {
        for _ in 0..workers {
            scope.spawn(|| {
                loop {
                    if cancel.load(Ordering::Relaxed) {
                        break;
                    }
                    let next = queue.lock().unwrap().pop();
                    let Some((index, dir, dev)) = next else {
                        if pending.load(Ordering::SeqCst) == 0 {
                            break;
                        }
                        std::thread::sleep(std::time::Duration::from_micros(200));
                        continue;
                    };
                    let (mut bytes, mut newest, mut folders) = (0, 0, Vec::new());
                    if let Ok(entries) = fs::read_dir(&dir) {
                        for entry in entries.flatten() {
                            // `DirEntry::metadata` is lstat: a symlink is measured as itself.
                            let Ok(meta) = entry.metadata() else { continue };
                            if meta.dev() != dev || !counted(dev, &meta) {
                                continue;
                            }
                            bytes += meta.blocks() * 512;
                            newest = newest.max(modified_ms(&meta));
                            if meta.is_dir() {
                                folders.push((index, entry.path(), dev));
                            }
                        }
                    }
                    let tally = &tallies[index];
                    tally.bytes.fetch_add(bytes, Ordering::SeqCst);
                    tally.newest.fetch_max(newest, Ordering::SeqCst);
                    // Counted before this folder is let go, so the work never looks finished early.
                    tally.open.fetch_add(folders.len(), Ordering::SeqCst);
                    pending.fetch_add(folders.len(), Ordering::SeqCst);
                    queue.lock().unwrap().extend(folders);
                    if tally.open.fetch_sub(1, Ordering::SeqCst) == 1 {
                        finished.fetch_add(1, Ordering::SeqCst);
                    }
                    pending.fetch_sub(1, Ordering::SeqCst);
                }
                alive.fetch_sub(1, Ordering::SeqCst);
            });
        }
        while alive.load(Ordering::SeqCst) > 0 {
            tick(finished.load(Ordering::SeqCst), roots.len());
            std::thread::sleep(std::time::Duration::from_millis(200));
        }
    });
    tallies
        .iter()
        .map(|t| {
            (
                t.bytes.load(Ordering::SeqCst),
                t.newest.load(Ordering::SeqCst),
            )
        })
        .collect()
}

/// Facts about running things, read at most once per scan or clean.
pub struct Probe {
    tools: bool,
    processes: Option<Option<Vec<String>>>,
    apps: HashMap<String, Option<bool>>,
    open: Option<Option<Vec<PathBuf>>>,
    booted: Option<Option<HashSet<String>>>,
    runtimes: Option<Option<Vec<serde_json::Value>>>,
}

fn output(program: &str, args: &[&str]) -> Option<String> {
    let out = Command::new(program)
        .args(args)
        .stdin(Stdio::null())
        .stderr(Stdio::null())
        .output()
        .ok()?;
    out.status
        .success()
        .then(|| String::from_utf8_lossy(&out.stdout).into_owned())
}

/// The simulator tool, only when a full Xcode is selected: the `/usr/bin/xcrun` stub alone would
/// offer to install the developer tools.
fn simctl_available() -> bool {
    output("/usr/bin/xcode-select", &["-p"])
        .map(|dir| Path::new(dir.trim()).join("usr/bin/simctl").is_file())
        .unwrap_or(false)
}

impl Probe {
    pub fn new(tools: bool) -> Self {
        Probe {
            tools,
            processes: None,
            apps: HashMap::new(),
            open: None,
            booted: None,
            runtimes: None,
        }
    }

    /// Each running process's command line. None when it cannot be read.
    fn processes(&mut self) -> Option<&[String]> {
        let tools = self.tools;
        self.processes
            .get_or_insert_with(|| {
                if !tools {
                    return Some(Vec::new());
                }
                output("/bin/ps", &["-axww", "-o", "args="])
                    .map(|text| text.lines().map(str::to_string).collect())
            })
            .as_deref()
    }

    /// Whether a process named one of `names` runs: the program, or the script a runtime runs
    /// (`node …/npm`), by file name.
    fn tool_running(&mut self, names: &[&str]) -> Option<bool> {
        let lines = self.processes()?;
        Some(lines.iter().any(|line| {
            line.split_whitespace().take(2).any(|word| {
                let base = word.rsplit('/').next().unwrap_or(word);
                let base = base.strip_suffix(".js").unwrap_or(base);
                let base = base.strip_suffix("-cli").unwrap_or(base);
                names.contains(&base)
            })
        }))
    }

    /// Whether a process runs from a program inside `dir`.
    fn executing_inside(&mut self, dir: &Path) -> Option<bool> {
        let prefix = format!("{}/", dir.display());
        let lines = self.processes()?;
        Some(
            lines
                .iter()
                .any(|line| line.trim_start().starts_with(&prefix)),
        )
    }

    fn app_running(&mut self, bundle: &str) -> Option<bool> {
        if !self.tools {
            return Some(false);
        }
        *self.apps.entry(bundle.to_string()).or_insert_with(|| {
            output(
                "/usr/bin/lsappinfo",
                &["find", &format!("bundleid={bundle}")],
            )
            .map(|text| !text.trim().is_empty())
        })
    }

    /// Every path a process holds open (`lsof`), as the system names it.
    fn open_files(&mut self) -> Option<&[PathBuf]> {
        let tools = self.tools;
        self.open
            .get_or_insert_with(|| {
                if !tools {
                    return Some(Vec::new());
                }
                // lsof exits 1 when some process could not be read; its list is still whole for ours.
                let out = Command::new("/usr/sbin/lsof")
                    .args(["-n", "-w", "-F", "n"])
                    .stdin(Stdio::null())
                    .stderr(Stdio::null())
                    .output()
                    .ok()?;
                if out.stdout.is_empty() {
                    return None;
                }
                Some(
                    String::from_utf8_lossy(&out.stdout)
                        .lines()
                        .filter_map(|line| line.strip_prefix('n'))
                        .filter(|name| name.starts_with('/'))
                        .map(PathBuf::from)
                        .collect(),
                )
            })
            .as_deref()
    }

    /// The entries directly in `dir` that a process holds open, or holds something open inside.
    fn open_children(&mut self, dir: &Path) -> Option<HashSet<PathBuf>> {
        let open = self.open_files()?;
        Some(
            open.iter()
                .filter_map(|path| {
                    let first = path.strip_prefix(dir).ok()?.components().next()?;
                    Some(dir.join(first))
                })
                .collect(),
        )
    }

    /// Runtimes with a booted simulator (`simctl list devices booted`).
    fn booted(&mut self) -> Option<&HashSet<String>> {
        let tools = self.tools;
        self.booted
            .get_or_insert_with(|| {
                if !tools {
                    return Some(HashSet::new());
                }
                let text = output(
                    "/usr/bin/xcrun",
                    &["simctl", "list", "devices", "booted", "-j"],
                )?;
                let value: serde_json::Value = serde_json::from_str(&text).ok()?;
                Some(
                    value["devices"]
                        .as_object()?
                        .iter()
                        .filter(|(_, devices)| {
                            devices.as_array().is_some_and(|list| !list.is_empty())
                        })
                        .map(|(runtime, _)| runtime.clone())
                        .collect(),
                )
            })
            .as_ref()
    }

    /// The installed simulator runtimes (`simctl runtime list`).
    fn runtimes(&mut self) -> Option<&[serde_json::Value]> {
        let tools = self.tools;
        self.runtimes
            .get_or_insert_with(|| {
                if !tools {
                    return Some(Vec::new());
                }
                let text = output("/usr/bin/xcrun", &["simctl", "runtime", "list", "-j"])?;
                let value: serde_json::Value = serde_json::from_str(&text).ok()?;
                Some(value.as_object()?.values().cloned().collect())
            })
            .as_deref()
    }
}

/// Whether a cargo build holds a `.cargo-lock` in `target` (or one or two levels below: a profile,
/// a target triple's profile). The lock is taken without waiting and let go at once.
fn cargo_building(target: &Path) -> Option<bool> {
    let children: Vec<PathBuf> = subfolders(target).into_iter().map(|(_, p)| p).collect();
    let grandchildren = children
        .iter()
        .flat_map(|child| subfolders(child).into_iter().map(|(_, p)| p));
    let dirs: Vec<PathBuf> = std::iter::once(target.to_path_buf())
        .chain(children.iter().cloned())
        .chain(grandchildren)
        .collect();
    for dir in dirs {
        let lock = dir.join(".cargo-lock");
        let Ok(file) = fs::File::open(&lock) else {
            continue;
        };
        use std::os::fd::AsRawFd;
        // SAFETY: flock on a descriptor we own; it is let go here or when `file` drops.
        let taken = unsafe { libc::flock(file.as_raw_fd(), libc::LOCK_EX | libc::LOCK_NB) };
        if taken == 0 {
            unsafe { libc::flock(file.as_raw_fd(), libc::LOCK_UN) };
            continue;
        }
        return match std::io::Error::last_os_error().raw_os_error() {
            Some(code) if code == libc::EWOULDBLOCK => Some(true),
            _ => None,
        };
    }
    Some(false)
}

/// What to tell the person before they delete an item that running Perch sessions work inside:
/// their agents may be using it, but only the person can tell, so it never locks.
fn warning(check: &Lock, ctx: &Context) -> Option<String> {
    let (Lock::Cargo { project } | Lock::Project { project } | Lock::NoGit { folder: project }) =
        check
    else {
        return None;
    };
    match ctx.live_cwds.iter().filter(|cwd| cwd.starts_with(project)).count() {
        0 => None,
        1 => Some(
            "1 running Perch session works in this project. Its agent may be using this folder."
                .into(),
        ),
        n => Some(format!(
            "{n} running Perch sessions work in this project. Their agents may be using this folder."
        )),
    }
}

/// Why `check` holds `parts` now, or None when they are free.
fn lock_reason(check: &Lock, parts: &[Part], probe: &mut Probe) -> Option<String> {
    let unknown = |what: &str| Some(format!("Could not check whether {what}"));
    match check {
        Lock::None | Lock::OpenFiles | Lock::Project { .. } => None,
        Lock::Cargo { .. } => {
            for part in parts {
                match cargo_building(&part.path) {
                    Some(true) => return Some("cargo is building here".into()),
                    Some(false) => {}
                    None => return unknown("cargo is building here"),
                }
            }
            None
        }
        Lock::NoGit { folder } => match git_entry(folder) {
            Some(false) => None,
            Some(true) => Some("It is a Git checkout now".into()),
            None => unknown("it is a Git checkout"),
        },
        Lock::App { bundle } => {
            let mut bundles = vec![bundle.as_str()];
            if let Some(app) = bundle.strip_suffix(".helper") {
                bundles.push(app);
            }
            for bundle in bundles {
                match probe.app_running(bundle) {
                    Some(true) => return Some(format!("{bundle} is running")),
                    Some(false) => {}
                    None => return unknown(&format!("{bundle} is running")),
                }
            }
            None
        }
        Lock::Tools { names } => match probe.tool_running(names) {
            Some(true) => Some(format!("{} is running", names[0])),
            Some(false) => None,
            None => unknown(&format!("{} is running", names[0])),
        },
        Lock::Executing => {
            for part in parts {
                match probe.executing_inside(&part.path) {
                    Some(true) => return Some("A program inside it is running".into()),
                    Some(false) => {}
                    None => return unknown("a program inside it is running"),
                }
            }
            None
        }
        Lock::Booted { runtime, .. } => match probe.booted() {
            Some(booted) if booted.contains(runtime) => {
                Some("A simulator of this runtime is booted".into())
            }
            Some(_) => None,
            None => unknown("a simulator of this runtime is booted"),
        },
    }
}

/// Builds an item from its parts, measured and checked.
/// Items are measured together at the end of the scan.
struct Found<'a> {
    ctx: &'a Context,
    probe: &'a mut Probe,
    cancel: &'a AtomicBool,
    items: Vec<Item>,
    notes: Vec<Note>,
    /// Parts a rule measured already (the temp folders, for their age).
    measured: HashMap<PathBuf, (u64, i64)>,
}

impl Found<'_> {
    #[allow(clippy::too_many_arguments)]
    fn add(
        &mut self,
        category: Category,
        label: String,
        path: PathBuf,
        root: PathBuf,
        parts: Vec<Part>,
        remove: Removal,
        check: Lock,
    ) {
        if parts.is_empty() {
            return;
        }
        self.push(Item {
            id: id_of(category.as_str(), &parts, ""),
            category,
            label,
            path,
            bytes: 0,
            modified_ms: 0,
            lock: None,
            warning: None,
            remove,
            parts,
            root,
            check,
        });
    }

    fn push(&mut self, mut item: Item) {
        if self.items.iter().any(|known| known.id == item.id) {
            return;
        }
        item.lock = lock_reason(&item.check, &item.parts, self.probe);
        item.warning = warning(&item.check, self.ctx);
        self.items.push(item);
    }

    /// One item for `path` itself, when it is a real folder.
    fn folder(
        &mut self,
        category: Category,
        label: String,
        path: PathBuf,
        remove: Removal,
        check: Lock,
    ) {
        let Some(part) = Part::of(path.clone()).filter(|p| p.path.is_dir()) else {
            return;
        };
        let root = path.parent().map(Path::to_path_buf).unwrap_or_default();
        self.add(category, label, path, root, vec![part], remove, check);
    }
}

/// The real folders (not symlinks) in `dir`, by name.
fn subfolders(dir: &Path) -> Vec<(String, PathBuf)> {
    let Ok(entries) = fs::read_dir(dir) else {
        return Vec::new();
    };
    let mut out: Vec<_> = entries
        .flatten()
        .filter(|entry| entry.file_type().is_ok_and(|kind| kind.is_dir()))
        .map(|entry| {
            (
                entry.file_name().to_string_lossy().into_owned(),
                entry.path(),
            )
        })
        .collect();
    out.sort();
    out
}

fn used(ctx: &Context, path: &Path) -> bool {
    ctx.used_paths
        .iter()
        .any(|used| used.starts_with(path) || path.starts_with(used))
}

fn git(dir: &Path) -> Command {
    let mut command = Command::new("git");
    command
        .arg("-C")
        .arg(dir)
        .env_remove("GIT_DIR")
        .env_remove("GIT_WORK_TREE")
        .env_remove("GIT_INDEX_FILE")
        .env("GIT_OPTIONAL_LOCKS", "0")
        .stdin(Stdio::null())
        .stderr(Stdio::null());
    command
}

/// Whether Git runs here at all (it is missing, or only the Xcode stub, on a bare Mac).
fn git_runs() -> bool {
    Command::new("git")
        .arg("--version")
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .is_ok_and(|status| status.success())
}

/// Whether `dir` has a `.git` entry of any kind (a folder, a worktree's file, a link); None when
/// that cannot be read.
fn git_entry(dir: &Path) -> Option<bool> {
    match fs::symlink_metadata(dir.join(".git")) {
        Ok(_) => Some(true),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Some(false),
        Err(_) => None,
    }
}

/// Which of `candidates` (inside checkout `root`) Git ignores: one `check-ignore` per checkout.
/// Tracked folders are never ignored.
fn git_ignored(root: &Path, candidates: &[PathBuf]) -> HashSet<PathBuf> {
    let relative: Vec<&Path> = candidates
        .iter()
        .filter_map(|path| path.strip_prefix(root).ok())
        .collect();
    let Ok(mut child) = git(root)
        .args(["check-ignore", "-z", "--stdin"])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
    else {
        return HashSet::new();
    };
    if let Some(mut stdin) = child.stdin.take() {
        for path in &relative {
            let _ = stdin.write_all(path.as_os_str().as_bytes());
            let _ = stdin.write_all(&[0]);
        }
    }
    let Ok(out) = child.wait_with_output() else {
        return HashSet::new();
    };
    // 0: some are ignored; 1: none are; anything else is not an answer.
    if !matches!(out.status.code(), Some(0)) {
        return HashSet::new();
    }
    out.stdout
        .split(|b| *b == 0)
        .filter(|name| !name.is_empty())
        .map(|name| root.join(std::ffi::OsStr::from_bytes(name)))
        .collect()
}

fn cargo_target(path: &Path) -> bool {
    let mut tag = [0u8; CACHEDIR_SIGNATURE.len()];
    fs::File::open(path.join("CACHEDIR.TAG"))
        .and_then(|mut file| std::io::Read::read_exact(&mut file, &mut tag))
        .is_ok()
        && tag == CACHEDIR_SIGNATURE
}

/// The home walk for build output.
struct Walk<'a> {
    ctx: &'a Context,
    home: &'a Path,
    dev: u64,
    skip: &'a HashSet<PathBuf>,
    cancel: &'a AtomicBool,
    targets: Vec<PathBuf>,
    /// Candidates by the checkout they are in.
    candidates: BTreeMap<PathBuf, Vec<PathBuf>>,
    notes: Vec<Note>,
}

impl Walk<'_> {
    /// Takes the items in `dir` and returns the folders to walk next, with the checkout they are in.
    fn children(
        &mut self,
        dir: &Path,
        depth: usize,
        checkout: Option<&Path>,
    ) -> (Vec<PathBuf>, Option<PathBuf>) {
        let entries = match fs::read_dir(dir) {
            Ok(entries) => entries,
            Err(error) => {
                if depth <= 1 {
                    self.notes.push(Note {
                        path: display(dir),
                        reason: format!("Could not read it: {error}"),
                    });
                }
                return (Vec::new(), None);
            }
        };
        let checkout = if fs::symlink_metadata(dir.join(".git")).is_ok() {
            Some(dir.to_path_buf())
        } else {
            checkout.map(Path::to_path_buf)
        };
        let mut next = Vec::new();
        for entry in entries.flatten() {
            // A symlink is never a folder here, so it is never followed.
            if !entry.file_type().is_ok_and(|kind| kind.is_dir()) {
                continue;
            }
            let path = entry.path();
            if self.skip.contains(&path) {
                continue;
            }
            let Ok(meta) = entry.metadata() else { continue };
            if meta.dev() != self.dev {
                continue;
            }
            let name = entry.file_name();
            let name = name.to_string_lossy();
            if name == "target" && cargo_target(&path) {
                self.targets.push(path);
                continue;
            }
            if BUILD_NAMES.contains(&name.as_ref()) {
                if let Some(root) = &checkout {
                    self.candidates.entry(root.clone()).or_default().push(path);
                }
                continue;
            }
            let at_home = dir == self.home;
            if name.starts_with('.') && !(at_home && name == ".perch") {
                continue;
            }
            if at_home && name == "Library" {
                continue;
            }
            if at_home && PROTECTED.contains(&name.as_ref()) && !self.ctx.full_disk_access {
                self.notes.push(Note {
                    path: display(&path),
                    reason: "Needs Full Disk Access".into(),
                });
                continue;
            }
            if depth + 1 > MAX_DEPTH {
                continue;
            }
            next.push(path);
        }
        next.sort();
        (next, checkout)
    }

    fn walk(&mut self, dir: &Path, depth: usize, checkout: Option<&Path>) {
        if self.cancel.load(Ordering::Relaxed) {
            return;
        }
        let (next, checkout) = self.children(dir, depth, checkout);
        for sub in next {
            self.walk(&sub, depth + 1, checkout.as_deref());
        }
    }
}

/// `<dir>/<name>` as an item's label: the project and the folder.
fn project_label(path: &Path) -> String {
    let name = path
        .file_name()
        .map(|n| n.to_string_lossy())
        .unwrap_or_default();
    match path.parent().and_then(Path::file_name) {
        Some(project) => format!("{}/{name}", project.to_string_lossy()),
        None => name.into_owned(),
    }
}

/// Days since 1970-01-01 of a civil date (Howard Hinnant's algorithm).
fn days_from_civil(year: i64, month: i64, day: i64) -> i64 {
    let year = if month <= 2 { year - 1 } else { year };
    let era = year.div_euclid(400);
    let yoe = year - era * 400;
    let doy = (153 * (month + if month > 2 { -3 } else { 9 }) + 2) / 5 + day - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

/// `2026-11-21T21:32:48Z` in milliseconds; 0 when it is not that shape.
fn utc_ms(text: &str) -> i64 {
    let number =
        |range: std::ops::Range<usize>| text.get(range).and_then(|s| s.parse::<i64>().ok());
    let (Some(y), Some(mo), Some(d), Some(h), Some(mi), Some(s)) = (
        number(0..4),
        number(5..7),
        number(8..10),
        number(11..13),
        number(14..16),
        number(17..19),
    ) else {
        return 0;
    };
    ((days_from_civil(y, mo, d) * 24 + h) * 60 + mi) * 60_000 + s * 1000
}

/// Looks in every rule's places. `progress` hears each step; `cancel` stops the walk early (the
/// caller then drops the result).
pub fn scan(ctx: &Context, progress: &mut dyn FnMut(Progress), cancel: &AtomicBool) -> Scan {
    let home = canonical(&ctx.home);
    let mut probe = Probe::new(ctx.tools);
    let mut found = Found {
        ctx,
        probe: &mut probe,
        cancel,
        items: Vec::new(),
        notes: Vec::new(),
        measured: HashMap::new(),
    };
    let home_children: Vec<PathBuf> = fs::read_dir(&home)
        .map(|entries| entries.flatten().map(|e| e.path()).collect())
        .unwrap_or_default();
    let fixed = ["Perch", "App copies", "Xcode", "Package caches"];
    let total = fixed.len() + home_children.len();
    let mut done = 0;
    // Looking, then measuring: each counts its own steps.
    let mut step = |root: String, done: &mut usize| {
        progress(Progress {
            root,
            done: *done,
            total: Some(total),
        });
        *done += 1;
    };

    step(display(&home.join(".perch")), &mut done);
    perch_leftovers(&mut found, &home);
    step(fixed[1].into(), &mut done);
    app_copies(&mut found);
    step(fixed[2].into(), &mut done);
    xcode(&mut found, &home);
    step(fixed[3].into(), &mut done);
    caches(&mut found, &home);

    // Build output last, so it never walks into an item a rule above found.
    let skip: HashSet<PathBuf> = found
        .items
        .iter()
        .flat_map(|item| item.parts.iter().map(|part| part.path.clone()))
        .collect();
    let dev = fs::symlink_metadata(&home)
        .map(|m| m.dev())
        .unwrap_or_default();
    let mut walk = Walk {
        ctx,
        home: &home,
        dev,
        skip: &skip,
        cancel,
        targets: Vec::new(),
        candidates: BTreeMap::new(),
        notes: Vec::new(),
    };
    let (roots, checkout) = walk.children(&home, 0, None);
    done = fixed.len() + home_children.len() - roots.len();
    for root in roots {
        if cancel.load(Ordering::Relaxed) {
            break;
        }
        step(display(&root), &mut done);
        walk.walk(&root, 1, checkout.as_deref());
    }
    let Walk {
        targets,
        candidates,
        notes,
        ..
    } = walk;
    found.notes.extend(notes);
    for target in targets {
        let project = target.parent().map(Path::to_path_buf).unwrap_or_default();
        let label = project_label(&target);
        if let Some(part) = Part::of(target.clone()) {
            found.add(
                Category::Build,
                label,
                target,
                home.clone(),
                vec![part],
                Removal::Delete,
                Lock::Cargo { project },
            );
        }
    }
    for (root, paths) in candidates {
        let ignored = git_ignored(&root, &paths);
        for path in paths.into_iter().filter(|p| ignored.contains(p)) {
            let project = path.parent().map(Path::to_path_buf).unwrap_or_default();
            if let Some(part) = Part::of(path.clone()) {
                found.add(
                    Category::Build,
                    project_label(&path),
                    path,
                    home.clone(),
                    vec![part],
                    Removal::Delete,
                    Lock::Project { project },
                );
            }
        }
    }
    let Found {
        mut items,
        notes,
        measured,
        ..
    } = found;
    let roots: Vec<PathBuf> = items
        .iter()
        .flat_map(|item| item.parts.iter().map(|part| part.path.clone()))
        .filter(|path| !measured.contains_key(path))
        .collect();
    let sizes = measure_all(
        &roots,
        &Mutex::new(HashSet::new()),
        cancel,
        &mut |done, total| {
            progress(Progress {
                root: "Measuring".into(),
                done,
                total: Some(total),
            })
        },
    );
    let sizes: HashMap<PathBuf, (u64, i64)> =
        roots.into_iter().zip(sizes).chain(measured).collect();
    for item in items.iter_mut().filter(|item| !item.parts.is_empty()) {
        let (mut bytes, mut newest) = (0, 0);
        for part in &item.parts {
            let (b, n) = sizes.get(&part.path).copied().unwrap_or_default();
            bytes += b;
            newest = newest.max(n);
        }
        item.bytes = bytes;
        item.modified_ms = newest;
    }
    Scan {
        items,
        not_scanned: notes,
    }
}

fn perch_leftovers(found: &mut Found, home: &Path) {
    let ctx = found.ctx;
    let perch = home.join(".perch");
    // Replaced copies of the app, except the newest.
    let replaced = perch.join("replaced-apps");
    if let Ok(entries) = fs::read_dir(&replaced) {
        let mut apps: Vec<(i64, PathBuf)> = entries
            .flatten()
            .filter_map(|entry| {
                let meta = entry.metadata().ok()?;
                (!meta.file_type().is_symlink()).then(|| (modified_ms(&meta), entry.path()))
            })
            .collect();
        apps.sort_by(|a, b| b.cmp(a));
        for (_, path) in apps.into_iter().skip(1) {
            if let Some(part) = Part::of(path.clone()) {
                let label = path
                    .file_name()
                    .map(|n| n.to_string_lossy().into_owned())
                    .unwrap_or_default();
                found.add(
                    Category::Perch,
                    label,
                    path,
                    replaced.clone(),
                    vec![part],
                    Removal::Delete,
                    Lock::None,
                );
            }
        }
    }
    // Folders under ~/.perch/worktrees/<project>/ with no `.git` entry at all that no session uses.
    // A `.git` file or folder marks a checkout, even one Git can no longer read (its repository
    // moved or was removed), and it may hold uncommitted work: never offered.
    let worktrees = perch.join("worktrees");
    let projects = subfolders(&worktrees);
    let git = projects.is_empty() || git_runs();
    if !git {
        found.notes.push(Note {
            path: display(&worktrees),
            reason: "Git could not be run, so its folders were not checked".into(),
        });
    }
    for (_, project) in projects.into_iter().filter(|_| git) {
        for (name, path) in subfolders(&project) {
            if used(ctx, &path) || git_entry(&path) != Some(false) {
                continue;
            }
            let label = format!("{name} (not a Git worktree)");
            if let Some(part) = Part::of(path.clone()) {
                found.add(
                    Category::Perch,
                    label,
                    path.clone(),
                    project.clone(),
                    vec![part],
                    Removal::Delete,
                    Lock::NoGit { folder: path },
                );
            }
        }
    }
    // Test folders left in $TMPDIR for a day or more, unless a process holds one open.
    let temp = canonical(&ctx.temp);
    if let Ok(entries) = fs::read_dir(&temp) {
        let mut candidates: Vec<Part> = entries
            .flatten()
            .filter(|entry| entry.file_name().as_bytes().starts_with(b"perch-"))
            .map(|entry| entry.path())
            .filter(|path| !used(ctx, path))
            .filter_map(Part::of)
            .collect();
        candidates.sort_by(|a, b| a.path.cmp(&b.path));
        let paths: Vec<PathBuf> = candidates.iter().map(|part| part.path.clone()).collect();
        // Their own link set: a young folder left out must not hide another item's links.
        let sizes = measure_all(
            &paths,
            &Mutex::new(HashSet::new()),
            found.cancel,
            &mut |_, _| {},
        );
        let mut parts = Vec::new();
        for (part, size) in candidates.into_iter().zip(sizes) {
            if size.1 <= ctx.now_ms - DAY_MS {
                found.measured.insert(part.path.clone(), size);
                parts.push(part);
            }
        }
        if !parts.is_empty() {
            match found.probe.open_children(&temp) {
                Some(open) => parts.retain(|part| !open.contains(&part.path)),
                None => {
                    found.notes.push(Note {
                        path: display(&temp),
                        reason: "Could not check which files are open".into(),
                    });
                    parts.clear();
                }
            }
        }
        let label = format!("Perch test folders ({})", parts.len());
        found.add(
            Category::Perch,
            label,
            temp.clone(),
            temp,
            parts,
            Removal::Delete,
            Lock::OpenFiles,
        );
    }
    // perchd's history of sessions that ended and that no session of the core can reach.
    if let Some(history) = &ctx.daemon {
        let dir = canonical(&history.dir);
        let mut ids: Vec<&String> = history.orphans.iter().collect();
        ids.sort();
        let mut parts = Vec::new();
        let mut count = 0;
        for id in ids {
            // Only ids perchd keeps under their own name (its `file_stem`).
            let plain = !id.is_empty()
                && id.len() <= 128
                && !id.starts_with('.')
                && id
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b"-_.".contains(&b));
            if !plain {
                continue;
            }
            let log = dir.join(format!("{id}.log"));
            let meta = dir.join(format!("{id}.json"));
            // The record names the session; its log is measured with it. perchd removes both.
            let Some(mut part) = Part::of(meta) else {
                continue;
            };
            part.daemon_id = Some(id.clone());
            parts.push(part);
            parts.extend(Part::of(log));
            count += 1;
        }
        let label = format!("Terminal history of removed sessions ({count})");
        found.add(
            Category::Perch,
            label,
            dir.clone(),
            dir,
            parts,
            Removal::Daemon,
            Lock::None,
        );
    }
}

fn app_copies(found: &mut Found) {
    let Some(clones) = found.ctx.app_clones.as_deref().map(canonical) else {
        return;
    };
    for (name, dir) in subfolders(&clones) {
        let Some(bundle) = name.strip_suffix(".code_sign_clone") else {
            continue;
        };
        let parts: Vec<Part> = subfolders(&dir)
            .into_iter()
            .filter_map(|(_, path)| Part::of(path))
            .collect();
        let label = format!("{bundle} ({} copies)", parts.len());
        found.add(
            Category::Apps,
            label,
            dir.clone(),
            dir,
            parts,
            Removal::Delete,
            Lock::App {
                bundle: bundle.to_string(),
            },
        );
    }
}

fn xcode(found: &mut Found, home: &Path) {
    let developer = home.join("Library/Developer");
    for (name, path) in subfolders(&developer.join("Xcode/DerivedData")) {
        found.folder(
            Category::Xcode,
            format!("DerivedData/{name}"),
            path,
            Removal::Delete,
            Lock::App {
                bundle: "com.apple.dt.Xcode".into(),
            },
        );
    }
    for (name, path) in subfolders(&developer.join("Xcode/iOS DeviceSupport")) {
        found.folder(
            Category::Xcode,
            format!("iOS DeviceSupport/{name}"),
            path,
            Removal::Delete,
            Lock::None,
        );
    }
    if !found.ctx.tools || !simctl_available() {
        return;
    }
    let devices = developer.join("CoreSimulator/Devices");
    if let Some(list) = output(
        "/usr/bin/xcrun",
        &["simctl", "list", "devices", "unavailable", "-j"],
    )
    .and_then(|text| serde_json::from_str::<serde_json::Value>(&text).ok())
    {
        let mut parts: Vec<Part> = list["devices"]
            .as_object()
            .into_iter()
            .flat_map(|by_runtime| by_runtime.values())
            .filter_map(|devices| devices.as_array())
            .flatten()
            .filter_map(|device| device["udid"].as_str())
            .filter(|udid| udid.bytes().all(|b| b.is_ascii_hexdigit() || b == b'-'))
            .filter_map(|udid| Part::of(devices.join(udid)))
            .collect();
        parts.sort_by(|a, b| a.path.cmp(&b.path));
        let label = format!("Unavailable simulators ({})", parts.len());
        found.add(
            Category::Xcode,
            label,
            devices.clone(),
            devices,
            parts,
            Removal::Tool {
                argv: ["xcrun", "simctl", "delete", "unavailable"]
                    .map(String::from)
                    .to_vec(),
            },
            Lock::None,
        );
    }
    let runtimes = found
        .probe
        .runtimes()
        .map(<[serde_json::Value]>::to_vec)
        .unwrap_or_default();
    for runtime in runtimes {
        let (Some(identifier), Some(runtime_id)) = (
            runtime["identifier"].as_str(),
            runtime["runtimeIdentifier"].as_str(),
        ) else {
            continue;
        };
        if runtime["deletable"] != true
            || !identifier
                .bytes()
                .all(|b| b.is_ascii_hexdigit() || b == b'-')
        {
            continue;
        }
        let platform = runtime_id
            .rsplit('.')
            .next()
            .and_then(|tail| tail.split('-').next())
            .unwrap_or("Simulator");
        let version = runtime["version"].as_str().unwrap_or("");
        let path = PathBuf::from(
            runtime["path"]
                .as_str()
                .unwrap_or("/Library/Developer/CoreSimulator"),
        );
        found.push(Item {
            id: id_of("runtime", &[], identifier),
            category: Category::Xcode,
            label: format!("{platform} {version} simulator runtime"),
            root: path.clone(),
            path,
            bytes: runtime["sizeBytes"].as_u64().unwrap_or(0),
            modified_ms: runtime["lastUsedAt"].as_str().map(utc_ms).unwrap_or(0),
            lock: None,
            warning: None,
            remove: Removal::Tool {
                argv: vec![
                    "xcrun".into(),
                    "simctl".into(),
                    "runtime".into(),
                    "delete".into(),
                    identifier.into(),
                ],
            },
            parts: Vec::new(),
            check: Lock::Booted {
                runtime: runtime_id.into(),
                identifier: identifier.into(),
            },
        });
    }
}

/// `name` on this core's PATH, or where Homebrew puts it.
fn which(name: &str) -> Option<PathBuf> {
    let path = std::env::var_os("PATH").unwrap_or_default();
    std::env::split_paths(&path)
        .chain(["/opt/homebrew/bin", "/usr/local/bin"].map(PathBuf::from))
        .map(|dir| dir.join(name))
        .find(|candidate| candidate.is_file())
}

fn caches(found: &mut Found, home: &Path) {
    let tool = |names| Lock::Tools { names };
    found.folder(
        Category::Caches,
        "npm cache".into(),
        home.join(".npm/_cacache"),
        Removal::Delete,
        tool(&["npm"]),
    );
    found.folder(
        Category::Caches,
        "Yarn cache".into(),
        home.join("Library/Caches/Yarn"),
        Removal::Delete,
        tool(&["yarn"]),
    );
    for part in ["cache", "src"] {
        found.folder(
            Category::Caches,
            format!("Cargo registry {part}"),
            home.join(".cargo/registry").join(part),
            Removal::Delete,
            tool(&["cargo"]),
        );
    }
    found.folder(
        Category::Caches,
        "pip cache".into(),
        home.join("Library/Caches/pip"),
        Removal::Delete,
        tool(&["pip", "pip3"]),
    );
    found.folder(
        Category::Caches,
        "uv cache".into(),
        home.join(".cache/uv"),
        Removal::Delete,
        tool(&["uv"]),
    );
    // Playwright's browsers, except the newest revision of each.
    let playwright = home.join("Library/Caches/ms-playwright");
    let mut newest: HashMap<String, u64> = HashMap::new();
    let browsers: Vec<(String, u64, String, PathBuf)> = subfolders(&playwright)
        .into_iter()
        .filter_map(|(name, path)| {
            let (browser, revision) = name.rsplit_once('-')?;
            let revision = revision.parse::<u64>().ok()?;
            Some((browser.to_string(), revision, name, path))
        })
        .collect();
    for (browser, revision, ..) in &browsers {
        let best = newest.entry(browser.clone()).or_default();
        *best = (*best).max(*revision);
    }
    for (browser, revision, name, path) in browsers {
        if newest.get(&browser) != Some(&revision) {
            found.folder(
                Category::Caches,
                format!("Playwright {name}"),
                path,
                Removal::Delete,
                Lock::Executing,
            );
        }
    }
    if !found.ctx.tools {
        return;
    }
    if let Some(pnpm) = which("pnpm") {
        if let Some(store) = output(&pnpm.to_string_lossy(), &["store", "path"]) {
            let store = PathBuf::from(store.trim());
            if store.is_absolute() {
                found.folder(
                    Category::Caches,
                    "pnpm store".into(),
                    canonical(&store),
                    Removal::Delete,
                    tool(&["pnpm"]),
                );
            }
        }
    }
    if let Some(brew) = which("brew") {
        let cache = Command::new(&brew)
            .arg("--cache")
            .env("HOMEBREW_NO_AUTO_UPDATE", "1")
            .env("HOMEBREW_NO_ANALYTICS", "1")
            .stdin(Stdio::null())
            .stderr(Stdio::null())
            .output()
            .ok()
            .filter(|out| out.status.success())
            .map(|out| PathBuf::from(String::from_utf8_lossy(&out.stdout).trim()));
        if let Some(cache) = cache.filter(|c| c.is_absolute()) {
            found.folder(
                Category::Caches,
                "Homebrew downloads".into(),
                canonical(&cache),
                Removal::Tool {
                    argv: vec![
                        brew.to_string_lossy().into_owned(),
                        "cleanup".into(),
                        "--prune=all".into(),
                    ],
                },
                tool(&["brew"]),
            );
        }
    }
}

/// Why `part` may not be deleted now, if it may not.
fn check_part(part: &Part, root: &Path) -> Result<(), String> {
    let meta = match fs::symlink_metadata(&part.path) {
        Ok(meta) => meta,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            return Err("It is gone".into())
        }
        Err(error) => return Err(format!("Could not read it: {error}")),
    };
    if meta.file_type().is_symlink() {
        return Err("It is now a symbolic link".into());
    }
    if (meta.dev(), meta.ino()) != (part.dev, part.ino) {
        return Err("It was replaced after the scan".into());
    }
    if fs::canonicalize(&part.path).ok().as_deref() != Some(part.path.as_path()) {
        return Err("Its path now goes through a symbolic link".into());
    }
    if part.path == root || !part.path.starts_with(root) {
        return Err("It is outside the folder it was found in".into());
    }
    Ok(())
}

/// The parts of `item` that may be deleted now, checked again as the scan found them: the same
/// files, no symlink in their path, inside their root, not in use. A group (several parts) keeps
/// the parts that pass; a single part that fails refuses the item.
pub fn recheck(item: &Item, probe: &mut Probe) -> Result<Vec<Part>, String> {
    let mut kept = Vec::new();
    let mut first = None;
    for part in &item.parts {
        match check_part(part, &item.root) {
            Ok(()) => kept.push(part.clone()),
            Err(reason) => {
                first.get_or_insert(reason);
            }
        }
    }
    if let Some(reason) = first.clone() {
        if item.parts.len() == 1 || kept.is_empty() {
            return Err(reason);
        }
    }
    if let Lock::OpenFiles = item.check {
        let open = probe
            .open_children(&item.root)
            .ok_or("Could not check which files are open")?;
        kept.retain(|part| !open.contains(&part.path));
        if kept.is_empty() {
            return Err("A process holds it open".into());
        }
    }
    if let Lock::Booted { identifier, .. } = &item.check {
        let installed = probe
            .runtimes()
            .ok_or("Could not list the simulator runtimes")?
            .iter()
            .any(|runtime| runtime["identifier"].as_str() == Some(identifier.as_str()));
        if !installed {
            return Err("It is gone".into());
        }
    }
    if let Some(reason) = lock_reason(&item.check, &kept, probe) {
        return Err(reason);
    }
    Ok(kept)
}

/// Deletes the checked `parts` of `item` (from [`recheck`]), or runs its tool. `daemon` removes
/// one perchd session's history by id.
pub fn remove(
    item: &Item,
    parts: &[Part],
    daemon: &dyn Fn(&str) -> Result<(), String>,
) -> Result<(), String> {
    let mut failed = Vec::new();
    match &item.remove {
        Removal::Delete => {
            for part in parts {
                let gone = if part.path.is_dir() {
                    fs::remove_dir_all(&part.path)
                } else {
                    fs::remove_file(&part.path)
                };
                if let Err(error) = gone {
                    failed.push(format!("{}: {error}", part.path.display()));
                }
            }
        }
        Removal::Tool { argv } => {
            let out = Command::new(&argv[0])
                .args(&argv[1..])
                .env("HOMEBREW_NO_AUTO_UPDATE", "1")
                .stdin(Stdio::null())
                .output()
                .map_err(|error| format!("{} did not start: {error}", argv[0]))?;
            if !out.status.success() {
                let text = String::from_utf8_lossy(&out.stderr);
                let tail: String = text
                    .trim()
                    .chars()
                    .rev()
                    .take(300)
                    .collect::<Vec<_>>()
                    .into_iter()
                    .rev()
                    .collect();
                return Err(format!("{} failed: {tail}", argv.join(" ")));
            }
        }
        Removal::Daemon => {
            for part in parts {
                if let Some(id) = &part.daemon_id {
                    if let Err(error) = daemon(id) {
                        failed.push(format!("{id}: {error}"));
                    }
                }
            }
        }
    }
    match failed.len() {
        0 => Ok(()),
        n => Err(format!(
            "{n} of {} not removed: {}",
            parts.len().max(1),
            failed[0]
        )),
    }
}

/// `item` measured again after a clean, with what is left of it; None when nothing is.
pub fn refresh(item: &Item, ctx: &Context, probe: &mut Probe) -> Option<Item> {
    if item.parts.is_empty() {
        // A runtime: still listed, or gone.
        let Lock::Booted { identifier, .. } = &item.check else {
            return None;
        };
        let still = probe
            .runtimes()?
            .iter()
            .any(|runtime| runtime["identifier"].as_str() == Some(identifier.as_str()));
        return still.then(|| item.clone());
    }
    let parts: Vec<Part> = item
        .parts
        .iter()
        .filter(|part| check_part(part, &item.root).is_ok())
        .cloned()
        .collect();
    if parts.is_empty() {
        return None;
    }
    let paths: Vec<PathBuf> = parts.iter().map(|part| part.path.clone()).collect();
    let sizes = measure_all(
        &paths,
        &Mutex::new(HashSet::new()),
        &AtomicBool::new(false),
        &mut |_, _| {},
    );
    let bytes = sizes.iter().map(|size| size.0).sum();
    let newest = sizes.iter().map(|size| size.1).max().unwrap_or(0);
    let mut out = Item {
        bytes,
        modified_ms: newest,
        parts,
        ..item.clone()
    };
    if out.parts.len() != item.parts.len() {
        // A group keeps its id: it is the scan's item, with fewer parts.
        let count = match out.remove {
            Removal::Daemon => out.parts.iter().filter(|p| p.daemon_id.is_some()).count(),
            _ => out.parts.len(),
        };
        if let Some((name, rest)) = out.label.rsplit_once(" (") {
            let unit = rest
                .trim_end_matches(')')
                .split_once(' ')
                .map(|(_, unit)| format!(" {unit}"))
                .unwrap_or_default();
            out.label = format!("{name} ({count}{unit})");
        }
    }
    out.lock = lock_reason(&out.check, &out.parts, probe);
    out.warning = warning(&out.check, ctx);
    Some(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::os::fd::AsRawFd;

    /// A folder for one test, removed when the test ends, pass or fail.
    struct TestDir(PathBuf);

    impl TestDir {
        fn new(tag: &str) -> Self {
            let path =
                std::env::temp_dir().join(format!("perch-storage-{tag}-{}", uuid::Uuid::new_v4()));
            fs::create_dir_all(&path).unwrap();
            TestDir(fs::canonicalize(&path).unwrap())
        }
    }

    impl Drop for TestDir {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    fn context(root: &Path) -> Context {
        let home = root.join("home");
        let temp = root.join("temp");
        fs::create_dir_all(&home).unwrap();
        fs::create_dir_all(&temp).unwrap();
        Context {
            home,
            temp,
            now_ms: now_ms(),
            ..Context::default()
        }
    }

    fn write(path: &Path, bytes: usize) {
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, vec![7u8; bytes]).unwrap();
    }

    fn cargo_dir(target: &Path) {
        fs::create_dir_all(target.join("debug")).unwrap();
        fs::write(
            target.join("CACHEDIR.TAG"),
            "Signature: 8a477f597d28d172789f06886806bc55\n# cargo\n",
        )
        .unwrap();
        write(&target.join("debug/app"), 40_000);
    }

    fn run(ctx: &Context) -> Scan {
        scan(ctx, &mut |_| {}, &AtomicBool::new(false))
    }

    fn labels(scan: &Scan) -> Vec<String> {
        let mut out: Vec<String> = scan.items.iter().map(|i| i.label.clone()).collect();
        out.sort();
        out
    }

    fn git_init(dir: &Path) {
        fs::create_dir_all(dir).unwrap();
        let ok = Command::new("git")
            .args(["init", "-q"])
            .current_dir(dir)
            .status()
            .unwrap()
            .success();
        assert!(ok);
    }

    #[test]
    fn a_target_counts_only_with_cargos_tag() {
        let root = TestDir::new("tag");
        let ctx = context(&root.0);
        cargo_dir(&ctx.home.join("app/target"));
        write(&ctx.home.join("maven/target/classes/A.class"), 100);
        let found = run(&ctx);
        assert_eq!(labels(&found), ["app/target"]);
        let item = &found.items[0];
        assert_eq!(item.category, Category::Build);
        assert_eq!(item.path, ctx.home.join("app/target"));
        assert!(item.bytes >= 40_000, "{}", item.bytes);
        assert_eq!(item.lock, None);
    }

    #[test]
    fn other_build_folders_count_only_when_git_ignores_them() {
        let root = TestDir::new("git");
        let ctx = context(&root.0);
        let ignored = ctx.home.join("site");
        git_init(&ignored);
        fs::write(ignored.join(".gitignore"), "dist/\n/node_modules\n").unwrap();
        write(&ignored.join("dist/app.js"), 10);
        write(&ignored.join("node_modules/x/index.js"), 10);
        let tracked = ctx.home.join("tool");
        git_init(&tracked);
        write(&tracked.join("dist/bin.js"), 10);
        assert!(Command::new("git")
            .args(["add", "dist/bin.js"])
            .current_dir(&tracked)
            .status()
            .unwrap()
            .success());
        // No checkout: not offered.
        write(&ctx.home.join("loose/node_modules/y/index.js"), 10);
        let found = run(&ctx);
        assert_eq!(labels(&found), ["site/dist", "site/node_modules"]);
    }

    #[test]
    fn symlinks_are_never_followed() {
        let root = TestDir::new("link");
        let ctx = context(&root.0);
        let elsewhere = root.0.join("elsewhere/target");
        cargo_dir(&elsewhere);
        fs::create_dir_all(ctx.home.join("app")).unwrap();
        std::os::unix::fs::symlink(&elsewhere, ctx.home.join("app/target")).unwrap();
        std::os::unix::fs::symlink(root.0.join("elsewhere"), ctx.home.join("linked")).unwrap();
        let found = run(&ctx);
        assert!(found.items.is_empty(), "{:?}", labels(&found));
    }

    #[test]
    fn a_held_cargo_lock_locks_its_target() {
        let root = TestDir::new("lock");
        let ctx = context(&root.0);
        let target = ctx.home.join("app/target");
        cargo_dir(&target);
        let lock = fs::File::create(target.join("debug/.cargo-lock")).unwrap();
        assert_eq!(unsafe { libc::flock(lock.as_raw_fd(), libc::LOCK_EX) }, 0);
        let found = run(&ctx);
        assert_eq!(
            found.items[0].lock.as_deref(),
            Some("cargo is building here")
        );
        let mut probe = Probe::new(false);
        assert_eq!(
            recheck(&found.items[0], &mut probe).unwrap_err(),
            "cargo is building here"
        );
        // A running session in the project adds a warning; the build still locks.
        let busy = Context {
            live_cwds: vec![ctx.home.join("app/src")],
            ..ctx.clone()
        };
        let warned = run(&busy);
        assert_eq!(
            warned.items[0].lock.as_deref(),
            Some("cargo is building here")
        );
        assert!(warned.items[0].warning.is_some());
        drop(lock);
        // Tests run in parallel and spawn git: a child forked meanwhile keeps a copy of the locked
        // descriptor until it execs. Wait that out instead of reading it as a build.
        let deadline = std::time::Instant::now() + std::time::Duration::from_secs(2);
        while recheck(&found.items[0], &mut probe).is_err() && std::time::Instant::now() < deadline
        {
            std::thread::sleep(std::time::Duration::from_millis(20));
        }
        recheck(&found.items[0], &mut probe).unwrap();
    }

    #[test]
    fn a_running_session_in_the_project_warns_and_the_clean_goes_ahead() {
        let root = TestDir::new("warn");
        let mut ctx = context(&root.0);
        let target = ctx.home.join("app/target");
        cargo_dir(&target);
        ctx.live_cwds = vec![ctx.home.join("app/src"), ctx.home.join("app")];
        let found = run(&ctx);
        let item = &found.items[0];
        assert_eq!(item.lock, None, "a session does not lock");
        assert_eq!(
            item.warning.as_deref(),
            Some("2 running Perch sessions work in this project. Their agents may be using this folder.")
        );
        let mut probe = Probe::new(false);
        let parts = recheck(item, &mut probe).unwrap();
        remove(item, &parts, &|_| Ok(())).unwrap();
        assert!(!target.exists(), "deleted");
        assert!(ctx.home.join("app").exists(), "only the target");
    }

    #[test]
    fn hard_links_count_once() {
        let root = TestDir::new("links");
        let ctx = context(&root.0);
        let target = ctx.home.join("app/target");
        cargo_dir(&target);
        let before = run(&ctx).items[0].bytes;
        fs::hard_link(target.join("debug/app"), target.join("debug/app-copy")).unwrap();
        let after = run(&ctx).items[0].bytes;
        assert_eq!(before, after);
        // As `du -sk` counts it.
        let du = Command::new("du").arg("-sk").arg(&target).output().unwrap();
        let kib: u64 = String::from_utf8_lossy(&du.stdout)
            .split_whitespace()
            .next()
            .unwrap()
            .parse()
            .unwrap();
        assert_eq!(after, kib * 1024);
    }

    #[test]
    fn a_swapped_or_linked_folder_is_refused_at_clean_time() {
        let root = TestDir::new("swap");
        let ctx = context(&root.0);
        let target = ctx.home.join("app/target");
        cargo_dir(&target);
        let item = run(&ctx).items.remove(0);
        let mut probe = Probe::new(false);
        fs::remove_dir_all(&target).unwrap();
        cargo_dir(&target);
        assert_eq!(
            recheck(&item, &mut probe).unwrap_err(),
            "It was replaced after the scan"
        );
        let fresh = run(&ctx).items.remove(0);
        assert_ne!(fresh.id, item.id, "a swapped folder gets a new id");
        fs::rename(&target, root.0.join("moved")).unwrap();
        std::os::unix::fs::symlink(root.0.join("moved"), &target).unwrap();
        assert_eq!(
            recheck(&fresh, &mut probe).unwrap_err(),
            "It is now a symbolic link"
        );
        // A parent swapped for a link: the same inode at the end of another path.
        fs::remove_file(&target).unwrap();
        fs::rename(ctx.home.join("app"), root.0.join("app-real")).unwrap();
        fs::rename(root.0.join("moved"), root.0.join("app-real/target")).unwrap();
        std::os::unix::fs::symlink(root.0.join("app-real"), ctx.home.join("app")).unwrap();
        assert_eq!(
            recheck(&fresh, &mut probe).unwrap_err(),
            "Its path now goes through a symbolic link"
        );
        assert!(root.0.join("app-real/target/debug/app").exists());
    }

    #[test]
    fn protected_folders_wait_for_full_disk_access() {
        let root = TestDir::new("fda");
        let ctx = context(&root.0);
        cargo_dir(&ctx.home.join("Documents/app/target"));
        let found = run(&ctx);
        assert!(found.items.is_empty());
        assert_eq!(
            found.not_scanned,
            [Note {
                path: display(&ctx.home.join("Documents")),
                reason: "Needs Full Disk Access".into()
            }]
        );
        let granted = Context {
            full_disk_access: true,
            ..ctx
        };
        assert_eq!(labels(&run(&granted)), ["app/target"]);
    }

    #[test]
    fn a_found_item_is_never_walked_into() {
        let root = TestDir::new("nest");
        let ctx = context(&root.0);
        cargo_dir(&ctx.home.join("app/target"));
        cargo_dir(&ctx.home.join("app/target/debug/build/inner/target"));
        assert_eq!(labels(&run(&ctx)), ["app/target"]);
    }

    fn age(path: &Path, days: u64) {
        let old = std::time::SystemTime::now() - std::time::Duration::from_secs(days * 24 * 3600);
        let mut stack = vec![path.to_path_buf()];
        while let Some(at) = stack.pop() {
            if at.is_dir() {
                for entry in fs::read_dir(&at).unwrap() {
                    stack.push(entry.unwrap().path());
                }
            }
            fs::File::open(&at).unwrap().set_modified(old).unwrap();
        }
    }

    #[test]
    fn perch_leftovers_are_offered_with_their_rules() {
        let root = TestDir::new("perch");
        let mut ctx = context(&root.0);
        let perch = ctx.home.join(".perch");
        // Replaced apps: all but the newest.
        write(&perch.join("replaced-apps/perch-1.app/Contents/x"), 10);
        age(&perch.join("replaced-apps/perch-1.app"), 3);
        write(&perch.join("replaced-apps/perch-2.app/Contents/x"), 10);
        // Worktrees: a stray folder, a real checkout, one a session uses.
        write(&perch.join("worktrees/proj/stray/file"), 10);
        git_init(&perch.join("worktrees/proj/live"));
        write(&perch.join("worktrees/proj/busy/file"), 10);
        ctx.used_paths = vec![perch.join("worktrees/proj/busy/src")];
        // Temp folders: old, new, and one this core uses.
        write(&ctx.temp.join("perch-old/x"), 10);
        age(&ctx.temp.join("perch-old"), 2);
        write(&ctx.temp.join("perch-new/x"), 10);
        write(&ctx.temp.join("perch-state/x"), 10);
        age(&ctx.temp.join("perch-state"), 2);
        write(&ctx.temp.join("other/x"), 10);
        age(&ctx.temp.join("other"), 2);
        ctx.used_paths.push(ctx.temp.join("perch-state"));
        // perchd history: one orphan, one the core still reaches.
        let history = perch.join("daemon/history");
        write(&history.join("agent-gone.log"), 5000);
        write(&history.join("agent-gone.json"), 10);
        write(&history.join("agent-kept.log"), 5000);
        write(&history.join("agent-kept.json"), 10);
        ctx.daemon = Some(DaemonHistory {
            dir: history.clone(),
            orphans: ["agent-gone".to_string()].into(),
        });
        let found = run(&ctx);
        assert_eq!(
            labels(&found),
            [
                "Perch test folders (1)",
                "Terminal history of removed sessions (1)",
                "perch-1.app",
                "stray (not a Git worktree)"
            ]
        );
        let tmp = found
            .items
            .iter()
            .find(|i| i.label.starts_with("Perch test"))
            .unwrap();
        assert_eq!(tmp.parts[0].path, ctx.temp.join("perch-old"));
        let history_item = found
            .items
            .iter()
            .find(|i| i.remove == Removal::Daemon)
            .unwrap();
        assert_eq!(
            history_item.parts[0].daemon_id.as_deref(),
            Some("agent-gone")
        );
        assert_eq!(history_item.parts[1].path, history.join("agent-gone.log"));
        assert!(history_item.bytes >= 5000);
        // Cleaning the history goes through perchd only.
        let removed = std::cell::RefCell::new(Vec::new());
        let mut probe = Probe::new(false);
        let parts = recheck(history_item, &mut probe).unwrap();
        remove(history_item, &parts, &|id| {
            removed.borrow_mut().push(id.to_string());
            Ok(())
        })
        .unwrap();
        assert_eq!(removed.into_inner(), ["agent-gone"]);
        assert!(
            history.join("agent-gone.log").exists(),
            "perchd, not this, deletes it"
        );
    }

    #[test]
    fn a_worktree_folder_with_any_git_entry_is_never_offered() {
        let root = TestDir::new("worktrees");
        let ctx = context(&root.0);
        let project = ctx.home.join(".perch/worktrees/proj");
        // Its repository was moved away: Git calls it "not a git repository", yet it may hold work.
        write(&project.join("moved/src/main.rs"), 10);
        fs::write(
            project.join("moved/.git"),
            format!(
                "gitdir: {}\n",
                root.0.join("gone/.git/worktrees/moved").display()
            ),
        )
        .unwrap();
        // A `.git` folder Git cannot read either.
        write(&project.join("emptied/.git/junk"), 10);
        write(&project.join("stray/file"), 10);
        let found = run(&ctx);
        assert_eq!(labels(&found), ["stray (not a Git worktree)"]);
        // A `.git` that appears after the scan refuses the clean.
        fs::write(project.join("stray/.git"), "gitdir: /elsewhere\n").unwrap();
        let mut probe = Probe::new(false);
        assert_eq!(
            recheck(&found.items[0], &mut probe).unwrap_err(),
            "It is a Git checkout now"
        );
        assert!(project.join("moved/src/main.rs").exists());
    }

    #[test]
    fn app_copies_and_caches_are_found() {
        let root = TestDir::new("apps");
        let mut ctx = context(&root.0);
        let clones = root.0.join("X");
        write(
            &clones.join("com.example.App.code_sign_clone/code_sign_clone.a/x"),
            10,
        );
        write(
            &clones.join("com.example.App.code_sign_clone/code_sign_clone.b/x"),
            10,
        );
        ctx.app_clones = Some(clones);
        write(&ctx.home.join(".npm/_cacache/index"), 10);
        write(
            &ctx.home
                .join("Library/Caches/ms-playwright/chromium-1100/x"),
            10,
        );
        write(
            &ctx.home
                .join("Library/Caches/ms-playwright/chromium-1200/x"),
            10,
        );
        write(
            &ctx.home
                .join("Library/Developer/Xcode/DerivedData/App-abc/x"),
            10,
        );
        let found = run(&ctx);
        assert_eq!(
            labels(&found),
            [
                "DerivedData/App-abc",
                "Playwright chromium-1100",
                "com.example.App (2 copies)",
                "npm cache"
            ]
        );
    }

    #[test]
    fn a_clean_deletes_only_what_passed_recheck() {
        let root = TestDir::new("clean");
        let ctx = context(&root.0);
        cargo_dir(&ctx.home.join("app/target"));
        let item = run(&ctx).items.remove(0);
        let mut probe = Probe::new(false);
        let parts = recheck(&item, &mut probe).unwrap();
        remove(&item, &parts, &|_| Err("no".into())).unwrap();
        assert!(!ctx.home.join("app/target").exists());
        assert!(ctx.home.join("app").exists());
        assert!(refresh(&item, &ctx, &mut probe).is_none());
    }

    #[test]
    fn utc_dates_parse() {
        assert_eq!(utc_ms("1970-01-02T00:00:01Z"), 86_401_000);
        assert_eq!(utc_ms("2026-11-21T21:32:48Z"), 1_795_296_768_000);
        assert_eq!(utc_ms("soon"), 0);
    }

    /// Read-only: scans this computer's real home and prints what it would offer, with `du -sk`
    /// beside the biggest items. `cargo test -p perch-core storage::tests::scan_this_home --
    /// --ignored --nocapture`.
    #[test]
    #[ignore]
    fn scan_this_home() {
        let ctx = Context {
            home: std::env::var_os("HOME").map(PathBuf::from).unwrap(),
            temp: std::env::temp_dir(),
            app_clones: darwin_user_temp_dir().and_then(|t| t.parent().map(|p| p.join("X"))),
            full_disk_access: full_disk_access(),
            tools: true,
            now_ms: now_ms(),
            ..Context::default()
        };
        let started = std::time::Instant::now();
        let mut last = String::new();
        let found = scan(
            &ctx,
            &mut |p| {
                if p.root != last {
                    eprintln!("{:>7.1}s {}", started.elapsed().as_secs_f64(), p.root);
                    last = p.root;
                }
            },
            &AtomicBool::new(false),
        );
        let mut by: BTreeMap<&str, u64> = BTreeMap::new();
        for item in &found.items {
            *by.entry(item.category.as_str()).or_default() += item.bytes;
        }
        println!("scan took {:?}", started.elapsed());
        for (category, bytes) in &by {
            println!("{category:8} {:>8.1} GB", *bytes as f64 / 1e9);
        }
        let mut items: Vec<&Item> = found.items.iter().collect();
        items.sort_by_key(|item| std::cmp::Reverse(item.bytes));
        for item in items.iter().take(25) {
            let du = (item.parts.len() == 1)
                .then(|| {
                    Command::new("du")
                        .arg("-sk")
                        .arg(&item.parts[0].path)
                        .output()
                        .ok()
                })
                .flatten()
                .and_then(|out| {
                    String::from_utf8_lossy(&out.stdout)
                        .split_whitespace()
                        .next()?
                        .parse::<u64>()
                        .ok()
                })
                .map(|kib| format!("du {:>8.2} GB", (kib * 1024) as f64 / 1e9))
                .unwrap_or_default();
            println!(
                "{:>8.2} GB {du} {:?} {} {}",
                item.bytes as f64 / 1e9,
                item.lock,
                item.label,
                item.path.display()
            );
        }
        for note in &found.not_scanned {
            println!("not scanned: {} ({})", note.path, note.reason);
        }
        // Data is never build output.
        assert!(!found.items.iter().any(|item| item.path.ends_with("data")));
    }
}
