//! The core's secret store: the tokens a bot's sources need (`crate::bots`). A secret is written
//! and cleared here and read back only by the core itself (a source connector); nothing sends one to
//! a client, logs it or puts it in an agent's environment. Over the protocol a secret is
//! write-only: `bots.secret.set` takes a value and answers whether one is set
//! (`server/bots.rs`), and that flag lives in the database, so listing bots never touches the store.
//!
//! On macOS the store is the login Keychain (one service, `dev.hwii.perch.bots`, one account per
//! bot and slot), which may ask once for a newly signed binary. Elsewhere, and whenever
//! `PERCH_SECRETS=file` is set (tests and isolated probes, so they never touch the Keychain), it
//! is a 0600 JSON file in the core's data folder, replaced whole on each write.
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

/// The Keychain service every bot secret is kept under.
pub const KEYCHAIN_SERVICE: &str = "dev.hwii.perch.bots";
/// The file a non-Keychain store keeps, beside the history database.
pub const FILE_NAME: &str = "bot-secrets.json";
/// The longest secret accepted, in bytes. Real tokens are a few hundred.
pub const MAX_SECRET_BYTES: usize = 4096;

pub enum SecretStore {
    #[cfg(target_os = "macos")]
    Keychain,
    /// A 0600 file; the lock keeps one read-modify-write at a time.
    File { path: PathBuf, lock: Mutex<()> },
}

/// Why a secret could not be kept or removed. Never carries the value.
#[derive(Debug)]
pub struct SecretError(pub String);

impl std::fmt::Display for SecretError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.0)
    }
}

impl std::error::Error for SecretError {}

/// The one account name for a bot's slot (`<bot id>/<source>.<slot>`).
pub fn account(bot_id: &str, source: &str, slot: &str) -> String {
    format!("{bot_id}/{source}.{slot}")
}

/// A value fit to keep: not empty, no line break (a token has none, a paste may), within the cap.
/// Surrounding whitespace is dropped.
pub fn check_value(value: &str) -> Result<&str, String> {
    let value = value.trim();
    if value.is_empty() {
        return Err("The token is empty.".into());
    }
    if value.len() > MAX_SECRET_BYTES {
        return Err(format!(
            "The token is longer than {MAX_SECRET_BYTES} bytes."
        ));
    }
    if value.chars().any(char::is_control) {
        return Err("The token has a line break or another control character.".into());
    }
    Ok(value)
}

impl SecretStore {
    /// The store for a core whose data folder is `data_dir`.
    pub fn for_data_dir(data_dir: &Path) -> Self {
        // A test build never reaches the Keychain: a prompt there takes focus on the owner's Mac.
        #[cfg(all(target_os = "macos", not(test)))]
        if std::env::var("PERCH_SECRETS").as_deref() != Ok("file") {
            return Self::Keychain;
        }
        Self::file(data_dir.join(FILE_NAME))
    }

    pub fn file(path: PathBuf) -> Self {
        Self::File {
            path,
            lock: Mutex::new(()),
        }
    }

    pub fn set(&self, account: &str, value: &str) -> Result<(), SecretError> {
        match self {
            #[cfg(target_os = "macos")]
            Self::Keychain => security_framework::passwords::set_generic_password(
                KEYCHAIN_SERVICE,
                account,
                value.as_bytes(),
            )
            .map_err(|error| SecretError(format!("the Keychain refused it ({})", error.code()))),
            Self::File { path, lock } => {
                let _guard = lock.lock().unwrap();
                let mut all = read_file(path)?;
                all.insert(account.to_string(), value.to_string());
                write_file(path, &all)
            }
        }
    }

    /// Remove a secret; one that was never kept is already removed.
    pub fn clear(&self, account: &str) -> Result<(), SecretError> {
        match self {
            #[cfg(target_os = "macos")]
            Self::Keychain => {
                match security_framework::passwords::delete_generic_password(
                    KEYCHAIN_SERVICE,
                    account,
                ) {
                    Ok(()) => Ok(()),
                    // errSecItemNotFound
                    Err(error) if error.code() == -25300 => Ok(()),
                    Err(error) => Err(SecretError(format!(
                        "the Keychain refused it ({})",
                        error.code()
                    ))),
                }
            }
            Self::File { path, lock } => {
                let _guard = lock.lock().unwrap();
                let mut all = read_file(path)?;
                if all.remove(account).is_some() {
                    write_file(path, &all)?;
                }
                Ok(())
            }
        }
    }

    /// The kept value, for the core's own use only (a source connector). Never sent to a client.
    #[allow(dead_code)] // read by the source connectors (phase 2 onward)
    pub fn get(&self, account: &str) -> Result<Option<String>, SecretError> {
        match self {
            #[cfg(target_os = "macos")]
            Self::Keychain => {
                match security_framework::passwords::get_generic_password(KEYCHAIN_SERVICE, account)
                {
                    Ok(bytes) => Ok(Some(String::from_utf8_lossy(&bytes).into_owned())),
                    Err(error) if error.code() == -25300 => Ok(None),
                    Err(error) => Err(SecretError(format!(
                        "the Keychain refused it ({})",
                        error.code()
                    ))),
                }
            }
            Self::File { path, lock } => {
                let _guard = lock.lock().unwrap();
                Ok(read_file(path)?.remove(account))
            }
        }
    }
}

fn read_file(path: &Path) -> Result<BTreeMap<String, String>, SecretError> {
    match std::fs::read(path) {
        Ok(bytes) => serde_json::from_slice(&bytes)
            .map_err(|_| SecretError(format!("{} is not a secrets file", path.display()))),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(BTreeMap::new()),
        Err(error) => Err(SecretError(format!(
            "could not read {}: {}",
            path.display(),
            error.kind()
        ))),
    }
}

/// Replace the file whole: a 0600 temporary beside it, then a rename, so a crash leaves the old one.
fn write_file(path: &Path, all: &BTreeMap<String, String>) -> Result<(), SecretError> {
    use std::io::Write;
    let fail = |error: std::io::Error| {
        SecretError(format!(
            "could not write {}: {}",
            path.display(),
            error.kind()
        ))
    };
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(fail)?;
    }
    let temp = path.with_extension(format!("tmp-{}", uuid::Uuid::new_v4()));
    let mut options = std::fs::OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
    let written = (|| {
        let mut file = options.open(&temp)?;
        file.write_all(&serde_json::to_vec(all).expect("a map of strings serializes"))?;
        file.sync_all()?;
        std::fs::rename(&temp, path)
    })();
    if written.is_err() {
        let _ = std::fs::remove_file(&temp);
    }
    written.map_err(fail)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_file_store_keeps_clears_and_is_private() {
        let dir = std::env::temp_dir().join(format!("perch-secrets-{}", uuid::Uuid::new_v4()));
        let store = SecretStore::file(dir.join(FILE_NAME));
        let one = account("bot-1", "telegram", "botToken");
        assert_eq!(store.get(&one).unwrap(), None);
        store.set(&one, "123:abc").unwrap();
        store
            .set(&account("bot-2", "slack", "appToken"), "xapp-1")
            .unwrap();
        assert_eq!(store.get(&one).unwrap().as_deref(), Some("123:abc"));
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mode = std::fs::metadata(dir.join(FILE_NAME))
                .unwrap()
                .permissions()
                .mode();
            assert_eq!(mode & 0o777, 0o600);
        }
        store.clear(&one).unwrap();
        store.clear(&one).unwrap();
        assert_eq!(store.get(&one).unwrap(), None);
        assert_eq!(
            store
                .get(&account("bot-2", "slack", "appToken"))
                .unwrap()
                .as_deref(),
            Some("xapp-1")
        );
        // No temporary is left beside it.
        assert_eq!(std::fs::read_dir(&dir).unwrap().count(), 1);
    }

    #[test]
    fn a_value_must_look_like_a_token() {
        assert_eq!(check_value("  123:abc \n").unwrap(), "123:abc");
        assert!(check_value("   ").is_err());
        assert!(check_value("a\nb").is_err());
        assert!(check_value(&"x".repeat(MAX_SECRET_BYTES + 1)).is_err());
    }
}
