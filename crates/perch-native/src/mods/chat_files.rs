//! The files the chat screen attaches, as the web's `File`s: what a paste (`chatClipboard`) or a drop (`chatFiles`)
//! holds, each `{ name, type, size, path, preview }`. `path` is the file the window uploads to the core
//! (`chatUpload`, the web's `POST upload`), which the screen never sees: `perch.rs` swaps it for a handle bound to
//! that screen and gesture (`ChatGrants`); `preview` is a copy of a picture under the chat's own data folder, the
//! only place outside its folder a screen's `<img>` may read (`ModHost::policy_for`). A clipboard picture has no file
//! of its own, so it is written there first, as PNG when the system gave TIFF or BMP
//! (`terminal::clipboard::staged_image`), named `image.<ext>` as a browser names a pasted one.

use gpui::{App, ClipboardEntry};
use serde_json::{json, Value};
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

/// The largest picture copied for a preview: what the core serves and the engine draws from a file, one cap.
use perch_core::uploads::MAX_PICTURE_BYTES as MAX_PREVIEW;
/// Copies older than this go the next time one is made.
const KEEP: Duration = Duration::from_secs(24 * 60 * 60);

/// The web's `File.type` for a name, as a browser infers it from the extension; "" when it does not know.
fn media_type(path: &Path) -> &'static str {
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    match ext.as_str() {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "heic" => "image/heic",
        "heif" => "image/heif",
        "bmp" => "image/bmp",
        "tif" | "tiff" => "image/tiff",
        "svg" => "image/svg+xml",
        "pdf" => "application/pdf",
        "txt" | "log" => "text/plain",
        "md" => "text/markdown",
        "json" => "application/json",
        _ => "",
    }
}

/// Lets go of the copies under `previews` older than [`KEEP`].
fn sweep(previews: &Path) {
    if let Ok(entries) = std::fs::read_dir(previews) {
        let now = SystemTime::now();
        for entry in entries.flatten() {
            let old = entry
                .metadata()
                .and_then(|m| m.modified())
                .is_ok_and(|at| now.duration_since(at).unwrap_or_default() > KEEP);
            if old {
                let _ = std::fs::remove_dir_all(entry.path());
            }
        }
    }
}

/// The copy under `previews` of the picture the core staged at `path` (a sent message's attachment), for its
/// thumbnail: the same file every time for a path, so a chat opened again, or drawn again, does not fetch it twice.
/// `fetch(max)` reads it from the core when there is no copy yet. Errors when the core has no such picture.
pub fn saved_picture(
    previews: &Path,
    path: &str,
    fetch: impl FnOnce(u64) -> anyhow::Result<Vec<u8>>,
) -> anyhow::Result<PathBuf> {
    // FNV-1a: a name for the path that is the same in every run.
    let key = path.bytes().fold(0xcbf2_9ce4_8422_2325u64, |hash, byte| {
        (hash ^ u64::from(byte)).wrapping_mul(0x100_0000_01b3)
    });
    let name = Path::new(path)
        .file_name()
        .map_or_else(|| "picture".into(), |n| n.to_string_lossy().into_owned());
    let folder = previews.join(format!("staged-{key:016x}"));
    let copy = folder.join(name);
    if copy.is_file() {
        return Ok(copy);
    }
    sweep(previews);
    let bytes = fetch(MAX_PREVIEW)?;
    std::fs::create_dir_all(&folder)?;
    let part = folder.join(".part");
    std::fs::write(&part, bytes)?;
    std::fs::rename(&part, &copy)?;
    Ok(copy)
}

/// A new folder of its own under `previews`, after letting go of the copies older than [`KEEP`].
fn fresh_folder(previews: &Path) -> Option<PathBuf> {
    sweep(previews);
    let stamp = SystemTime::now()
        .duration_since(SystemTime::UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos();
    let folder = previews.join(stamp.to_string());
    std::fs::create_dir_all(&folder).ok()?;
    Some(folder)
}

/// `path` as the screen's `File`; a picture small enough also gets its preview copy under `previews`.
pub fn described(path: &Path, previews: Option<&Path>) -> Value {
    let name = path
        .file_name()
        .map_or_else(String::new, |n| n.to_string_lossy().into_owned());
    let kind = media_type(path);
    let size = std::fs::metadata(path).map_or(0, |m| m.len());
    let preview =
        (kind.starts_with("image/") && kind != "image/svg+xml" && size > 0 && size <= MAX_PREVIEW)
            .then_some(previews)
            .flatten()
            .and_then(|previews| {
                let copy = fresh_folder(previews)?.join(&name);
                std::fs::copy(path, &copy).ok()?;
                Some(copy.to_string_lossy().into_owned())
            });
    json!({ "name": name, "type": kind, "size": size, "path": path.to_string_lossy(), "preview": preview })
}

/// What the clipboard holds for a paste: `{ text, files }`. Files copied in Finder are the files; a picture is
/// written under `previews` (it is its own preview). Null text when it has none.
pub fn clipboard(cx: &App, previews: &Path) -> Value {
    let Some(item) = cx.read_from_clipboard() else {
        return json!({ "text": null, "files": [] });
    };
    let text = item.text();
    let mut files = vec![];
    for entry in item.into_entries() {
        match entry {
            ClipboardEntry::ExternalPaths(paths) => {
                files.extend(paths.paths().iter().map(|p| described(p, Some(previews))));
            }
            ClipboardEntry::Image(image) if files.is_empty() => {
                let Some(staged) =
                    crate::terminal::clipboard::staged_image(image.format, image.bytes)
                else {
                    continue;
                };
                let Some(folder) = fresh_folder(previews) else {
                    continue;
                };
                let file = folder.join(format!("image.{}", staged.extension));
                if std::fs::write(&file, &staged.bytes).is_ok() {
                    let mut out = described(&file, None);
                    out["preview"] = json!(file.to_string_lossy());
                    files.push(out);
                }
            }
            _ => {}
        }
    }
    json!({ "text": text, "files": files })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_staged_picture_is_fetched_once_and_kept_under_a_name_that_is_the_same_each_time() {
        let previews =
            std::env::temp_dir().join(format!("perch-chat-picture-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&previews);
        let mut asked = 0;
        let mut fetch = |bytes: &'static [u8]| {
            asked += 1;
            move |max: u64| {
                assert_eq!(max, MAX_PREVIEW);
                Ok(bytes.to_vec())
            }
        };
        let path = "/home/me/.perch/uploads/s1/shot.png";
        let first = saved_picture(&previews, path, fetch(b"one")).unwrap();
        assert!(first.starts_with(&previews) && first.ends_with("shot.png"));
        assert_eq!(std::fs::read(&first).unwrap(), b"one");
        // Again (the chat drawn again, or opened after a restart): the copy, with no new fetch.
        let again = saved_picture(&previews, path, |_| panic!("fetched twice")).unwrap();
        assert_eq!(again, first);
        // Another path (same file name) is another copy; a picture the core does not have leaves nothing behind.
        let other = saved_picture(
            &previews,
            "/home/me/.perch/uploads/s2/shot.png",
            fetch(b"two"),
        )
        .unwrap();
        assert_ne!(other, first);
        let gone = saved_picture(&previews, "/home/me/.perch/uploads/s3/gone.png", |_| {
            anyhow::bail!("no such staged picture")
        });
        assert!(gone.is_err());
        assert_eq!(std::fs::read_dir(&previews).unwrap().count(), 2);
        let _ = std::fs::remove_dir_all(&previews);
        assert_eq!(asked, 2);
    }

    /// One cap for the core's route, this fetch and the engine's file reader: a picture of exactly that size is
    /// previewed, one byte more is not, and the engine reads what the core serves.
    #[test]
    fn the_preview_cap_is_the_cores_and_the_engines() {
        assert_eq!(
            gpui_shell::MAX_PICTURE_BYTES,
            perch_core::uploads::MAX_PICTURE_BYTES
        );
        let dir = std::env::temp_dir().join(format!("perch-chat-cap-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let previews = dir.join("previews");
        let picture = dir.join("big.png");
        let file = std::fs::File::create(&picture).unwrap();
        file.set_len(MAX_PREVIEW).unwrap();
        assert!(described(&picture, Some(&previews))["preview"].is_string());
        file.set_len(MAX_PREVIEW + 1).unwrap();
        assert!(described(&picture, Some(&previews))["preview"].is_null());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_picture_gets_its_type_and_a_preview_copy_and_other_files_neither() {
        let dir = std::env::temp_dir().join(format!("perch-chat-files-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let (picture, notes) = (dir.join("Shot.PNG"), dir.join("notes.txt"));
        std::fs::write(&picture, b"png").unwrap();
        std::fs::write(&notes, b"hello").unwrap();
        let previews = dir.join("previews");
        let shot = described(&picture, Some(&previews));
        assert_eq!(
            (
                shot["name"].as_str(),
                shot["type"].as_str(),
                shot["size"].as_u64()
            ),
            (Some("Shot.PNG"), Some("image/png"), Some(3))
        );
        let copy = PathBuf::from(shot["preview"].as_str().unwrap());
        assert!(copy.starts_with(&previews) && std::fs::read(&copy).unwrap() == b"png");
        let text = described(&notes, Some(&previews));
        assert_eq!(
            (text["type"].as_str(), text["preview"].is_null()),
            (Some("text/plain"), true)
        );
        let _ = std::fs::remove_dir_all(&dir);
    }
}
