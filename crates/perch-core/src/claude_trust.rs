//! Claude Code's folder-trust question, answered for folders Perch itself made (a bot's home, a checkout made
//! for a sub-session or a bot's job), so an agent Perch starts there is not stopped by it. Never for a folder
//! a person chose. As Orca does (`claude-folder-trust-file.ts`): the Claude config's
//! `projects[<folder>].hasTrustDialogAccepted`, keyed by the folder and its real path, written under the lock
//! Claude itself takes (`<config>.lock`, a directory) and published by a rename that keeps the file's mode and
//! any link to it. Best effort: a config that is missing, unreadable or locked is left alone, and the agent asks.

use std::path::{Path, PathBuf};
use std::sync::Mutex;

#[derive(Debug, PartialEq, Eq)]
pub enum Outcome {
    Granted,
    Unchanged,
    MissingConfig,
    Locked,
    Unreadable,
}

/// In unit tests, the Claude config for folders under each root (`(root, config)`); none for any other folder.
#[cfg(test)]
pub(crate) static TEST_CONFIGS: Mutex<Vec<(PathBuf, PathBuf)>> = Mutex::new(Vec::new());

/// Perch's own writers of the config, one at a time (Claude's lock keeps out everyone else).
static WRITERS: Mutex<()> = Mutex::new(());

/// The config file Claude reads: a legacy `.config.json` in its config dir if there is one, else
/// `.claude.json` (`-custom-oauth` with a custom OAuth URL) in `CLAUDE_CONFIG_DIR` or the home folder.
pub fn config_file() -> Option<PathBuf> {
    let dir = std::env::var_os("CLAUDE_CONFIG_DIR").map(PathBuf::from);
    let home = std::env::var_os("HOME").map(PathBuf::from);
    let legacy = dir
        .clone()
        .or_else(|| home.as_ref().map(|home| home.join(".claude")))?;
    let legacy = legacy.join(".config.json");
    if legacy.exists() {
        return Some(legacy);
    }
    let suffix = if std::env::var_os("CLAUDE_CODE_CUSTOM_OAUTH_URL").is_some() {
        "-custom-oauth"
    } else {
        ""
    };
    Some(dir.or(home)?.join(format!(".claude{suffix}.json")))
}

/// Trust `folder`, which Perch made, in the Claude config this process's agents read. Logs what it could not do.
pub fn grant_made_folder(folder: &Path) -> Outcome {
    // Unit tests never touch the person's own Claude config: only the one a test names for its folders.
    #[cfg(test)]
    let config = TEST_CONFIGS
        .lock()
        .unwrap()
        .iter()
        .find(|(root, _)| {
            let real =
                |path: &Path| std::fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());
            real(folder).starts_with(real(root))
        })
        .map(|(_, config)| config.clone());
    #[cfg(not(test))]
    let config = config_file();
    let Some(config) = config else {
        return Outcome::MissingConfig;
    };
    let outcome = grant_in(&config, folder);
    if !matches!(outcome, Outcome::Granted | Outcome::Unchanged) {
        tracing::info!(?outcome, folder = %folder.display(), "Claude may ask whether to trust a folder Perch made");
    }
    outcome
}

/// Trust `folder` in the Claude config at `config`.
/// ponytail: the config is rewritten through `serde_json::Value`, so its keys come back sorted (Claude reads
/// them in any order); splice the text instead if a person ever minds the order.
pub fn grant_in(config: &Path, folder: &Path) -> Outcome {
    let _one = WRITERS
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    let mut keys = vec![folder.to_string_lossy().into_owned()];
    if let Ok(real) = std::fs::canonicalize(folder) {
        let real = real.to_string_lossy().into_owned();
        if real != keys[0] {
            keys.push(real);
        }
    }
    let target = match std::fs::symlink_metadata(config) {
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            return Outcome::MissingConfig
        }
        Err(_) => return Outcome::Unreadable,
        // Replace what a link points at, so the link stays.
        Ok(meta) if meta.file_type().is_symlink() => match std::fs::canonicalize(config) {
            Ok(target) => target,
            Err(_) => return Outcome::Unreadable,
        },
        Ok(_) => config.to_path_buf(),
    };
    let Some(lock) = Lock::take(config) else {
        return Outcome::Locked;
    };
    let outcome = rewrite(&target, &keys);
    drop(lock);
    outcome
}

fn rewrite(target: &Path, keys: &[String]) -> Outcome {
    use std::os::unix::fs::PermissionsExt;
    let Ok(meta) = std::fs::metadata(target).map_err(drop).and_then(|meta| {
        if meta.is_file() {
            Ok(meta)
        } else {
            Err(())
        }
    }) else {
        return Outcome::Unreadable;
    };
    let Some(mut config) = std::fs::read(target)
        .ok()
        .and_then(|bytes| serde_json::from_slice::<serde_json::Value>(&bytes).ok())
        .filter(serde_json::Value::is_object)
    else {
        return Outcome::Unreadable;
    };
    let projects = config
        .as_object_mut()
        .unwrap()
        .entry("projects")
        .or_insert_with(|| serde_json::json!({}));
    let Some(projects) = projects.as_object_mut() else {
        return Outcome::Unreadable;
    };
    if keys.iter().any(|key| {
        projects
            .get(key)
            .and_then(|entry| entry["hasTrustDialogAccepted"].as_bool())
            == Some(true)
    }) {
        return Outcome::Unchanged;
    }
    for key in keys {
        let entry = projects
            .entry(key.clone())
            .or_insert_with(|| serde_json::json!({}));
        match entry.as_object_mut() {
            Some(entry) => {
                entry.insert("hasTrustDialogAccepted".into(), true.into());
            }
            None => *entry = serde_json::json!({"hasTrustDialogAccepted": true}),
        }
    }
    let Ok(text) = serde_json::to_string_pretty(&config) else {
        return Outcome::Unreadable;
    };
    let temp = target.with_file_name(format!(
        "{}.perch-trust-{}.tmp",
        target.file_name().unwrap_or_default().to_string_lossy(),
        uuid::Uuid::new_v4()
    ));
    let written = (|| {
        use std::io::Write;
        use std::os::unix::fs::OpenOptionsExt;
        let mut file = std::fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .mode(meta.permissions().mode() & 0o7777)
            .open(&temp)?;
        file.set_permissions(std::fs::Permissions::from_mode(
            meta.permissions().mode() & 0o7777,
        ))?;
        file.write_all(text.as_bytes())?;
        file.sync_all()?;
        std::fs::rename(&temp, target)
    })();
    match written {
        Ok(()) => Outcome::Granted,
        Err(_) => {
            let _ = std::fs::remove_file(&temp);
            Outcome::Unreadable
        }
    }
}

/// Claude's own lock on its config: the directory `<config>.lock` at the literal path, made by mkdir; held
/// by someone else, a few short retries (as Orca's `proper-lockfile` settings), then left to them.
struct Lock(PathBuf);

impl Lock {
    fn take(config: &Path) -> Option<Lock> {
        let mut path = config.as_os_str().to_owned();
        path.push(".lock");
        let path = PathBuf::from(path);
        for wait in [50, 100, 200, 250, 250, 0] {
            match std::fs::create_dir(&path) {
                Ok(()) => return Some(Lock(path)),
                Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists && wait > 0 => {
                    std::thread::sleep(std::time::Duration::from_millis(wait))
                }
                Err(_) => return None,
            }
        }
        None
    }
}

impl Drop for Lock {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir(&self.0);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::os::unix::fs::PermissionsExt;

    /// Only the folders asked about are trusted, by their path and real path; the person's other settings and
    /// the file's mode and link stay; a missing or locked config is left alone.
    #[test]
    fn a_folder_perch_made_is_trusted_and_nothing_else_changes() {
        let root = std::env::temp_dir().join(format!("perch-trust-{}", uuid::Uuid::new_v4()));
        let real_root = {
            std::fs::create_dir_all(&root).unwrap();
            std::fs::canonicalize(&root).unwrap()
        };
        let made = root.join("home");
        std::fs::create_dir(&made).unwrap();
        let file = root.join("real.json");
        std::fs::write(
            &file,
            r#"{"theme":"dark","projects":{"/elsewhere":{"hasTrustDialogAccepted":false,"x":1}}}"#,
        )
        .unwrap();
        std::fs::set_permissions(&file, std::fs::Permissions::from_mode(0o600)).unwrap();
        let config = root.join(".claude.json");
        std::os::unix::fs::symlink(&file, &config).unwrap();

        assert_eq!(grant_in(&config, &made), Outcome::Granted);
        assert!(std::fs::symlink_metadata(&config)
            .unwrap()
            .file_type()
            .is_symlink());
        assert_eq!(
            std::fs::metadata(&file).unwrap().permissions().mode() & 0o777,
            0o600
        );
        let read: serde_json::Value =
            serde_json::from_slice(&std::fs::read(&file).unwrap()).unwrap();
        assert_eq!(read["theme"], "dark");
        assert_eq!(
            read["projects"]["/elsewhere"],
            serde_json::json!({"hasTrustDialogAccepted": false, "x": 1})
        );
        for key in [made.clone(), real_root.join("home")] {
            assert_eq!(
                read["projects"][key.to_str().unwrap()]["hasTrustDialogAccepted"],
                true,
                "{key:?}"
            );
        }
        assert_eq!(
            read["projects"].as_object().unwrap().len(),
            if real_root == root { 2 } else { 3 }
        );
        assert_eq!(grant_in(&config, &made), Outcome::Unchanged);
        assert!(
            !root.join(".claude.json.lock").exists(),
            "the lock is given back"
        );

        // Held by Claude: left to it.
        let other = root.join("other");
        std::fs::create_dir(&other).unwrap();
        std::fs::create_dir(root.join(".claude.json.lock")).unwrap();
        assert_eq!(grant_in(&config, &other), Outcome::Locked);
        std::fs::remove_dir(root.join(".claude.json.lock")).unwrap();
        assert!(!std::fs::read_to_string(&file).unwrap().contains("other"));

        // No config yet: none is made.
        let missing = root.join("missing.json");
        assert_eq!(grant_in(&missing, &other), Outcome::MissingConfig);
        assert!(!missing.exists());
        let _ = std::fs::remove_dir_all(&root);
    }
}
