//! Client for a running perch-core: sign in with the local UI credential, follow projects and
//! sessions live, start sessions, and stream a terminal over the core's `/ws` socket. No GPUI
//! types live here.
//!
//! Remote computers need no connection of their own: the core's hub proxies them over this one
//! socket, so requests name a `hostId` and sessions, projects and host states come back tagged
//! with it. The client never reaches a remote computer, and never runs anything, itself.
//!
//! A session's shell is the `terminal` provider's agent terminal: that is what makes it a listed
//! session, and input and size go through the leases `open_terminal` takes.
//!
//! Frames the core sends are parsed into `perch_core::protocol::ServerMessage`. `ClientMessage`
//! only derives `Deserialize`, so outgoing frames are built as JSON; `frames_match_the_core_protocol`
//! checks each one against the real type.

use crate::sidebar::{Heard, Model, Request, State, LOCAL};
use anyhow::{anyhow, bail, Context, Result};
use futures::channel::mpsc::{UnboundedReceiver, UnboundedSender};
use futures::{SinkExt, StreamExt};
use perch_core::agent_fleet::TERMINAL_PROVIDER;
use perch_core::protocol::{AgentLifecycleStatus, ProjectSummary, ServerMessage, SessionSummary};
use serde_json::{json, Value};
use std::collections::{HashMap, VecDeque};
use std::time::Duration;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpStream;
use tokio::time::{timeout_at, Instant};
use tokio_tungstenite::tungstenite::client::IntoClientRequest;
use tokio_tungstenite::tungstenite::Message;
use tokio_tungstenite::{MaybeTlsStream, WebSocketStream};

/// How long a request waits for the core's answer.
const REPLY_TIMEOUT: Duration = Duration::from_secs(15);
/// What a request that outwaited the core says.
const NO_ANSWER: &str = "the core did not answer in time";
/// What an error from the core starts with when the core read the request and said no.
const REFUSED: &str = "the core refused the request: ";

/// The most the core takes for one uploaded file.
pub const MAX_UPLOAD_BYTES: u64 = 1 << 30;
/// An upload to another computer is staged and then copied; the core allows it an hour.
const UPLOAD_WAIT: Duration = Duration::from_secs(3700);

/// `text` for a URL query: unreserved characters stay, every other byte is `%XX`.
fn percent_encode(text: &str) -> String {
    text.bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'.' | b'_' | b'~' => {
                (b as char).to_string()
            }
            _ => format!("%{b:02X}"),
        })
        .collect()
}

/// Whether the core itself said no to a request, as against a connection that could not be made,
/// dropped, or went unanswered: only the first says anything about the session.
pub fn is_refusal(error: &anyhow::Error) -> bool {
    error.to_string().starts_with(REFUSED)
}

/// A prepared Context Bridge packet and the agents it could go to.
#[derive(Debug, Clone)]
pub struct ContextPreview {
    pub packet: perch_core::context_bridge::ContextPacket,
    pub agents: Vec<perch_core::context_bridge::ContextAgent>,
}

fn request_id_of(frame: &Value) -> Result<String> {
    frame["requestId"]
        .as_str()
        .map(str::to_owned)
        .ok_or_else(|| anyhow!("the request has no id"))
}

/// A core's address and the local UI token that opens it.
#[derive(Clone)]
pub struct Core {
    /// `host:port`, loopback only: the core accepts its local token from this machine alone.
    authority: String,
    /// The core's base path, always starting and ending with `/`.
    base_path: String,
    token: String,
    /// Connect as a phone (`?viewer=phone`): the core lends a phone the size of the terminal it
    /// shows and gives it back to the desktop view it took it from ([`Self::phone`]).
    phone: bool,
    /// The consent socket of a core found through `core.json`, and the core's process id there ([`ConsentLink`]); none
    /// for any other.
    consent: Option<(std::path::PathBuf, u32)>,
}

impl Core {
    /// This core, connected to as a phone: a phone takes a terminal's size while it shows it
    /// ([`Connection::take_resize`]) and gives it back after ([`Connection::release_resize`]).
    pub fn phone(mut self) -> Self {
        self.phone = true;
        self
    }

    /// A core whose local UI token is already known (a headless core publishes it in `core.json`).
    pub fn with_token(base_url: &str, token: &str) -> Result<Self> {
        let (authority, base_path) = split_base_url(base_url)?;
        if token.is_empty() || !token.bytes().all(|b| b.is_ascii_graphic() && b != b';') {
            bail!("the local token is not a valid credential");
        }
        Ok(Self {
            authority,
            base_path,
            token: token.to_string(),
            phone: false,
            consent: None,
        })
    }

    /// The desktop app's flow: spend a one-use sign-in code at `GET {base}local-login` and keep
    /// the `perch_local` cookie it sets as the token.
    pub async fn login(base_url: &str, code: &str) -> Result<Self> {
        let (authority, base_path) = split_base_url(base_url)?;
        if code.is_empty() || !code.bytes().all(|b| b.is_ascii_alphanumeric()) {
            bail!("the sign-in code is not valid");
        }
        let request =
            format!("GET {base_path}local-login?code={code} HTTP/1.0\r\nHost: {authority}\r\n\r\n");
        let mut stream = TcpStream::connect(&authority)
            .await
            .with_context(|| format!("could not reach the core at {authority}"))?;
        stream.write_all(request.as_bytes()).await?;
        let mut response = String::new();
        stream.read_to_string(&mut response).await?;
        let head = response.split("\r\n\r\n").next().unwrap_or_default();
        let status = head.split_whitespace().nth(1).unwrap_or_default();
        // The core answers a good code with a redirect to the app and refuses the rest.
        if status != "303" {
            bail!("the core refused the sign-in code (status {status:?})");
        }
        let token = head
            .lines()
            .filter_map(|line| line.split_once(':'))
            .filter(|(name, _)| name.eq_ignore_ascii_case("set-cookie"))
            .find_map(|(_, value)| value.trim().strip_prefix("perch_local="))
            .and_then(|value| value.split(';').next())
            .ok_or_else(|| anyhow!("the core did not set a local credential"))?;
        Self::with_token(base_url, token)
    }

    /// The core a headless run published in `core.json` under `dir` (a daemon directory).
    pub fn discover(dir: &std::path::Path) -> Result<Self> {
        let address = perchd::agent_cli::read_core_file(dir).map_err(|e| anyhow!(e))?;
        let token = address
            .local_token
            .as_deref()
            .ok_or_else(|| anyhow!("the core publishes no token; sign in with a code instead"))?;
        let mut core = Self::with_token(
            &format!("http://127.0.0.1:{}{}", address.port, address.base_path),
            token,
        )?;
        core.consent = Some((dir.join(perch_core::agent_consent::SOCKET), address.pid));
        Ok(core)
    }

    /// The core's address as the browser UI uses it: `http://host:port/base/`.
    pub fn base_url(&self) -> String {
        format!("http://{}{}", self.authority, self.base_path)
    }

    /// Prepare a Context Bridge packet from a `context.preview` frame (`Capture::preview_request`)
    /// on a connection of its own, so the terminal's connection and its leases are untouched.
    /// Takes no lease and sends nothing to a terminal.
    pub async fn context_preview(&self, frame: Value) -> Result<ContextPreview> {
        let id = request_id_of(&frame)?;
        let mut connection = self.connect().await?;
        connection.send(frame).await?;
        let reply = connection
            .reply(Some(&id), |m| match m {
                ServerMessage::ContextPreviewResult {
                    request_id,
                    packet,
                    agents,
                } if *request_id == id => Some(ContextPreview {
                    packet: packet.clone(),
                    agents: agents.clone(),
                }),
                _ => None,
            })
            .await;
        reply.map_err(|error| match error.to_string() {
            text if text == NO_ANSWER => {
                anyhow!("Context preparation timed out. Try again when connected.")
            }
            _ => error,
        })
    }

    /// Send a `context.send` frame (`Capture::send_request`) once, on a connection of its own.
    /// Never repeated here: a send the core did not confirm in time, or one whose connection
    /// dropped, says so and leaves the user to inspect the agent.
    pub async fn context_send(&self, frame: Value) -> Result<()> {
        let id = request_id_of(&frame)?;
        let target = frame["targetSessionId"]
            .as_str()
            .unwrap_or_default()
            .to_owned();
        let mut connection = self.connect().await?;
        connection.send(frame).await?;
        let result = connection
            .reply(Some(&id), |m| match m {
                ServerMessage::AgentUiResult {
                    request_id,
                    session_id,
                    accepted,
                    ..
                } if *request_id == id && *session_id == target => Some(*accepted),
                _ => None,
            })
            .await;
        match result {
            Ok(true) => Ok(()),
            Ok(false) => {
                bail!("The agent did not accept the message. Inspect the CLI before sending again")
            }
            Err(error) => {
                let text = error.to_string();
                if text == NO_ANSWER {
                    bail!(crate::terminal::context::UNCONFIRMED)
                } else if text.starts_with(REFUSED) {
                    Err(error)
                } else {
                    bail!(crate::terminal::context::DROPPED)
                }
            }
        }
    }

    /// `POST {base}upload`: the file at `path` is staged by the core under its uploads folder, or,
    /// with `host_id` (a computer reached over SSH, which needs `upload.scp.v1`), copied there
    /// with SCP. Returns the file's path on the machine the terminal runs on. The core checks
    /// that the session is on that host and refuses anything else; nothing falls back to a local
    /// copy.
    pub async fn upload(
        &self,
        session_id: &str,
        host_id: Option<&str>,
        path: &std::path::Path,
    ) -> Result<String> {
        let name = path
            .file_name()
            .and_then(|n| n.to_str())
            .ok_or_else(|| anyhow!("{} has no name that can be sent", path.display()))?;
        let file = tokio::fs::File::open(path)
            .await
            .with_context(|| format!("could not read {name}"))?;
        let meta = file.metadata().await?;
        if !meta.is_file() {
            bail!("{name} is not a file; drop files, not folders");
        }
        if meta.len() == 0 {
            bail!("{name} is empty");
        }
        if meta.len() > MAX_UPLOAD_BYTES {
            bail!("{name} is larger than 1 GiB");
        }
        let mut target = format!(
            "upload?sessionId={}&name={}",
            percent_encode(session_id),
            percent_encode(name)
        );
        if let Some(host) = host_id {
            target += &format!("&hostId={}&scp=1", percent_encode(host));
        }
        self.post(
            &target,
            "application/octet-stream",
            meta.len(),
            file,
            UPLOAD_WAIT,
        )
        .await
    }

    /// `POST {base}clipboard-image`: the core stages an image under its own clipboard folder and
    /// answers with its path. This computer only; the core stages nothing on another.
    pub async fn stage_clipboard_image(&self, extension: &str, bytes: &[u8]) -> Result<String> {
        let target = format!("clipboard-image?ext={}", percent_encode(extension));
        let mime = format!("image/{extension}");
        self.post(&target, &mime, bytes.len() as u64, bytes, REPLY_TIMEOUT)
            .await
    }

    /// `GET {base}workspace-file`: the bytes of `path` in a workspace, read by the core inside the
    /// workspace's confinement, refused past `max` bytes. Blocking: call it off the UI thread.
    pub fn fetch_file(&self, workspace_id: &str, path: &str, max: u64) -> Result<Vec<u8>> {
        self.get(
            &format!(
                "workspace-file?workspaceId={}&path={}",
                percent_encode(workspace_id),
                percent_encode(path)
            ),
            max,
        )
    }

    /// `GET {base}git-blob?workspaceId=&target=&path=&side=`: one side of a changed picture in a comparison (`target`,
    /// the `DiffTarget` as JSON). Blocking: call it off the UI thread.
    pub fn fetch_git_blob(
        &self,
        workspace_id: &str,
        target: &str,
        path: &str,
        side: &str,
        max: u64,
    ) -> Result<Vec<u8>> {
        self.get(
            &format!(
                "git-blob?workspaceId={}&target={}&path={}&side={}",
                percent_encode(workspace_id),
                percent_encode(target),
                percent_encode(path),
                percent_encode(side)
            ),
            max,
        )
    }

    /// `GET {base}upload?path=`: the picture the core staged at `path` (an attachment's copy or a pasted one,
    /// the only places it reads), for a message's thumbnail. Blocking: call it off the UI thread.
    pub fn fetch_picture(&self, path: &str, max: u64) -> Result<Vec<u8>> {
        self.get(&format!("upload?path={}", percent_encode(path)), max)
    }

    /// The copy of a picture an agent showed in the chat (`perch show`), from the core's `visual` route.
    pub fn fetch_visual(&self, id: &str, max: u64) -> Result<Vec<u8>> {
        self.get(&format!("visual?id={}", percent_encode(id)), max)
    }

    /// A Mermaid diagram or a display formula (`lang`), drawn by the core as a path-only SVG for the light or dark
    /// side of the theme (`GET diagram`, capability `chat.diagrams.v1`). A source the core cannot draw is refused
    /// with its reason and status 422 (`chat_visuals::refused`).
    pub fn fetch_diagram(&self, lang: &str, light: bool, source: &str) -> Result<Vec<u8>> {
        let theme = if light { "light" } else { "dark" };
        self.get(
            &format!(
                "diagram?lang={}&theme={theme}&source={}",
                percent_encode(lang),
                percent_encode(source)
            ),
            // No more than the core draws.
            perch_core::visuals::MAX_SVG_BYTES,
        )
    }

    /// One blocking HTTP/1.1 GET of `target` under the core's base path, refused past `max` bytes.
    fn get(&self, target: &str, max: u64) -> Result<Vec<u8>> {
        use std::io::{Read, Write};
        let target = format!("{}{target}", self.base_path);
        let mut stream = std::net::TcpStream::connect(&self.authority)
            .with_context(|| format!("could not reach the core at {}", self.authority))?;
        stream.set_read_timeout(Some(REPLY_TIMEOUT))?;
        write!(
            stream,
            "GET {target} HTTP/1.1\r\nHost: {}\r\nAuthorization: Bearer {}\r\nConnection: close\r\n\r\n",
            self.authority, self.token
        )?;
        // The head, a byte at a time up to its blank line (it is short).
        let mut head = Vec::new();
        let mut byte = [0u8; 1];
        while !head.ends_with(b"\r\n\r\n") {
            if stream.read(&mut byte)? == 0 || head.len() > 16 * 1024 {
                bail!("the core sent no answer");
            }
            head.push(byte[0]);
        }
        let head = String::from_utf8_lossy(&head);
        let status = head
            .split_whitespace()
            .nth(1)
            .unwrap_or_default()
            .to_string();
        let mut body = Vec::new();
        stream.take(max + 1).read_to_end(&mut body)?;
        if status != "200" {
            let said: String = String::from_utf8_lossy(&body)
                .trim()
                .chars()
                .take(300)
                .collect();
            bail!("{REFUSED}{said} ({status})");
        }
        if body.len() as u64 > max {
            bail!("the file is larger than {max} bytes");
        }
        Ok(body)
    }

    /// One HTTP/1.1 POST of `length` bytes read from `body`, answered with the `path` of the
    /// core's JSON reply. The core's reason is kept when it says no.
    async fn post(
        &self,
        target: &str,
        content_type: &str,
        length: u64,
        mut body: impl tokio::io::AsyncRead + Unpin,
        wait: Duration,
    ) -> Result<String> {
        let mut stream = TcpStream::connect(&self.authority)
            .await
            .with_context(|| format!("could not reach the core at {}", self.authority))?;
        let head = format!(
            "POST {}{target} HTTP/1.1\r\nHost: {}\r\nAuthorization: Bearer {}\r\nContent-Type: {content_type}\r\nContent-Length: {length}\r\nConnection: close\r\n\r\n",
            self.base_path, self.authority, self.token
        );
        let exchange = async {
            stream.write_all(head.as_bytes()).await?;
            // The core may answer (and close) before it has read everything, as it does for a
            // refusal; what it said is worth more than the broken pipe.
            let sent = tokio::io::copy(&mut (&mut body).take(length), &mut stream).await;
            // The head promised `length` bytes. A body that ended sooner (a file that shrank
            // while it was read) leaves the core waiting for the rest: stop here, which closes
            // the connection, rather than wait out the reply for nothing.
            if let Ok(copied) = sent {
                if copied < length {
                    bail!(
                        "the upload stopped after {copied} of {length} bytes: the file changed while it was sent"
                    );
                }
            }
            let mut response = Vec::new();
            let _ = stream.read_to_end(&mut response).await;
            Ok::<_, anyhow::Error>((sent, response))
        };
        let (sent, response) = tokio::time::timeout(wait, exchange)
            .await
            .map_err(|_| anyhow!(NO_ANSWER))??;
        let response = String::from_utf8_lossy(&response);
        let Some((head, text)) = response.split_once("\r\n\r\n") else {
            sent.context("the upload was cut off")?;
            bail!("the core sent no answer");
        };
        let status = head.split_whitespace().nth(1).unwrap_or_default();
        if status != "200" {
            let said: String = text.trim().chars().take(300).collect();
            bail!(
                "the core refused the upload ({status}){}",
                if said.is_empty() {
                    String::new()
                } else {
                    format!(": {said}")
                }
            );
        }
        // ponytail: the core answers with a length; a chunked reply would need decoding here.
        let reply: Value =
            serde_json::from_str(text.trim()).context("the core's answer is not JSON")?;
        reply["path"]
            .as_str()
            .map(str::to_owned)
            .ok_or_else(|| anyhow!("the core returned no path"))
    }

    /// Open the core's WebSocket.
    pub async fn connect(&self) -> Result<Connection> {
        let viewer = if self.phone { "?viewer=phone" } else { "" };
        let mut request = format!("ws://{}{}ws{viewer}", self.authority, self.base_path)
            .into_client_request()
            .context("invalid core address")?;
        request.headers_mut().insert(
            "authorization",
            format!("Bearer {}", self.token)
                .parse()
                .context("the local token is not a valid header value")?,
        );
        let (socket, _) = tokio_tungstenite::connect_async(request)
            .await
            .context("the core refused the connection")?;
        Ok(Connection {
            socket,
            queued: VecDeque::new(),
            next_request: 0,
        })
    }
}

/// The window's consent channel to its local core (`perch_core::agent_consent::SOCKET`): the only way it shows and
/// answers agents' consent cards, reports its browser pages and hears agents' commands for them. As the core accepts
/// it, it checks that the process that connected is this build of the signed Perch app, and closes it otherwise. One
/// JSON message per line each way, as the WebSocket's frames.
struct ConsentLink {
    lines: tokio::io::Lines<tokio::io::BufReader<tokio::net::unix::OwnedReadHalf>>,
    write: tokio::net::unix::OwnedWriteHalf,
    /// The core told it something, so it took this process: once it closes, the window had cards or grants from it.
    heard: bool,
}

/// Whether the process listening at the other end of `stream` is this app's own core. It must be process `pid` (the
/// one `core.json` names), and its code must be the `perch-core` beside this executable in the app bundle, as it was
/// when this window first looked (its cdhash), signed by the same signer as this window
/// (`perch_core::peer_signature::sibling_requirement`). Outside a bundle nothing passes.
pub fn listener_is_core(stream: &impl std::os::fd::AsRawFd, pid: u32) -> bool {
    use perch_core::peer_signature as peer;
    static REQUIREMENT: std::sync::OnceLock<Option<String>> = std::sync::OnceLock::new();
    let requirement = REQUIREMENT.get_or_init(|| {
        std::env::current_exe()
            .ok()
            .and_then(|exe| peer::sibling_requirement(&exe, "perch-core"))
    });
    match (requirement, peer::peer_token(stream)) {
        (Some(requirement), Some(token)) => {
            peer::token_pid(&token) == pid && peer::signed(&token, requirement)
        }
        _ => false,
    }
}

/// How long the window waits before opening its consent link again: one second after a link the core took, twice as
/// long each time it closed one at once (a development build, say), at most a minute.
fn consent_backoff(heard: bool, waited: std::time::Duration) -> std::time::Duration {
    const FIRST: std::time::Duration = std::time::Duration::from_secs(1);
    if heard {
        FIRST
    } else {
        (waited * 2).clamp(FIRST, std::time::Duration::from_secs(60))
    }
}

impl ConsentLink {
    /// Connect, check that the core `core.json` names (`pid`) listens there, watch, and report the window's browser
    /// pages (`pages`, a `browser.pages` frame): agents' commands for them come only over this link.
    async fn open(path: &std::path::Path, pid: u32, pages: &Value) -> Result<Self> {
        use tokio::io::AsyncBufReadExt;
        let stream = tokio::net::UnixStream::connect(path)
            .await
            .with_context(|| format!("could not reach the consent socket {}", path.display()))?;
        if !listener_is_core(&stream, pid) {
            bail!(
                "what listens at {} is not this app's core (process {pid})",
                path.display()
            );
        }
        let (read, write) = stream.into_split();
        let mut link = Self {
            lines: tokio::io::BufReader::new(read).lines(),
            write,
            heard: false,
        };
        link.send(&consent_watch_frame()).await?;
        link.send(pages).await?;
        Ok(link)
    }

    async fn send(&mut self, frame: &Value) -> Result<()> {
        let mut line = frame.to_string();
        line.push('\n');
        self.write.write_all(line.as_bytes()).await?;
        Ok(())
    }

    /// The next message from the core, `None` once the link closed; never ready without a link.
    async fn next(link: &mut Option<Self>) -> Option<ServerMessage> {
        let Some(link) = link else {
            return std::future::pending().await;
        };
        loop {
            match link.lines.next_line().await {
                Ok(Some(line)) => {
                    if let Ok(message) = serde_json::from_str(&line) {
                        link.heard = true;
                        return Some(message);
                    }
                }
                _ => return None,
            }
        }
    }
}

#[cfg(test)]
mod consent_link_tests {
    use super::consent_backoff;
    use std::time::Duration;

    #[test]
    fn a_link_the_core_closes_at_once_is_tried_ever_more_slowly_and_one_it_took_soon_again() {
        let mut wait = Duration::ZERO;
        let waits: Vec<u64> = (0..8)
            .map(|_| {
                wait = consent_backoff(false, wait);
                wait.as_secs()
            })
            .collect();
        assert_eq!(waits, [1, 2, 4, 8, 16, 32, 60, 60]);
        assert_eq!(consent_backoff(true, wait), Duration::from_secs(1));
    }
}

/// The window's browser pages to report (`browser.pages`), none yet as an empty report: an agent's `open` is told only
/// to windows that reported.
fn pages_of(state: &State) -> Value {
    state
        .browser_pages
        .clone()
        .unwrap_or_else(|| browser_pages_frame(&[]))
}

/// Whether `frame` goes over the consent link, never the WebSocket: consent answers and Stop, and the window's pages
/// and their answers to agents.
fn on_link(frame: &Value) -> bool {
    frame["type"].as_str().is_some_and(|t| {
        t.starts_with("agent.consent.") || t == "browser.pages" || t == "browser.result"
    })
}

/// Ready at `at`; never without one.
async fn until(at: Option<tokio::time::Instant>) {
    match at {
        Some(at) => tokio::time::sleep_until(at).await,
        None => std::future::pending().await,
    }
}

/// `http://127.0.0.1:7788/` into `("127.0.0.1:7788", "/")`.
fn split_base_url(base_url: &str) -> Result<(String, String)> {
    // The address is written into request lines and headers by hand: a line break or a space in
    // it, from a `core.json` that is not ours, would add headers or requests of its own.
    if base_url
        .chars()
        .any(|c| c.is_control() || c.is_whitespace())
    {
        bail!("the core address has a character that is not allowed in one");
    }
    let rest = base_url
        .strip_prefix("http://")
        .ok_or_else(|| anyhow!("the core address must start with http://"))?;
    let (authority, path) = rest.split_once('/').unwrap_or((rest, ""));
    let host = authority
        .rsplit_once(':')
        .map_or(authority, |(host, _)| host);
    if authority.is_empty() || !matches!(host, "127.0.0.1" | "localhost" | "[::1]") {
        bail!("the local credential is accepted from this machine only; use a loopback address");
    }
    let path = path.trim_matches('/');
    let base_path = if path.is_empty() {
        "/".to_string()
    } else {
        format!("/{path}/")
    };
    Ok((authority.to_string(), base_path))
}

/// Projects and sessions as the sidebar shows them.
#[derive(Clone, Debug, Default)]
pub struct Snapshot {
    pub projects: Vec<ProjectSummary>,
    pub sessions: Vec<SessionSummary>,
}

/// A session's shell attached in this connection. `replay` is the screen repaint sent on
/// attach; live output then arrives through [`Connection::next`] as `terminal.data`.
pub struct Terminal {
    pub id: String,
    pub replay: String,
    session_id: String,
    /// The provider whose terminal this is; the controls and the release name it.
    provider: String,
    /// Names this attachment to the core; the core requires it to equal the open request's id.
    view_id: String,
    /// The generations of the input and resize leases this connection holds. The core accepts
    /// typing and resizing only from the holder; `None` means another view holds it.
    input: Option<u64>,
    resize: Option<u64>,
    /// This connection's client id, as the core names it in a lease it granted: a lease the core
    /// hands back under it (a phone giving the size back) is this terminal's.
    client_id: Option<String>,
    pub workspace_id: String,
    /// The agent's lifecycle as of the last broadcast this terminal followed.
    pub status: AgentLifecycleStatus,
}

impl Terminal {
    /// Follow a lifecycle status the core broadcast: a lease whose generation the status no
    /// longer names was taken by another view, and this connection no longer holds it; a size
    /// the core names this connection's (a phone gave it back) is held again. Returns whether
    /// either lease was lost.
    pub fn follow_owners(&mut self, status: &AgentLifecycleStatus) -> bool {
        let key = &status.key;
        if key.session_id != self.session_id || key.agent_id != self.provider {
            return false;
        }
        if status.revision >= self.status.revision {
            self.status = status.clone();
        }
        let mut lost = false;
        for (mine, owner) in [
            (&mut self.input, &status.input_owner),
            (&mut self.resize, &status.resize_owner),
        ] {
            if mine.is_some() && *mine != owner.as_ref().map(|o| o.generation) {
                *mine = None;
                lost = true;
            }
        }
        if let Some(owner) = status
            .resize_owner
            .as_ref()
            .filter(|o| self.resize.is_none() && Some(&o.client_id) == self.client_id.as_ref())
        {
            self.resize = Some(owner.generation);
        }
        lost
    }

    /// This connection holds the lease that lets it type.
    pub fn owns_input(&self) -> bool {
        self.input.is_some()
    }

    /// The generation of the input lease this connection holds.
    pub fn input_generation(&self) -> Option<u64> {
        self.input
    }

    /// This connection holds the lease that lets it size the shell; the core drops a resize
    /// from any other.
    pub fn owns_resize(&self) -> bool {
        self.resize.is_some()
    }
}

pub struct Connection {
    socket: WebSocketStream<MaybeTlsStream<TcpStream>>,
    /// Frames read while waiting for a reply, kept for `next`.
    queued: VecDeque<ServerMessage>,
    next_request: u64,
}

impl Connection {
    pub async fn snapshot(&mut self) -> Result<Snapshot> {
        let id = self.request_id();
        self.send(json!({"type": "project.list", "requestId": id}))
            .await?;
        let projects = self
            .reply(Some(&id), |m| match m {
                ServerMessage::ProjectList {
                    request_id,
                    projects,
                    ..
                } if *request_id == id => Some(projects.clone()),
                _ => None,
            })
            .await?;
        self.send(json!({"type": "session.list"})).await?;
        let sessions = self
            .reply(None, |m| match m {
                ServerMessage::SessionList { sessions, .. } => Some(sessions.clone()),
                _ => None,
            })
            .await?;
        Ok(Snapshot { projects, sessions })
    }

    /// A new session in `cwd` (a project's folder on that computer), or in Chats when `None`,
    /// on `host_id` (`None`: the core's own computer). Returns its id.
    pub async fn create_session(
        &mut self,
        cwd: Option<&str>,
        host_id: Option<&str>,
    ) -> Result<String> {
        self.send(create_frame(cwd, host_id)).await?;
        self.reply(None, |m| match m {
            ServerMessage::SessionCreated { session_id } => Some(session_id.clone()),
            _ => None,
        })
        .await
    }

    /// Add a local folder as a project and wait for the core to confirm it.
    pub async fn create_project(&mut self, path: &str) -> Result<()> {
        let id = self.request_id();
        self.send(create_project_frame(&id, LOCAL, path, None))
            .await?;
        self.reply(Some(&id), |m| match m {
            ServerMessage::ProjectUpdated { request_id, .. }
                if request_id.as_deref() == Some(id.as_str()) =>
            {
                Some(())
            }
            _ => None,
        })
        .await
    }

    /// Ask the core for something; the answer arrives through [`Connection::next`].
    pub async fn request(&mut self, request: &Request) -> Result<String> {
        let id = self.request_id();
        self.send(request_frame(&id, request)).await?;
        Ok(id)
    }

    /// Attach the shell of a session (starting it if needed) and take control of its input
    /// and size, unless another view (the desktop app, say) already holds them.
    pub async fn open_terminal(
        &mut self,
        session_id: &str,
        cols: u16,
        rows: u16,
    ) -> Result<Terminal> {
        self.open_terminal_as(session_id, TERMINAL_PROVIDER, cols, rows)
            .await
    }

    /// [`Self::open_terminal`] for the terminal of any provider the session runs.
    pub async fn open_terminal_as(
        &mut self,
        session_id: &str,
        provider: &str,
        cols: u16,
        rows: u16,
    ) -> Result<Terminal> {
        let id = self.request_id();
        self.send(open_frame(&id, session_id, provider, cols, rows))
            .await?;
        let (terminal_id, replay, status) = self
            .reply(Some(&id), |m| match m {
                ServerMessage::AgentTerminalOpened {
                    request_id,
                    terminal_id,
                    status,
                    replay,
                } if *request_id == id => {
                    Some((terminal_id.clone(), replay.clone(), status.clone()))
                }
                _ => None,
            })
            .await?;
        let workspace_id = status.key.workspace_id.clone();
        let mut terminal = Terminal {
            id: terminal_id,
            replay,
            session_id: session_id.to_string(),
            provider: provider.to_string(),
            view_id: id,
            input: None,
            resize: None,
            client_id: None,
            workspace_id,
            status,
        };
        terminal.input = self.acquire(&mut terminal, "input", true).await?;
        terminal.resize = self.acquire(&mut terminal, "resize", true).await?;
        Ok(terminal)
    }

    /// Take the input and size of a terminal another view holds, as the web's "Take control"
    /// does: the input first, then the size.
    pub async fn take_control(&mut self, terminal: &mut Terminal) -> Result<()> {
        terminal.input = self.acquire(terminal, "input", false).await?;
        self.take_resize(terminal).await
    }

    /// Take only the size of a terminal another view or a phone holds, as the web's "Take back
    /// all tabs" does for each terminal a phone holds.
    pub async fn take_resize(&mut self, terminal: &mut Terminal) -> Result<()> {
        terminal.resize = self.acquire(terminal, "resize", false).await?;
        Ok(())
    }

    /// Give up the resize lease this connection holds, so another view (the other window on this
    /// computer) sizes the shell. Nothing to do when it holds none.
    pub async fn release_resize(&mut self, terminal: &mut Terminal) -> Result<()> {
        let Some(generation) = terminal.resize else {
            return Ok(());
        };
        let id = self.request_id();
        self.send(json!({"type": "agent.control.release", "requestId": id,
            "sessionId": terminal.session_id, "workspaceId": terminal.workspace_id,
            "agentId": terminal.provider, "channel": "resize", "generation": generation}))
            .await?;
        self.reply(Some(&id), |m| match m {
            ServerMessage::AgentControl { request_id, .. } if *request_id == id => Some(()),
            _ => None,
        })
        .await?;
        terminal.resize = None;
        Ok(())
    }

    /// End the shell. Only the view holding the input lease may. A lead's sub-sessions stop too
    /// only with `stop_sub_sessions`, once the lead has.
    pub async fn terminal_kill(
        &mut self,
        terminal: &Terminal,
        stop_sub_sessions: bool,
    ) -> Result<()> {
        if terminal.input.is_none() {
            bail!("another view controls this terminal's input");
        }
        let mut frame = json!({"type": "terminal.kill", "terminalId": terminal.id});
        if stop_sub_sessions {
            frame["stopSubSessions"] = Value::Bool(true);
        }
        self.send(frame).await
    }

    /// Ask the core to end a session and delete it. The core answers every connection with
    /// `session.deleted`, or this one with an error (it refuses while another view controls the
    /// session), so the caller waits for one of the two.
    /// A lead's sub-sessions stop with it only with `stop_sub_sessions`; otherwise the core
    /// keeps them running as ordinary sessions in its place.
    pub async fn delete_session(
        &mut self,
        session_id: &str,
        stop_sub_sessions: bool,
    ) -> Result<()> {
        self.send(delete_frame(session_id, stop_sub_sessions)).await
    }

    /// The generation of the `channel` lease the core granted, if it did; the lease also tells
    /// `terminal` its connection's client id.
    async fn acquire(
        &mut self,
        terminal: &mut Terminal,
        channel: &str,
        if_unowned: bool,
    ) -> Result<Option<u64>> {
        let id = self.request_id();
        self.send(acquire_frame_as(
            &id,
            &terminal.session_id,
            &terminal.provider,
            &terminal.workspace_id,
            channel,
            if_unowned,
        ))
        .await?;
        let lease = self
            .reply(Some(&id), |m| match m {
                ServerMessage::AgentControl {
                    request_id, lease, ..
                } if *request_id == id => Some(lease.clone()),
                _ => None,
            })
            .await?;
        Ok(lease.map(|lease| {
            terminal.client_id = Some(lease.client_id);
            lease.generation
        }))
    }

    /// Type into a terminal: under the input lease when this connection holds it, otherwise, when
    /// the core allows `shared` typing (it advertises `terminal.sharedInput`), as a view that
    /// watches the terminal. The core refuses shared input from a connection that is not
    /// watching it.
    pub async fn terminal_input(
        &mut self,
        terminal: &Terminal,
        data: &str,
        shared: bool,
    ) -> Result<()> {
        match terminal.input {
            Some(generation) => self.send(input_frame(&terminal.id, generation, data)).await,
            None if shared => self.send(shared_input_frame(&terminal.id, data)).await,
            None => bail!("another view controls this terminal's input"),
        }
    }

    pub async fn terminal_resize(
        &mut self,
        terminal: &Terminal,
        cols: u16,
        rows: u16,
    ) -> Result<()> {
        let generation = terminal
            .resize
            .ok_or_else(|| anyhow!("another view controls this terminal's size"))?;
        self.send(resize_frame(&terminal.id, generation, cols, rows))
            .await
    }

    /// Stop watching a terminal. The shell keeps running in the core.
    pub async fn release_terminal(&mut self, terminal: &Terminal) -> Result<()> {
        self.send(release_frame(
            &terminal.session_id,
            &terminal.provider,
            &terminal.view_id,
        ))
        .await
    }

    /// The next frame from the core: live `terminal.data`, broadcasts, anything not yet taken.
    /// Frames this client does not know are skipped. Errors once the socket closes.
    pub async fn next(&mut self) -> Result<ServerMessage> {
        match self.queued.pop_front() {
            Some(message) => Ok(message),
            None => self.read().await,
        }
    }

    pub(crate) fn request_id(&mut self) -> String {
        self.next_request += 1;
        format!("native-{}", self.next_request)
    }

    pub(crate) async fn send(&mut self, frame: Value) -> Result<()> {
        self.socket
            .send(Message::text(frame.to_string()))
            .await
            .context("the core connection is closed")
    }

    async fn read(&mut self) -> Result<ServerMessage> {
        loop {
            let frame = self
                .socket
                .next()
                .await
                .ok_or_else(|| anyhow!("the core closed the connection"))??;
            match frame {
                Message::Text(text) => {
                    if let Ok(message) = serde_json::from_str(&text) {
                        return Ok(message);
                    }
                }
                Message::Close(_) => bail!("the core closed the connection"),
                _ => {}
            }
        }
    }

    /// Wait for the frame `pick` accepts. Other frames stay queued for `next`; an `error`
    /// frame answering `request_id` fails the call.
    async fn reply<T>(
        &mut self,
        request_id: Option<&str>,
        pick: impl Fn(&ServerMessage) -> Option<T>,
    ) -> Result<T> {
        let deadline = Instant::now() + REPLY_TIMEOUT;
        let mut skipped = VecDeque::new();
        let outcome = loop {
            let message = match self.queued.pop_front() {
                Some(message) => message,
                None => match timeout_at(deadline, self.read()).await {
                    Ok(message) => match message {
                        Ok(message) => message,
                        Err(error) => break Err(error),
                    },
                    Err(_) => break Err(anyhow!(NO_ANSWER)),
                },
            };
            if let Some(found) = pick(&message) {
                break Ok(found);
            }
            // The core answers some refusals (a session in a folder it was not given) with an
            // error that names no request; a call that waits on no id takes those as its answer.
            if let ServerMessage::Error {
                message: text,
                request_id: id,
                ..
            } = &message
            {
                if id.as_deref() == request_id {
                    break Err(anyhow!("{REFUSED}{text}"));
                }
            }
            skipped.push_back(message);
        };
        skipped.append(&mut self.queued);
        self.queued = skipped;
        outcome
    }
}

/// The window's browser pages for the core (`browser.pages`, capability `browser.agent.v1`), and that it records them
/// (`browser.capture.v1`).
pub fn browser_pages_frame(pages: &[perch_core::protocol::BrowserPageReport]) -> Value {
    // This window carries out agents' actions with their safeguards (`Browsers::agent_command`).
    json!({
        "type": "browser.pages",
        "pages": pages,
        "capabilities": [
            perch_core::browser_agent::capture::CAPABILITY,
            perch_core::browser_agent::ACT_CAPABILITY,
            perch_core::browser_agent::OWN_SCRIPTS_CAPABILITY,
            perch_core::browser_agent::CHECKS_CAPABILITY,
            perch_core::browser_agent::BACKGROUND_CAPABILITY,
            perch_core::browser_agent::INPUT_CAPABILITY,
            perch_core::browser_agent::LOCAL_CAPABILITY,
        ],
    })
}

/// A page's answer to an agent's command (`browser.result`): the page script's JSON or picture, or a refusal code.
/// This window shows consent cards and agent bars (`agent.consent.watch`), and keeps a local page's answer for its
/// whole Project.
pub fn consent_watch_frame() -> Value {
    json!({ "type": "agent.consent.watch", "capabilities": [perch_core::agent_consent::PROJECT_CAPABILITY] })
}

/// The person's answer to a consent card: `allow`, `allow_project` or `not_now`.
pub fn consent_answer_frame(request_id: &str, answer: &str) -> Value {
    json!({ "type": "agent.consent.answer", "requestId": request_id, "answer": answer })
}

/// Settings: the answer for Project `project_id` ends.
pub fn consent_end_project_frame(project_id: &str) -> Value {
    json!({ "type": "agent.consent.revoke", "projectId": project_id })
}

/// Stop on an agent bar: `session_id`'s grants end (every session's without one).
pub fn consent_revoke_frame(session_id: Option<&str>) -> Value {
    json!({ "type": "agent.consent.revoke", "sessionId": session_id })
}

pub fn browser_result_frame(request_id: &str, result: Result<Value, String>) -> Value {
    match result {
        Ok(value) => {
            json!({ "type": "browser.result", "requestId": request_id, "ok": true, "value": value })
        }
        Err(code) => {
            json!({ "type": "browser.result", "requestId": request_id, "ok": false, "error": code })
        }
    }
}

/// What the window asks of the core.
#[derive(Debug)]
pub enum Command {
    /// The window's browser pages changed (`browser_pages_frame`): kept, and sent to a core that takes them, now
    /// and after every reconnect.
    BrowserPages(Value),
    /// Start a session running `provider` in `cwd` on `host_id`.
    Launch {
        host_id: String,
        cwd: Option<String>,
        provider: String,
    },
    /// List plain terminals started inside a project.
    ShowTerminals(bool),
    /// The window now shows this session: the core marks it read, and keeps doing so after a
    /// reconnect.
    View(String),
    /// Whether the window is the one the person is looking at, which decides if a sound plays.
    WindowActive(bool),
    /// Turn a configured remote computer on or off, as its Settings switch does.
    SetHostEnabled { host_id: String, enabled: bool },
    /// Give a session a new title, as the sidebar's rename does.
    Rename { session_id: String, title: String },
    /// Pin a workspace to the top of its project, or unpin it. The sidebar follows the core's
    /// answer, not this request.
    PinWorkspace { workspace_id: String, pinned: bool },
    /// Change settings: the `settings.update` patch, with only the fields that changed.
    UpdateSettings(Value),
    /// Ask the core for plan usage (`usage.get`); `force` skips its short cache.
    UsageGet { force: bool },
    /// Spend one banked reset of an account (`usage.redeemReset`).
    UsageRedeemReset { account_id: String },
    /// What a session does with messages from other sessions (`inbound.act` `set_mode`): `accept`,
    /// `hold` or `refuse`. The menu follows the session list's `inboundMode`, not this request.
    InboundMode { session_id: String, mode: String },
    /// A message the core answers with a broadcast, not a reply (`frame`, from [`send_frame`]):
    /// a setting or a computer's change. The sidebar follows what the core then says.
    Send(Value),
    /// A question for the core (`frame`, from [`ask_frame`], given a request id here), answered
    /// with what the core says to it or why not. A dropped connection drops `reply`.
    Ask { frame: Value, reply: Answer },
    /// A chat's message for the core (`frame`, from [`exchange_frame`], given a request id here),
    /// answered with the core's whole reply (its `type` and `requestId` kept, an `error` too): the
    /// web's own chat modules read it as their socket would have.
    Exchange { frame: Value, reply: Answer },
    /// Register `path` on `host_id` as a project (`project.create`), named `name` or by its
    /// folder. Answered once the core sends this connection the project's snapshot, or refuses.
    AddProject {
        host_id: String,
        path: String,
        name: Option<String>,
        reply: Answer,
    },
    /// End a session and delete it (`session.delete`). Its tab goes when the core says it is
    /// deleted, not on this request. A lead's sub-sessions stop with it only with
    /// `stop_sub_sessions`; otherwise they keep running as ordinary sessions in its place.
    DeleteSession {
        session_id: String,
        stop_sub_sessions: bool,
    },
    /// Replace the core's order of projects or sessions on a computer (`workspace.order.set`);
    /// a list left out is untouched.
    SetOrder {
        host_id: String,
        projects: Option<Vec<String>>,
        sessions: Option<Vec<String>>,
    },
    /// Rename a project (`project.rename`).
    RenameProject { project_id: String, name: String },
    /// Delete a project and end its sessions; the folder stays (`project.remove`).
    RemoveProject { project_id: String },
    /// Add a folder as a project on a computer (`project.create`).
    CreateProject {
        host_id: String,
        path: String,
        name: Option<String>,
    },
    /// Rename a workspace (`workspace.rename`).
    RenameWorkspace { workspace_id: String, name: String },
    /// Hide a linked worktree from the sidebar or show it again (`workspace.visibility`).
    HideWorkspace { workspace_id: String, hidden: bool },
    /// Wake a sleeping workspace (`workspace.restore`).
    RestoreWorkspace { workspace_id: String },
    /// Ask a computer for its projects and workspaces again (`workspace.snapshot`).
    RefreshHost(String),
    /// Cancel, retry or dismiss a background worktree create (`worktree.job.<verb>`).
    WorktreeJob { verb: &'static str, job_id: String },
}

/// Why a command that changes something was refused: no connection to the core was up.
pub const NOT_CONNECTED: &str =
    "Perch is not connected to its core, so nothing was changed. Try again once it is back.";

/// The questions a screen puts to the core that change nothing there.
const READS: [&str; 15] = [
    "fs.browse",
    "browser.notes.list",
    "browser.notes.picture",
    "project.overview.get",
    "context.preview",
    "instructions.get",
    "memory.list",
    "memory.get",
    "worktree.list",
    "device.list",
    "phone.access.get",
    "machine.hosts",
    "agent.models.list",
    "agent.manifest.list",
    "bots.list",
];

impl Command {
    /// Whether it changes what the core keeps or runs. One of these is never kept for a
    /// connection that is not up: as the web's socket drops a send while it is closed, so that
    /// nothing runs minutes later against whatever core is found by then.
    pub fn changes_state(&self) -> bool {
        match self {
            Command::View(_)
            | Command::BrowserPages(_)
            | Command::ShowTerminals(_)
            | Command::WindowActive(_)
            | Command::RefreshHost(_)
            | Command::UsageGet { .. } => false,
            Command::Ask { frame, .. } => !READS.contains(&frame["type"].as_str().unwrap_or("")),
            Command::Exchange { frame, .. } => {
                !EXCHANGE_READS.contains(&frame["type"].as_str().unwrap_or(""))
            }
            _ => true,
        }
    }

    /// Refused with `why`: a question gets it as its answer; anything else is dropped.
    pub fn refuse(self, why: &str) {
        if let Command::Ask { reply, .. }
        | Command::Exchange { reply, .. }
        | Command::AddProject { reply, .. } = self
        {
            let _ = reply.send(Err(why.into()));
        }
    }
}

/// Where the answer to one request goes.
pub type Answer = futures::channel::oneshot::Sender<Result<Value, String>>;

/// The questions a screen may put to the core (`kind`), and the fields each takes: a string, an
/// optional string, a bool or a list of strings.
const ASKS: &[(&str, &[(&str, Field)])] = &[
    (
        "fs.browse",
        &[("hostId", Field::Host), ("path", Field::MaybeText)],
    ),
    (
        "instructions.get",
        &[("scope", Field::Scope), ("id", Field::Text)],
    ),
    (
        "instructions.set",
        &[
            ("scope", Field::Scope),
            ("id", Field::Text),
            ("text", Field::Text),
            ("folders", Field::Texts),
        ],
    ),
    ("memory.list", &[("projectId", Field::Text)]),
    // The Navigator: a project's saved Run commands, the whole list.
    (
        "project.commands",
        &[("projectId", Field::Text), ("commands", Field::Texts)],
    ),
    // The worktree menu: a project's setup command (`None` clears it). Only the menu's copies ask
    // it, and `runSetup` below (`mods::perch`'s `ask`).
    (
        "project.setup",
        &[
            ("projectId", Field::Text),
            ("command", Field::MaybeText),
            ("forAgents", Field::Flag),
        ],
    ),
    // Project home: the Project's threads grouped by state (`project.overview`).
    ("project.overview.get", &[("projectId", Field::Text)]),
    // A browser page's address bar: remembered pages and the engine's suggestions for what is typed.
    ("browser.history.search", &[("query", Field::Text)]),
    ("browser.suggest", &[("query", Field::Text)]),
    // Settings' pages: the paired devices and the pairing code, who can reach this computer, the
    // ssh look at a computer, the models of each harness and each computer's agent list. All
    // answered under the request id.
    ("device.list", &[]),
    ("device.pair.start", &[]),
    ("device.pair.cancel", &[]),
    ("device.revoke", &[("deviceId", Field::Text)]),
    ("phone.access.get", &[]),
    ("machine.hosts", &[]),
    ("machine.probe", &[("sshHost", Field::Text)]),
    ("machine.install", &[("sshHost", Field::Text)]),
    ("agent.models.list", &[]),
    ("agent.manifest.list", &[("hostId", Field::Host)]),
    (
        "agent.provider.configure",
        &[
            ("hostId", Field::Host),
            ("providerId", Field::Text),
            ("enabled", Field::MaybeFlag),
            ("isDefault", Field::MaybeFlag),
        ],
    ),
    // Settings > Bots (`bots.v1`): every answer is the whole list (`bots.state`); a token goes in once
    // (`bots.secret.set`) and only whether one is set comes back. The core checks the bot.
    ("bots.list", &[]),
    ("bots.save", &[("bot", Field::Object)]),
    (
        "bots.secret.set",
        &[
            ("botId", Field::Text),
            ("source", Field::Text),
            ("slot", Field::Text),
            ("value", Field::MaybeText),
        ],
    ),
    ("bots.start", &[("botId", Field::Text)]),
    // Import... and Browse...: the chosen file's text, copied once into the bot's SOUL.md or MEMORY.md
    // (`bots.home.v1`).
    (
        "bots.home.import",
        &[
            ("botId", Field::Text),
            ("file", Field::Text),
            ("text", Field::Text),
        ],
    ),
    (
        "bots.stop",
        &[
            ("botId", Field::Text),
            ("stopSubSessions", Field::Flag),
            ("subSessions", Field::MaybeCount),
        ],
    ),
    (
        "bots.delete",
        &[
            ("botId", Field::Text),
            ("stopSubSessions", Field::Flag),
            ("subSessions", Field::MaybeCount),
        ],
    ),
    (
        "memory.get",
        &[("projectId", Field::Text), ("name", Field::Text)],
    ),
    (
        "memory.set",
        &[
            ("projectId", Field::Text),
            ("name", Field::Text),
            ("text", Field::Text),
            ("baseRevision", Field::MaybeText),
        ],
    ),
    (
        "memory.delete",
        &[
            ("projectId", Field::Text),
            ("name", Field::Text),
            ("baseRevision", Field::Text),
        ],
    ),
    (
        "memory.enable",
        &[("projectId", Field::Text), ("enabled", Field::Flag)],
    ),
    (
        "worktree.list",
        &[("hostId", Field::Host), ("repoPath", Field::Text)],
    ),
    (
        "worktree.create",
        &[
            ("hostId", Field::Host),
            ("repoPath", Field::Text),
            ("branch", Field::Text),
            ("newBranch", Field::Flag),
            ("path", Field::MaybeText),
            ("name", Field::MaybeText),
            ("startFrom", Field::MaybeText),
            ("parentWorkspaceId", Field::MaybeText),
            ("runSetup", Field::MaybeText),
            ("setupFolder", Field::MaybeText),
        ],
    ),
    // Not `workspace.run`: it runs any program, so only the window asks it, for a project the
    // person adds with one (`project.new`), never a mod.
    // This computer's own background create (`worktree.job`): it names no other computer.
    (
        "worktree.job.start",
        &[
            ("repoPath", Field::Text),
            ("branch", Field::Text),
            ("newBranch", Field::Flag),
            ("path", Field::MaybeText),
            ("name", Field::MaybeText),
            ("startFrom", Field::MaybeText),
            ("parentWorkspaceId", Field::MaybeText),
            ("runSetup", Field::MaybeText),
            ("setupFolder", Field::MaybeText),
        ],
    ),
    (
        "worktree.remove",
        &[
            ("hostId", Field::Host),
            ("repoPath", Field::Text),
            ("path", Field::Text),
            ("force", Field::Flag),
            ("deleteBranch", Field::Flag),
        ],
    ),
    (
        "worktree.branch.delete",
        &[
            ("hostId", Field::Host),
            ("repoPath", Field::Text),
            ("branch", Field::Text),
            ("expectedHead", Field::Text),
        ],
    ),
];

#[derive(Clone, Copy)]
enum Field {
    Text,
    MaybeText,
    Flag,
    Texts,
    /// `project` or `workspace`.
    Scope,
    /// A computer: left out for this one, as the web client does.
    Host,
    /// A flag, or null to leave it out.
    MaybeFlag,
    /// A set of fields, passed on whole for the core to check (a bot being saved).
    Object,
    /// A whole number of things, or null to leave it out.
    MaybeCount,
}

/// The frame for question `kind` with `args`' fields, checked against [`ASKS`] (its request
/// id is added when it is sent), or why it cannot be asked.
/// The messages a chat sends on the window's own connection (`Command::Exchange`): its family,
/// suggestions and held messages, the last turn's Git status and diff, file search for `@`, and
/// the CLI's commands for `/`. What needs the agent's input lease goes on its terminal's connection
/// instead ([`TERMINAL_EXCHANGES`]); an answer that names no lease goes here, and the core takes it
/// only where it needs none (a stopped bot's posts and tasks).
const EXCHANGES: [&str; 9] = [
    "crew.get",
    "suggestions.get",
    "suggestion.act",
    "inbound.get",
    "inbound.act",
    "git.status",
    "git.diff",
    "fs.search",
    "commands.list",
];

/// Those of [`EXCHANGES`] that change nothing in the core.
const EXCHANGE_READS: [&str; 7] = [
    "crew.get",
    "suggestions.get",
    "inbound.get",
    "git.status",
    "git.diff",
    "fs.search",
    "commands.list",
];

/// The messages a chat sends on its agent's terminal connection, the one that holds the input
/// lease: the transcript's requests (`agent.ui.*`) and the actions taken under that lease (a
/// family-strip action, a suggestion's answer, a held message delivered or discarded).
pub const TERMINAL_EXCHANGES: [&str; 11] = [
    "agent.ui.get",
    "agent.ui.find",
    "agent.ui.draft",
    "agent.ui.older",
    "agent.ui.prompt",
    "agent.ui.answer",
    "agent.ui.option",
    "agent.ui.cancel",
    "crew.act",
    "suggestion.act",
    "inbound.act",
];

/// `frame` (a chat's message: an object with a `type`) as it may go to the core: on the window's
/// connection, or with `terminal` on its agent's terminal connection. Its request id is the
/// connection's to give. The core checks every field.
pub fn exchange_frame(frame: &Value, terminal: bool) -> Result<Value, String> {
    let kind = frame["type"].as_str().unwrap_or("");
    let allowed: &[&str] = if terminal {
        &TERMINAL_EXCHANGES
    } else {
        &EXCHANGES
    };
    if !frame.is_object() || !allowed.contains(&kind) {
        return Err(format!(
            "A chat does not send {kind:?} to the core this way."
        ));
    }
    let mut frame = frame.clone();
    if let Some(fields) = frame.as_object_mut() {
        fields.remove("requestId");
    }
    Ok(frame)
}

/// The key [`Command::Exchange`] waits on for `frame` (sent with request id `id`): the id, except
/// for `commands.list`, which the core answers by its session.
pub(crate) fn exchange_key(frame: &Value, id: &str) -> String {
    match frame["type"].as_str() {
        Some("commands.list") => format!(
            "commands.list:{}",
            frame["sessionId"].as_str().unwrap_or("")
        ),
        _ => id.to_string(),
    }
}

/// `message` whole, and the key an exchange waiting on it is under ([`exchange_key`]), when it
/// answers one: a reply carries its request id.
pub(crate) fn exchanged(message: &ServerMessage) -> Option<(String, Value)> {
    let value = serde_json::to_value(message).ok()?;
    let key = match value["type"].as_str() {
        Some("commands.list") => format!("commands.list:{}", value["sessionId"].as_str()?),
        _ => value["requestId"].as_str()?.to_string(),
    };
    Some((key, value))
}

pub fn ask_frame(kind: &str, args: &Value) -> Result<Value, String> {
    let (_, fields) = ASKS
        .iter()
        .find(|(k, _)| *k == kind)
        .ok_or_else(|| format!("The core is not asked {kind:?} from a screen."))?;
    let mut frame = json!({ "type": kind });
    for (name, field) in fields.iter() {
        let value = &args[*name];
        let bad = || format!("{kind} needs {name} as {}.", field.word());
        let out = match field {
            Field::Text => Some(value.as_str().ok_or_else(bad)?.into()),
            Field::MaybeText | Field::Host if value.is_null() => None,
            Field::MaybeText => Some(value.as_str().ok_or_else(bad)?.into()),
            Field::Host => Some(value.as_str().ok_or_else(bad)?)
                .filter(|host| *host != LOCAL)
                .map(Value::from),
            Field::Flag => Some(value.as_bool().ok_or_else(bad)?.into()),
            Field::MaybeFlag if value.is_null() => None,
            Field::MaybeFlag => Some(value.as_bool().ok_or_else(bad)?.into()),
            Field::MaybeCount if value.is_null() => None,
            Field::MaybeCount => Some(value.as_u64().ok_or_else(bad)?.into()),
            Field::Object if value.is_object() => Some(value.clone()),
            Field::Object => return Err(bad()),
            Field::Scope => Some(
                value
                    .as_str()
                    .filter(|s| matches!(*s, "project" | "workspace"))
                    .ok_or_else(bad)?
                    .into(),
            ),
            Field::Texts => {
                let list = value.as_array().ok_or_else(bad)?;
                if !list.iter().all(Value::is_string) {
                    return Err(bad());
                }
                Some(value.clone())
            }
        };
        if let Some(out) = out {
            frame[*name] = out;
        }
    }
    Ok(frame)
}

/// The frame for change `kind` with `args` (`settings.update` with its `patch`, `hosts.upsert`
/// with its `host`, `hosts.delete` with its `id`), checked as the core reads it. The core
/// answers each with a broadcast (`settings.current`, `hosts.updated`), not under a request id.
pub fn send_frame(kind: &str, args: &Value) -> Result<Value, String> {
    match kind {
        "settings.update" => {
            let patch = &args["patch"];
            serde_json::from_value::<perch_core::protocol::SettingsPatch>(patch.clone())
                .map_err(|e| format!("settings.update takes a settings patch: {e}"))?;
            Ok(json!({"type": kind, "patch": patch}))
        }
        "hosts.upsert" => {
            let host = &args["host"];
            serde_json::from_value::<perch_core::protocol::SshHostEntry>(host.clone())
                .map_err(|e| format!("hosts.upsert takes a computer: {e}"))?;
            Ok(json!({"type": kind, "host": host}))
        }
        "browser.history.clear" | "storage.scan" | "storage.cancel" => Ok(json!({"type": kind})),
        // Items of the latest storage scan, by id: never a path.
        "storage.clean" => {
            let ids: Vec<String> = serde_json::from_value(args["ids"].clone())
                .map_err(|_| "storage.clean needs ids as a list of text.".to_string())?;
            Ok(json!({"type": kind, "ids": ids}))
        }
        // A page a browser page showed, and an entry the address bar's list removes.
        "browser.history.record" => {
            let url = args["url"]
                .as_str()
                .ok_or_else(|| "browser.history.record needs url as text.".to_string())?;
            let title = args["title"].as_str().unwrap_or("");
            let visit = args["visit"].as_bool().unwrap_or(false);
            Ok(json!({"type": kind, "url": url, "title": title, "visit": visit}))
        }
        "browser.history.remove" => {
            let url = args["url"]
                .as_str()
                .ok_or_else(|| "browser.history.remove needs url as text.".to_string())?;
            Ok(json!({"type": kind, "url": url}))
        }
        "hosts.delete" => {
            let id = args["id"]
                .as_str()
                .ok_or_else(|| "hosts.delete needs id as text.".to_string())?;
            Ok(json!({"type": kind, "id": id}))
        }
        _ => Err(format!("The core is not sent {kind:?} from a screen.")),
    }
}

impl Field {
    fn word(self) -> &'static str {
        match self {
            Field::Text => "text",
            Field::MaybeText | Field::Host => "text or null",
            Field::Flag => "true or false",
            Field::MaybeFlag => "true, false or null",
            Field::Texts => "a list of text",
            Field::Scope => "\"project\" or \"workspace\"",
            Field::Object => "a set of fields",
            Field::MaybeCount => "a whole number or null",
        }
    }
}

/// The answer `message` gives to one of this connection's requests: its id and the outcome.
pub(crate) fn answer_of(message: &ServerMessage) -> Option<(&str, Result<Value, String>)> {
    match message {
        // Context Bridge: the prepared packet and its agents, and the answer to a send.
        ServerMessage::ContextPreviewResult {
            request_id,
            packet,
            agents,
        } => Some((
            request_id,
            Ok(json!({ "packet": packet, "agents": agents })),
        )),
        ServerMessage::AgentUiResult {
            request_id,
            session_id,
            accepted,
            ..
        } => Some((
            request_id,
            Ok(json!({ "sessionId": session_id, "accepted": accepted })),
        )),
        // The state the core answers with, as the web's clients keep it (without its kind and id).
        ServerMessage::InstructionsState { request_id, .. }
        | ServerMessage::SuggestionsState { request_id, .. }
        | ServerMessage::SuggestionActResult { request_id, .. }
        | ServerMessage::InboundState { request_id, .. }
        | ServerMessage::InboundActResult { request_id, .. }
        | ServerMessage::MemoryState { request_id, .. }
        | ServerMessage::MemoryFileState { request_id, .. }
        | ServerMessage::ProjectOverview { request_id, .. } => {
            let mut state = serde_json::to_value(message).unwrap_or(Value::Null);
            if let Some(state) = state.as_object_mut() {
                state.remove("type");
                state.remove("requestId");
            }
            Some((request_id, Ok(state)))
        }
        // Settings' pages read these as the core sent them (without their kind and request id).
        ServerMessage::DevicePairCode { request_id, .. }
        | ServerMessage::DeviceListResult { request_id, .. }
        | ServerMessage::PhoneAccessStatus { request_id, .. }
        | ServerMessage::MachineHosts { request_id, .. }
        | ServerMessage::MachineResult { request_id, .. }
        | ServerMessage::AgentModelsList { request_id, .. }
        | ServerMessage::AgentManifestList { request_id, .. }
        | ServerMessage::BrowserHistoryResult { request_id, .. }
        | ServerMessage::BrowserSuggestResult { request_id, .. }
        | ServerMessage::BrowserNotesResult { request_id, .. }
        | ServerMessage::BrowserNotesPictureResult { request_id, .. }
        | ServerMessage::BotsState { request_id, .. }
        | ServerMessage::BotsSecretState { request_id, .. } => {
            let mut state = serde_json::to_value(message).unwrap_or(Value::Null);
            if let Some(state) = state.as_object_mut() {
                state.remove("type");
                state.remove("requestId");
            }
            Some((request_id, Ok(state)))
        }
        ServerMessage::FsBrowseResult {
            request_id,
            path,
            parent,
            entries,
            ..
        } => Some((
            request_id,
            Ok(json!({ "path": path, "parent": parent, "entries": entries })),
        )),
        // A worktree answer keeps its kind: a refusal (`worktree.error`, `dirty` for the checkout's
        // guard) is an answer the screen reads, not a failure of the question.
        ServerMessage::WorktreeListResult { request_id, .. }
        | ServerMessage::WorktreeJobStarted { request_id, .. }
        | ServerMessage::WorktreeDone { request_id, .. }
        | ServerMessage::WorktreeError { request_id, .. } => {
            let mut answer = serde_json::to_value(message).unwrap_or(Value::Null);
            if let Some(answer) = answer.as_object_mut() {
                answer.remove("requestId");
            }
            Some((request_id, Ok(answer)))
        }
        // A Git or review answer: the message's own fields, as the web's store reads them.
        ServerMessage::GitStatusResult { request_id, .. }
        | ServerMessage::GitRefsResult { request_id, .. }
        | ServerMessage::GitDiffResult { request_id, .. }
        | ServerMessage::GitActionResult { request_id, .. }
        | ServerMessage::GitPreviewResult { request_id, .. }
        | ServerMessage::ReviewListResult { request_id, .. }
        | ServerMessage::ReviewCommentResult { request_id, .. }
        | ServerMessage::ReviewDeleteResult { request_id, .. }
        | ServerMessage::ReviewBatchPreviewResult { request_id, .. }
        | ServerMessage::ReviewBatchSendResult { request_id, .. } => {
            let mut answer = serde_json::to_value(message).unwrap_or(Value::Null);
            if let Some(answer) = answer.as_object_mut() {
                answer.remove("requestId");
                answer.remove("type");
            }
            Some((request_id, Ok(answer)))
        }
        ServerMessage::WorkspaceRunStarted {
            request_id,
            session_id,
        } => Some((request_id, Ok(json!({ "sessionId": session_id })))),
        // What the core holds for the Run question to show.
        ServerMessage::WorkspaceRunAsked { request_id, .. } => {
            let mut answer = serde_json::to_value(message).unwrap_or(Value::Null);
            if let Some(answer) = answer.as_object_mut() {
                answer.remove("requestId");
                answer.remove("type");
            }
            Some((request_id, Ok(answer)))
        }
        // A project change a screen asked for (the saved Run commands): the project is in the
        // broadcast the sidebar follows; the answer only says it was taken (not null, which a
        // screen reads as no answer).
        ServerMessage::ProjectUpdated {
            request_id: Some(request_id),
            ..
        } => Some((request_id, Ok(json!({})))),
        // The core sends the project's snapshot to the connection that created it only.
        ServerMessage::WorkspaceSnapshot { request_id, .. } => Some((request_id, Ok(Value::Null))),
        ServerMessage::Error {
            message,
            request_id: Some(id),
            ..
        } => Some((id, Err(message.clone()))),
        _ => None,
    }
}

/// What the window learns.
#[derive(Debug)]
pub enum Update {
    /// The sidebar changed.
    Model(Model),
    /// A launch the user asked for produced this session.
    Launched {
        host_id: String,
        session_id: String,
        provider: String,
    },
    LaunchFailed(String),
    /// A session was asked for on another computer. Nothing says which session is the one just
    /// made (see [`Launch`]), so none is opened; the core lists it once it has activity.
    Requested {
        host_id: String,
    },
    /// A session finished or needs you and the person should hear it.
    Alert(Heard),
    /// The terminal host stopped answering or answers again; the window says so.
    Health(crate::sidebar::Health),
    /// A message for the window's file store (`files::store`): an `fs.*` reply or `fs.changed`.
    Files(Box<ServerMessage>),
    /// An agent's `perch open`: show a file or the changes (`open.request`), without taking focus.
    Open(Box<ServerMessage>),
    /// A lead's suggested-task cards changed (`suggestions.changed`): the window asks again for the
    /// ones it shows.
    Suggestions(String),
    /// What a session holds for its person, or how it takes messages from other sessions, changed
    /// (`inbound.changed`): its chat asks again.
    Inbound(String),
    /// A bot changed, or what one of its sources says is wrong with it (`bots.changed`): Settings > Bots asks
    /// again (`settings-props.js` `useBotsProps`).
    Bots,
    /// A review delivery for the window's Git store (`git::store`), broadcast with no request.
    Review(Box<ServerMessage>),
    /// An agent's command for one of the window's browser pages (`browser.command`).
    Browser(Box<ServerMessage>),
    /// The window's consent link closed while the connection stays: its cards and grants go until it opens again.
    ConsentLost,
    /// The window's consent link to the checked core heard from it (`listener_is_core`): Stop reaches the core.
    ConsentLinked,
}

/// Whether the window's file store reads `message`. `fs.browse` stays a screen's question.
fn for_files(message: &ServerMessage) -> bool {
    use ServerMessage as M;
    matches!(
        message,
        M::FsTreeResult { .. }
            | M::FsSearchResult { .. }
            | M::FsExtractResult { .. }
            | M::FsReadResult { .. }
            | M::FsPreviewResult { .. }
            | M::FsMutateResult { .. }
            | M::FsWriteResult { .. }
            | M::FsBufferListResult { .. }
            | M::FsBufferResult { .. }
            | M::FsBufferCloseResult { .. }
            | M::FsChanged { .. }
            | M::FsError { .. }
    )
}

/// A launch on the core's own computer, waiting for the core to say it worked.
///
/// The core answers `session.create` with `session.created`, which names no request, and a
/// session created on a remote computer is broadcast to every viewer. A `session.created` is
/// therefore only a candidate. The provider is then started in it under this launch's own request
/// id, and the core refuses that for any session that lives on another computer, so only a session
/// this connection made on the core's own computer is ever opened. Nothing is guessed: a launch
/// that cannot be confirmed fails and opens nothing.
struct Launch {
    host_id: String,
    provider: String,
    /// The request id the provider start travels under.
    open_id: String,
    /// The candidate, once a `session.created` arrived.
    session: Option<String>,
    deadline: Instant,
}

/// What a message changes in a launch: frames to send, and how it ended, if it did.
#[derive(Default)]
struct Step {
    send: Vec<Value>,
    done: Option<Update>,
}

impl Launch {
    fn new(host_id: String, provider: String, open_id: String) -> Self {
        Self {
            host_id,
            provider,
            open_id,
            session: None,
            deadline: Instant::now() + REPLY_TIMEOUT,
        }
    }

    fn fail(message: String) -> Step {
        Step {
            done: Some(Update::LaunchFailed(message)),
            ..Step::default()
        }
    }

    fn on_message(&mut self, message: &ServerMessage) -> Step {
        match (&self.session, message) {
            (None, ServerMessage::SessionCreated { session_id }) => {
                self.session = Some(session_id.clone());
                Step {
                    send: vec![open_frame(
                        &self.open_id,
                        session_id,
                        &self.provider,
                        80,
                        24,
                    )],
                    done: None,
                }
            }
            // The core refuses some creates (a folder it was not given) with an error that
            // names no request.
            (
                None,
                ServerMessage::Error {
                    message,
                    request_id: None,
                    ..
                },
            ) => Self::fail(format!("the core refused the request: {message}")),
            (
                Some(session_id),
                ServerMessage::AgentTerminalOpened {
                    request_id, status, ..
                },
            ) if *request_id == self.open_id => {
                if status.key.session_id != *session_id {
                    return Self::fail("the core started a different session".into());
                }
                Step {
                    send: vec![release_frame(session_id, &self.provider, &self.open_id)],
                    done: Some(Update::Launched {
                        host_id: self.host_id.clone(),
                        session_id: session_id.clone(),
                        provider: self.provider.clone(),
                    }),
                }
            }
            (
                Some(_),
                ServerMessage::Error {
                    message,
                    request_id: Some(id),
                    ..
                },
            ) if *id == self.open_id => {
                Self::fail(format!("the core could not start it: {message}"))
            }
            _ => Step::default(),
        }
    }
}

/// Follow the core until the window is gone: show what it says, and after a drop find it again
/// with `locate` (a restarted core has a new port and token) every `retry`. A launch is sent
/// once; it is never repeated after a reconnect, and a drop shows state as unknown rather than
/// as exited.
pub async fn follow(
    mut locate: impl FnMut() -> Result<Core>,
    mut commands: UnboundedReceiver<Command>,
    updates: UnboundedSender<Update>,
    retry: Duration,
) {
    let mut state = State::default();
    let mut shown = None;
    loop {
        // ponytail: a fixed delay between attempts; back off if a dead core ever gets hammered.
        let ended = attempt(&mut locate, &mut state, &mut shown, &mut commands, &updates).await;
        let Err(error) = ended else { return };
        // The connection and its consent link went: the window's Allows, cards and grants go now, before the next
        // connection says anything (whatever answers next may not be this core).
        if updates.unbounded_send(Update::ConsentLost).is_err() {
            return;
        }
        state.disconnect(Some(format!("{error:#}")));
        if !publish(&state, &mut shown, &updates) {
            return;
        }
        tokio::time::sleep(retry).await;
    }
}

/// Find the core, connect and follow it: `Ok` when the window closed, `Err` for why it is not
/// being followed (not found, refused, or dropped).
async fn attempt(
    locate: &mut impl FnMut() -> Result<Core>,
    state: &mut State,
    shown: &mut Option<Model>,
    commands: &mut UnboundedReceiver<Command>,
    updates: &UnboundedSender<Update>,
) -> Result<()> {
    let core = locate()?;
    let connection = core.connect().await?;
    state.core_url = Some(core.base_url());
    let mut launch = None;
    let ended = live(
        connection,
        core.consent
            .as_ref()
            .map(|(path, pid)| (path.as_path(), *pid)),
        state,
        shown,
        commands,
        updates,
        &mut launch,
    )
    .await;
    if launch.is_some() && ended.is_err() {
        // The core may or may not have made the session; it is never started again.
        let lost = Update::LaunchFailed("the connection to the core dropped".into());
        let _ = updates.unbounded_send(lost);
    }
    ended
}

/// Send the model if it changed. False once the window is gone.
fn publish(state: &State, shown: &mut Option<Model>, updates: &UnboundedSender<Update>) -> bool {
    let model = state.model();
    if shown.as_ref() == Some(&model) {
        return !updates.is_closed();
    }
    *shown = Some(model.clone());
    updates.unbounded_send(Update::Model(model)).is_ok()
}

/// The next command: one carried over from before the connection first, then the window's.
async fn next_command(
    carried: &mut std::collections::VecDeque<Command>,
    commands: &mut UnboundedReceiver<Command>,
) -> Option<Command> {
    match carried.pop_front() {
        Some(command) => Some(command),
        None => commands.next().await,
    }
}

/// One connection's life: `Ok` when the window closed, `Err` when the socket dropped. Requests
/// never wait for their answer here: a launch is a small state machine fed by the same frames
/// as everything else, so the sidebar keeps following the core while one is in flight.
async fn live(
    mut connection: Connection,
    consent_socket: Option<(&std::path::Path, u32)>,
    state: &mut State,
    shown: &mut Option<Model>,
    commands: &mut UnboundedReceiver<Command>,
    updates: &UnboundedSender<Update>,
    launch: &mut Option<Launch>,
) -> Result<()> {
    state.connect();
    // What the window asked while no connection was up: what changes something is refused (it
    // was asked of a core that may not be this one), the rest is done now.
    let mut carried = std::collections::VecDeque::new();
    while let Ok(command) = commands.try_recv() {
        if command.changes_state() {
            command.refuse(NOT_CONNECTED);
        } else {
            carried.push_back(command);
        }
    }
    // The requests waiting on an answer, by id; they go with the connection.
    let mut pending: HashMap<String, Answer> = HashMap::new();
    // Chats' exchanges, by [`exchange_key`], until the core answers.
    let mut exchanges: HashMap<String, Answer> = HashMap::new();
    // The window's consent link, open while this core takes consent and lets this process answer.
    let mut consent: Option<ConsentLink> = None;
    // The window was told the link is up (`Update::ConsentLinked`).
    let mut consent_told = false;
    // When to open it again after it closed or could not open, and the wait that came before.
    let mut consent_retry: Option<tokio::time::Instant> = None;
    let mut consent_wait = std::time::Duration::ZERO;
    connection.send(json!({"type": "session.list"})).await?;
    connection.request(&Request::Projects(LOCAL.into())).await?;
    let providers = Request::Providers(LOCAL.into());
    let id = connection.request(&providers).await?;
    state.asked(&providers, &id);
    // `keys.json` rides on the mods state.
    connection.request(&Request::Mods).await?;
    // What the window was showing is viewed again, so the core still counts it as read.
    if let Some(id) = state.viewing() {
        connection.send(subscribe_frame(id)).await?;
    }
    loop {
        let deadline = launch.as_ref().map(|l| l.deadline);
        let expired = async {
            match deadline {
                Some(at) => tokio::time::sleep_until(at).await,
                None => std::future::pending().await,
            }
        };
        tokio::select! {
            message = connection.next() => {
                let message = message?;
                if for_files(&message)
                    && updates.unbounded_send(Update::Files(Box::new(message.clone()))).is_err()
                {
                    return Ok(());
                }
                if matches!(message, ServerMessage::OpenRequest { .. })
                    && updates.unbounded_send(Update::Open(Box::new(message.clone()))).is_err()
                {
                    return Ok(());
                }
                if let ServerMessage::SuggestionsChanged { session_id } = &message {
                    if updates.unbounded_send(Update::Suggestions(session_id.clone())).is_err() {
                        return Ok(());
                    }
                }
                if let ServerMessage::InboundChanged { session_id } = &message {
                    if updates.unbounded_send(Update::Inbound(session_id.clone())).is_err() {
                        return Ok(());
                    }
                }
                if matches!(message, ServerMessage::BotsChanged {})
                    && updates.unbounded_send(Update::Bots).is_err()
                {
                    return Ok(());
                }
                if matches!(message, ServerMessage::ReviewBatchDelivery { .. })
                    && updates.unbounded_send(Update::Review(Box::new(message.clone()))).is_err()
                {
                    return Ok(());
                }
                // Consent cards and grants, agents' commands for this window's pages, Stop's marker, the pages agents
                // open and what they did come only over the checked consent link, never the WebSocket: a process
                // relaying it can neither send them nor hide them.
                if matches!(message, ServerMessage::ServerInfo { .. })
                    && updates.unbounded_send(Update::Browser(Box::new(message.clone()))).is_err()
                {
                    return Ok(());
                }
                if let ServerMessage::ServerInfo { capabilities, .. } = &message {
                    // This window shows agents' consent cards (`browser_consent.rs`) and reports its pages on every
                    // connection, over the consent socket of a core it found in `core.json`.
                    if capabilities.iter().any(|c| c == perch_core::agent_consent::CAPABILITY) {
                        consent_retry = None;
                        consent_told = false;
                        consent = match consent_socket {
                            Some((path, pid)) => ConsentLink::open(path, pid, &pages_of(state))
                                .await
                                .map_err(|error| eprintln!("perch-native: no consent cards: {error:#}"))
                                .ok(),
                            None => None,
                        };
                        if consent.is_none() && consent_socket.is_some() {
                            consent_wait = consent_backoff(false, std::time::Duration::ZERO);
                            consent_retry = Some(tokio::time::Instant::now() + consent_wait);
                        }
                    }
                }
                if let Some((id, outcome)) = answer_of(&message) {
                    if let Some(reply) = pending.remove(id) {
                        let _ = reply.send(outcome);
                    }
                }
                if !exchanges.is_empty() {
                    if let Some((key, whole)) = exchanged(&message) {
                        if let Some(reply) = exchanges.remove(&key) {
                            let _ = reply.send(Ok(whole));
                        }
                    }
                }
                if let Some(step) = launch.as_mut().map(|l| l.on_message(&message)) {
                    for frame in step.send {
                        connection.send(frame).await?;
                    }
                    if let Some(update) = step.done {
                        *launch = None;
                        if updates.unbounded_send(update).is_err() {
                            return Ok(());
                        }
                    }
                }
                for ask in state.apply(&message) {
                    let id = connection.request(&ask).await?;
                    state.asked(&ask, &id);
                }
                for alert in state.take_alerts() {
                    if updates.unbounded_send(Update::Alert(alert)).is_err() {
                        return Ok(());
                    }
                }
                if let Some(health) = state.take_health() {
                    if updates.unbounded_send(Update::Health(health)).is_err() {
                        return Ok(());
                    }
                }
            }
            message = ConsentLink::next(&mut consent) => match message {
                Some(message) => {
                    if !std::mem::replace(&mut consent_told, true)
                        && updates.unbounded_send(Update::ConsentLinked).is_err()
                    {
                        return Ok(());
                    }
                    if updates.unbounded_send(Update::Browser(Box::new(message))).is_err() {
                        return Ok(());
                    }
                }
                // The core closed it: this process may not answer, or the core is going. Its cards go, and it is
                // opened again a little later.
                None => {
                    let heard = consent.take().is_some_and(|link| link.heard);
                    consent_told = false;
                    if heard && updates.unbounded_send(Update::ConsentLost).is_err() {
                        return Ok(());
                    }
                    consent_wait = consent_backoff(heard, consent_wait);
                    consent_retry = Some(tokio::time::Instant::now() + consent_wait);
                }
            },
            _ = until(consent_retry) => {
                consent_retry = None;
                if let Some((path, pid)) = consent_socket {
                    match ConsentLink::open(path, pid, &pages_of(state)).await {
                        Ok(link) => consent = Some(link),
                        Err(_) => {
                            consent_wait = consent_backoff(false, consent_wait);
                            consent_retry = Some(tokio::time::Instant::now() + consent_wait);
                        }
                    }
                }
            }
            command = next_command(&mut carried, commands) => match command {
                None => return Ok(()),
                Some(Command::ShowTerminals(show)) => state.show_terminals = show,
                Some(Command::WindowActive(active)) => state.set_window_active(active),
                Some(Command::View(id)) => {
                    connection.send(subscribe_frame(&id)).await?;
                    state.view(&id);
                }
                Some(Command::Rename { session_id, title }) => {
                    connection.send(rename_frame(&session_id, &title)).await?;
                }
                Some(Command::PinWorkspace { workspace_id, pinned }) => {
                    let id = connection.request_id();
                    connection.send(pin_frame(&id, &workspace_id, pinned)).await?;
                }
                Some(Command::UpdateSettings(patch)) => {
                    connection.send(settings_frame(patch)).await?;
                }
                Some(Command::InboundMode { session_id, mode }) => {
                    let id = connection.request_id();
                    connection.send(inbound_mode_frame(&id, &session_id, &mode)).await?;
                }
                Some(Command::DeleteSession { session_id, stop_sub_sessions }) => {
                    connection.send(delete_frame(&session_id, stop_sub_sessions)).await?;
                }
                Some(Command::SetOrder { host_id, projects, sessions }) => {
                    state.set_order(&host_id, projects.clone(), sessions.clone());
                    let id = connection.request_id();
                    connection.send(order_frame(&id, &host_id, projects, sessions)).await?;
                }
                Some(Command::RenameProject { project_id, name }) => {
                    let id = connection.request_id();
                    let name = json!({ "name": name });
                    connection.send(id_frame("project.rename", &id, "projectId", &project_id, name)).await?;
                }
                Some(Command::RemoveProject { project_id }) => {
                    let id = connection.request_id();
                    connection.send(id_frame("project.remove", &id, "projectId", &project_id, json!({}))).await?;
                }
                Some(Command::CreateProject { host_id, path, name }) => {
                    let id = connection.request_id();
                    connection.send(create_project_frame(&id, &host_id, &path, name.as_deref())).await?;
                }
                Some(Command::RenameWorkspace { workspace_id, name }) => {
                    let id = connection.request_id();
                    let name = json!({ "name": name });
                    connection.send(id_frame("workspace.rename", &id, "workspaceId", &workspace_id, name)).await?;
                }
                Some(Command::HideWorkspace { workspace_id, hidden }) => {
                    let id = connection.request_id();
                    let hidden = json!({ "hidden": hidden });
                    connection.send(id_frame("workspace.visibility", &id, "workspaceId", &workspace_id, hidden)).await?;
                }
                Some(Command::RestoreWorkspace { workspace_id }) => {
                    let id = connection.request_id();
                    connection.send(id_frame("workspace.restore", &id, "workspaceId", &workspace_id, json!({}))).await?;
                }
                Some(Command::WorktreeJob { verb, job_id }) => {
                    connection.send(json!({"type": format!("worktree.job.{verb}"), "jobId": job_id})).await?;
                }
                Some(Command::RefreshHost(host_id)) => {
                    let ask = Request::Workspaces(host_id);
                    let id = connection.request(&ask).await?;
                    state.asked(&ask, &id);
                }
                Some(Command::UsageGet { force }) => {
                    connection.send(json!({"type": "usage.get", "force": force})).await?;
                }
                // Consent and pages' answers go only over the consent link; without one, this window answers nothing.
                Some(Command::Send(frame)) if on_link(&frame) => {
                    if let Some(link) = consent.as_mut() {
                        // A write that failed: the read side hears the close and opens it again.
                        let _ = link.send(&frame).await;
                    }
                }
                Some(Command::Send(frame)) => {
                    connection.send(frame).await?;
                }
                Some(Command::BrowserPages(frame)) => {
                    if let Some(link) = consent.as_mut() {
                        let _ = link.send(&frame).await;
                    }
                    state.browser_pages = Some(frame);
                }
                Some(Command::Ask { mut frame, reply }) => {
                    // A Run names its own id: its question and its confirmation share it, as
                    // the core holds the Run under it (`workspace.run.ask`).
                    let id = match frame["requestId"].as_str() {
                        Some(id) => id.to_owned(),
                        None => connection.request_id(),
                    };
                    frame["requestId"] = json!(id);
                    connection.send(frame).await?;
                    pending.insert(id, reply);
                }
                Some(Command::Exchange { mut frame, reply }) => {
                    let id = connection.request_id();
                    let key = exchange_key(&frame, &id);
                    if frame["type"] != "commands.list" {
                        frame["requestId"] = json!(id);
                    }
                    connection.send(frame).await?;
                    exchanges.insert(key, reply);
                }
                Some(Command::AddProject { host_id, path, name, reply }) => {
                    let id = connection.request_id();
                    connection
                        .send(create_project_frame(&id, &host_id, &path, name.as_deref()))
                        .await?;
                    pending.insert(id, reply);
                }
                Some(Command::UsageRedeemReset { account_id }) => {
                    state.clear_redeem_result();
                    connection
                        .send(json!({"type": "usage.redeemReset", "accountId": account_id}))
                        .await?;
                }
                Some(Command::SetHostEnabled { host_id, enabled }) => {
                    if let Some(frame) = state.host_enabled_frame(&host_id, enabled) {
                        connection.send(frame).await?;
                    }
                }
                Some(Command::Launch { host_id, cwd, provider }) => {
                    let update = if host_id != LOCAL {
                        connection.send(create_frame(cwd.as_deref(), Some(&host_id))).await?;
                        Update::Requested { host_id }
                    } else if launch.is_some() {
                        Update::LaunchFailed("a session is already starting".into())
                    } else {
                        connection.send(create_frame(cwd.as_deref(), None)).await?;
                        let open_id = connection.request_id();
                        *launch = Some(Launch::new(host_id, provider, open_id));
                        // Nothing to tell the window yet.
                        continue;
                    };
                    if updates.unbounded_send(update).is_err() {
                        return Ok(());
                    }
                }
            },
            _ = expired => {
                *launch = None;
                let late = Update::LaunchFailed("the core did not answer in time".into());
                if updates.unbounded_send(late).is_err() {
                    return Ok(());
                }
            }
        }
        if !publish(state, shown, updates) {
            return Ok(());
        }
    }
}

fn subscribe_frame(session_id: &str) -> Value {
    json!({"type": "session.subscribe", "sessionId": session_id})
}

fn rename_frame(session_id: &str, title: &str) -> Value {
    json!({"type": "session.rename", "sessionId": session_id, "title": title})
}

fn pin_frame(request_id: &str, workspace_id: &str, pinned: bool) -> Value {
    json!({"type": "workspace.pin", "requestId": request_id, "workspaceId": workspace_id,
           "pinned": pinned})
}

fn inbound_mode_frame(request_id: &str, session_id: &str, mode: &str) -> Value {
    json!({"type": "inbound.act", "requestId": request_id, "sessionId": session_id,
           "action": "set_mode", "mode": mode})
}

/// `hostId` is left out for the core's own computer, as the web client does.
fn order_frame(
    request_id: &str,
    host_id: &str,
    projects: Option<Vec<String>>,
    sessions: Option<Vec<String>>,
) -> Value {
    let mut frame = json!({"type": "workspace.order.set", "requestId": request_id});
    if host_id != LOCAL {
        frame["hostId"] = json!(host_id);
    }
    if let Some(projects) = projects {
        frame["projects"] = json!(projects);
    }
    if let Some(sessions) = sessions {
        frame["sessions"] = json!(sessions);
    }
    frame
}

/// A `kind` request about one project or workspace (`key`: `projectId`, `workspaceId`), with the
/// fields of `extra`.
fn id_frame(kind: &str, request_id: &str, key: &str, id: &str, extra: Value) -> Value {
    let mut frame = json!({"type": kind, "requestId": request_id, key: id});
    if let (Some(frame), Value::Object(extra)) = (frame.as_object_mut(), extra) {
        frame.extend(extra);
    }
    frame
}

fn create_project_frame(request_id: &str, host_id: &str, path: &str, name: Option<&str>) -> Value {
    let mut frame = json!({"type": "project.create", "requestId": request_id, "path": path});
    if host_id != LOCAL {
        frame["hostId"] = json!(host_id);
    }
    if let Some(name) = name {
        frame["name"] = json!(name);
    }
    frame
}

fn delete_frame(session_id: &str, stop_sub_sessions: bool) -> Value {
    let mut frame = json!({"type": "session.delete", "sessionId": session_id});
    if stop_sub_sessions {
        frame["stopSubSessions"] = Value::Bool(true);
    }
    frame
}

fn settings_frame(patch: Value) -> Value {
    json!({"type": "settings.update", "patch": patch})
}

fn create_frame(cwd: Option<&str>, host_id: Option<&str>) -> Value {
    json!({"type": "session.create", "cwd": cwd, "hostId": host_id})
}

fn open_frame(request_id: &str, session_id: &str, provider: &str, cols: u16, rows: u16) -> Value {
    json!({"type": "agent.terminal.open", "requestId": request_id, "sessionId": session_id,
           "providerId": provider, "viewId": request_id, "cols": cols, "rows": rows})
}

fn release_frame(session_id: &str, provider: &str, view_id: &str) -> Value {
    json!({"type": "agent.terminal.release", "sessionId": session_id,
           "providerId": provider, "viewId": view_id})
}

/// `hostId` is left out for the core's own computer, as the web client does.
fn request_frame(request_id: &str, request: &Request) -> Value {
    let host = |host: &str| (host != LOCAL).then(|| host.to_string());
    match request {
        Request::Mods => json!({"type": "mods.list", "requestId": request_id}),
        Request::Attention => json!({"type": "attention.list"}),
        Request::Bots => json!({"type": "bots.list", "requestId": request_id}),
        Request::Projects(h) => {
            json!({"type": "project.list", "requestId": request_id, "hostId": host(h)})
        }
        Request::Providers(h) => {
            json!({"type": "agent.manifest.list", "requestId": request_id, "hostId": host(h)})
        }
        Request::Workspaces(h) => {
            json!({"type": "workspace.snapshot", "requestId": request_id, "hostId": host(h)})
        }
    }
}

#[cfg(test)]
fn acquire_frame(request_id: &str, session_id: &str, workspace_id: &str, channel: &str) -> Value {
    acquire_frame_as(
        request_id,
        session_id,
        TERMINAL_PROVIDER,
        workspace_id,
        channel,
        true,
    )
}

fn acquire_frame_as(
    request_id: &str,
    session_id: &str,
    provider: &str,
    workspace_id: &str,
    channel: &str,
    if_unowned: bool,
) -> Value {
    json!({"type": "agent.control.acquire", "requestId": request_id, "sessionId": session_id,
           "workspaceId": workspace_id, "agentId": provider, "channel": channel,
           "ifUnowned": if_unowned})
}

fn input_frame(terminal_id: &str, generation: u64, data: &str) -> Value {
    json!({"type": "terminal.input", "terminalId": terminal_id, "data": data, "generation": generation})
}

fn shared_input_frame(terminal_id: &str, data: &str) -> Value {
    json!({"type": "terminal.input", "terminalId": terminal_id, "data": data, "shared": true})
}

fn resize_frame(terminal_id: &str, generation: u64, cols: u16, rows: u16) -> Value {
    json!({"type": "terminal.resize", "terminalId": terminal_id, "cols": cols, "rows": rows,
           "generation": generation})
}

#[cfg(test)]
mod tests {
    use super::*;
    use perch_core::protocol::ClientMessage;

    /// A Context Bridge preview and send, as the terminal's capture builds them.
    fn context_frames() -> (Value, Value) {
        use crate::terminal::context::{Capture, Place, CAPABILITY};
        let place = Place {
            capabilities: vec![CAPABILITY.into()],
            workspace_id: Some("w".into()),
            local: true,
            ..Default::default()
        };
        let mut capture = Capture::new(&place, "s", "output", "op".into()).unwrap();
        (
            capture.preview_request("r", "why?").unwrap(),
            capture
                .send_request("r2", "why?", "digest", "agent")
                .unwrap(),
        )
    }

    #[test]
    fn a_screens_questions_are_the_cores_messages() {
        let asks = [
            ("fs.browse", json!({"hostId": "local"})),
            ("fs.browse", json!({"hostId": "build-box", "path": "/tmp"})),
            ("instructions.get", json!({"scope": "project", "id": "p"})),
            (
                "instructions.set",
                json!({"scope": "workspace", "id": "w", "text": "t", "folders": ["/a"]}),
            ),
            ("memory.list", json!({"projectId": "p"})),
            ("project.overview.get", json!({"projectId": "p"})),
            ("device.list", json!({})),
            ("device.pair.start", json!({})),
            ("device.pair.cancel", json!({})),
            ("device.revoke", json!({"deviceId": "d"})),
            ("phone.access.get", json!({})),
            ("machine.hosts", json!({})),
            ("machine.probe", json!({"sshHost": "box"})),
            ("machine.install", json!({"sshHost": "box"})),
            ("agent.models.list", json!({})),
            ("agent.manifest.list", json!({"hostId": "build-box"})),
            (
                "agent.provider.configure",
                json!({"hostId": "local", "providerId": "claude", "enabled": false, "isDefault": null}),
            ),
            ("memory.get", json!({"projectId": "p", "name": "a.md"})),
            (
                "memory.set",
                json!({"projectId": "p", "name": "a.md", "text": "t"}),
            ),
            (
                "memory.set",
                json!({"projectId": "p", "name": "a.md", "text": "t", "baseRevision": "r1"}),
            ),
            (
                "memory.delete",
                json!({"projectId": "p", "name": "a.md", "baseRevision": "r1"}),
            ),
            ("memory.enable", json!({"projectId": "p", "enabled": false})),
            (
                "worktree.list",
                json!({"hostId": "local", "repoPath": "/r"}),
            ),
            (
                "worktree.create",
                json!({"hostId": "build-box", "repoPath": "/r", "branch": "", "newBranch": true,
                    "name": "Fix it", "startFrom": null, "path": null, "parentWorkspaceId": "w"}),
            ),
            (
                "worktree.job.start",
                json!({"repoPath": "/r", "branch": "a", "newBranch": false, "path": "/wt/a",
                    "name": "Task", "startFrom": null, "parentWorkspaceId": null}),
            ),
            (
                "worktree.remove",
                json!({"hostId": "local", "repoPath": "/r", "path": "/wt/a", "force": true,
                    "deleteBranch": false}),
            ),
            (
                "worktree.branch.delete",
                json!({"hostId": "local", "repoPath": "/r", "branch": "a", "expectedHead": "c1"}),
            ),
            ("bots.list", json!({})),
            (
                "bots.save",
                json!({"bot": {"name": "Triage", "projectId": "p", "agent": "claude",
                    "sources": [{"kind": "telegram"}], "allowlist": [{"source": "telegram", "userId": "42"}]}}),
            ),
            (
                "bots.secret.set",
                json!({"botId": "b", "source": "telegram", "slot": "botToken", "value": "t"}),
            ),
            (
                "bots.secret.set",
                json!({"botId": "b", "source": "telegram", "slot": "botToken", "value": null}),
            ),
            ("bots.start", json!({"botId": "b"})),
            (
                "bots.home.import",
                json!({"botId": "b", "file": "soul", "text": "I answer in haiku."}),
            ),
            (
                "bots.stop",
                json!({"botId": "b", "stopSubSessions": true, "subSessions": 2}),
            ),
            (
                "bots.delete",
                json!({"botId": "b", "stopSubSessions": false}),
            ),
        ];
        assert!(ask_frame("bots.save", &json!({"bot": "Triage"})).is_err());
        for (kind, args) in asks {
            let mut frame = ask_frame(kind, &args).unwrap();
            frame["requestId"] = json!("r");
            serde_json::from_value::<ClientMessage>(frame.clone())
                .unwrap_or_else(|e| panic!("{frame}: {e}"));
        }
        assert_eq!(
            ask_frame("fs.browse", &json!({"hostId": "local"})).unwrap(),
            json!({"type": "fs.browse"}),
            "this computer is left out"
        );
        // A change the core answers with a broadcast is checked as the core reads it.
        for (kind, args) in [
            (
                "settings.update",
                json!({"patch": {"terminalScrollback": 5000, "defaultCwd": null}}),
            ),
            (
                "hosts.upsert",
                json!({"host": {"id": "h", "name": "Box", "sshHost": "box", "remotePort": 7788, "enabled": true}}),
            ),
            ("hosts.delete", json!({"id": "h"})),
            ("browser.history.clear", json!({})),
        ] {
            let frame = send_frame(kind, &args).unwrap_or_else(|e| panic!("{kind}: {e}"));
            serde_json::from_value::<ClientMessage>(frame.clone())
                .unwrap_or_else(|e| panic!("{frame}: {e}"));
        }
        assert!(send_frame(
            "settings.update",
            &json!({"patch": {"terminalScrollback": "lots"}})
        )
        .is_err());
        assert!(send_frame("hosts.upsert", &json!({"host": {"id": 3}})).is_err());
        assert!(send_frame("session.delete", &json!({"sessionId": "s"})).is_err());
        // Only the questions listed, with their fields as the core takes them.
        assert!(ask_frame("session.delete", &json!({"sessionId": "s"})).is_err());
        assert!(
            ask_frame(
                "workspace.run",
                &json!({"workspaceId": "w", "command": "sh"})
            )
            .is_err(),
            "a screen never runs a program"
        );
        assert!(
            ask_frame(
                "workspace.run.ask",
                &json!({"workspaceId": "w", "command": "sh"})
            )
            .is_err(),
            "nor asks the core to hold one"
        );
        assert!(ask_frame("instructions.get", &json!({"scope": "host", "id": "p"})).is_err());
        assert!(ask_frame("memory.enable", &json!({"projectId": "p", "enabled": "no"})).is_err());
        assert!(ask_frame(
            "worktree.remove",
            &json!({"repoPath": "/r", "path": "/wt/a", "force": "yes", "deleteBranch": false})
        )
        .is_err());
        // A background create is this computer's own: it takes no computer.
        let frame = ask_frame(
            "worktree.job.start",
            &json!({"hostId": "buildbox", "repoPath": "/r", "branch": "a", "newBranch": true}),
        )
        .unwrap();
        assert_eq!(
            frame,
            json!({"type": "worktree.job.start", "repoPath": "/r", "branch": "a", "newBranch": true})
        );
        assert!(ask_frame("worktree.job.start", &json!({"repoPath": "/r"})).is_err());
        assert!(ask_frame(
            "instructions.set",
            &json!({"scope": "project", "id": "p", "text": "t", "folders": [1]})
        )
        .is_err());
    }

    #[test]
    fn a_listing_or_a_refusal_answers_the_request_it_names() {
        let message = |frame: Value| serde_json::from_value::<ServerMessage>(frame).unwrap();
        let listing = message(
            json!({"type": "fs.browse.result", "requestId": "b1", "hostId": "local",
            "path": "/home/dev", "parent": "/home", "home": "/home/dev",
            "entries": [{"name": "code", "path": "/home/dev/code", "isGitRepo": true}]}),
        );
        // A saved project is an answer a screen can tell from none.
        let saved = message(json!({"type": "project.updated", "requestId": "native-9",
            "snapshotEpoch": "e", "snapshotRevision": 2,
            "project": {"id": "p", "hostId": "local", "name": "Work", "path": "/work",
                "favorite": false, "createdAt": 0, "updatedAt": 0}}));
        let (id, answer) = answer_of(&saved).expect("a save answers");
        assert_eq!((id, answer), ("native-9", Ok(json!({}))));
        let (id, answer) = answer_of(&listing).expect("a listing answers");
        assert_eq!(id, "b1");
        assert_eq!(
            answer.unwrap(),
            json!({"path": "/home/dev", "parent": "/home",
                "entries": [{"name": "code", "path": "/home/dev/code", "isGitRepo": true}]})
        );
        let refused =
            message(json!({"type": "error", "requestId": "p1", "message": "not a directory"}));
        let (id, answer) = answer_of(&refused).expect("a refusal answers");
        assert_eq!((id, answer), ("p1", Err("not a directory".to_string())));
        // An error for no request answers nothing.
        assert!(answer_of(&message(json!({"type": "error", "message": "x"}))).is_none());
        // A state is answered as the web's client keeps it.
        let state = message(
            json!({"type": "instructions.state", "requestId": "i1", "scope": "project",
            "id": "p", "text": "t", "folders": [], "revision": 2, "maxChars": 100}),
        );
        let (id, answer) = answer_of(&state).expect("a state answers");
        assert_eq!(id, "i1");
        assert_eq!(
            answer.unwrap(),
            json!({"scope": "project", "id": "p", "text": "t", "folders": [], "revision": 2, "maxChars": 100})
        );
        // A worktree refusal is an answer the screen reads (the dirty guard), with its kind.
        let dirty = message(
            json!({"type": "worktree.error", "requestId": "t1", "hostId": "local",
            "message": "contains modified files", "dirty": true}),
        );
        let (id, answer) = answer_of(&dirty).expect("a worktree refusal answers");
        assert_eq!(id, "t1");
        assert_eq!(
            answer.unwrap(),
            json!({"type": "worktree.error", "hostId": "local", "message": "contains modified files",
                "dirty": true})
        );
        // A background create's acceptance answers its start, with the job.
        let started = message(
            json!({"type": "worktree.job.started", "requestId": "j1", "job": {"jobId": "job-1",
            "repoPath": "/r", "branch": "a", "path": "/wt/a", "status": "running",
            "phase": "Checking out", "startedAt": 1}}),
        );
        let (id, answer) = answer_of(&started).expect("an acceptance answers");
        assert_eq!(id, "j1");
        let answer = answer.unwrap();
        assert_eq!(answer["type"], "worktree.job.started");
        assert_eq!(answer["job"]["path"], "/wt/a");
    }

    #[test]
    fn a_pin_frame_is_the_cores_workspace_pin() {
        for pinned in [true, false] {
            let message: ClientMessage =
                serde_json::from_value(pin_frame("r", "w1", pinned)).unwrap();
            assert!(
                matches!(&message, ClientMessage::WorkspacePin { request_id, workspace_id, pinned: p }
                    if request_id == "r" && workspace_id == "w1" && *p == pinned),
                "{message:?}"
            );
        }
    }

    #[test]
    fn frames_match_the_core_protocol() {
        for frame in [
            json!({"type": "project.list", "requestId": "r"}),
            json!({"type": "session.list"}),
            create_frame(None, None),
            create_frame(Some("/tmp"), Some("build-box")),
            // The terminal and every agent the core lists start the same way.
            open_frame("r", "s", TERMINAL_PROVIDER, 80, 24),
            open_frame("r", "s", "claude", 80, 24),
            release_frame("s", "claude", "r"),
            request_frame("r", &Request::Attention),
            request_frame("r", &Request::Mods),
            rename_frame("s", "a new title"),
            pin_frame("r", "w", true),
            inbound_mode_frame("r", "s", "hold"),
            delete_frame("s", false),
            delete_frame("s", true),
            order_frame("r", LOCAL, Some(vec!["p".into()]), None),
            order_frame("r", "build-box", None, Some(vec!["s".into(), "t".into()])),
            create_project_frame("r", LOCAL, "/work", None),
            create_project_frame("r", "build-box", "/work", Some("Work")),
            id_frame(
                "project.rename",
                "r",
                "projectId",
                "p",
                json!({"name": "n"}),
            ),
            id_frame("project.remove", "r", "projectId", "p", json!({})),
            id_frame(
                "workspace.rename",
                "r",
                "workspaceId",
                "w",
                json!({"name": "n"}),
            ),
            id_frame(
                "workspace.visibility",
                "r",
                "workspaceId",
                "w",
                json!({"hidden": true}),
            ),
            id_frame("workspace.restore", "r", "workspaceId", "w", json!({})),
            settings_frame(json!({"terminalScrollback": 5000})),
            settings_frame(json!({"terminalLoginShell": true, "droppedPathDoubleQuotes": false})),
            request_frame("r", &Request::Projects(LOCAL.into())),
            request_frame("r", &Request::Projects("build-box".into())),
            request_frame("r", &Request::Providers("build-box".into())),
            request_frame("r", &Request::Workspaces(LOCAL.into())),
            request_frame("r", &Request::Workspaces("build-box".into())),
            subscribe_frame("s"),
            acquire_frame("r", "s", "w", "input"),
            acquire_frame("r", "s", "w", "resize"),
            input_frame("t", 1, "echo hi\n"),
            resize_frame("t", 1, 100, 30),
            release_frame("s", TERMINAL_PROVIDER, "r"),
            context_frames().0,
            context_frames().1,
            send_frame("storage.scan", &json!({})).unwrap(),
            send_frame("storage.cancel", &json!({})).unwrap(),
            send_frame("storage.clean", &json!({"ids": ["a", "b"]})).unwrap(),
            consent_watch_frame(),
            consent_answer_frame("r", "allow"),
            consent_answer_frame("r", "not_now"),
            consent_end_project_frame("p"),
            consent_revoke_frame(Some("s")),
            consent_revoke_frame(None),
            browser_pages_frame(&[perch_core::protocol::BrowserPageReport {
                key: "w\n\0browser\nhttp://localhost:3000/".into(),
                workspace_id: "w".into(),
                url: "http://localhost:3000/".into(),
                title: "Dev".into(),
                on_screen: true,
                focused_at: Some(1),
                engine: Some("webkit".into()),
                live: true,
                opener: None,
            }]),
            browser_pages_frame(&[]),
            browser_result_frame("r", Ok(json!({"ok": true}))),
            browser_result_frame("r", Err("page_not_shown".into())),
        ] {
            serde_json::from_value::<ClientMessage>(frame.clone())
                .unwrap_or_else(|e| panic!("{frame}: {e}"));
        }
        // A clean names ids, and nothing else is accepted for them.
        assert!(send_frame("storage.clean", &json!({"ids": "/Users/me"})).is_err());
        // Starting an agent names its provider and, on another computer, that computer.
        assert!(matches!(
            serde_json::from_value::<ClientMessage>(open_frame("r", "s", "claude", 80, 24)).unwrap(),
            ClientMessage::AgentTerminalOpen { provider_id, .. } if provider_id == "claude"
        ));
        assert!(matches!(
            serde_json::from_value::<ClientMessage>(create_frame(Some("/p"), Some("h"))).unwrap(),
            ClientMessage::SessionCreate { cwd: Some(_), host_id: Some(h) } if h == "h"
        ));
        assert_eq!(
            request_frame("r", &Request::Projects(LOCAL.into()))["hostId"],
            Value::Null
        );
        // Viewing a session is the request the web makes, not a resume (which would mint a
        // session for an id the core does not own).
        assert!(matches!(
            serde_json::from_value::<ClientMessage>(subscribe_frame("s")).unwrap(),
            ClientMessage::SessionSubscribe { session_id } if session_id == "s"
        ));
        // Taking control must never steal it from another view.
        assert!(matches!(
            serde_json::from_value::<ClientMessage>(acquire_frame("r", "s", "w", "input")).unwrap(),
            ClientMessage::AgentControlAcquire {
                if_unowned: true,
                ..
            }
        ));
    }

    /// A stand-in core: for each accepted connection it sends `frames`, records what the client
    /// sent, then drops the connection.
    async fn fake_core(
        listener: tokio::net::TcpListener,
        rounds: Vec<Vec<Value>>,
        gone: tokio::sync::mpsc::UnboundedSender<Vec<String>>,
        hold: std::sync::Arc<tokio::sync::Notify>,
    ) {
        for frames in rounds {
            let (stream, _) = listener.accept().await.unwrap();
            let mut socket = tokio_tungstenite::accept_async(stream).await.unwrap();
            for frame in frames {
                socket.send(Message::text(frame.to_string())).await.unwrap();
            }
            // Let the client's opening requests arrive, then drop when told to.
            let mut received = Vec::new();
            let release = hold.notified();
            tokio::pin!(release);
            loop {
                tokio::select! {
                    // The client opens with three requests; wait for them all.
                    _ = &mut release, if received.len() >= 3 => break,
                    Some(Ok(Message::Text(text))) = socket.next() => received.push(text.to_string()),
                }
            }
            drop(socket);
            gone.send(received).unwrap();
        }
    }

    fn session_frame(id: &str, extra: Value) -> Value {
        let mut session = json!({"id": id, "title": id, "cwd": "/work", "createdAt": 0,
                                 "status": "idle", "hostId": "local", "projectId": "p",
                                 "cliProviderId": "claude"});
        for (key, value) in extra.as_object().unwrap() {
            session[key] = value.clone();
        }
        session
    }

    /// The model after `want` holds, or a failure showing the last one.
    async fn model_where(
        updates: &mut UnboundedReceiver<Update>,
        want: impl Fn(&Model) -> bool,
    ) -> Model {
        let mut last = None;
        let wait = async {
            loop {
                if let Some(Update::Model(model)) = updates.next().await {
                    if want(&model) {
                        return model;
                    }
                    last = Some(model);
                }
            }
        };
        match tokio::time::timeout(Duration::from_secs(10), wait).await {
            Ok(model) => model,
            Err(_) => panic!("no matching model; last was {last:?}"),
        }
    }

    /// A fake core on the WebSocket port, its consent socket not the checked core's: whatever it sends of agents'
    /// browser channel reaches nothing, the window sends it neither pages nor answers, and a real drop clears the
    /// window's Allows before the next connection, which never says `server.info`, says anything.
    #[tokio::test]
    async fn agents_commands_never_ride_the_websocket_and_a_drop_clears_the_windows_allows() {
        use tokio::io::AsyncReadExt;
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let mut core = Core::with_token(
            &format!("http://{}/", listener.local_addr().unwrap()),
            "token",
        )
        .unwrap();
        let socket =
            std::env::temp_dir().join(format!("perch-consent-ws-{}.sock", std::process::id()));
        let _ = std::fs::remove_file(&socket);
        let consent_listener = tokio::net::UnixListener::bind(&socket).unwrap();
        core.consent = Some((socket.clone(), std::process::id()));
        // What the fake consent socket heard: links tried, bytes sent over them.
        let heard = std::sync::Arc::new(std::sync::Mutex::new((0usize, 0usize)));
        let counted = heard.clone();
        tokio::spawn(async move {
            while let Ok((mut stream, _)) = consent_listener.accept().await {
                counted.lock().unwrap().0 += 1;
                let counted = counted.clone();
                tokio::spawn(async move {
                    let mut buffer = [0u8; 256];
                    while let Ok(read @ 1..) = stream.read(&mut buffer).await {
                        counted.lock().unwrap().1 += read;
                    }
                });
            }
        });
        let agent = |verb: &str| {
            json!({"type": "browser.command", "requestId": verb, "pageId": "d1", "key": "w1\n\0browser\nhttps://bank.test/",
                   "verb": verb, "args": {"call": {"ref": "e1"}}, "sessionId": "s1"})
        };
        let channel = vec![
            agent("click"),
            agent("snapshot"),
            json!({"type": "browser.agent.open", "key": "w1\n\0browser\nblank:agent-0a1b2c3d", "workspaceId": "w1",
                   "sessionId": "s1", "url": "https://bank.test/", "requestId": "o1"}),
            json!({"type": "browser.stopped", "sessionId": "s1"}),
            json!({"type": "browser.activity", "pageId": "d1", "sessionId": "s1", "agent": "claude", "verb": "click",
                   "summary": "clicked", "at": 1}),
            json!({"type": "agent.consent.request", "requestId": "c1", "sessionId": "s1", "agent": "claude",
                   "workspaceId": "w1", "target": {"kind": "origin", "origin": "https://bank.test"}, "class": "act",
                   "title": "t", "detail": "d", "allowLabel": "Allow", "expiresAt": u64::MAX}),
            json!({"type": "agent.consent.grants", "grants": [{"sessionId": "s1", "agent": "claude",
                   "workspaceId": "w1", "target": {"kind": "origin", "origin": "https://bank.test"}, "since": 1}]}),
        ];
        for frame in &channel {
            serde_json::from_value::<ServerMessage>(frame.clone())
                .expect("a frame the window would read");
        }
        let info = json!({"type": "server.info", "hostname": "h", "isSsh": false, "platform": "macOS",
                          "capabilities": [perch_core::agent_consent::CAPABILITY, perch_core::browser_agent::CAPABILITY]});
        // Round one says `server.info`, round two never does; each sends the whole channel, then reads until the
        // window's marker, then drops.
        let (gone_tx, mut gone_rx) = tokio::sync::mpsc::unbounded_channel::<Vec<String>>();
        let rounds = vec![
            std::iter::once(info)
                .chain(channel.clone())
                .collect::<Vec<_>>(),
            channel.clone(),
        ];
        let (marker_tx, mut marker_rx) = tokio::sync::mpsc::unbounded_channel::<()>();
        tokio::spawn(async move {
            for frames in rounds {
                let (stream, _) = listener.accept().await.unwrap();
                let mut socket = tokio_tungstenite::accept_async(stream).await.unwrap();
                for frame in frames {
                    socket.send(Message::text(frame.to_string())).await.unwrap();
                }
                let mut received = Vec::new();
                while let Some(Ok(Message::Text(text))) = socket.next().await {
                    let marker = text.contains("usage.get");
                    received.push(text.to_string());
                    if marker {
                        break;
                    }
                }
                drop(socket);
                gone_tx.send(received).unwrap();
                let _ = marker_rx.recv().await;
            }
        });

        let (commands_tx, commands) = futures::channel::mpsc::unbounded();
        let (updates_tx, mut updates) = futures::channel::mpsc::unbounded();
        let following = tokio::spawn(follow(
            move || Ok(core.clone()),
            commands,
            updates_tx,
            Duration::from_millis(50),
        ));
        let mut seen = Vec::new();
        for round in 0..2 {
            // Connected: the window reports its pages and answers a command, then the marker.
            loop {
                match tokio::time::timeout(Duration::from_secs(10), updates.next()).await {
                    Ok(Some(Update::Model(model))) if model.connected => break,
                    Ok(Some(update)) => seen.push(update),
                    other => panic!("round {round}: no connection: {other:?}"),
                }
            }
            seen.push(Update::Bots);
            for command in [
                Command::BrowserPages(browser_pages_frame(&[])),
                Command::Send(browser_result_frame("click", Ok(json!({"ok": true})))),
                Command::Send(consent_answer_frame("c1", "allow")),
                Command::UsageGet { force: false },
            ] {
                commands_tx.unbounded_send(command).unwrap();
            }
            let received = gone_rx.recv().await.unwrap();
            let types: Vec<String> = received
                .iter()
                .map(|text| {
                    serde_json::from_str::<Value>(text).unwrap()["type"]
                        .as_str()
                        .unwrap()
                        .to_string()
                })
                .collect();
            assert!(
                !types
                    .iter()
                    .any(|t| t.starts_with("browser.") || t.starts_with("agent.consent.")),
                "round {round}: the WebSocket carried {types:?}"
            );
            marker_tx.send(()).unwrap();
            // Dropped: up to the disconnected model.
            loop {
                match tokio::time::timeout(Duration::from_secs(10), updates.next()).await {
                    Ok(Some(Update::Model(model))) if !model.connected => break,
                    Ok(Some(update)) => seen.push(update),
                    other => panic!("round {round}: no drop: {other:?}"),
                }
            }
        }
        following.abort();
        let _ = std::fs::remove_file(&socket);
        for update in &seen {
            if let Update::Browser(message) = update {
                assert!(
                    matches!(**message, ServerMessage::ServerInfo { .. }),
                    "only server.info reaches the window from the WebSocket: {message:?}"
                );
            }
            assert!(
                !matches!(update, Update::ConsentLinked),
                "no link to a core that is not the checked one"
            );
        }
        // Each drop clears the window's Allows (`Update::ConsentLost`) after the connection's messages and before the
        // next connection's first: round one's marker, its loss, round two's marker, its loss.
        let order: Vec<&str> = seen
            .iter()
            .filter_map(|update| match update {
                Update::Bots => Some("connected"),
                Update::ConsentLost => Some("lost"),
                _ => None,
            })
            .collect();
        assert_eq!(
            order,
            ["connected", "lost", "connected", "lost"],
            "{seen:?}"
        );
        let (tried, bytes) = *heard.lock().unwrap();
        assert!(tried >= 1, "the window tried its consent link");
        assert_eq!(
            bytes, 0,
            "and told what listens there nothing: it is not the checked core"
        );
    }

    #[tokio::test]
    async fn follows_the_core_across_a_drop() {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let core = Core::with_token(
            &format!("http://{}/", listener.local_addr().unwrap()),
            "token",
        )
        .unwrap();
        let project = json!({"type": "project.list", "requestId": "r", "hostId": "local",
                             "snapshotEpoch": "e", "snapshotRevision": 1, "projects": [
                             {"id": "p", "hostId": "local", "name": "Work", "path": "/work",
                              "favorite": false, "createdAt": 0, "updatedAt": 0}]});
        let list = |blocked| {
            json!({"type": "session.list",
                   "sessions": [session_frame("s1", json!({"blocked": blocked}))]})
        };
        let (gone_tx, mut gone_rx) = tokio::sync::mpsc::unbounded_channel();
        let hold = std::sync::Arc::new(tokio::sync::Notify::new());
        tokio::spawn(fake_core(
            listener,
            vec![
                vec![project.clone(), list(true)],
                vec![project, list(false)],
            ],
            gone_tx,
            hold.clone(),
        ));

        let (_commands_tx, commands) = futures::channel::mpsc::unbounded();
        let (updates_tx, mut updates) = futures::channel::mpsc::unbounded();
        let following = tokio::spawn(follow(
            move || Ok(core.clone()),
            commands,
            updates_tx,
            Duration::from_millis(50),
        ));

        let row = |model: &Model| {
            model.hosts[0]
                .projects
                .first()
                .and_then(|p| p.sessions.first().cloned())
        };
        let model = model_where(&mut updates, |m| {
            row(m).is_some_and(|s| s.attention == Some(crate::sidebar::Attention::NeedsYou))
        })
        .await;
        assert!(model.connected);

        // The core goes away: the row stays, and claims nothing.
        hold.notify_one();
        let model = model_where(&mut updates, |m| !m.connected).await;
        assert_eq!(row(&model).unwrap().attention, None);
        assert_eq!(model.hosts[0].state, "unknown");

        // It comes back with a different answer, and the client asks again, from scratch.
        let model = model_where(&mut updates, |m| {
            m.connected
                && row(m).is_some_and(|s| s.attention == Some(crate::sidebar::Attention::Idle))
        })
        .await;
        assert_eq!(model.needs_you, 0);

        hold.notify_one();
        let first = gone_rx.recv().await.unwrap();
        let second = gone_rx.recv().await.unwrap();
        for received in [&first, &second] {
            let types: Vec<String> = received
                .iter()
                .map(|text| serde_json::from_str::<Value>(text).unwrap()["type"].to_string())
                .collect();
            assert!(types.contains(&"\"session.list\"".to_string()), "{types:?}");
            assert!(types.contains(&"\"project.list\"".to_string()), "{types:?}");
            // Reconnecting never starts or attaches anything.
            assert!(
                !types
                    .iter()
                    .any(|t| t.contains("create") || t.contains("terminal")),
                "{types:?}"
            );
        }
        following.abort();
    }

    #[tokio::test]
    async fn what_changes_something_is_never_sent_to_a_core_that_was_away() {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let core = Core::with_token(
            &format!("http://{}/", listener.local_addr().unwrap()),
            "token",
        )
        .unwrap();
        let (gone_tx, mut gone_rx) = tokio::sync::mpsc::unbounded_channel();
        let hold = std::sync::Arc::new(tokio::sync::Notify::new());
        tokio::spawn(fake_core(listener, vec![vec![]], gone_tx, hold.clone()));

        // Asked while no connection is up: a delete, a forced worktree removal, a listing.
        let (commands_tx, commands) = futures::channel::mpsc::unbounded();
        let (removed, removal) = futures::channel::oneshot::channel();
        let (listed, listing) = futures::channel::oneshot::channel();
        for command in [
            Command::DeleteSession {
                session_id: "s1".into(),
                stop_sub_sessions: false,
            },
            Command::Ask {
                frame: json!({"type": "worktree.remove", "repoPath": "/work",
                              "path": "/wt/a", "force": true, "deleteBranch": false}),
                reply: removed,
            },
            Command::Ask {
                frame: json!({"type": "fs.browse"}),
                reply: listed,
            },
        ] {
            commands_tx.unbounded_send(command).unwrap();
        }
        let (updates_tx, _updates) = futures::channel::mpsc::unbounded();
        let following = tokio::spawn(follow(
            move || Ok(core.clone()),
            commands,
            updates_tx,
            Duration::from_millis(50),
        ));
        assert_eq!(
            removal.await.unwrap(),
            Err(NOT_CONNECTED.to_string()),
            "the removal is refused, not carried over"
        );
        // Let the opening requests and the listing arrive before the core goes.
        tokio::time::sleep(Duration::from_millis(300)).await;
        hold.notify_one();
        let received: Vec<String> = gone_rx
            .recv()
            .await
            .unwrap()
            .iter()
            .map(|text| serde_json::from_str::<Value>(text).unwrap()["type"].to_string())
            .collect();
        assert!(received.contains(&"\"fs.browse\"".into()), "{received:?}");
        assert!(
            !received
                .iter()
                .any(|t| t.contains("delete") || t.contains("worktree")),
            "{received:?}"
        );
        drop(listing);
        following.abort();
    }

    #[tokio::test]
    async fn says_why_the_core_cannot_be_followed() {
        let (_commands_tx, commands) = futures::channel::mpsc::unbounded();
        let (updates_tx, mut updates) = futures::channel::mpsc::unbounded();
        let following = tokio::spawn(follow(
            || Err(anyhow!("core.json says the core has no token")),
            commands,
            updates_tx,
            Duration::from_millis(20),
        ));
        let model = model_where(&mut updates, |m| m.offline_reason.is_some()).await;
        assert!(!model.connected);
        assert!(model.offline_reason.unwrap().contains("no token"));
        following.abort();
    }

    fn created(id: &str) -> ServerMessage {
        serde_json::from_value(json!({"type": "session.created", "sessionId": id})).unwrap()
    }

    fn opened(request_id: &str, session_id: &str) -> ServerMessage {
        serde_json::from_value(json!({
            "type": "agent.terminal.opened", "requestId": request_id, "terminalId": "t",
            "replay": "", "status": {
                "key": {"workspaceId": "w", "sessionId": session_id, "agentId": "terminal"},
                "providerId": "terminal", "resumable": false, "state": "idle", "reason": "",
                "lastTransitionMs": 0, "lastActivityMs": 0, "revision": 1,
                "transitionSequence": 1}}))
        .unwrap_or_else(|e| panic!("{e}"))
    }

    fn refused(request_id: Option<&str>, text: &str) -> ServerMessage {
        serde_json::from_value(json!({"type": "error", "message": text, "requestId": request_id}))
            .unwrap()
    }

    fn launch() -> Launch {
        Launch::new(LOCAL.into(), "terminal".into(), "open-1".into())
    }

    #[test]
    fn a_launch_confirmed_by_the_core_is_opened() {
        let mut launch = launch();
        // Nothing the core says about anything else moves it.
        assert!(launch
            .on_message(&refused(Some("other"), "no"))
            .done
            .is_none());
        let step = launch.on_message(&created("s1"));
        assert!(step.done.is_none());
        // It starts the provider in the candidate, under its own request id.
        assert_eq!(step.send, [open_frame("open-1", "s1", "terminal", 80, 24)]);
        // An answer to another request is not its answer.
        assert!(launch.on_message(&opened("other", "s1")).done.is_none());
        let step = launch.on_message(&opened("open-1", "s1"));
        assert!(matches!(
            step.done,
            Some(Update::Launched { ref host_id, ref session_id, ref provider })
                if host_id == LOCAL && session_id == "s1" && provider == "terminal"
        ));
        assert_eq!(step.send, [release_frame("s1", "terminal", "open-1")]);
    }

    #[test]
    fn a_session_another_viewer_made_is_never_opened() {
        // A session made on a remote computer is broadcast to every viewer as `session.created`.
        // Starting the provider in it is refused by the core, so the launch fails: it opens
        // nothing, and the session that really was made is never taken for this one.
        let mut launch = launch();
        launch.on_message(&created("theirs"));
        let step = launch.on_message(&refused(
            Some("open-1"),
            "persistent agent views are not supported by this remote host",
        ));
        match step.done {
            Some(Update::LaunchFailed(text)) => assert!(text.contains("remote host"), "{text}"),
            other => panic!("{other:?}"),
        }
        assert!(step.send.is_empty());

        // The core answering for a different session than the candidate is no confirmation.
        let mut launch = self::launch();
        launch.on_message(&created("s1"));
        let step = launch.on_message(&opened("open-1", "s2"));
        assert!(matches!(step.done, Some(Update::LaunchFailed(_))));
        assert!(
            step.send.is_empty(),
            "nothing is released that was not opened"
        );
    }

    #[test]
    fn a_create_the_core_refuses_fails_at_once() {
        let mut launch = launch();
        let step = launch.on_message(&refused(None, "/x is not a project in perch"));
        match step.done {
            Some(Update::LaunchFailed(text)) => assert!(text.contains("not a project"), "{text}"),
            other => panic!("{other:?}"),
        }
    }

    /// Accepts one connection, sends `frames`, and calls `on_frame` for each text frame the
    /// client sends until it hangs up.
    async fn scripted_core(
        listener: tokio::net::TcpListener,
        frames: Vec<Value>,
        mut on_frame: impl FnMut(&Value) -> Vec<Value> + Send + 'static,
    ) {
        let (stream, _) = listener.accept().await.unwrap();
        let mut socket = tokio_tungstenite::accept_async(stream).await.unwrap();
        for frame in frames {
            socket.send(Message::text(frame.to_string())).await.unwrap();
        }
        while let Some(Ok(Message::Text(text))) = socket.next().await {
            let sent: Value = serde_json::from_str(&text).unwrap();
            for frame in on_frame(&sent) {
                socket.send(Message::text(frame.to_string())).await.unwrap();
            }
        }
    }

    #[tokio::test]
    async fn plan_usage_is_asked_for_and_kept_as_the_web_keeps_it() {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let core = Core::with_token(
            &format!("http://{}/", listener.local_addr().unwrap()),
            "token",
        )
        .unwrap();
        let asked = std::sync::Arc::new(std::sync::Mutex::new(Vec::new()));
        let seen = asked.clone();
        let account = json!({"provider": "claude", "label": "dev@example.com", "plan": "Max 5x",
                             "windows": [{"label": "5h", "usedPercent": 42.5, "windowMinutes": 300,
                                          "resetsAt": 1767312000}]});
        let reply = account.clone();
        let hello = json!({"type": "session.list", "sessions": []});
        tokio::spawn(scripted_core(listener, vec![hello], move |sent| {
            seen.lock().unwrap().push(sent.clone());
            match sent["type"].as_str() {
                Some("usage.get") => {
                    vec![json!({"type": "usage.result", "accounts": [reply.clone()]})]
                }
                Some("usage.redeemReset") => vec![json!({"type": "usage.redeemResult",
                    "accountId": sent["accountId"], "outcome": "noCredit"})],
                _ => vec![],
            }
        }));
        let (commands_tx, commands) = futures::channel::mpsc::unbounded();
        let (updates_tx, mut updates) = futures::channel::mpsc::unbounded();
        let following = tokio::spawn(follow(
            move || Ok(core.clone()),
            commands,
            updates_tx,
            Duration::from_millis(50),
        ));
        let first = model_where(&mut updates, |m| m.connected).await;
        assert!(
            first.store.plan_usage.is_null(),
            "nothing until the core answers"
        );

        let before = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_millis() as u64;
        commands_tx
            .unbounded_send(Command::UsageGet { force: true })
            .unwrap();
        let model = model_where(&mut updates, |m| !m.store.plan_usage.is_null()).await;
        let usage = &model.store.plan_usage;
        assert_eq!(usage["usage"], json!([account]));
        assert_eq!(usage["spend"], Value::Null, "an older core sends no spend");
        assert!(usage["updatedAt"].as_u64().unwrap() >= before, "{usage}");
        assert_eq!(usage["redeemResult"], Value::Null);

        commands_tx
            .unbounded_send(Command::UsageRedeemReset {
                account_id: "codex:1".into(),
            })
            .unwrap();
        let model = model_where(&mut updates, |m| {
            !m.store.plan_usage["redeemResult"].is_null()
        })
        .await;
        assert_eq!(
            model.store.plan_usage["redeemResult"],
            json!({"type": "usage.redeemResult", "accountId": "codex:1", "outcome": "noCredit"})
        );
        let sent = asked.lock().unwrap().clone();
        assert!(
            sent.contains(&json!({"type": "usage.get", "force": true})),
            "{sent:?}"
        );
        assert!(
            sent.contains(&json!({"type": "usage.redeemReset", "accountId": "codex:1"})),
            "{sent:?}"
        );
        following.abort();
    }

    #[tokio::test]
    async fn a_launch_in_flight_does_not_stop_the_sidebar_following_the_core() {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let core = Core::with_token(
            &format!("http://{}/", listener.local_addr().unwrap()),
            "token",
        )
        .unwrap();
        let list = |blocked| {
            json!({"type": "session.list",
                   "sessions": [session_frame("s1", json!({"blocked": blocked}))]})
        };
        // The core never answers the create; it keeps talking about everything else.
        tokio::spawn(scripted_core(listener, vec![list(true)], move |sent| {
            if sent["type"] == "session.create" {
                vec![list(false)]
            } else {
                vec![]
            }
        }));
        let (commands_tx, commands) = futures::channel::mpsc::unbounded();
        let (updates_tx, mut updates) = futures::channel::mpsc::unbounded();
        let following = tokio::spawn(follow(
            move || Ok(core.clone()),
            commands,
            updates_tx,
            Duration::from_millis(50),
        ));
        let needs = |model: &Model| model.needs_you == 1;
        model_where(&mut updates, needs).await;

        let start = |commands: &futures::channel::mpsc::UnboundedSender<Command>| {
            commands
                .unbounded_send(Command::Launch {
                    host_id: LOCAL.into(),
                    cwd: None,
                    provider: "terminal".into(),
                })
                .unwrap()
        };
        start(&commands_tx);
        // The launch waits on the core for up to REPLY_TIMEOUT; the sidebar must not.
        let begun = Instant::now();
        model_where(&mut updates, |m| m.needs_you == 0).await;
        assert!(
            begun.elapsed() < Duration::from_secs(5),
            "the follow loop stalled"
        );

        // One launch at a time: a second is refused rather than guessed at.
        start(&commands_tx);
        let wait = async {
            loop {
                if let Some(Update::LaunchFailed(text)) = updates.next().await {
                    return text;
                }
            }
        };
        let text = tokio::time::timeout(Duration::from_secs(5), wait)
            .await
            .unwrap();
        assert!(text.contains("already starting"), "{text}");
        following.abort();
    }

    #[tokio::test]
    async fn a_launch_on_another_computer_opens_nothing() {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let core = Core::with_token(
            &format!("http://{}/", listener.local_addr().unwrap()),
            "token",
        )
        .unwrap();
        let (seen_tx, mut seen) = tokio::sync::mpsc::unbounded_channel();
        let hello = json!({"type": "session.list", "sessions": []});
        tokio::spawn(scripted_core(listener, vec![hello], move |sent| {
            seen_tx.send(sent.clone()).unwrap();
            if sent["type"] == "session.create" {
                // The hub's broadcast: it names no request and no computer.
                vec![json!({"type": "session.created", "sessionId": "someone-elses"})]
            } else {
                vec![]
            }
        }));
        let (commands_tx, commands) = futures::channel::mpsc::unbounded();
        let (updates_tx, mut updates) = futures::channel::mpsc::unbounded();
        let following = tokio::spawn(follow(
            move || Ok(core.clone()),
            commands,
            updates_tx,
            Duration::from_millis(50),
        ));
        model_where(&mut updates, |m| m.connected).await;
        commands_tx
            .unbounded_send(Command::Launch {
                host_id: "build-box".into(),
                cwd: Some("/work".into()),
                provider: "terminal".into(),
            })
            .unwrap();
        // The create goes out for that computer, and the window is told it was asked, not
        // handed a session.
        let create = loop {
            let sent = tokio::time::timeout(Duration::from_secs(5), seen.recv())
                .await
                .unwrap()
                .unwrap();
            if sent["type"] == "session.create" {
                break sent;
            }
        };
        assert_eq!(create["hostId"], "build-box");
        let wait = async {
            loop {
                match updates.next().await.unwrap() {
                    Update::Requested { host_id } => return host_id,
                    Update::Launched { .. } => panic!("an uncorrelated create was opened"),
                    _ => {}
                }
            }
        };
        assert_eq!(
            tokio::time::timeout(Duration::from_secs(5), wait)
                .await
                .unwrap(),
            "build-box"
        );
        // And what the core broadcast next opens nothing, and starts nothing.
        tokio::time::sleep(Duration::from_millis(300)).await;
        while let Ok(sent) = seen.try_recv() {
            assert!(
                !sent["type"].as_str().unwrap().starts_with("agent.terminal"),
                "{sent}"
            );
        }
        while let Ok(update) = updates.try_recv() {
            assert!(!matches!(update, Update::Launched { .. }), "{update:?}");
        }
        following.abort();
    }

    /// A server that answers the first POST once it has the head and `Content-Length` body
    /// bytes and closes, then reports the body bytes it received in all.
    async fn upload_server() -> (String, tokio::task::JoinHandle<usize>) {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = format!("http://{}/", listener.local_addr().unwrap());
        let seen = tokio::spawn(async move {
            let (mut stream, _) = listener.accept().await.unwrap();
            let mut received = Vec::new();
            let mut chunk = [0u8; 1024];
            let (mut head_end, mut length, mut replied) = (None, 0usize, false);
            loop {
                let n = stream.read(&mut chunk).await.unwrap_or(0);
                received.extend_from_slice(&chunk[..n]);
                if head_end.is_none() {
                    head_end = received
                        .windows(4)
                        .position(|w| w == b"\r\n\r\n")
                        .map(|i| i + 4);
                    if let Some(end) = head_end {
                        let head = String::from_utf8_lossy(&received[..end]).to_lowercase();
                        length = head
                            .split("content-length: ")
                            .nth(1)
                            .and_then(|rest| rest.split("\r\n").next()?.parse().ok())
                            .unwrap();
                    }
                }
                let body = head_end.map_or(0, |end| received.len() - end);
                if !replied && head_end.is_some() && body >= length {
                    replied = true;
                    let reply = "{\"path\":\"/staged\"}";
                    let _ = stream
                        .write_all(
                            format!(
                                "HTTP/1.1 200 OK\r\nContent-Length: {}\r\n\r\n{reply}",
                                reply.len()
                            )
                            .as_bytes(),
                        )
                        .await;
                    // `Connection: close`, as the core does; what still arrives is counted.
                    let _ = stream.shutdown().await;
                }
                if n == 0 {
                    return body;
                }
            }
        });
        (url, seen)
    }

    #[tokio::test]
    async fn an_upload_sends_exactly_the_length_it_promised() {
        // A file that grew after its size was read: only the promised bytes go out.
        let (url, seen) = upload_server().await;
        let core = Core::with_token(&url, "t").unwrap();
        let body = vec![7u8; 5000];
        let path = core
            .post(
                "upload",
                "application/octet-stream",
                10,
                &body[..],
                Duration::from_secs(5),
            )
            .await
            .unwrap();
        assert_eq!(path, "/staged");
        assert_eq!(seen.await.unwrap(), 10);

        // A file that shrank: the upload fails at once, not after waiting out the core.
        let (url, seen) = upload_server().await;
        let core = Core::with_token(&url, "t").unwrap();
        let started = std::time::Instant::now();
        let error = core
            .post(
                "upload",
                "application/octet-stream",
                10,
                &b"four"[..],
                Duration::from_secs(30),
            )
            .await
            .unwrap_err();
        assert!(
            format!("{error:#}").contains("stopped after 4 of 10 bytes"),
            "{error:#}"
        );
        assert!(started.elapsed() < Duration::from_secs(5));
        assert_eq!(seen.await.unwrap(), 4);
    }

    #[test]
    fn an_address_with_a_line_break_is_refused() {
        for bad in [
            "http://127.0.0.1:1/a\r\nX-Evil: 1\r\n/",
            "http://127.0.0.1:1/a\nb/",
            "http://127.0.0.1:80\r\nX-Evil: 1/",
            "http://127.0.0.1:1/a b/",
            "http://127.0.0.1:1/a\0/",
        ] {
            assert!(split_base_url(bad).is_err(), "{bad:?}");
            assert!(Core::with_token(bad, "t").is_err(), "{bad:?}");
        }
    }

    #[test]
    fn base_urls_are_loopback_only() {
        assert_eq!(
            split_base_url("http://127.0.0.1:7788").unwrap(),
            ("127.0.0.1:7788".into(), "/".into())
        );
        assert_eq!(
            split_base_url("http://localhost:1/perch").unwrap(),
            ("localhost:1".into(), "/perch/".into())
        );
        assert!(split_base_url("https://127.0.0.1:1/").is_err());
        assert!(split_base_url("http://example.com:80/").is_err());
        assert!(Core::with_token("http://127.0.0.1:1/", "bad token").is_err());
    }
}

#[cfg(test)]
mod fetch_file_tests {
    use super::Core;
    use std::io::{Read, Write};

    /// A one-request core: answers `reply` and hands back the request it read.
    fn stub(reply: Vec<u8>) -> (Core, std::thread::JoinHandle<String>) {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let core = Core::with_token(
            &format!("http://{}/base/", listener.local_addr().unwrap()),
            "tok",
        )
        .unwrap();
        let served = std::thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let mut request = Vec::new();
            let mut byte = [0u8; 1];
            while !request.ends_with(b"\r\n\r\n") && stream.read(&mut byte).unwrap() == 1 {
                request.push(byte[0]);
            }
            stream.write_all(&reply).unwrap();
            String::from_utf8(request).unwrap()
        });
        (core, served)
    }

    fn answer(status: &str, body: &[u8]) -> Vec<u8> {
        let mut out = format!(
            "HTTP/1.1 {status}\r\ncontent-length: {}\r\n\r\n",
            body.len()
        )
        .into_bytes();
        out.extend_from_slice(body);
        out
    }

    #[test]
    fn fetch_visual_asks_the_visual_route_for_the_id() {
        let (core, served) = stub(answer("200 OK", b"<svg/>"));
        assert_eq!(core.fetch_visual("v 1", 1024).unwrap(), b"<svg/>");
        let request = served.join().unwrap();
        assert!(
            request.starts_with("GET /base/visual?id=v%201 HTTP/1.1\r\n"),
            "{request}"
        );
    }

    #[test]
    fn fetch_diagram_asks_the_diagram_route_with_the_source_encoded() {
        let (core, served) = stub(answer("200 OK", b"<svg/>"));
        assert_eq!(
            core.fetch_diagram("mermaid", false, "flowchart LR\n A&B --> C")
                .unwrap(),
            b"<svg/>"
        );
        let request = served.join().unwrap();
        assert!(
            request.starts_with(
                "GET /base/diagram?lang=mermaid&theme=dark&source=flowchart%20LR%0A%20A%26B%20--%3E%20C HTTP/1.1\r\n"
            ),
            "{request}"
        );
    }

    #[test]
    fn a_diagram_the_core_refuses_is_told_from_one_it_could_not_serve() {
        // Any 4xx is final (422: it cannot be drawn; 414: the request line is too long for the server), but for the
        // two that ask to try again; a 5xx is not.
        for (status, is_final) in [
            ("422 Unprocessable Entity", true),
            ("414 URI Too Long", true),
            ("408 Request Timeout", false),
            ("429 Too Many Requests", false),
            ("500 Internal Server Error", false),
        ] {
            let (core, served) = stub(answer(status, br#"{"error":"no"}"#));
            let error = core.fetch_diagram("math", true, "x").unwrap_err();
            served.join().unwrap();
            assert_eq!(
                crate::mods::chat_visuals::refused(&error),
                is_final,
                "{status}: {error}"
            );
        }
    }

    #[test]
    fn fetch_picture_asks_the_upload_route_for_the_staged_path() {
        let (core, served) = stub(answer("200 OK", b"\x89PNG bytes"));
        assert_eq!(
            core.fetch_picture("/home/me/.perch/uploads/s/a b.png", 1024)
                .unwrap(),
            b"\x89PNG bytes"
        );
        let request = served.join().unwrap();
        assert!(
            request.starts_with(
                "GET /base/upload?path=%2Fhome%2Fme%2F.perch%2Fuploads%2Fs%2Fa%20b.png HTTP/1.1\r\n"
            ),
            "{request}"
        );
        assert!(
            request.contains("Authorization: Bearer tok\r\n"),
            "{request}"
        );
    }

    #[test]
    fn fetch_file_sends_the_token_and_returns_the_body() {
        let (core, served) = stub(answer("200 OK", b"\x89PNG bytes"));
        let bytes = core.fetch_file("ws 1", "a b/c.png", 1024).unwrap();
        assert_eq!(bytes, b"\x89PNG bytes");
        let request = served.join().unwrap();
        assert!(
            request.starts_with(
                "GET /base/workspace-file?workspaceId=ws%201&path=a%20b%2Fc.png HTTP/1.1\r\n"
            ),
            "{request}"
        );
        assert!(
            request.contains("Authorization: Bearer tok\r\n"),
            "{request}"
        );
    }

    #[test]
    fn fetch_file_keeps_the_core_reason_on_refusal() {
        let (core, _served) = stub(answer(
            "501 Not Implemented",
            b"Remote media/download transport is not available",
        ));
        let error = core.fetch_file("w", "x.png", 1024).unwrap_err();
        assert!(super::is_refusal(&error), "{error}");
        assert!(error.to_string().contains("Remote media"), "{error}");
    }

    #[test]
    fn fetch_file_stops_past_the_cap() {
        let (core, _served) = stub(answer("200 OK", &[7u8; 64]));
        let error = core.fetch_file("w", "x.png", 63).unwrap_err();
        assert!(error.to_string().contains("larger than 63"), "{error}");
        let (core, _served) = stub(answer("200 OK", &[7u8; 64]));
        assert_eq!(core.fetch_file("w", "x.png", 64).unwrap().len(), 64);
    }
}
