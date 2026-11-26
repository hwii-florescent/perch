//! Blocking client for the daemon protocol.
//!
//! One [`Client`] multiplexes every session over a single stream. Transport is
//! any `Read` + `Write` pair: a local unix socket, or a remote `perchd connect`
//! reached through ssh stdio. A background thread routes replies to callers and
//! output to [`AttachReader`]s.

use crate::proto::{self, *};
use parking_lot::{Condvar, Mutex};
use std::collections::HashMap;
use std::io::{self, Read, Write};
use std::os::unix::net::UnixStream;
use std::path::Path;
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering};
use std::sync::{mpsc, Arc};
use std::time::{Duration, Instant};

const CALL_TIMEOUT: Duration = Duration::from_secs(15);
const MAX_ATTACH_BYTES: usize = 32 * 1024 * 1024;
/// What a queued frame costs beyond its bytes, so the byte budget also bounds
/// a flood of tiny frames.
const FRAME_COST: usize = 64;

#[derive(Debug)]
pub enum Error {
    Io(io::Error),
    /// The daemon refused the request; the string is its error code/message
    /// (see [`ERR_EXISTS`], [`ERR_NOT_FOUND`]).
    Server(String),
}

impl std::fmt::Display for Error {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Error::Io(e) => write!(f, "perchd: {e}"),
            Error::Server(e) => write!(f, "perchd: {e}"),
        }
    }
}
impl std::error::Error for Error {}
impl From<io::Error> for Error {
    fn from(e: io::Error) -> Self {
        Error::Io(e)
    }
}

impl Error {
    pub fn is(&self, code: &str) -> bool {
        matches!(self, Error::Server(e) if e == code)
    }
}

/// Why an attachment's stream ended.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AttachEnd {
    /// The process exited with this code.
    Exited(i32),
    /// This client detached.
    Detached,
    /// The daemon dropped a subscriber that fell too far behind.
    Dropped,
    /// The connection to the daemon was lost. The process may well still be
    /// running — this is not evidence of exit.
    Disconnected,
}

#[derive(Default)]
struct EndState {
    end: Mutex<Option<AttachEnd>>,
    cv: Condvar,
}

impl EndState {
    fn set(&self, end: AttachEnd) {
        let mut slot = self.end.lock();
        if slot.is_none() {
            *slot = Some(end);
        }
        self.cv.notify_all();
    }
}

struct Sink {
    data: mpsc::Sender<Vec<u8>>,
    end: Arc<EndState>,
    next_seq: Arc<AtomicU64>,
    queued: Arc<AtomicUsize>,
}

impl Sink {
    fn send(&self, bytes: Vec<u8>) -> bool {
        let len = bytes.len() + FRAME_COST;
        if self
            .queued
            .fetch_update(Ordering::SeqCst, Ordering::SeqCst, |n| {
                (n + len <= MAX_ATTACH_BYTES).then_some(n + len)
            })
            .is_err()
        {
            return false;
        }
        if self.data.send(bytes).is_ok() {
            return true;
        }
        self.queued.fetch_sub(len, Ordering::SeqCst);
        false
    }
}

struct Inner {
    writer: Mutex<Box<dyn Write + Send>>,
    next_rid: AtomicU64,
    pending: Mutex<HashMap<u64, mpsc::Sender<Result<serde_json::Value, Error>>>>,
    sinks: Mutex<HashMap<String, Sink>>,
    closed: AtomicBool,
}

#[derive(Clone)]
pub struct Client {
    inner: Arc<Inner>,
}

impl Client {
    pub fn connect(socket: &Path) -> Result<Self, Error> {
        let stream = UnixStream::connect(socket)?;
        // A daemon that stops reading must not block every caller behind the
        // writer lock forever: a stalled write fails, closing the connection.
        stream.set_write_timeout(Some(CALL_TIMEOUT))?;
        let reader = stream.try_clone()?;
        let client = Self::from_transport(reader, stream);
        client.hello()?;
        Ok(client)
    }

    /// Connect, starting the daemon with `spawn` if nothing answers. `spawn`
    /// must return a command that runs `perchd serve` for `dir`; it is started
    /// detached in its own session so it outlives the caller.
    pub fn connect_or_spawn(dir: &Path, spawn: impl FnOnce() -> Command) -> Result<Self, Error> {
        let socket = crate::server::socket_path(dir);
        if let Ok(client) = Self::connect(&socket) {
            return Ok(client);
        }
        std::fs::create_dir_all(dir)?;
        let log = std::fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(dir.join("daemon.log"))?;
        let mut cmd = spawn();
        cmd.stdin(Stdio::null())
            .stdout(log.try_clone()?)
            .stderr(log);
        use std::os::unix::process::CommandExt;
        // SAFETY: setsid is async-signal-safe; it detaches the daemon from
        // our session so our exit (or a terminal hangup) never reaches it.
        unsafe {
            cmd.pre_exec(|| {
                libc::setsid();
                Ok(())
            });
        }
        let mut child = cmd.spawn()?;
        let deadline = Instant::now() + Duration::from_secs(5);
        loop {
            if let Ok(client) = Self::connect(&socket) {
                // Reap it in the background: it is a detached daemon now.
                std::thread::spawn(move || child.wait());
                return Ok(client);
            }
            // A launcher (macOS: launchctl) exits 0 once it has handed the
            // daemon off; keep waiting for the socket.
            if let Ok(Some(status)) = child.try_wait().map(|s| s.filter(|s| !s.success())) {
                // Lost a race with another starter? Its daemon may be up.
                if let Ok(client) = Self::connect(&socket) {
                    return Ok(client);
                }
                return Err(Error::Io(io::Error::other(format!(
                    "perchd exited during startup ({status})"
                ))));
            }
            if Instant::now() > deadline {
                return Err(Error::Io(io::Error::new(
                    io::ErrorKind::TimedOut,
                    "perchd did not start",
                )));
            }
            std::thread::sleep(Duration::from_millis(20));
        }
    }

    pub fn from_transport(
        reader: impl Read + Send + 'static,
        writer: impl Write + Send + 'static,
    ) -> Self {
        let inner = Arc::new(Inner {
            writer: Mutex::new(Box::new(writer)),
            next_rid: AtomicU64::new(1),
            pending: Mutex::new(HashMap::new()),
            sinks: Mutex::new(HashMap::new()),
            closed: AtomicBool::new(false),
        });
        let routed = inner.clone();
        std::thread::spawn(move || route(routed, reader));
        Self { inner }
    }

    pub fn is_closed(&self) -> bool {
        self.inner.closed.load(Ordering::SeqCst)
    }

    fn send(&self, frame: &Frame) -> Result<(), Error> {
        let mut w = self.inner.writer.lock();
        if self.is_closed() {
            return Err(Error::Io(io::Error::new(
                io::ErrorKind::NotConnected,
                "daemon connection closed",
            )));
        }
        let written = proto::write_frame(&mut *w, frame).and_then(|_| w.flush());
        if written.is_err() {
            // A frame may be half written: nothing more may follow it on this
            // connection. The next `client()` reconnects.
            self.inner.closed.store(true, Ordering::SeqCst);
        }
        Ok(written?)
    }

    fn call(&self, req: Request) -> Result<serde_json::Value, Error> {
        if self.is_closed() {
            return Err(Error::Io(io::Error::new(
                io::ErrorKind::NotConnected,
                "daemon connection closed",
            )));
        }
        let rid = self.inner.next_rid.fetch_add(1, Ordering::SeqCst);
        let (tx, rx) = mpsc::channel();
        self.inner.pending.lock().insert(rid, tx);
        let json = serde_json::to_vec(&ClientMsg { rid, req }).unwrap();
        if let Err(e) = self.send(&Frame::Json(json)) {
            self.inner.pending.lock().remove(&rid);
            return Err(e);
        }
        match rx.recv_timeout(CALL_TIMEOUT) {
            Ok(result) => result,
            Err(_) => {
                self.inner.pending.lock().remove(&rid);
                Err(Error::Io(io::Error::new(
                    io::ErrorKind::TimedOut,
                    "daemon did not reply",
                )))
            }
        }
    }

    fn call_as<T: serde::de::DeserializeOwned>(&self, req: Request) -> Result<T, Error> {
        let value = self.call(req)?;
        serde_json::from_value(value)
            .map_err(|e| Error::Io(io::Error::new(io::ErrorKind::InvalidData, e)))
    }

    fn hello(&self) -> Result<(), Error> {
        let reply = self.call(Request::Hello {
            version: PROTOCOL_VERSION,
        })?;
        match reply.get("version").and_then(|v| v.as_u64()) {
            Some(v) if v == PROTOCOL_VERSION as u64 => Ok(()),
            other => Err(Error::Server(format!(
                "protocol mismatch: daemon speaks {other:?}"
            ))),
        }
    }

    pub fn create(
        &self,
        id: &str,
        argv: Vec<String>,
        cwd: Option<String>,
        env: Vec<(String, String)>,
        cols: u16,
        rows: u16,
    ) -> Result<Created, Error> {
        let cleanup_owner = env
            .iter()
            .find(|(name, _)| name == CLEANUP_OWNER_ENV)
            .map(|(_, value)| value.clone());
        self.call_as(Request::Create {
            id: id.into(),
            argv,
            cwd,
            env: env
                .into_iter()
                .filter(|(name, _)| name != CLEANUP_OWNER_ENV)
                .collect(),
            cols,
            rows,
            cleanup_owner,
        })
    }

    /// Subscribe to `id`. The reader yields replay from `since` (default: the
    /// recent tail) and then live output, and returns EOF when the stream ends;
    /// the waiter says why.
    pub fn attach(
        &self,
        id: &str,
        since: Option<u64>,
    ) -> Result<(Attached, AttachReader, AttachWaiter), Error> {
        let (sink, mut reader) = attachment();
        let (end, next_seq) = (sink.end.clone(), sink.next_seq.clone());
        // Registered before the request: replay frames can arrive right
        // behind the reply.
        let previous = self.inner.sinks.lock().insert(id.to_string(), sink);
        if let Some(previous) = previous {
            previous.end.set(AttachEnd::Detached);
        }
        let attached: Attached = match self.call_as(Request::Attach {
            id: id.into(),
            since,
        }) {
            Ok(a) => a,
            Err(e) => {
                self.drop_sink(id, &end);
                return Err(e);
            }
        };
        // Replay frames may already have advanced it; never move it back.
        next_seq.fetch_max(attached.start, Ordering::SeqCst);
        if !attached.alive {
            // No live subscription exists; the stream is only the replay. The
            // replay frames are already queued behind the reply, so end the
            // stream once they've been routed.
            let client = self.clone();
            let id = id.to_string();
            let end_seq = attached.end;
            let code = attached.exit_code.unwrap_or(-1);
            let (seq, end_state) = (next_seq.clone(), end.clone());
            std::thread::spawn(move || {
                let deadline = Instant::now() + CALL_TIMEOUT;
                while seq.load(Ordering::SeqCst) < end_seq
                    && Instant::now() < deadline
                    && !client.is_closed()
                {
                    std::thread::sleep(Duration::from_millis(5));
                }
                client.drop_sink(&id, &end_state);
                end_state.set(AttachEnd::Exited(code));
            });
        }
        if let Some(error) = attached.history_error.as_deref() {
            reader.buf = history_notice(error);
        } else if attached.gap {
            reader.buf = history_notice(
                "Earlier output is no longer retained; replay starts at the available history",
            );
        }
        Ok((attached.clone(), reader, AttachWaiter { end, next_seq }))
    }

    fn drop_sink(&self, id: &str, end: &Arc<EndState>) {
        let mut sinks = self.inner.sinks.lock();
        if sinks.get(id).is_some_and(|s| Arc::ptr_eq(&s.end, end)) {
            sinks.remove(id);
        }
    }

    /// Stop receiving `id`'s output. The process keeps running.
    pub fn detach(&self, id: &str) -> Result<(), Error> {
        if let Some(sink) = self.inner.sinks.lock().remove(id) {
            sink.end.set(AttachEnd::Detached);
        }
        self.call(Request::Detach { id: id.into() }).map(|_| ())
    }

    pub fn input(&self, id: &str, bytes: &[u8]) -> Result<(), Error> {
        self.send(&Frame::Data {
            id: id.into(),
            seq: 0,
            bytes: bytes.to_vec(),
        })
    }

    pub fn resize(&self, id: &str, cols: u16, rows: u16) -> Result<(), Error> {
        self.call(Request::Resize {
            id: id.into(),
            cols,
            rows,
        })
        .map(|_| ())
    }

    pub fn kill(&self, id: &str, signal: i32) -> Result<(), Error> {
        self.call(Request::Kill {
            id: id.into(),
            signal,
        })
        .map(|_| ())
    }

    pub fn remove(&self, id: &str) -> Result<(), Error> {
        self.call(Request::Remove { id: id.into() }).map(|_| ())
    }

    pub fn list(&self) -> Result<Vec<SessionInfo>, Error> {
        self.call_as(Request::List)
    }

    pub fn session(&self, id: &str) -> Result<Option<SessionInfo>, Error> {
        Ok(self.list()?.into_iter().find(|s| s.id == id))
    }

    fn require_cleanup(&self) -> Result<(), Error> {
        if !self
            .health()?
            .capabilities
            .iter()
            .any(|cap| cap == RELEASED_CLEANUP_CAPABILITY)
        {
            return Err(Error::Server(
                "daemon does not support released-only cleanup; no processes were stopped".into(),
            ));
        }
        Ok(())
    }

    /// Explicit owner release. Disconnecting a client must never call this.
    pub fn release(&self, session: &SessionInfo, owner: &str, reason: &str) -> Result<(), Error> {
        self.require_cleanup()?;
        self.call(Request::Release {
            id: session.id.clone(),
            incarnation: session.cleanup.incarnation.clone(),
            revision: session.cleanup.revision,
            owner: owner.into(),
            reason: reason.into(),
        })
        .map(|_| ())
    }

    /// The daemon rechecks this exact preview before signalling anything.
    pub fn cleanup(&self, session: &SessionInfo) -> Result<(), Error> {
        self.require_cleanup()?;
        self.call(Request::Cleanup {
            id: session.id.clone(),
            incarnation: session.cleanup.incarnation.clone(),
            revision: session.cleanup.revision,
        })
        .map(|_| ())
    }

    pub fn snapshot(&self, id: &str) -> Result<Snapshot, Error> {
        self.call_as(Request::Snapshot { id: id.into() })
    }

    pub fn health(&self) -> Result<Health, Error> {
        self.call_as(Request::Health { permissions: false })
    }

    /// Only explicit permission diagnostics opt in to native preflight checks.
    pub fn permission_health(&self) -> Result<Health, Error> {
        self.call_as(Request::Health { permissions: true })
    }
}

fn route(inner: Arc<Inner>, reader: impl Read) {
    let mut reader = io::BufReader::new(reader);
    while let Ok(Some(frame)) = proto::read_frame(&mut reader) {
        match frame {
            Frame::Data { id, seq, bytes } => {
                let mut sinks = inner.sinks.lock();
                if let Some(sink) = sinks.get(&id) {
                    let end_seq = seq + bytes.len() as u64;
                    if sink.send(bytes) {
                        sink.next_seq.store(end_seq, Ordering::SeqCst);
                    } else {
                        // Preserve the last accepted offset for a gap-free retry.
                        sink.end.set(AttachEnd::Dropped);
                        sinks.remove(&id);
                    }
                }
            }
            Frame::Json(json) => match serde_json::from_slice::<ServerMsg>(&json) {
                Ok(ServerMsg::Reply { rid, error, data }) => {
                    if let Some(tx) = inner.pending.lock().remove(&rid) {
                        let _ = tx.send(match error {
                            Some(e) => Err(Error::Server(e)),
                            None => Ok(data),
                        });
                    }
                }
                Ok(ServerMsg::Exit { id, code }) => {
                    if let Some(sink) = inner.sinks.lock().remove(&id) {
                        sink.end.set(AttachEnd::Exited(code));
                    }
                }
                Ok(ServerMsg::HistoryError { id, message }) => {
                    let mut sinks = inner.sinks.lock();
                    if let Some(sink) = sinks.get(&id) {
                        if !sink.send(history_notice(&message)) {
                            sink.end.set(AttachEnd::Dropped);
                            sinks.remove(&id);
                        }
                    }
                }
                Ok(ServerMsg::Dropped { id }) => {
                    if let Some(sink) = inner.sinks.lock().remove(&id) {
                        sink.end.set(AttachEnd::Dropped);
                    }
                }
                Err(_) => {}
            },
        }
    }
    inner.closed.store(true, Ordering::SeqCst);
    for (_, tx) in inner.pending.lock().drain() {
        let _ = tx.send(Err(Error::Io(io::Error::new(
            io::ErrorKind::NotConnected,
            "daemon connection closed",
        ))));
    }
    for (_, sink) in inner.sinks.lock().drain() {
        sink.end.set(AttachEnd::Disconnected);
    }
}

/// One attachment's queue. Only bytes bound it: live output arrives in frames
/// as small as one pty read (1 KiB), so a frame-count cap would end an
/// attachment whose reader pauses for a few milliseconds during a flood, long
/// before its byte budget. A stalled attachment still never blocks routing.
fn attachment() -> (Sink, AttachReader) {
    let (data, rx) = mpsc::channel();
    let queued = Arc::new(AtomicUsize::new(0));
    let sink = Sink {
        data,
        end: Arc::default(),
        next_seq: Arc::default(),
        queued: queued.clone(),
    };
    let reader = AttachReader {
        rx,
        queued,
        buf: Vec::new(),
        pos: 0,
    };
    (sink, reader)
}

fn history_notice(message: &str) -> Vec<u8> {
    format!("\r\n[perch: terminal history incomplete — {message}]\r\n").into_bytes()
}

/// Output of one attachment. Returns EOF when the attachment ends.
pub struct AttachReader {
    rx: mpsc::Receiver<Vec<u8>>,
    queued: Arc<AtomicUsize>,
    buf: Vec<u8>,
    pos: usize,
}

impl Read for AttachReader {
    fn read(&mut self, out: &mut [u8]) -> io::Result<usize> {
        if self.pos >= self.buf.len() {
            match self.rx.recv() {
                Ok(chunk) => {
                    self.queued
                        .fetch_sub(chunk.len() + FRAME_COST, Ordering::SeqCst);
                    self.buf = chunk;
                    self.pos = 0;
                }
                Err(_) => return Ok(0),
            }
        }
        let n = out.len().min(self.buf.len() - self.pos);
        out[..n].copy_from_slice(&self.buf[self.pos..self.pos + n]);
        self.pos += n;
        Ok(n)
    }
}

/// Waits for an attachment to end.
pub struct AttachWaiter {
    end: Arc<EndState>,
    next_seq: Arc<AtomicU64>,
}

impl AttachWaiter {
    pub fn wait(&self) -> AttachEnd {
        let mut slot = self.end.end.lock();
        loop {
            if let Some(end) = *slot {
                return end;
            }
            self.end.cv.wait(&mut slot);
        }
    }

    pub fn try_end(&self) -> Option<AttachEnd> {
        *self.end.end.lock()
    }

    /// Seq of the next byte not yet received — pass as `since` to resume.
    pub fn next_seq(&self) -> u64 {
        self.next_seq.load(Ordering::SeqCst)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn attachment_bytes_are_bounded_even_with_large_replay_frames() {
        let (sink, mut reader) = attachment();
        let queued = sink.queued.clone();
        let chunk = 4 * 1024 * 1024 - FRAME_COST;
        for _ in 0..MAX_ATTACH_BYTES / (chunk + FRAME_COST) {
            assert!(sink.send(vec![0; chunk]));
        }
        assert!(
            !sink.send(vec![0; chunk]),
            "frame count alone permits huge replay queues"
        );
        assert_eq!(queued.load(Ordering::SeqCst), MAX_ATTACH_BYTES);
        assert_eq!(reader.read(&mut [0]).unwrap(), 1);
        assert_eq!(
            queued.load(Ordering::SeqCst),
            MAX_ATTACH_BYTES - chunk - FRAME_COST
        );
        assert!(
            sink.send(vec![0; chunk]),
            "consuming a frame releases its queue budget"
        );
    }

    // A reader that pauses while a new viewer joins (about 16 ms for a 700 KB
    // replay) must not lose its attachment to a flood of 1 KiB pty reads.
    #[test]
    fn a_briefly_stalled_reader_keeps_a_flood_of_small_frames() {
        let (sink, mut reader) = attachment();
        for _ in 0..4096 {
            assert!(
                sink.send(vec![b'x'; 1024]),
                "4 MiB of 1 KiB frames ended the attachment"
            );
        }
        let mut out = vec![0; 4096 * 1024];
        reader.read_exact(&mut out).unwrap();
        assert_eq!(sink.queued.load(Ordering::SeqCst), 0);
        // The byte budget still bounds tiny frames, counting their cost.
        let mut accepted = 0;
        while sink.send(Vec::new()) {
            accepted += 1;
        }
        assert_eq!(accepted, MAX_ATTACH_BYTES / FRAME_COST);
    }
}
