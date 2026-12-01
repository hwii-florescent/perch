//! The downloads shelf (`everyday.rs`): what each download a page started says, kept with the workspace of that page,
//! newest first, at most [`RECENT`] (the oldest finished go first). The Tauri app shares this file with `webkit.rs`
//! (`perch-desktop/src/browser.rs` includes both by path): it needs only std and serde.

use serde::Serialize;
use std::path::{Path, PathBuf};

/// Downloads a shelf keeps.
pub const RECENT: usize = 20;

/// What a download says, from the page's WebKit (`webkit.rs`).
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum DownloadNews {
    /// It is written to `path`.
    Started {
        id: u64,
        path: PathBuf,
    },
    Progress {
        id: u64,
        received: i64,
        total: i64,
    },
    /// `quarantined`: the file carries the quarantine attribute.
    Done {
        id: u64,
        quarantined: bool,
    },
    Failed {
        id: u64,
        reason: String,
    },
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum DownloadState {
    Active,
    Done,
    Failed,
    Cancelled,
}

/// One download on the shelf.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Download {
    pub id: u64,
    /// The workspace of the page that started it; None when that was not known (shown with every workspace).
    #[serde(skip)]
    pub workspace: Option<String>,
    pub name: String,
    #[serde(skip)]
    pub path: PathBuf,
    pub received: i64,
    /// -1 while unknown.
    pub total: i64,
    pub state: DownloadState,
    /// Why it failed.
    pub reason: String,
    /// It carries the quarantine attribute, so the system checks it when it is opened.
    pub quarantined: bool,
}

#[derive(Debug, Default)]
pub struct Shelf {
    list: Vec<Download>,
}

impl Shelf {
    /// News of a download a page of `workspace` started.
    pub fn news(&mut self, workspace: Option<String>, news: DownloadNews) {
        let id = match &news {
            DownloadNews::Started { id, path } => {
                let name = path
                    .file_name()
                    .map(|n| n.to_string_lossy().into_owned())
                    .unwrap_or_default();
                self.list.push(Download {
                    id: *id,
                    workspace,
                    name,
                    path: path.clone(),
                    received: 0,
                    total: -1,
                    state: DownloadState::Active,
                    reason: String::new(),
                    quarantined: false,
                });
                while self.list.len() > RECENT {
                    let Some(old) = self
                        .list
                        .iter()
                        .position(|d| d.state != DownloadState::Active)
                    else {
                        break;
                    };
                    self.list.remove(old);
                }
                return;
            }
            DownloadNews::Progress { id, .. }
            | DownloadNews::Done { id, .. }
            | DownloadNews::Failed { id, .. } => *id,
        };
        // A cancelled one has its outcome already.
        let Some(download) = self
            .list
            .iter_mut()
            .find(|d| d.id == id && d.state == DownloadState::Active)
        else {
            return;
        };
        match news {
            DownloadNews::Progress {
                received, total, ..
            } => {
                download.received = received;
                download.total = total;
            }
            DownloadNews::Done { quarantined, .. } => {
                download.state = DownloadState::Done;
                download.quarantined = quarantined;
                if download.total >= 0 {
                    download.received = download.total;
                }
            }
            DownloadNews::Failed { reason, .. } => {
                download.state = DownloadState::Failed;
                download.reason = reason;
            }
            DownloadNews::Started { .. } => {}
        }
    }

    fn of(download: &Download, workspace: Option<&str>) -> bool {
        download.workspace.is_none() || download.workspace.as_deref() == workspace
    }

    /// The downloads a page of `workspace` shows, newest first.
    pub fn shown(&self, workspace: Option<&str>) -> Vec<&Download> {
        self.list
            .iter()
            .rev()
            .filter(|d| Self::of(d, workspace))
            .collect()
    }

    /// Whether any download is still going.
    pub fn active(&self) -> bool {
        self.list.iter().any(|d| d.state == DownloadState::Active)
    }

    /// Mark download `id` cancelled; true when it was going (WebKit is then told).
    pub fn cancel(&mut self, id: u64) -> bool {
        let going = self
            .list
            .iter_mut()
            .find(|d| d.id == id && d.state == DownloadState::Active);
        going.map(|d| d.state = DownloadState::Cancelled).is_some()
    }

    /// The file of finished download `id`.
    pub fn finished(&self, id: u64) -> Option<&Path> {
        self.list
            .iter()
            .find(|d| d.id == id && d.state == DownloadState::Done)
            .map(|d| d.path.as_path())
    }

    /// Take the ended downloads off the shelf of `workspace`.
    pub fn clear(&mut self, workspace: Option<&str>) {
        self.list
            .retain(|d| d.state == DownloadState::Active || !Self::of(d, workspace));
    }

    pub fn len(&self) -> usize {
        self.list.len()
    }

    pub fn is_empty(&self) -> bool {
        self.list.is_empty()
    }
}
