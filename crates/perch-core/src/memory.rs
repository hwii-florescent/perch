//! Project memory: plain Markdown files an agent or a person keeps for a whole Project, read on
//! demand and never injected into a prompt (ROADMAP "Projects parity", item 1; DECISIONS
//! 2026-11-07). Own design: Orca has nothing like it.
//!
//! This module is pure file work, with no database and no network. One flat folder per Project,
//! `<memory root>/<project id>/` (0700, files 0600), holds only `*.md` files with safe names. A
//! sidecar `.provenance.json` records who wrote each file, when, and at which revision. The
//! revision is a short hash of the content; a file whose content no longer matches its recorded
//! revision was edited on disk, and is reported as such instead of keeping a false author.
//!
//! Every write and delete names the revision it was based on (none: the file must not exist yet),
//! so a stale writer gets [`Error::Conflict`] and nothing is overwritten. Writes go to a temp
//! file in the folder and are renamed into place, under one lock. The core's seams are
//! `server/memory.rs` (people, `memory.*`) and `server/agent.rs` (agents, `perch memory`); the
//! root is the history database's directory, chosen by the core.
use crate::instructions::MAX_CHARS;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::BTreeMap;
use std::io::Read;
use std::os::unix::fs::DirBuilderExt;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

/// Files per Project; a new file past this is refused.
pub const MAX_FILES: usize = 64;
const MAX_NAME_BYTES: usize = 64;
/// More than any text of [`MAX_CHARS`] characters needs; a longer file was put there outside Perch.
const MAX_BYTES: u64 = MAX_CHARS as u64 * 4;
/// The largest file Perch writes itself ([`write_generated`]): a Codex bot's launch text, which carries its whole
/// soul and its whole memory (each at most [`MAX_BYTES`]) beside a page of Perch's own text.
pub const GENERATED_MAX_BYTES: usize = 2 * MAX_BYTES as usize + 16 * 1024;
const PROVENANCE: &str = ".provenance.json";
/// Present in a Project's folder when its agents are not to use memory. A file, not a column: the
/// folder is the whole of a Project's memory, so the switch travels and is removed with it. Its
/// leading dot keeps it out of the index (`check_name`).
const OFF: &str = ".off";
const REVISION_CHARS: usize = 12;
const SUMMARY_CHARS: usize = 120;

// ponytail: one lock for every Project in this process; writes are tiny. A second core process
// on the same folder is not covered (the revision check still refuses a stale base).
static LOCK: Mutex<()> = Mutex::new(());

#[derive(Debug)]
pub enum Error {
    /// The request itself is wrong (a bad name, too long, the folder is full).
    Invalid(String),
    NotFound(String),
    /// The file is not at the revision the writer based its change on; the text says what to do.
    Conflict(String),
    Io(std::io::Error),
}

impl std::fmt::Display for Error {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Invalid(text) | Self::NotFound(text) | Self::Conflict(text) => f.write_str(text),
            Self::Io(error) => write!(f, "Perch could not use the memory folder: {error}"),
        }
    }
}

impl From<std::io::Error> for Error {
    fn from(error: std::io::Error) -> Self {
        Self::Io(error)
    }
}

/// Who wrote a file. `kind` is `person`, `agent` (`session` is its session id) or `outside`
/// (the content on disk is not what Perch recorded).
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Author {
    pub kind: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub session: Option<String>,
    pub label: String,
}

impl Author {
    pub fn person() -> Self {
        Self {
            kind: "person".into(),
            session: None,
            label: "a person".into(),
        }
    }

    pub fn agent(session: &str, label: &str) -> Self {
        Self {
            kind: "agent".into(),
            session: Some(session.into()),
            label: label.into(),
        }
    }

    /// A file Perch writes itself (a bot's generated `AGENTS.md`).
    pub fn perch() -> Self {
        Self {
            kind: "perch".into(),
            session: None,
            label: "Perch".into(),
        }
    }

    fn outside() -> Self {
        Self {
            kind: "outside".into(),
            session: None,
            label: "edited outside Perch".into(),
        }
    }
}

/// One file in the index.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    pub name: String,
    pub size: u64,
    pub revision: String,
    pub author: Author,
    /// Milliseconds since the epoch: when Perch recorded the write, or the file's mtime when it
    /// was edited outside.
    pub updated_at: u64,
    /// The first non-empty line, cut short.
    pub summary: String,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct File {
    pub entry: Entry,
    pub text: String,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Recorded {
    author: Author,
    updated_at: u64,
    revision: String,
}

type Provenance = BTreeMap<String, Recorded>;

/// A file name Perch will keep: letters, digits, `-`, `_` and `.`, ending `.md`, no leading dot.
pub fn check_name(name: &str) -> Result<(), Error> {
    let stem = name.strip_suffix(".md").unwrap_or("");
    if stem.is_empty()
        || name.len() > MAX_NAME_BYTES
        || name.starts_with('.')
        || !name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))
    {
        return Err(Error::Invalid(format!(
            "\"{name}\" is not a memory file name: use letters, digits, - _ and . only, end it \
             with .md, no leading dot, at most {MAX_NAME_BYTES} characters"
        )));
    }
    Ok(())
}

/// The line endings a provider's prompt takes: CRLF and a lone CR (old Mac files) as LF.
fn with_lf(text: &str) -> String {
    text.replace("\r\n", "\n").replace('\r', "\n")
}

/// Whether `c` can go into an agent's prompt as it is (`native_ui::claude::check_prompt`): every character but
/// a terminal control, other than a newline or a tab.
fn prompt_safe(c: char) -> bool {
    !c.is_control() || matches!(c, '\n' | '\t')
}

/// `text` as it can be put into an agent's prompt: the line endings of [`check_text`], and any other control
/// character, which a file edited outside Perch may hold, as U+FFFD. The file itself is not changed.
pub fn provider_text(text: &str) -> String {
    with_lf(text)
        .chars()
        .map(|c| if prompt_safe(c) { c } else { '\u{fffd}' })
        .collect()
}

/// The text a memory file may hold, normalised (CRLF and a lone CR to LF), or why not: what it keeps can be
/// put into an agent's prompt as it is ([`provider_text`] changes nothing in it).
pub(crate) fn check_text(text: &str) -> Result<String, Error> {
    let text = with_lf(text);
    if text.trim().is_empty() {
        return Err(Error::Invalid(
            "a memory file needs text; delete the file to remove it".into(),
        ));
    }
    if let Some(c) = text.chars().find(|c| !prompt_safe(*c)) {
        return Err(Error::Invalid(format!(
            "a memory file cannot contain control characters (it has U+{:04X}); only line breaks and tabs",
            c as u32
        )));
    }
    if text.chars().count() > MAX_CHARS {
        return Err(Error::Invalid(format!(
            "a memory file is limited to {MAX_CHARS} characters; split it into several files"
        )));
    }
    Ok(text)
}

/// What a bot's memory is keyed by: `bot:<slug>`, its home folder's name (`crate::bots`).
pub const BOT_PREFIX: &str = "bot:";

/// The memory key of the bot whose home folder is `slug`.
pub fn bot_key(slug: &str) -> String {
    format!("{BOT_PREFIX}{slug}")
}

/// A folder opened from `root` down through no link (`O_NOFOLLOW` at every step below `root`) and held open:
/// every read, temporary file and rename below goes through this handle, so a folder renamed or replaced by a
/// link after it was opened is never followed, and nothing checked by path is then used by another path.
pub struct Dir {
    fd: std::os::fd::OwnedFd,
    path: PathBuf,
}

fn c_name(name: &str) -> std::io::Result<std::ffi::CString> {
    std::ffi::CString::new(name).map_err(|_| std::io::ErrorKind::InvalidInput.into())
}

fn cvt(result: libc::c_int) -> std::io::Result<libc::c_int> {
    if result < 0 {
        Err(std::io::Error::last_os_error())
    } else {
        Ok(result)
    }
}

fn is_link_or_file(error: &std::io::Error) -> bool {
    matches!(error.raw_os_error(), Some(libc::ELOOP | libc::ENOTDIR))
}

impl Dir {
    fn open_at(
        &self,
        name: &str,
        flags: libc::c_int,
        mode: libc::c_uint,
    ) -> std::io::Result<std::os::fd::OwnedFd> {
        use std::os::fd::{AsRawFd, FromRawFd};
        let name = c_name(name)?;
        // SAFETY: a valid directory descriptor and a NUL-terminated name; the new descriptor is owned here.
        let fd = cvt(unsafe {
            libc::openat(
                self.fd.as_raw_fd(),
                name.as_ptr(),
                flags | libc::O_CLOEXEC,
                mode,
            )
        })?;
        Ok(unsafe { std::os::fd::OwnedFd::from_raw_fd(fd) })
    }

    /// The folder `name` in this one, through no link; `create` makes it (0700) when it is missing.
    fn child(&self, name: &str, create: bool) -> Result<Option<Dir>, Error> {
        use std::os::fd::AsRawFd;
        let path = self.path.join(name);
        let open = || {
            self.open_at(
                name,
                libc::O_RDONLY | libc::O_DIRECTORY | libc::O_NOFOLLOW,
                0,
            )
        };
        let fd = match open() {
            Ok(fd) => fd,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound && create => {
                let c = c_name(name)?;
                // SAFETY: a valid directory descriptor and a NUL-terminated name.
                match cvt(unsafe { libc::mkdirat(self.fd.as_raw_fd(), c.as_ptr(), 0o700) }) {
                    Ok(_) => {}
                    Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => {}
                    Err(error) => return Err(error.into()),
                }
                open().map_err(|error| linked(&path, error))?
            }
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
            Err(error) => return Err(linked(&path, error)),
        };
        Ok(Some(Dir { fd, path }))
    }

    /// The device and inode of this folder: what a path elsewhere must also name to be it.
    pub fn identity(&self) -> std::io::Result<(u64, u64)> {
        use std::os::fd::AsRawFd;
        let mut stat: libc::stat = unsafe { std::mem::zeroed() };
        // SAFETY: a valid descriptor and a stat buffer of the right type.
        cvt(unsafe { libc::fstat(self.fd.as_raw_fd(), &mut stat) })?;
        Ok((stat.st_dev as u64, stat.st_ino as u64))
    }

    fn exists(&self, name: &str) -> std::io::Result<bool> {
        use std::os::fd::AsRawFd;
        let c = c_name(name)?;
        let mut stat: libc::stat = unsafe { std::mem::zeroed() };
        // SAFETY: as above; the name is not followed if it is a link.
        match cvt(unsafe {
            libc::fstatat(
                self.fd.as_raw_fd(),
                c.as_ptr(),
                &mut stat,
                libc::AT_SYMLINK_NOFOLLOW,
            )
        }) {
            Ok(_) => Ok(true),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(false),
            Err(error) => Err(error),
        }
    }

    fn unlink(&self, name: &str) -> std::io::Result<()> {
        use std::os::fd::AsRawFd;
        let c = c_name(name)?;
        // SAFETY: as above.
        cvt(unsafe { libc::unlinkat(self.fd.as_raw_fd(), c.as_ptr(), 0) }).map(drop)
    }

    fn rename(&self, from: &str, to: &str) -> std::io::Result<()> {
        use std::os::fd::AsRawFd;
        let (from, to) = (c_name(from)?, c_name(to)?);
        let fd = self.fd.as_raw_fd();
        // SAFETY: as above, both names in this same folder.
        cvt(unsafe { libc::renameat(fd, from.as_ptr(), fd, to.as_ptr()) }).map(drop)
    }

    /// Every entry's name in this folder.
    fn entries(&self) -> std::io::Result<Vec<String>> {
        use std::os::fd::AsRawFd;
        // SAFETY: a duplicate of the folder's descriptor, owned by the stream from here and closed with it.
        let dup = cvt(unsafe { libc::dup(self.fd.as_raw_fd()) })?;
        let stream = unsafe { libc::fdopendir(dup) };
        if stream.is_null() {
            let error = std::io::Error::last_os_error();
            unsafe { libc::close(dup) };
            return Err(error);
        }
        let mut names = Vec::new();
        unsafe {
            libc::rewinddir(stream);
            loop {
                let entry = libc::readdir(stream);
                if entry.is_null() {
                    break;
                }
                let name = std::ffi::CStr::from_ptr((*entry).d_name.as_ptr());
                if let Ok(name) = name.to_str() {
                    names.push(name.to_string());
                }
            }
            libc::closedir(stream);
        }
        Ok(names)
    }
}

/// An open refused because the path is a link or not a folder, said as such.
fn linked(path: &Path, error: std::io::Error) -> Error {
    if is_link_or_file(&error) {
        Error::Invalid(format!(
            "{} is a link or not a folder; Perch does not follow it",
            path.display()
        ))
    } else {
        error.into()
    }
}

/// The folder a key names, opened from `root` through no link ([`Dir`]): Perch never reads or writes memory
/// through a link (a home replaced by a link to elsewhere included). `create` makes what is missing (0700);
/// without it a folder not made yet is `None`.
pub fn pin(root: &Path, project_id: &str, create: bool) -> Result<Option<Dir>, Error> {
    let dir = folder(root, project_id)?;
    if create {
        std::fs::DirBuilder::new()
            .recursive(true)
            .mode(0o700)
            .create(root)?;
    }
    let top = match std::fs::File::open(root) {
        Ok(file) => file,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound && !create => return Ok(None),
        Err(error) => return Err(error.into()),
    };
    let mut at = Dir {
        fd: top.into(),
        path: root.to_path_buf(),
    };
    for part in dir.strip_prefix(root).unwrap_or(&dir).components() {
        let part = part
            .as_os_str()
            .to_str()
            .ok_or_else(|| Error::Invalid("not a folder name".into()))?;
        match at.child(part, create)? {
            Some(next) => at = next,
            None => return Ok(None),
        }
    }
    Ok(Some(at))
}

/// Make the folder a key names and `sub` inside it, through no link, and return the folder ([`pin`]).
pub fn make_folder(root: &Path, project_id: &str, sub: &str) -> Result<Dir, Error> {
    let _guard = lock();
    let dir = pin(root, project_id, true)?
        .ok_or_else(|| Error::Invalid("the folder was not made".into()))?;
    dir.child(sub, true)?;
    Ok(dir)
}

/// The folder a key names: a Project's `<root>/memory/<project id>`, or a bot's home
/// `<root>/bots/<slug>` for `bot:<slug>` (DECISIONS 2026-11-26). Either name is letters, digits, `-`
/// and `_`, so nothing climbs out. Not created here.
pub fn folder(root: &Path, project_id: &str) -> Result<PathBuf, Error> {
    if let Some(slug) = project_id.strip_prefix(BOT_PREFIX) {
        return Ok(root.join("bots").join(safe_key(slug)?));
    }
    Ok(root.join("memory").join(safe_key(project_id)?))
}

fn safe_key(project_id: &str) -> Result<&str, Error> {
    if project_id.is_empty()
        || project_id.len() > 128
        || !project_id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_'))
    {
        return Err(Error::Invalid(
            "a project id is letters, digits, - and _".into(),
        ));
    }
    Ok(project_id)
}

/// A short hash of the content: what a writer names as the revision it read.
pub fn revision_of(bytes: &[u8]) -> String {
    Sha256::digest(bytes)
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect::<String>()[..REVISION_CHARS]
        .to_string()
}

fn now_millis() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |elapsed| elapsed.as_millis() as u64)
}

/// A regular file's bytes, at most `MAX_BYTES + 1` of them. `None` for a missing file, a symlink
/// or anything that is not a regular file: those are not memory.
struct Loaded {
    bytes: Vec<u8>,
    size: u64,
    modified: u64,
}

impl Loaded {
    fn too_long(&self) -> bool {
        self.size > MAX_BYTES
    }

    fn revision(&self) -> String {
        revision_of(&self.bytes)
    }
}

/// `name` in `dir`, opened through no link and without blocking (a FIFO or a device at its place opens at once
/// and is then refused as not a regular file, never waited on).
fn load(dir: &Dir, name: &str) -> std::io::Result<Option<Loaded>> {
    let file: std::fs::File = match dir.open_at(
        name,
        libc::O_RDONLY | libc::O_NOFOLLOW | libc::O_NONBLOCK,
        0,
    ) {
        Ok(fd) => fd.into(),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        // O_NOFOLLOW on a symlink.
        Err(error) if error.raw_os_error() == Some(libc::ELOOP) => return Ok(None),
        Err(error) => return Err(error),
    };
    let metadata = file.metadata()?;
    if !metadata.is_file() {
        return Ok(None);
    }
    let mut bytes = Vec::new();
    // Enough to tell a memory file too long, and to read back the largest file Perch writes itself.
    file.take(GENERATED_MAX_BYTES as u64 + 1)
        .read_to_end(&mut bytes)?;
    Ok(Some(Loaded {
        bytes,
        size: metadata.len(),
        modified: metadata
            .modified()
            .ok()
            .and_then(|time| time.duration_since(std::time::UNIX_EPOCH).ok())
            .map_or(0, |elapsed| elapsed.as_millis() as u64),
    }))
}

fn summary_of(text: &str) -> String {
    let line = text
        .lines()
        .map(str::trim)
        .find(|line| !line.is_empty())
        .unwrap_or_default();
    if line.chars().count() > SUMMARY_CHARS {
        format!("{}…", line.chars().take(SUMMARY_CHARS).collect::<String>())
    } else {
        line.to_string()
    }
}

fn entry_of(name: &str, loaded: &Loaded, recorded: Option<&Recorded>) -> Entry {
    let revision = loaded.revision();
    let (author, updated_at) = match recorded {
        Some(recorded) if recorded.revision == revision => {
            (recorded.author.clone(), recorded.updated_at)
        }
        _ => (Author::outside(), loaded.modified),
    };
    Entry {
        name: name.into(),
        size: loaded.size,
        revision,
        author,
        updated_at,
        summary: summary_of(&String::from_utf8_lossy(&loaded.bytes)),
    }
}

/// Anything wrong with the sidecar reads as "nothing recorded": every file then shows as edited
/// outside Perch, which is true of what Perch can vouch for.
fn load_provenance(dir: &Dir) -> Provenance {
    load(dir, PROVENANCE)
        .ok()
        .flatten()
        .and_then(|loaded| serde_json::from_slice(&loaded.bytes).ok())
        .unwrap_or_default()
}

/// Write `bytes` as `dir/name` through a temp file in the same folder and a rename, so a reader
/// sees the old file or the new one and a failure leaves no temp file behind. The temp file is new
/// (`O_EXCL`, which never follows a link) under a name of its own, so nothing already at a temp
/// name, a link included, is written through.
fn atomic_write(dir: &Dir, name: &str, bytes: &[u8]) -> std::io::Result<()> {
    use std::io::Write;
    let temporary = format!(".{name}.{}.tmp", uuid::Uuid::new_v4().simple());
    let written = dir
        .open_at(
            &temporary,
            libc::O_WRONLY | libc::O_CREAT | libc::O_EXCL | libc::O_NOFOLLOW,
            0o600,
        )
        .map(std::fs::File::from)
        .and_then(|mut file| {
            file.write_all(bytes)?;
            file.sync_all()
        })
        .and_then(|()| dir.rename(&temporary, name));
    if written.is_err() {
        let _ = dir.unlink(&temporary);
    }
    written
}

fn save_provenance(dir: &Dir, provenance: &Provenance) -> std::io::Result<()> {
    atomic_write(dir, PROVENANCE, &serde_json::to_vec(provenance)?)
}

fn lock() -> std::sync::MutexGuard<'static, ()> {
    LOCK.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}

/// The names of the memory files in `dir`; a missing folder has none.
fn names(dir: Option<&Dir>) -> std::io::Result<Vec<String>> {
    let Some(dir) = dir else {
        return Ok(Vec::new());
    };
    let mut names: Vec<String> = dir
        .entries()?
        .into_iter()
        .filter(|name| check_name(name).is_ok())
        .collect();
    names.sort();
    Ok(names)
}

/// The index: every file with its size, revision, author and summary, by name. A bot's home leaves out
/// the files Perch writes there (`bots::GENERATED`), which an edit could not keep.
pub fn list(root: &Path, project_id: &str) -> Result<Vec<Entry>, Error> {
    let _guard = lock();
    let Some(dir) = pin(root, project_id, false)? else {
        return Ok(Vec::new());
    };
    let provenance = load_provenance(&dir);
    let generated: &[&str] = if project_id.starts_with(BOT_PREFIX) {
        &crate::bots::GENERATED
    } else {
        &[]
    };
    let mut entries = Vec::new();
    for name in names(Some(&dir))? {
        if generated.contains(&name.as_str()) {
            continue;
        }
        if let Some(loaded) = load(&dir, &name)? {
            entries.push(entry_of(&name, &loaded, provenance.get(&name)));
        }
    }
    Ok(entries)
}

pub fn read(root: &Path, project_id: &str, name: &str) -> Result<File, Error> {
    check_name(name)?;
    let _guard = lock();
    let missing = || Error::NotFound(format!("there is no memory file named {name}"));
    let dir = pin(root, project_id, false)?.ok_or_else(missing)?;
    let loaded = load(&dir, name)?.ok_or_else(missing)?;
    if loaded.too_long() {
        return Err(Error::Invalid(format!(
            "{name} is larger than Perch reads ({MAX_BYTES} bytes); it was edited outside Perch"
        )));
    }
    let entry = entry_of(name, &loaded, load_provenance(&dir).get(name));
    Ok(File {
        entry,
        text: String::from_utf8_lossy(&loaded.bytes).into_owned(),
    })
}

fn stale(name: &str, base: &str, current: &str) -> Error {
    Error::Conflict(format!(
        "{name} changed since you read it (it is at revision {current}, you had {base}). Read it \
         again, merge your change into what is there, and write with base revision {current}."
    ))
}

/// Create or replace `name`. `base` is the revision the writer read; `None` means the file must
/// not exist yet. Anything else is a conflict and nothing is written.
pub fn write(
    root: &Path,
    project_id: &str,
    name: &str,
    text: &str,
    base: Option<&str>,
    author: &Author,
) -> Result<Entry, Error> {
    check_name(name)?;
    not_generated(project_id, name)?;
    let text = check_text(text)?;
    let _guard = lock();
    let found = pin(root, project_id, false)?;
    let current = match &found {
        Some(dir) => load(dir, name)?,
        None => None,
    };
    match (&current, base) {
        (None, None) => {
            if names(found.as_ref())?.len() >= MAX_FILES {
                return Err(Error::Invalid(format!(
                    "this Project's memory holds {MAX_FILES} files already; delete or merge one first"
                )));
            }
        }
        (None, Some(_)) => {
            return Err(Error::Conflict(format!(
                "{name} no longer exists. Write it without a base revision to create it again."
            )))
        }
        (Some(current), None) => {
            let revision = current.revision();
            return Err(Error::Conflict(format!(
                "{name} already exists (revision {revision}). Read it, merge your change into it, \
                 and write with base revision {revision}."
            )));
        }
        (Some(current), Some(base)) if current.revision() != base => {
            return Err(stale(name, base, &current.revision()));
        }
        _ => {}
    }
    let dir = match found {
        Some(dir) => dir,
        None => pin(root, project_id, true)?
            .ok_or_else(|| Error::Invalid("the folder was not made".into()))?,
    };
    atomic_write(&dir, name, text.as_bytes())?;
    let updated_at = now_millis();
    let revision = revision_of(text.as_bytes());
    let mut provenance = load_provenance(&dir);
    provenance.insert(
        name.into(),
        Recorded {
            author: author.clone(),
            updated_at,
            revision: revision.clone(),
        },
    );
    save_provenance(&dir, &provenance)?;
    Ok(Entry {
        name: name.into(),
        size: text.len() as u64,
        revision,
        author: author.clone(),
        updated_at,
        summary: summary_of(&text),
    })
}

/// The files Perch writes in a bot's home are Perch's (`bots::GENERATED`): only [`write_generated`] writes them.
fn not_generated(project_id: &str, name: &str) -> Result<(), Error> {
    if project_id.starts_with(BOT_PREFIX) && crate::bots::GENERATED.contains(&name) {
        return Err(Error::Invalid(format!(
            "Perch writes the bot's {name} itself; change the bot in its SOUL.md instead"
        )));
    }
    Ok(())
}

/// Write a file Perch makes itself (a bot's rules, `bots::GENERATED`) as `text`, replacing whatever is
/// there: no revision to name, since nobody else writes it. Its limit is [`GENERATED_MAX_BYTES`], sized
/// for the largest soul a bot's rules carry. `Ok(false)` when it already held exactly `text`.
pub fn write_generated(
    root: &Path,
    project_id: &str,
    name: &str,
    text: &str,
) -> Result<bool, Error> {
    check_name(name)?;
    if text.len() > GENERATED_MAX_BYTES || text.contains('\0') {
        return Err(Error::Invalid(format!(
            "{name} would be larger than Perch writes ({GENERATED_MAX_BYTES} bytes)"
        )));
    }
    let _guard = lock();
    let dir = pin(root, project_id, true)?
        .ok_or_else(|| Error::Invalid("the folder was not made".into()))?;
    if load(&dir, name)?.is_some_and(|loaded| loaded.bytes == text.as_bytes()) {
        return Ok(false);
    }
    atomic_write(&dir, name, text.as_bytes())?;
    let mut provenance = load_provenance(&dir);
    provenance.insert(
        name.into(),
        Recorded {
            author: Author::perch(),
            updated_at: now_millis(),
            revision: revision_of(text.as_bytes()),
        },
    );
    save_provenance(&dir, &provenance)?;
    Ok(true)
}

/// Remove `name`, only if it is still at revision `base`.
pub fn delete(root: &Path, project_id: &str, name: &str, base: &str) -> Result<(), Error> {
    check_name(name)?;
    not_generated(project_id, name)?;
    let _guard = lock();
    let missing = || Error::NotFound(format!("there is no memory file named {name}"));
    let dir = pin(root, project_id, false)?.ok_or_else(missing)?;
    let current = load(&dir, name)?.ok_or_else(missing)?;
    if current.revision() != base {
        return Err(stale(name, base, &current.revision()));
    }
    dir.unlink(name)?;
    let mut provenance = load_provenance(&dir);
    if provenance.remove(name).is_some() {
        save_provenance(&dir, &provenance)?;
    }
    Ok(())
}

/// Whether the Project's agents may use its memory. On unless the folder holds the off marker.
/// An unreadable folder counts as on: this only withholds, never destroys.
pub fn enabled(root: &Path, project_id: &str) -> Result<bool, Error> {
    match pin(root, project_id, false)? {
        Some(dir) => Ok(!dir.exists(OFF)?),
        None => Ok(true),
    }
}

/// Turn the Project's agents' use of memory on or off. The files stay as they are and people keep
/// reading and editing them.
pub fn set_enabled(root: &Path, project_id: &str, on: bool) -> Result<(), Error> {
    let _guard = lock();
    if on {
        let Some(dir) = pin(root, project_id, false)? else {
            return Ok(());
        };
        match dir.unlink(OFF) {
            Err(error) if error.kind() != std::io::ErrorKind::NotFound => return Err(error.into()),
            _ => {}
        }
    } else {
        let dir = pin(root, project_id, true)?
            .ok_or_else(|| Error::Invalid("the folder was not made".into()))?;
        if !dir.exists(OFF)? {
            atomic_write(&dir, OFF, b"")?;
        }
    }
    Ok(())
}

/// Remove a whole Project's memory folder (the Project was removed). Holds the same lock as every
/// write, removes only that one folder, and treats "no folder" as done. A symlink at the folder's
/// place is unlinked, never followed.
pub fn remove_project(root: &Path, project_id: &str) -> Result<(), Error> {
    let dir = folder(root, project_id)?;
    let _guard = lock();
    match std::fs::symlink_metadata(&dir) {
        Ok(meta) if meta.is_dir() => std::fs::remove_dir_all(&dir)?,
        Ok(_) => std::fs::remove_file(&dir)?,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
        Err(error) => return Err(error.into()),
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::os::unix::fs::PermissionsExt;

    /// A private root per test, removed afterwards.
    struct Root(PathBuf);

    impl Root {
        fn new() -> Self {
            Self(std::env::temp_dir().join(format!("perch-memory-{}", uuid::Uuid::new_v4())))
        }

        fn dir(&self) -> PathBuf {
            folder(&self.0, "proj-1").unwrap()
        }
    }

    impl Drop for Root {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    fn put(root: &Root, name: &str, text: &str, base: Option<&str>) -> Result<Entry, Error> {
        write(&root.0, "proj-1", name, text, base, &Author::person())
    }

    /// What a memory file keeps (old Mac line endings too, the largest multibyte text), and what any file found on
    /// disk becomes in a bot's first message, passes the preflight every Claude prompt goes through; a control
    /// character no prompt takes is refused when it is kept.
    /// A folder held open is the one written: replacing it by a link after it was opened sends nothing
    /// through the link, and a FIFO at a memory file's place is refused at once instead of waited on.
    #[test]
    fn memory_goes_only_to_the_folder_perch_opened_and_never_waits_on_a_leaf() {
        let root = Root::new();
        put(&root, "a.md", "one", None).unwrap();
        let pinned = pin(&root.0, "proj-1", false).unwrap().unwrap();
        let elsewhere = root.0.join("elsewhere");
        std::fs::create_dir(&elsewhere).unwrap();
        let moved = root.0.join("moved");
        std::fs::rename(root.dir(), &moved).unwrap();
        std::os::unix::fs::symlink(&elsewhere, root.dir()).unwrap();
        atomic_write(&pinned, "b.md", b"two").unwrap();
        assert_eq!(
            std::fs::read_dir(&elsewhere).unwrap().count(),
            0,
            "nothing went through the link"
        );
        assert_eq!(std::fs::read_to_string(moved.join("b.md")).unwrap(), "two");
        assert!(
            list(&root.0, "proj-1").is_err(),
            "a link at the folder's place is refused"
        );

        std::fs::remove_file(root.dir()).unwrap();
        std::fs::rename(&moved, root.dir()).unwrap();
        let fifo = std::ffi::CString::new(root.dir().join("c.md").to_str().unwrap()).unwrap();
        assert_eq!(unsafe { libc::mkfifo(fifo.as_ptr(), 0o600) }, 0);
        let (done, waited) = std::sync::mpsc::channel();
        let at = root.0.clone();
        std::thread::spawn(move || done.send(read(&at, "proj-1", "c.md").is_err()).unwrap());
        assert!(
            waited
                .recv_timeout(std::time::Duration::from_secs(5))
                .unwrap(),
            "a FIFO is refused, not read"
        );
    }

    #[test]
    fn every_kept_or_found_memory_goes_into_a_prompt() {
        use crate::native_ui::claude::check_prompt;
        let first_message =
            |_: &str, _: &str, memory: &str, _: bool| crate::bots::launch_text("Bot", "", memory);
        let kept = check_text("# Memory\r2026-11-26: an old Mac line\r\nnext").unwrap();
        assert_eq!(kept, "# Memory\n2026-11-26: an old Mac line\nnext");
        check_prompt(&first_message("Bot", "claude", &kept, false)).unwrap();
        assert!(check_text("red \u{1b}[31m").is_err());
        let most = "ü".repeat(MAX_CHARS);
        check_prompt(&first_message(
            "Bot",
            "claude",
            &check_text(&most).unwrap(),
            false,
        ))
        .unwrap();
        let found = "line\rnext\u{1b}[2J\u{7}\u{85}end";
        let given = first_message("Bot", "claude", found, true);
        check_prompt(&given).unwrap();
        assert!(
            given.contains("line\nnext") && given.contains("end"),
            "{given}"
        );
    }

    #[test]
    fn removing_a_project_removes_only_its_own_memory_and_a_missing_folder_is_fine() {
        let root = Root::new();
        put(&root, "a.md", "one", None).unwrap();
        write(&root.0, "proj-2", "b.md", "two", None, &Author::person()).unwrap();
        remove_project(&root.0, "proj-1").unwrap();
        assert!(!root.dir().exists());
        assert_eq!(list(&root.0, "proj-2").unwrap().len(), 1);
        remove_project(&root.0, "proj-1").unwrap();
        assert!(remove_project(&root.0, "../proj-2").is_err());
        assert_eq!(list(&root.0, "proj-2").unwrap().len(), 1);
    }

    #[test]
    fn turning_memory_off_keeps_the_files_and_stays_out_of_the_index() {
        let root = Root::new();
        assert!(enabled(&root.0, "proj-1").unwrap());
        put(&root, "a.md", "one", None).unwrap();
        set_enabled(&root.0, "proj-1", false).unwrap();
        assert!(!enabled(&root.0, "proj-1").unwrap());
        assert!(enabled(&root.0, "proj-2").unwrap());
        assert_eq!(list(&root.0, "proj-1").unwrap().len(), 1);
        set_enabled(&root.0, "proj-1", true).unwrap();
        set_enabled(&root.0, "proj-1", true).unwrap();
        assert!(enabled(&root.0, "proj-1").unwrap());
        // Off before any file exists makes the folder; removing the Project removes the switch.
        set_enabled(&root.0, "proj-2", false).unwrap();
        remove_project(&root.0, "proj-2").unwrap();
        assert!(enabled(&root.0, "proj-2").unwrap());
    }

    #[test]
    fn only_safe_markdown_names_and_plain_project_ids_are_accepted() {
        for good in ["a.md", "notes-1_b.md", "v1.2.md", "A.MD.md"] {
            assert!(check_name(good).is_ok(), "{good}");
        }
        let long = format!("{}.md", "a".repeat(MAX_NAME_BYTES));
        for bad in [
            "../x.md",
            "a/b.md",
            "a\\b.md",
            ".hidden.md",
            ".md",
            "notes",
            "notes.txt",
            "notes.md.bak",
            "a b.md",
            "é.md",
            ".provenance.json",
            "",
            long.as_str(),
        ] {
            assert!(check_name(bad).is_err(), "{bad:?}");
        }
        let root = Path::new("/r");
        assert_eq!(folder(root, "p-1_x").unwrap(), Path::new("/r/memory/p-1_x"));
        for bad in ["", "..", "a/b", "a.b", &"x".repeat(129)] {
            assert!(folder(root, bad).is_err(), "{bad:?}");
        }
    }

    #[test]
    fn a_write_with_no_base_creates_and_never_replaces() {
        let root = Root::new();
        let first = put(&root, "plan.md", "# Plan\nstep one\n", None).unwrap();
        assert_eq!(first.summary, "# Plan");
        assert_eq!(first.author, Author::person());
        let again = put(&root, "plan.md", "other", None).unwrap_err();
        assert!(
            matches!(&again, Error::Conflict(text) if text.contains(&first.revision)),
            "{again}"
        );
        assert_eq!(
            read(&root.0, "proj-1", "plan.md").unwrap().text,
            "# Plan\nstep one\n"
        );
        // A base for a file that is not there is a conflict too, not a create.
        assert!(matches!(
            put(&root, "gone.md", "x", Some("abc")),
            Err(Error::Conflict(_))
        ));
        assert!(!root.dir().join("gone.md").exists());
    }

    #[test]
    fn a_stale_revision_conflicts_and_the_current_one_replaces() {
        let root = Root::new();
        let v1 = put(&root, "a.md", "one", None).unwrap();
        let v2 = put(&root, "a.md", "two", Some(&v1.revision)).unwrap();
        assert_ne!(v1.revision, v2.revision);
        let stale = put(&root, "a.md", "three", Some(&v1.revision)).unwrap_err();
        assert!(
            matches!(&stale, Error::Conflict(text)
                if text.contains(&v2.revision) && text.contains("merge")),
            "{stale}"
        );
        assert_eq!(read(&root.0, "proj-1", "a.md").unwrap().text, "two");
        assert!(matches!(
            delete(&root.0, "proj-1", "a.md", &v1.revision),
            Err(Error::Conflict(_))
        ));
        delete(&root.0, "proj-1", "a.md", &v2.revision).unwrap();
        assert!(list(&root.0, "proj-1").unwrap().is_empty());
        assert!(matches!(
            delete(&root.0, "proj-1", "a.md", &v2.revision),
            Err(Error::NotFound(_))
        ));
        assert!(
            !load_provenance(&pin(&root.0, "proj-1", false).unwrap().unwrap()).contains_key("a.md"),
            "a deleted file keeps no record"
        );
    }

    #[test]
    fn size_and_count_are_capped() {
        let root = Root::new();
        let at_cap = "x".repeat(MAX_CHARS);
        assert!(put(&root, "big.md", &at_cap, None).is_ok());
        let over = "x".repeat(MAX_CHARS + 1);
        assert!(matches!(
            put(&root, "bigger.md", &over, None),
            Err(Error::Invalid(_))
        ));
        for refused in ["", "  \n", "a\0b"] {
            assert!(put(&root, "z.md", refused, None).is_err(), "{refused:?}");
        }
        for index in 1..MAX_FILES {
            put(&root, &format!("f{index}.md"), "x", None).unwrap();
        }
        assert_eq!(list(&root.0, "proj-1").unwrap().len(), MAX_FILES);
        let full = put(&root, "one-more.md", "x", None).unwrap_err();
        assert!(
            matches!(&full, Error::Invalid(text) if text.contains("64")),
            "{full}"
        );
        // Replacing a file in a full folder is still fine.
        let big = list(&root.0, "proj-1")
            .unwrap()
            .into_iter()
            .find(|entry| entry.name == "big.md")
            .unwrap();
        assert!(put(&root, "big.md", "small", Some(&big.revision)).is_ok());
    }

    #[test]
    fn a_file_edited_on_disk_is_reported_as_edited_outside_perch() {
        let root = Root::new();
        let written = put(&root, "a.md", "mine", None).unwrap();
        let agent = Author::agent("sess-1", "claude \"fix parser\"");
        let by_agent = write(&root.0, "proj-1", "b.md", "theirs", None, &agent).unwrap();
        let listed = list(&root.0, "proj-1").unwrap();
        assert_eq!(listed[0].author, Author::person());
        assert_eq!(listed[1].author, agent);
        assert_eq!(listed[1].revision, by_agent.revision);

        std::fs::write(root.dir().join("a.md"), "changed by hand").unwrap();
        let listed = list(&root.0, "proj-1").unwrap();
        assert_eq!(listed[0].author.kind, "outside");
        assert_eq!(listed[0].author.label, "edited outside Perch");
        assert_ne!(listed[0].revision, written.revision);
        assert_eq!(listed[1].author, agent, "other files keep theirs");
        // A file dropped in by hand has no record at all.
        std::fs::write(root.dir().join("c.md"), "dropped").unwrap();
        let listed = list(&root.0, "proj-1").unwrap();
        assert_eq!(listed[2].author.kind, "outside");
        assert_eq!(
            read(&root.0, "proj-1", "c.md").unwrap().entry.author.kind,
            "outside"
        );
        // The old revision no longer matches, so a writer that read before the edit conflicts.
        assert!(matches!(
            put(&root, "a.md", "x", Some(&written.revision)),
            Err(Error::Conflict(_))
        ));
    }

    #[test]
    fn the_folder_is_private_and_a_write_leaves_no_temp_file() {
        let root = Root::new();
        put(&root, "a.md", "one", None).unwrap();
        let first = put(&root, "a.md", "two", Some(&revision_of(b"one"))).unwrap();
        assert_eq!(first.size, 3);
        let mode = |path: &Path| std::fs::metadata(path).unwrap().permissions().mode() & 0o777;
        assert_eq!(mode(&root.dir()), 0o700);
        assert_eq!(mode(&root.dir().join("a.md")), 0o600);
        assert_eq!(mode(&root.dir().join(PROVENANCE)), 0o600);
        let mut left: Vec<String> = std::fs::read_dir(root.dir())
            .unwrap()
            .map(|item| item.unwrap().file_name().into_string().unwrap())
            .collect();
        left.sort();
        assert_eq!(left, [".provenance.json", "a.md"]);
        // A failed rename removes its temp file.
        std::fs::create_dir(root.dir().join("dir.md")).unwrap();
        let pinned = pin(&root.0, "proj-1", false).unwrap().unwrap();
        assert!(atomic_write(&pinned, "dir.md", b"x").is_err());
        assert!(!std::fs::read_dir(root.dir()).unwrap().any(|item| item
            .unwrap()
            .file_name()
            .to_string_lossy()
            .ends_with(".tmp")));
    }

    #[test]
    fn only_regular_files_are_memory_and_odd_ones_are_skipped() {
        let root = Root::new();
        put(&root, "a.md", "one", None).unwrap();
        let outside = root.0.join("secret.txt");
        std::fs::write(&outside, "secret").unwrap();
        std::os::unix::fs::symlink(&outside, root.dir().join("link.md")).unwrap();
        std::fs::create_dir(root.dir().join("dir.md")).unwrap();
        std::fs::write(root.dir().join("notes.txt"), "no").unwrap();
        let names: Vec<String> = list(&root.0, "proj-1")
            .unwrap()
            .into_iter()
            .map(|entry| entry.name)
            .collect();
        assert_eq!(names, ["a.md"]);
        assert!(matches!(
            read(&root.0, "proj-1", "link.md"),
            Err(Error::NotFound(_))
        ));
        // A file outside Perch's size is listed but not read.
        std::fs::write(
            root.dir().join("huge.md"),
            vec![b'x'; MAX_BYTES as usize + 10],
        )
        .unwrap();
        assert!(list(&root.0, "proj-1")
            .unwrap()
            .iter()
            .any(|entry| entry.name == "huge.md"));
        assert!(matches!(
            read(&root.0, "proj-1", "huge.md"),
            Err(Error::Invalid(_))
        ));
    }

    #[test]
    fn a_folder_or_temp_name_replaced_by_a_link_is_never_written_through() {
        let root = Root::new();
        let elsewhere = root.0.join("elsewhere");
        std::fs::create_dir_all(&elsewhere).unwrap();
        std::fs::write(elsewhere.join("SOUL.md"), "theirs").unwrap();
        // A bot's home that is a link to another folder.
        std::fs::create_dir_all(root.0.join("bots")).unwrap();
        std::os::unix::fs::symlink(&elsewhere, root.0.join("bots").join("linked")).unwrap();
        let key = bot_key("linked");
        assert!(matches!(list(&root.0, &key), Err(Error::Invalid(_))));
        assert!(matches!(
            read(&root.0, &key, "SOUL.md"),
            Err(Error::Invalid(_))
        ));
        assert!(matches!(
            write(
                &root.0,
                &key,
                "SOUL.md",
                "mine",
                Some(&revision_of(b"theirs")),
                &Author::person()
            ),
            Err(Error::Invalid(_))
        ));
        assert!(write_generated(&root.0, &key, "AGENTS.md", "rules").is_err());
        assert_eq!(
            std::fs::read_to_string(elsewhere.join("SOUL.md")).unwrap(),
            "theirs"
        );
        assert!(!elsewhere.join("AGENTS.md").exists());
        // A link at the old fixed temp name is left alone, and so is what it points at.
        put(&root, "a.md", "one", None).unwrap();
        let target = root.0.join("target.txt");
        std::fs::write(&target, "keep").unwrap();
        std::os::unix::fs::symlink(&target, root.dir().join(".a.md.tmp")).unwrap();
        put(&root, "a.md", "two", Some(&revision_of(b"one"))).unwrap();
        assert_eq!(std::fs::read_to_string(&target).unwrap(), "keep");
        assert_eq!(read(&root.0, "proj-1", "a.md").unwrap().text, "two");
    }

    #[test]
    fn a_bots_generated_files_are_written_only_by_perch_and_hold_the_largest_soul_and_memory() {
        let root = Root::new();
        let key = bot_key("b1");
        for name in crate::bots::GENERATED {
            assert!(matches!(
                write(&root.0, &key, name, "x", None, &Author::agent("s", "a")),
                Err(Error::Invalid(_))
            ));
        }
        // A Codex bot's launch text is the largest: its whole soul and its whole memory.
        let most = "é".repeat(MAX_CHARS);
        let rules =
            crate::bots::launch_text(&"n".repeat(crate::bots::MAX_NAME_CHARS), &most, &most);
        assert!(write_generated(&root.0, &key, "AGENTS.md", &rules).unwrap());
        assert!(
            !write_generated(&root.0, &key, "AGENTS.md", &rules).unwrap(),
            "unchanged"
        );
        assert!(matches!(
            delete(&root.0, &key, "AGENTS.md", &revision_of(rules.as_bytes())),
            Err(Error::Invalid(_))
        ));
        // A Project's memory has no generated files: AGENTS.md is an ordinary name there.
        assert!(put(&root, "AGENTS.md", "x", None).is_ok());
    }

    #[test]
    fn a_missing_or_unreadable_record_does_not_hide_files_and_projects_do_not_mix() {
        let root = Root::new();
        assert!(list(&root.0, "nothing-yet").unwrap().is_empty());
        put(&root, "a.md", "one", None).unwrap();
        std::fs::write(root.dir().join(PROVENANCE), "not json").unwrap();
        let listed = list(&root.0, "proj-1").unwrap();
        assert_eq!(listed.len(), 1);
        assert_eq!(listed[0].author.kind, "outside");
        assert!(list(&root.0, "proj-2").unwrap().is_empty());
        assert!(read(&root.0, "proj-2", "a.md").is_err());
    }
}
