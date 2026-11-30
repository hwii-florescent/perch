//! The runtime's handle on perchd, the terminal daemon (`crates/perchd`).
//!
//! Every persistent terminal (agent CLIs, workspace shells) lives in the
//! daemon, keyed by its stable perch key, so it survives this process exiting.
//! One shared client multiplexes them; it reconnects (starting the daemon if
//! needed) the next time it is asked for after the connection drops.

use perchd::client::Client;
use std::path::PathBuf;
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

static CLIENT: Mutex<Option<Client>> = Mutex::new(None);
// Capture before boot/provider environment changes. This is lifecycle metadata,
// not a provider-controlled environment setting; perchd strips it from children.
static CLEANUP_OWNER: OnceLock<Option<String>> = OnceLock::new();

/// If this process was started as the daemon (`<exe> __perchd serve …`, see
/// [`connect`]), run it and exit. Call first thing in `main`, before any async
/// runtime or window exists.
pub fn run_if_requested() {
    CLEANUP_OWNER.get_or_init(|| std::env::var(perchd::proto::CLEANUP_OWNER_ENV).ok());
    perchd::raise_fd_limit(); // for the core and the daemon alike
    let mut args = std::env::args();
    let _exe = args.next();
    if args.next().as_deref() != Some("__perchd") {
        return;
    }
    let rest: Vec<String> = args.collect();
    let exe = std::env::current_exe()
        .map(|p| p.display().to_string())
        .unwrap_or_default();
    std::process::exit(perchd::cli_main(&rest, vec![exe, "__perchd".into()]));
}

pub fn dir() -> PathBuf {
    #[cfg(test)]
    {
        std::env::temp_dir().join(format!("perch-core-test-{}", std::process::id()))
    }
    #[cfg(not(test))]
    {
        perchd::server::default_dir()
    }
}

/// Where each running core records its pid (one empty file named by pid).
/// An agent's wrapper shell (`agent_runtime::in_shell`) reads it to tell "the
/// agent exited while perch was away" (killed from Activity Monitor, say)
/// from "the user quit it in a pane".
pub fn cores_dir() -> PathBuf {
    dir().join("cores")
}

/// Marker the wrapper drops when its agent exits while no core is running;
/// the next core to boot resumes that agent (`server/recover.rs`).
pub fn exit_marker(terminal_key: &str) -> PathBuf {
    dir().join("agent-exit").join(terminal_key)
}

/// Announce this core to the wrappers and forget cores that are gone.
/// ponytail: a crashed core's file outlives it until its pid is reused, which
/// at worst skips one resume; a pid-reuse-proof lock would need flock.
pub fn register_core() {
    let cores = cores_dir();
    if std::fs::create_dir_all(&cores).is_err() {
        return;
    }
    if let Ok(entries) = std::fs::read_dir(&cores) {
        for entry in entries.flatten() {
            let alive = entry
                .file_name()
                .to_str()
                .and_then(|name| name.parse::<i32>().ok())
                .is_some_and(|pid| unsafe { libc::kill(pid, 0) } == 0);
            if !alive {
                let _ = std::fs::remove_file(entry.path());
            }
        }
    }
    let _ = std::fs::write(cores.join(std::process::id().to_string()), b"");
}

/// The shared client, connecting (and starting the daemon) on first use or
/// after the previous connection was lost.
pub fn client() -> anyhow::Result<Client> {
    let mut slot = CLIENT.lock().unwrap();
    if let Some(client) = slot.as_ref().filter(|c| !c.is_closed()) {
        return Ok(client.clone());
    }
    let client = connect()?;
    *slot = Some(client.clone());
    Ok(client)
}

/// The last problem [`health_problem`] found, for clients that connect
/// while it lasts. `None` while the daemon is healthy.
static PROBLEM: Mutex<Option<String>> = Mutex::new(None);

/// What is wrong with the running daemon, as this core sees it: a health
/// check it did not answer, or locks it reports stuck. `None` when it is
/// healthy, and when this core holds no connection (a daemon that is not
/// running is started on demand, which is not a fault). Blocks for at most
/// the client's call timeout. Never starts, stops or restarts anything.
pub fn health_problem() -> Option<String> {
    let client = CLIENT
        .try_lock()
        .ok()?
        .as_ref()
        .filter(|c| !c.is_closed())?
        .clone();
    match client.health() {
        Ok(health) if health.stuck.is_empty() => None,
        Ok(health) => Some(format!("stuck: {}", health.stuck.join("; "))),
        // A connection that closed meanwhile is reconnected on next use.
        Err(_) if client.is_closed() => None,
        Err(error) => Some(error.to_string()),
    }
}

pub fn set_problem(problem: Option<String>) {
    *PROBLEM.lock().unwrap_or_else(|e| e.into_inner()) = problem;
}

pub fn last_problem() -> Option<String> {
    PROBLEM.lock().unwrap_or_else(|e| e.into_inner()).clone()
}

#[cfg(not(test))]
fn connect() -> anyhow::Result<Client> {
    let dir = dir();
    // The daemon is this very binary re-run with `__perchd` (see main.rs), so
    // the desktop app needs no extra executable. Inside an AppImage the exe
    // lives on a FUSE mount that vanishes when the app quits, so re-run the
    // AppImage itself: its runtime then keeps a mount alive for the daemon.
    let exe = match std::env::var_os("APPIMAGE") {
        Some(appimage) => PathBuf::from(appimage),
        None => std::env::current_exe()?,
    }
    .display()
    .to_string();
    Ok(Client::connect_or_spawn(&dir, || {
        #[cfg(target_os = "macos")]
        let exe = stable_exe(&exe, &dir);
        let command = perchd::spawn_command(&[exe, "__perchd".into()], &dir);
        #[cfg(target_os = "macos")]
        let command = launchd_job(&command, &dir);
        command
    })?)
}

/// The daemon outlives app updates, and an update replaces the installed
/// bundle, so a daemon running from it ends up on a deleted path and macOS
/// stops attributing its terminals to the app's grants (Full Disk Access...).
/// Run it from a private copy of the bundle instead, named by the code
/// directory hash: an update that keeps the hash reuses the copy; one that
/// changes it gets a new copy beside it, and an older copy is deleted only
/// once no process uses it. Same approach as Orca's terminal host. Any failure
/// falls back to the installed exe, with the old update caveat.
#[cfg(all(target_os = "macos", not(test)))]
fn stable_exe(exe: &str, dir: &std::path::Path) -> String {
    let root = dir.join("host");
    let copy = (|| {
        let exe = std::path::Path::new(exe);
        let bundle = bundle_of(exe)?;
        let hash = cdhash(bundle)?;
        let copy = publish_copy(bundle, &root, &hash)
            .map_err(|e| eprintln!("perchd host copy failed: {e}"))
            .ok()?;
        crate::daemon_host::clean_stale_staging(&root);
        retire_unused_copies(&root, &copy);
        // Off this path: it only unloads exited jobs and must not delay the spawn.
        std::thread::spawn(|| crate::daemon_host::sweep_dead_jobs(crate::daemon_host::JOB_PREFIX));
        Some(copy.join("Contents/MacOS").join(exe.file_name()?))
    })();
    copy.map_or_else(|| exe.to_string(), |p| p.display().to_string())
}

/// `<name>.app` of `<name>.app/Contents/MacOS/<exe>`.
#[cfg(target_os = "macos")]
fn bundle_of(exe: &std::path::Path) -> Option<&std::path::Path> {
    let macos = exe.parent()?;
    let bundle = macos.parent()?.parent()?;
    (macos.ends_with("Contents/MacOS") && bundle.extension()? == "app").then_some(bundle)
}

#[cfg(all(target_os = "macos", not(test)))]
fn cdhash(bundle: &std::path::Path) -> Option<String> {
    let out = std::process::Command::new("/usr/bin/codesign")
        .arg("-dvvv")
        .arg(bundle)
        .output()
        .ok()?;
    let text = String::from_utf8_lossy(&out.stderr).into_owned();
    let hash = text.lines().find_map(|l| l.strip_prefix("CDHash="))?;
    (hash.len() >= 40 && hash.bytes().all(|b| b.is_ascii_hexdigit())).then(|| hash.to_string())
}

/// `<root>/terminal-host-<hash>/app.noindex/<name>.app` (`.noindex` keeps
/// Spotlight out), cloned and verified in a staging dir before it appears.
#[cfg(target_os = "macos")]
fn publish_copy(
    bundle: &std::path::Path,
    root: &std::path::Path,
    hash: &str,
) -> std::io::Result<PathBuf> {
    let name = bundle.file_name().unwrap_or_default();
    let published = root.join(format!("terminal-host-{hash}"));
    let copy = published.join("app.noindex").join(name);
    if copy.exists() {
        return Ok(copy);
    }
    let staging = root.join(format!("{hash}.staging-{}", std::process::id()));
    let staged = staging.join("app.noindex").join(name);
    let _ = std::fs::remove_dir_all(&staging);
    let built = (|| {
        std::fs::create_dir_all(staged.parent().unwrap())?;
        let ok =
            |status: std::io::Result<std::process::ExitStatus>| status.is_ok_and(|s| s.success());
        let cloned = std::process::Command::new("/usr/bin/ditto")
            .arg(bundle)
            .arg(&staged)
            .status();
        let verified = std::process::Command::new("/usr/bin/codesign")
            .args(["--verify", "--strict"])
            .arg(&staged)
            .status();
        if !ok(cloned) || !ok(verified) {
            return Err(std::io::Error::other(
                "could not copy and verify the bundle",
            ));
        }
        // A concurrent core may have published the same copy first.
        std::fs::rename(&staging, &published).or_else(|e| copy.exists().then_some(()).ok_or(e))
    })();
    let _ = std::fs::remove_dir_all(&staging);
    built.map(|()| copy)
}

/// Delete other copies only after a complete `lsof` scan finds no user (it
/// exits 1 with no output); anything uncertain keeps the copy.
#[cfg(all(target_os = "macos", not(test)))]
fn retire_unused_copies(root: &std::path::Path, keep: &std::path::Path) {
    let Ok(entries) = std::fs::read_dir(root) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        let is_copy = entry
            .file_name()
            .to_string_lossy()
            .starts_with("terminal-host-");
        if !is_copy || keep.starts_with(&path) {
            continue;
        }
        let Ok(scan) = std::process::Command::new("/usr/sbin/lsof")
            .args(["-F", "p", "+D"])
            .arg(&path)
            .output()
        else {
            continue;
        };
        if scan.status.code() == Some(1) && scan.stdout.is_empty() && scan.stderr.is_empty() {
            // Running a copy may have registered it with LaunchServices.
            let _ = std::process::Command::new(
                "/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister",
            )
            .arg("-u")
            .arg(path.join("app.noindex").join(keep.file_name().unwrap_or_default()))
            .status();
            let _ = std::fs::remove_dir_all(&path);
        }
    }
}

/// macOS keeps an app "running in the background" while anything it spawned
/// is alive in its coalition, so a forked daemon (setsid or not) keeps a quit
/// perch.app alive. Only launchd starts a process in a coalition of its own:
/// run perchd as a per-user launchd job. Not a LaunchAgent (no plist in
/// ~/Library), so like before it never starts at login. The label is per
/// (exe, dir): a job already loaded under it has these exact arguments, and
/// `kickstart` starts it again once it has exited.
#[cfg(all(target_os = "macos", not(test)))]
fn launchd_job(daemon: &std::process::Command, dir: &std::path::Path) -> std::process::Command {
    use std::hash::{Hash, Hasher};
    let argv: Vec<String> = std::iter::once(daemon.get_program())
        .chain(daemon.get_args())
        .map(|arg| arg.to_string_lossy().into_owned())
        .collect();
    let mut hasher = std::collections::hash_map::DefaultHasher::new();
    argv.hash(&mut hasher);
    let label = format!("dev.hwii.perch.perchd.{:016x}", hasher.finish());
    let plist = dir.join(format!("{label}.plist"));
    let _ = std::fs::write(
        &plist,
        launchd_plist(&label, &argv, &dir.join("daemon.log")),
    );
    let domain = format!("gui/{}", unsafe { libc::getuid() });
    let mut command = std::process::Command::new("/bin/sh");
    command.args([
        "-c",
        r#"launchctl bootstrap "$1" "$2" 2>/dev/null || exec launchctl kickstart "$1/$3""#,
        "sh",
        &domain,
        &plist.display().to_string(),
        &label,
    ]);
    command
}

/// The job: started once on load and never restarted by launchd (perchd
/// exits on its own terms), its children (the agents) never killed with it.
#[cfg(any(target_os = "macos", test))]
pub(crate) fn launchd_plist(label: &str, argv: &[String], log: &std::path::Path) -> String {
    let xml = |s: &str| {
        s.replace('&', "&amp;")
            .replace('<', "&lt;")
            .replace('>', "&gt;")
    };
    let args: String = argv
        .iter()
        .map(|arg| format!("<string>{}</string>", xml(arg)))
        .collect();
    let log = xml(&log.display().to_string());
    format!(
        r#"<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>{label}</string>
<key>ProgramArguments</key><array>{args}</array>
<key>RunAtLoad</key><true/>
<key>KeepAlive</key><false/>
<key>AbandonProcessGroup</key><true/>
<key>ProcessType</key><string>Interactive</string>
<key>StandardOutPath</key><string>{log}</string>
<key>StandardErrorPath</key><string>{log}</string>
</dict></plist>
"#
    )
}

/// Tests run the daemon on a thread of the test process, in a per-process
/// directory, so they never touch the user's real daemon.
#[cfg(test)]
fn connect() -> anyhow::Result<Client> {
    static STARTED: std::sync::Once = std::sync::Once::new();
    let dir = dir();
    STARTED.call_once(|| {
        let _ = std::fs::remove_dir_all(&dir);
        let dir = dir.clone();
        std::thread::spawn(move || {
            perchd::server::run(perchd::server::Config {
                dir,
                idle_exit: None,
            })
        });
    });
    let socket = perchd::server::socket_path(&dir);
    let deadline = Instant::now() + Duration::from_secs(5);
    loop {
        match Client::connect(&socket) {
            Ok(client) => return Ok(client),
            Err(e) if Instant::now() > deadline => return Err(e.into()),
            Err(_) => std::thread::sleep(Duration::from_millis(10)),
        }
    }
}

/// Losing contact is not evidence that a process stopped.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RuntimeState {
    Alive,
    Exited,
    Unknown,
}

pub fn session_state(key: &str) -> RuntimeState {
    match client().and_then(|c| session_state_with(&c, key)) {
        Ok(state) => state,
        Err(_) => RuntimeState::Unknown,
    }
}

fn session_state_with(client: &Client, key: &str) -> anyhow::Result<RuntimeState> {
    Ok(match client.session(key)? {
        Some(info) if info.alive => RuntimeState::Alive,
        _ => RuntimeState::Exited,
    })
}

/// What perchd reports for one key: its state, its process's incarnation and,
/// once it exited, its code. Unknown when perchd did not answer.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SessionRuntime {
    pub state: RuntimeState,
    pub incarnation: Option<String>,
    pub exit_code: Option<i32>,
}

pub fn session_info(key: &str) -> SessionRuntime {
    match client().and_then(|c| Ok(c.session(key)?)) {
        Ok(info) => session_runtime(info),
        Err(_) => SessionRuntime {
            state: RuntimeState::Unknown,
            incarnation: None,
            exit_code: None,
        },
    }
}

fn session_runtime(info: Option<perchd::proto::SessionInfo>) -> SessionRuntime {
    match info {
        Some(info) => SessionRuntime {
            state: if info.alive {
                RuntimeState::Alive
            } else {
                RuntimeState::Exited
            },
            // An older daemon's metadata has none: that is not an identity.
            incarnation: Some(info.cleanup.incarnation).filter(|id| !id.is_empty()),
            exit_code: info.exit_code,
        },
        None => SessionRuntime {
            state: RuntimeState::Exited,
            incarnation: None,
            exit_code: None,
        },
    }
}

/// Why an attach-only open or an incarnation-checked stop was refused; `code`
/// is the wire error code. Nothing was started or stopped.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RuntimeRefusal {
    pub code: &'static str,
    pub message: String,
}

impl std::fmt::Display for RuntimeRefusal {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.message)
    }
}

impl std::error::Error for RuntimeRefusal {}

impl RuntimeRefusal {
    pub fn new(code: &'static str, message: impl Into<String>) -> Self {
        Self {
            code,
            message: message.into(),
        }
    }

    /// The refusal inside an `anyhow` chain, if there is one.
    pub fn find(error: &anyhow::Error) -> Option<&Self> {
        error.chain().find_map(|cause| cause.downcast_ref::<Self>())
    }
}

/// Whether `runtime` is the live process `expected` names. Anything else is a
/// refusal: exited, a different process, or a state perchd did not certify.
pub fn expect_incarnation(runtime: &SessionRuntime, expected: &str) -> Result<(), RuntimeRefusal> {
    match (&runtime.state, runtime.incarnation.as_deref()) {
        (RuntimeState::Unknown, _) => Err(RuntimeRefusal::new(
            "runtime_state_unknown",
            "The terminal daemon did not answer; the process state is unknown. Nothing was started.",
        )),
        (RuntimeState::Exited, _) => Err(RuntimeRefusal::new(
            "runtime_exited",
            match runtime.exit_code {
                Some(code) => format!("The process exited (code {code}); it was not restarted."),
                None => "The process is no longer running; it was not restarted.".to_string(),
            },
        )),
        (RuntimeState::Alive, None) => Err(RuntimeRefusal::new(
            "runtime_state_unknown",
            "This host's terminal daemon does not report process identities; update perch on it. Nothing was attached.",
        )),
        (RuntimeState::Alive, Some(actual)) if actual != expected => Err(RuntimeRefusal::new(
            "runtime_incarnation_changed",
            "A different process now runs here. Nothing was attached or stopped.",
        )),
        (RuntimeState::Alive, Some(_)) => Ok(()),
    }
}

/// Whether `key`'s whole process group is confirmed gone: no session, or one whose leader exited and
/// whose original group perchd saw empty (`group_stopped`). A leader that exited while a process it
/// started still runs is `Alive`; lost contact is `Unknown`.
pub fn group_state(key: &str) -> RuntimeState {
    match client().and_then(|client| Ok(client.session(key)?)) {
        Ok(None) => RuntimeState::Exited,
        Ok(Some(info)) if info.alive => RuntimeState::Alive,
        Ok(Some(info)) if info.pid.is_none() || info.cleanup.group_stopped => RuntimeState::Exited,
        Ok(Some(_)) => RuntimeState::Alive,
        Err(_) => RuntimeState::Unknown,
    }
}

/// Conservative compatibility check: unknown must not authorize replacement.
pub fn session_alive(key: &str) -> bool {
    session_state(key) != RuntimeState::Exited
}

/// Terminate `key`'s process group and wait for the daemon to confirm the
/// exit, escalating from SIGHUP (what closing a terminal sends) to SIGKILL.
/// Returns whether the process is confirmed gone.
pub fn terminate(key: &str) -> bool {
    let Ok(client) = client() else { return false };
    terminate_with(&client, key)
}

pub(crate) fn terminate_with(client: &Client, key: &str) -> bool {
    for signal in [libc::SIGHUP, libc::SIGKILL] {
        if client.kill(key, signal).is_err() {
            return session_state_with(client, key).ok() == Some(RuntimeState::Exited);
        }
        let deadline = Instant::now() + Duration::from_millis(1500);
        while Instant::now() < deadline {
            if session_state_with(client, key).ok() == Some(RuntimeState::Exited) {
                return true;
            }
            std::thread::sleep(Duration::from_millis(20));
        }
    }
    session_state_with(client, key).ok() == Some(RuntimeState::Exited)
}

/// Terminate `key` and delete its history — for terminals closed for good.
pub fn discard(key: &str) {
    terminate(key);
    forget(key);
}

/// Delete `key`'s screen and output log from perchd, which otherwise keeps them for as long as
/// it runs. perchd refuses while the process runs or its group is unconfirmed, so call it once
/// the stop is confirmed; a missing session then reads as exited to every state check.
pub fn forget(key: &str) {
    if let Ok(client) = client() {
        let _ = client.remove(key);
    }
}

/// The environment a terminal child gets: this process's own (already fixed
/// up by `boot.rs`) plus the terminal overrides. Sent in full with every
/// create, so a daemon started by an older runtime can't hand out stale env.
pub fn terminal_env() -> Vec<(String, String)> {
    let mut env: Vec<(String, String)> = std::env::vars()
        .filter(|(name, _)| name != perchd::proto::CLEANUP_OWNER_ENV)
        .collect();
    if let Some(Some(owner)) = CLEANUP_OWNER.get() {
        env.push((perchd::proto::CLEANUP_OWNER_ENV.into(), owner.clone()));
    }
    env.extend(crate::terminal::terminal_env_overrides());
    env
}

#[cfg(test)]
mod tests {
    #[test]
    fn losing_daemon_contact_cannot_confirm_exit_or_successful_stop() {
        let client = perchd::client::Client::from_transport(std::io::empty(), std::io::sink());
        // Both list and kill now fail on a genuinely closed transport.
        assert!(super::session_state_with(&client, "still-running").is_err());
        assert!(!super::terminate_with(&client, "still-running"));
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn host_copy_is_published_once_and_keeps_the_signature() {
        use std::path::Path;
        let root = std::env::temp_dir().join(format!("perch-host-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let app = root.join("t.app");
        let macos = app.join("Contents/MacOS");
        std::fs::create_dir_all(&macos).unwrap();
        std::fs::write(app.join("Contents/Info.plist"), r#"<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict><key>CFBundleExecutable</key><string>t</string><key>CFBundleIdentifier</key><string>dev.test.t</string></dict></plist>"#).unwrap();
        std::fs::copy("/usr/bin/true", macos.join("t")).unwrap();
        let signed = std::process::Command::new("/usr/bin/codesign")
            .args(["-s", "-", "--force"])
            .arg(&app)
            .status()
            .unwrap();
        assert!(signed.success());
        assert_eq!(super::bundle_of(&macos.join("t")), Some(app.as_path()));
        assert_eq!(super::bundle_of(Path::new("/usr/bin/true")), None);
        let host = root.join("host");
        let first = super::publish_copy(&app, &host, "abc123").unwrap();
        assert!(first.join("Contents/MacOS/t").exists());
        // The installed bundle can now vanish without touching the copy.
        std::fs::remove_dir_all(&app).unwrap();
        assert_eq!(super::publish_copy(&app, &host, "abc123").unwrap(), first);
        let _ = std::fs::remove_dir_all(&root);
    }

    /// launchd silently refuses a malformed job, which would leave perch
    /// with no daemon; `plutil` is the same parser launchctl uses.
    #[cfg(target_os = "macos")]
    #[test]
    fn launchd_plist_parses() {
        let dir = std::env::temp_dir().join(format!("perch-plist-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("job.plist");
        let argv = ["/Apps/a & <b>.app/perch".to_string(), "__perchd".into()];
        std::fs::write(&path, super::launchd_plist("x.y", &argv, &dir.join("log"))).unwrap();
        let out = std::process::Command::new("plutil")
            .args(["-extract", "ProgramArguments.0", "raw"])
            .arg(&path)
            .output()
            .unwrap();
        let _ = std::fs::remove_dir_all(&dir);
        assert_eq!(String::from_utf8_lossy(&out.stdout).trim(), argv[0]);
    }
}
