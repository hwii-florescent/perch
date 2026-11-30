//! Per-session staging for composer attachments (files and photos).
//!
//! The web composer uploads a file to `POST {base}upload?sessionId=…&name=…`
//! (see `server.rs`'s `attachment_upload`); we write it under
//! `~/.perch/uploads/<sessionId>/` and hand back the absolute path. That path
//! is what the client puts in `chat.send`'s `attachments`, and what the
//! runners turn into either a `-i <path>` (codex, images) or a
//! `[Attached files: …]` note the CLI reads for itself.
//!
//! This mirrors `clipboard_image.rs`'s staging model — same `~/.perch` home
//! resolution, same `0700`/`0600` permissions, same 24h sweep — but keys by
//! session rather than by uuid so a session's attachments stay together and
//! are trivially inspectable.

use std::fs;
use std::io::{self, Read};
use std::path::{Path, PathBuf};
use std::time::Duration;
use tokio::io::{AsyncRead, AsyncReadExt, AsyncWriteExt};

pub const MAX_UPLOAD_BYTES: u64 = 1024 * 1024 * 1024;
const STAGED_UPLOAD_MAX_AGE: Duration = Duration::from_secs(24 * 60 * 60);

fn uploads_root() -> PathBuf {
    let home = std::env::var("HOME").unwrap_or_else(|_| ".".to_string());
    Path::new(&home).join(".perch").join("uploads")
}

const PICTURE_TYPES: &[(&str, &str)] = &[
    ("png", "image/png"),
    ("jpg", "image/jpeg"),
    ("jpeg", "image/jpeg"),
    ("gif", "image/gif"),
    ("webp", "image/webp"),
    ("bmp", "image/bmp"),
];
/// The largest picture staged, served and drawn: the clipboard route accepts it, the upload route serves it, the
/// native window fetches it (`chat_files.rs`) and its image engine reads it (`gpui_shell::MAX_PICTURE_BYTES`).
pub const MAX_PICTURE_BYTES: u64 = 10 * 1024 * 1024;

/// A staged picture, opened once: the checks were made on this handle, so a file replaced or grown afterwards is
/// not what [`StagedPicture::read`] returns.
#[derive(Debug)]
pub struct StagedPicture {
    file: fs::File,
    /// Where it was opened, with every link resolved.
    pub path: PathBuf,
    pub kind: &'static str,
}

impl StagedPicture {
    /// Its bytes: at most [`MAX_PICTURE_BYTES`], an error for one more (it grew after the check).
    pub fn read(self) -> io::Result<Vec<u8>> {
        let mut bytes = Vec::new();
        self.file
            .take(MAX_PICTURE_BYTES + 1)
            .read_to_end(&mut bytes)?;
        if bytes.len() as u64 > MAX_PICTURE_BYTES {
            return Err(io::Error::new(
                io::ErrorKind::FileTooLarge,
                "picture grew past its cap",
            ));
        }
        Ok(bytes)
    }
}

#[cfg(unix)]
fn no_follow(options: &mut fs::OpenOptions) {
    use std::os::unix::fs::OpenOptionsExt;
    options.custom_flags(libc::O_NOFOLLOW);
}

#[cfg(not(unix))]
fn no_follow(_options: &mut fs::OpenOptions) {}

/// The picture at `path` if it is a file this core staged for an attachment: under `<home>/.perch/uploads` or
/// `<home>/.perch/clipboard-images` once symlinks and `..` are resolved, with a picture extension (never SVG)
/// and within [`MAX_PICTURE_BYTES`]. The two folders are not themselves resolved, so one that is a link (its whole
/// target would otherwise be "staged") matches nothing. The file is opened once, without following a link at its
/// end, and its type and size are checked on that handle. None for anything else, so a path outside those folders
/// is never read.
// ponytail: a folder on the way swapped for a link between the resolve and the open is not caught (that takes
// write access to the owner's 0700 staging folders); an `openat` walk from the folder handle would close it.
pub fn staged_picture(home: &Path, path: &str) -> Option<StagedPicture> {
    let path = Path::new(path);
    if !path.is_absolute() {
        return None;
    }
    let file = fs::canonicalize(path).ok()?;
    let kind = file
        .extension()
        .and_then(|ext| ext.to_str())
        .and_then(|ext| {
            PICTURE_TYPES
                .iter()
                .find(|(name, _)| ext.eq_ignore_ascii_case(name))
        })?
        .1;
    let home = fs::canonicalize(home).ok()?;
    if !["uploads", "clipboard-images"]
        .iter()
        .any(|folder| file.starts_with(home.join(".perch").join(folder)))
    {
        return None;
    }
    let mut options = fs::OpenOptions::new();
    options.read(true);
    no_follow(&mut options);
    let handle = options.open(&file).ok()?;
    let metadata = handle.metadata().ok()?;
    (metadata.is_file() && metadata.len() <= MAX_PICTURE_BYTES).then_some(StagedPicture {
        file: handle,
        path: file,
        kind,
    })
}

/// Reduce a client-supplied filename to something safe to join onto a
/// directory: basename only, `[A-Za-z0-9._-]` kept, everything else folded to
/// `_`. That removes `/` and neutralizes `..`, so the result can never escape
/// the session directory.
pub fn sanitize_filename(name: &str) -> String {
    let base = name.rsplit(['/', '\\']).next().unwrap_or(name);
    let cleaned: String = base
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '.' || c == '_' || c == '-' {
                c
            } else {
                '_'
            }
        })
        .collect();
    let cleaned = cleaned.trim_matches('.').to_string();
    if cleaned.is_empty() {
        "attachment".to_string()
    } else {
        // Long names are a filesystem hazard, not a security one; cap them.
        cleaned.chars().take(120).collect()
    }
}

/// Session ids are server-minted uuids, but this endpoint takes one from the
/// client, so it gets the same treatment as the filename.
fn sanitize_session_id(session_id: &str) -> String {
    let cleaned: String = session_id
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .collect();
    if cleaned.is_empty() {
        "unknown".to_string()
    } else {
        cleaned.chars().take(64).collect()
    }
}

#[cfg(unix)]
fn restrict_dir_permissions(dir: &Path) -> io::Result<()> {
    use std::os::unix::fs::PermissionsExt;
    fs::set_permissions(dir, fs::Permissions::from_mode(0o700))
}

#[cfg(not(unix))]
fn restrict_dir_permissions(_dir: &Path) -> io::Result<()> {
    Ok(())
}

#[cfg(unix)]
fn restrict_file_options(options: &mut fs::OpenOptions) {
    use std::os::unix::fs::OpenOptionsExt;
    options.mode(0o600);
}

#[cfg(not(unix))]
fn restrict_file_options(_options: &mut fs::OpenOptions) {}

/// Delete session upload directories nobody has touched in 24h.
fn cleanup_stale(root: &Path) {
    let Ok(entries) = fs::read_dir(root) else {
        return;
    };
    for entry in entries.flatten() {
        let Ok(metadata) = entry.metadata() else {
            continue;
        };
        let Ok(modified) = metadata.modified() else {
            continue;
        };
        if modified.elapsed().unwrap_or_default() > STAGED_UPLOAD_MAX_AGE {
            let path = entry.path();
            if metadata.is_dir() {
                let _ = fs::remove_dir_all(path);
            } else {
                let _ = fs::remove_file(path);
            }
        }
    }
}

/// An upload stays private until completed. Dropping it on error, cancellation,
/// or after an SCP transfer removes the local copy, including partial bytes.
#[derive(Debug)]
pub struct StagedUpload {
    path: Option<PathBuf>,
}

impl StagedUpload {
    pub fn path(&self) -> &Path {
        self.path.as_deref().expect("uncommitted upload")
    }

    pub fn persist(mut self) -> PathBuf {
        self.path.take().expect("uncommitted upload")
    }
}

impl Drop for StagedUpload {
    fn drop(&mut self) {
        if let Some(path) = &self.path {
            let _ = fs::remove_file(path);
            if let Some(dir) = path.parent() {
                let _ = fs::remove_dir(dir);
            }
        }
    }
}

/// Reserve a path no earlier upload has had: each lives in a folder of its own (a fresh uuid) under the session's,
/// so a name used again, even after the old copy was swept away, is never the same path, and a message that
/// recorded the old path cannot come to show the new file. The name is kept as the file's basename.
fn reserve(root: &Path, session_id: &str, name: &str) -> io::Result<(StagedUpload, fs::File)> {
    fs::create_dir_all(root)?;
    restrict_dir_permissions(root)?;
    cleanup_stale(root);
    reserve_kept(root, session_id, name)
}

/// `reserve` under a root that is never swept.
fn reserve_kept(root: &Path, session_id: &str, name: &str) -> io::Result<(StagedUpload, fs::File)> {
    fs::create_dir_all(root)?;
    restrict_dir_permissions(root)?;
    let session = root.join(sanitize_session_id(session_id));
    fs::create_dir_all(&session)?;
    restrict_dir_permissions(&session)?;
    let dir = session.join(uuid::Uuid::new_v4().to_string());
    fs::create_dir(&dir)?;
    restrict_dir_permissions(&dir)?;

    let path = dir.join(sanitize_filename(name));
    let mut options = fs::OpenOptions::new();
    options.write(true).create_new(true);
    restrict_file_options(&mut options);
    match options.open(&path) {
        Ok(file) => Ok((StagedUpload { path: Some(path) }, file)),
        Err(error) => {
            let _ = fs::remove_dir(&dir);
            Err(error)
        }
    }
}

/// Copy the file at `source` into a private folder of its own under `root/<owner>`, never swept, at
/// most `limit` bytes (`FileTooLarge` past it, leaving nothing behind): what is sent later is these
/// bytes, whatever becomes of the original. Returns the copy's path.
pub fn stage_copy(root: &Path, owner: &str, source: &Path, limit: u64) -> io::Result<PathBuf> {
    use std::io::Read;
    let mut from = fs::File::open(source)?;
    if !from.metadata()?.is_file() {
        return Err(io::Error::new(io::ErrorKind::InvalidInput, "not a file"));
    }
    let name = source
        .file_name()
        .and_then(|name| name.to_str())
        .unwrap_or("attachment");
    let (staged, mut file) = reserve_kept(root, owner, name)?;
    let copied = io::copy(&mut (&mut from).take(limit + 1), &mut file)?;
    if copied > limit {
        return Err(io::Error::new(
            io::ErrorKind::FileTooLarge,
            "file too large",
        ));
    }
    file.sync_all()?;
    drop(file);
    Ok(staged.persist())
}

/// Receive with constant memory, a 1 GiB bound and a 60-second idle timeout.
pub async fn receive<R: AsyncRead + Unpin>(
    session_id: &str,
    name: &str,
    reader: R,
) -> io::Result<StagedUpload> {
    receive_at(&uploads_root(), session_id, name, reader, MAX_UPLOAD_BYTES).await
}

async fn receive_at<R: AsyncRead + Unpin>(
    root: &Path,
    session_id: &str,
    name: &str,
    mut reader: R,
    limit: u64,
) -> io::Result<StagedUpload> {
    let (upload, file) = reserve(root, session_id, name)?;
    let mut file = tokio::fs::File::from_std(file);
    let mut buffer = [0u8; 64 * 1024];
    let mut total = 0u64;
    loop {
        let count = tokio::time::timeout(Duration::from_secs(60), reader.read(&mut buffer))
            .await
            .map_err(|_| {
                io::Error::new(io::ErrorKind::TimedOut, "upload stalled for 60 seconds")
            })??;
        if count == 0 {
            break;
        }
        total += count as u64;
        if total > limit {
            return Err(io::Error::new(
                io::ErrorKind::FileTooLarge,
                "file too large (max 1 GiB)",
            ));
        }
        file.write_all(&buffer[..count]).await?;
    }
    if total == 0 {
        return Err(io::Error::new(io::ErrorKind::InvalidInput, "empty upload"));
    }
    file.flush().await?;
    drop(file);
    Ok(upload)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sanitize_filename_strips_paths_and_hostile_characters() {
        assert_eq!(sanitize_filename("../../etc/passwd"), "passwd");
        assert_eq!(sanitize_filename("my photo (1).png"), "my_photo__1_.png");
        assert_eq!(sanitize_filename("..."), "attachment");
        // Only the basename survives, so shell metacharacters in a directory
        // component are gone before sanitisation even runs.
        assert_eq!(sanitize_filename("a;rm -rf /shot.png"), "shot.png");
        assert_eq!(sanitize_filename("a;rm$(x).png"), "a_rm__x_.png");
    }

    #[test]
    fn only_a_picture_in_the_two_staging_folders_is_a_staged_picture() {
        let home =
            std::env::temp_dir().join(format!("perch-staged-picture-{}", uuid::Uuid::new_v4()));
        let (uploads, clips) = (
            home.join(".perch/uploads/s1"),
            home.join(".perch/clipboard-images"),
        );
        for dir in [&uploads, &clips, &home.join("elsewhere")] {
            fs::create_dir_all(dir).unwrap();
        }
        let put = |path: PathBuf, bytes: &[u8]| {
            fs::write(&path, bytes).unwrap();
            path.to_string_lossy().into_owned()
        };
        let upload = put(uploads.join("shot.PNG"), b"png");
        let clip = put(clips.join("a.jpg"), b"jpg");
        let canonical = |path: &str| fs::canonicalize(path).unwrap();
        let seen = |path: &str| staged_picture(&home, path).map(|p| (p.path, p.kind));
        assert_eq!(seen(&upload), Some((canonical(&upload), "image/png")));
        assert_eq!(seen(&clip), Some((canonical(&clip), "image/jpeg")));
        // Not a picture, not in the folders, not absolute, not there, or out of them by `..` or a link.
        assert_eq!(seen(&put(uploads.join("notes.txt"), b"x")), None);
        assert_eq!(seen(&put(uploads.join("logo.svg"), b"<svg/>")), None);
        let outside = put(home.join("elsewhere/shot.png"), b"png");
        assert_eq!(seen(&outside), None);
        assert_eq!(seen("s1/shot.PNG"), None);
        assert_eq!(seen(&uploads.join("gone.png").to_string_lossy()), None);
        let dotted = format!("{}/../../elsewhere/shot.png", uploads.display());
        assert_eq!(seen(&dotted), None);
        #[cfg(unix)]
        {
            std::os::unix::fs::symlink(&outside, clips.join("link.png")).unwrap();
            assert_eq!(seen(&clips.join("link.png").to_string_lossy()), None);
        }
        // The cap is inclusive: a picture of exactly that size is served, one byte more is not.
        let big = uploads.join("big.png");
        let file = fs::File::create(&big).unwrap();
        file.set_len(MAX_PICTURE_BYTES).unwrap();
        assert_eq!(
            staged_picture(&home, &big.to_string_lossy())
                .unwrap()
                .read()
                .unwrap()
                .len() as u64,
            MAX_PICTURE_BYTES
        );
        file.set_len(MAX_PICTURE_BYTES + 1).unwrap();
        assert_eq!(seen(&big.to_string_lossy()), None);
        let _ = fs::remove_dir_all(&home);
    }

    /// A staging folder that is a link must not make its whole target "staged".
    #[cfg(unix)]
    #[test]
    fn a_staging_folder_that_is_a_link_stages_nothing() {
        let home = std::env::temp_dir().join(format!("perch-linked-root-{}", uuid::Uuid::new_v4()));
        let target = home.join("elsewhere");
        fs::create_dir_all(&target).unwrap();
        fs::create_dir_all(home.join(".perch")).unwrap();
        fs::write(target.join("secret.png"), b"png").unwrap();
        for folder in ["uploads", "clipboard-images"] {
            std::os::unix::fs::symlink(&target, home.join(".perch").join(folder)).unwrap();
            let through = home.join(".perch").join(folder).join("secret.png");
            assert!(
                staged_picture(&home, &through.to_string_lossy()).is_none(),
                "{folder}"
            );
            assert!(staged_picture(&home, &target.join("secret.png").to_string_lossy()).is_none());
        }
        let _ = fs::remove_dir_all(&home);
    }

    /// The checks were made on the handle: a file replaced afterwards is not read, and one grown past the cap is refused.
    #[test]
    fn a_picture_replaced_or_grown_after_the_check_is_not_what_is_read() {
        let home = std::env::temp_dir().join(format!("perch-grown-{}", uuid::Uuid::new_v4()));
        let dir = home.join(".perch/uploads/s1");
        fs::create_dir_all(&dir).unwrap();
        let (shot, other) = (dir.join("shot.png"), dir.join("other.png"));
        fs::write(&shot, b"checked").unwrap();
        let opened = staged_picture(&home, &shot.to_string_lossy()).unwrap();
        fs::write(&other, b"replacement").unwrap();
        fs::rename(&other, &shot).unwrap();
        assert_eq!(opened.read().unwrap(), b"checked");
        let grown = dir.join("grown.png");
        fs::write(&grown, b"small").unwrap();
        let opened = staged_picture(&home, &grown.to_string_lossy()).unwrap();
        fs::OpenOptions::new()
            .write(true)
            .open(&grown)
            .unwrap()
            .set_len(MAX_PICTURE_BYTES + 1)
            .unwrap();
        assert_eq!(
            opened.read().unwrap_err().kind(),
            io::ErrorKind::FileTooLarge
        );
        let _ = fs::remove_dir_all(&home);
    }

    /// A name used again after its old copy was swept is a new path, so a message that recorded the old one
    /// cannot come to show the new picture.
    #[tokio::test]
    async fn a_name_used_again_after_expiry_is_never_the_same_path() {
        let home = std::env::temp_dir().join(format!("perch-reuse-{}", uuid::Uuid::new_v4()));
        let root = home.join(".perch/uploads");
        let first = receive_at(&root, "sess", "shot.png", &b"one"[..], 100)
            .await
            .unwrap()
            .persist();
        let twin = receive_at(&root, "sess", "shot.png", &b"two"[..], 100)
            .await
            .unwrap()
            .persist();
        assert_ne!(first, twin);
        fs::remove_dir_all(root.join("sess")).unwrap();
        let later = receive_at(&root, "sess", "shot.png", &b"three"[..], 100)
            .await
            .unwrap()
            .persist();
        for path in [&first, &twin] {
            assert_ne!(path, &later);
            assert!(staged_picture(&home, &path.to_string_lossy()).is_none());
        }
        assert_eq!(later.file_name().unwrap(), "shot.png");
        assert_eq!(
            staged_picture(&home, &later.to_string_lossy())
                .unwrap()
                .read()
                .unwrap(),
            b"three"
        );
        let _ = fs::remove_dir_all(&home);
    }

    #[tokio::test]
    async fn streamed_uploads_are_bounded_private_and_never_clobber() {
        let root = std::env::temp_dir().join(format!("perch-upload-test-{}", uuid::Uuid::new_v4()));
        let first = receive_at(&root, "sess-1", "shot.png", &b"one"[..], 3)
            .await
            .unwrap()
            .persist();
        let second = receive_at(&root, "sess-1", "shot.png", &b"two"[..], 3)
            .await
            .unwrap();
        assert_eq!(fs::read(&first).unwrap(), b"one");
        assert_eq!(fs::read(second.path()).unwrap(), b"two");
        assert_eq!(second.path().file_name().unwrap(), "shot.png");
        assert_ne!(second.path(), first);
        let temporary = second.path().to_path_buf();
        drop(second);
        assert!(!temporary.exists());
        for (bytes, kind) in [
            (&b"four"[..], io::ErrorKind::FileTooLarge),
            (&b""[..], io::ErrorKind::InvalidInput),
        ] {
            assert_eq!(
                receive_at(&root, "sess-1", "bad.bin", bytes, 3)
                    .await
                    .unwrap_err()
                    .kind(),
                kind
            );
            assert_eq!(
                fs::read_dir(root.join("sess-1")).unwrap().count(),
                1,
                "only the first upload's folder"
            );
        }
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            assert_eq!(
                fs::metadata(&first).unwrap().permissions().mode() & 0o777,
                0o600
            );
        }
        fs::remove_dir_all(root).unwrap();
    }

    #[tokio::test]
    async fn failed_and_cancelled_readers_remove_partial_uploads() {
        let root = std::env::temp_dir().join(format!("perch-upload-test-{}", uuid::Uuid::new_v4()));
        let (mut writer, reader) = tokio::io::duplex(16);
        writer.write_all(b"partial").await.unwrap();
        assert!(tokio::time::timeout(
            Duration::from_millis(20),
            receive_at(&root, "sess", "partial.bin", reader, 100)
        )
        .await
        .is_err());
        assert_eq!(fs::read_dir(root.join("sess")).unwrap().count(), 0);
        fs::remove_dir_all(root).unwrap();
    }
}
