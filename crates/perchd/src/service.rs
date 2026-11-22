//! `perch daemon service install|status|uninstall [--port N] [--core PATH] [--dry-run]`: keep a headless
//! `perch-core` running on this computer, as a systemd user unit (Linux) or a LaunchAgent (macOS), so a
//! remote host answers without anyone starting it (docs/ARCHITECTURE.md, "Add machine").
//!
//! Each verb is a plan of steps (write a file, run a command, remove a file) built from the platform, the home
//! directory and the core's path alone, so `--dry-run` prints exactly what a real run does and a test can check
//! the plan without touching the machine. A real run stops at the first step that fails and says which.
//! Nothing here starts a core by itself or changes another user's files.

use std::path::{Path, PathBuf};
use std::process::Command;

/// The unit's and the agent's name.
const NAME: &str = "perch-core";
const LABEL: &str = "com.perch.core";
/// The port a core listens on when none is asked for (`CliArgs`).
const DEFAULT_PORT: u16 = 7788;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Os {
    Linux,
    Mac,
}

impl Os {
    fn this() -> Result<Self, String> {
        match std::env::consts::OS {
            "linux" => Ok(Os::Linux),
            "macos" => Ok(Os::Mac),
            other => Err(format!(
                "a service is installed on Linux and macOS, not {other}"
            )),
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Verb {
    Install,
    Status,
    Uninstall,
}

#[derive(Debug, PartialEq, Eq)]
pub enum Step {
    Write {
        path: PathBuf,
        text: String,
    },
    /// A command whose failure ends the run.
    Run(Vec<String>),
    /// A command that may fail (stopping what is not running); its failure is not one.
    TryRun(Vec<String>),
    Remove(PathBuf),
}

/// Where the service's definition lives.
fn definition(os: Os, home: &Path) -> PathBuf {
    match os {
        Os::Linux => home
            .join(".config/systemd/user")
            .join(format!("{NAME}.service")),
        Os::Mac => home
            .join("Library/LaunchAgents")
            .join(format!("{LABEL}.plist")),
    }
}

/// Quotes one word of a systemd `ExecStart` line.
fn systemd_word(word: &str) -> String {
    if word
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || "/._-:=@%+".contains(c))
    {
        word.to_string()
    } else {
        format!("\"{}\"", word.replace('\\', "\\\\").replace('"', "\\\""))
    }
}

fn xml(text: &str) -> String {
    text.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
}

/// The unit or plist that runs `core --port port`, restarted when it exits.
pub fn definition_text(os: Os, core: &Path, port: u16, home: &Path) -> String {
    let core = core.to_string_lossy();
    match os {
        Os::Linux => format!(
            "[Unit]\nDescription=Perch core (headless)\nAfter=network-online.target\n\n[Service]\n\
             ExecStart={} --port {port}\nRestart=on-failure\nRestartSec=3\n\n[Install]\nWantedBy=default.target\n",
            systemd_word(&core)
        ),
        Os::Mac => {
            let log = home.join(".perch/core.log");
            let log = xml(&log.to_string_lossy());
            format!(
                "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n\
                 <!DOCTYPE plist PUBLIC \"-//Apple//DTD PLIST 1.0//EN\" \"http://www.apple.com/DTDs/PropertyList-1.0.dtd\">\n\
                 <plist version=\"1.0\">\n<dict>\n  <key>Label</key><string>{LABEL}</string>\n  <key>ProgramArguments</key>\n  <array>\n    \
                 <string>{}</string>\n    <string>--port</string>\n    <string>{port}</string>\n  </array>\n  \
                 <key>RunAtLoad</key><true/>\n  <key>KeepAlive</key><true/>\n  \
                 <key>StandardOutPath</key><string>{log}</string>\n  <key>StandardErrorPath</key><string>{log}</string>\n</dict>\n</plist>\n",
                xml(&core)
            )
        }
    }
}

fn argv(words: &[&str]) -> Vec<String> {
    words.iter().map(|w| w.to_string()).collect()
}

/// What `verb` does, in order. `uid` is the user's, which macOS's launchd domain names.
pub fn plan(verb: Verb, os: Os, home: &Path, uid: u32, core: &Path, port: u16) -> Vec<Step> {
    let path = definition(os, home);
    let domain = format!("gui/{uid}");
    let target = format!("{domain}/{LABEL}");
    let unit = format!("{NAME}.service");
    match (verb, os) {
        (Verb::Install, Os::Linux) => vec![
            Step::Write {
                path,
                text: definition_text(os, core, port, home),
            },
            Step::Run(argv(&["systemctl", "--user", "daemon-reload"])),
            Step::Run(argv(&["systemctl", "--user", "enable", &unit])),
            // `enable --now` leaves a running unit alone, so a reinstall with another port or binary would
            // keep the old process; restart starts an inactive unit too.
            Step::Run(argv(&["systemctl", "--user", "restart", &unit])),
        ],
        (Verb::Install, Os::Mac) => vec![
            Step::Write {
                path: path.clone(),
                text: definition_text(os, core, port, home),
            },
            // A loaded copy is replaced, not stacked.
            Step::TryRun(argv(&["launchctl", "bootout", &target])),
            Step::Run(argv(&[
                "launchctl",
                "bootstrap",
                &domain,
                &path.to_string_lossy(),
            ])),
        ],
        (Verb::Status, Os::Linux) => vec![Step::TryRun(argv(&[
            "systemctl",
            "--user",
            "status",
            "--no-pager",
            &unit,
        ]))],
        (Verb::Status, Os::Mac) => vec![Step::TryRun(argv(&["launchctl", "print", &target]))],
        (Verb::Uninstall, Os::Linux) => vec![
            Step::TryRun(argv(&["systemctl", "--user", "disable", "--now", &unit])),
            Step::Remove(path),
            Step::Run(argv(&["systemctl", "--user", "daemon-reload"])),
        ],
        (Verb::Uninstall, Os::Mac) => vec![
            Step::TryRun(argv(&["launchctl", "bootout", &target])),
            Step::Remove(path),
        ],
    }
}

fn describe(step: &Step) -> String {
    match step {
        Step::Write { path, text } => format!(
            "write {}:\n{}",
            path.display(),
            text.trim_end().replace('\n', "\n    ")
        ),
        Step::Run(words) | Step::TryRun(words) => format!("run {}", words.join(" ")),
        Step::Remove(path) => format!("remove {}", path.display()),
    }
}

/// Does one step; the error says what failed.
fn perform(step: &Step) -> Result<(), String> {
    match step {
        Step::Write { path, text } => {
            if let Some(dir) = path.parent() {
                std::fs::create_dir_all(dir)
                    .map_err(|e| format!("cannot create {}: {e}", dir.display()))?;
            }
            std::fs::write(path, text).map_err(|e| format!("cannot write {}: {e}", path.display()))
        }
        Step::Run(words) | Step::TryRun(words) => {
            let status = Command::new(&words[0])
                .args(&words[1..])
                .status()
                .map_err(|e| format!("cannot run {}: {e}", words[0]))?;
            match (status.success(), step) {
                (true, _) | (false, Step::TryRun(_)) => Ok(()),
                (false, _) => Err(format!("{} failed ({status})", words.join(" "))),
            }
        }
        Step::Remove(path) => match std::fs::remove_file(path) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => {
                Err(format!("cannot remove {}: {e}", path.display()))
            }
            _ => Ok(()),
        },
    }
}

/// The core to run: `--core`, else the one beside this program, else the one Add machine installs.
fn find_core(asked: Option<PathBuf>, home: &Path) -> Result<PathBuf, String> {
    // A path the person named is never swapped for another.
    if let Some(path) = asked {
        return if path.is_file() {
            Ok(path.canonicalize().unwrap_or(path))
        } else {
            Err(format!("{} is not a file", path.display()))
        };
    }
    let beside = std::env::current_exe()
        .ok()
        .and_then(|exe| Some(exe.parent()?.join(NAME)));
    let installed = home.join(".local/bin").join(NAME);
    let found = beside.into_iter().chain([installed]).find(|p| p.is_file());
    found
        .ok_or_else(|| {
            format!(
                "{NAME} was not found next to perch or in ~/.local/bin; name it with --core <path>"
            )
        })
        .map(|p| p.canonicalize().unwrap_or(p))
}

pub fn run(args: &[String]) -> Result<(), String> {
    let usage =
        "usage: perch daemon service install|status|uninstall [--port N] [--core PATH] [--dry-run]";
    let verb = match args.first().map(String::as_str) {
        Some("install") => Verb::Install,
        Some("status") => Verb::Status,
        Some("uninstall") => Verb::Uninstall,
        _ => return Err(usage.into()),
    };
    let (mut port, mut core, mut dry) = (DEFAULT_PORT, None, false);
    let mut rest = args[1..].iter();
    while let Some(arg) = rest.next() {
        match arg.as_str() {
            "--port" => {
                port = rest
                    .next()
                    .and_then(|p| p.parse().ok())
                    .ok_or("--port needs a port number")?
            }
            "--core" => core = Some(PathBuf::from(rest.next().ok_or("--core needs a path")?)),
            "--dry-run" => dry = true,
            other => return Err(format!("unknown option {other}; {usage}")),
        }
    }
    let os = Os::this()?;
    let home = std::env::var_os("HOME")
        .map(PathBuf::from)
        .ok_or("HOME is not set")?;
    // The program is only needed to install; status and uninstall name no path.
    let core = if verb == Verb::Install {
        find_core(core, &home)?
    } else {
        PathBuf::new()
    };
    let uid = unsafe { libc::getuid() };
    for step in plan(verb, os, &home, uid, &core, port) {
        if dry {
            println!("{}", describe(&step));
        } else {
            perform(&step)?;
        }
    }
    if verb == Verb::Install && os == Os::Linux {
        // A user unit stops at logout unless the user lingers: say so, change nothing.
        println!("To keep it running when nobody is logged in: loginctl enable-linger $USER");
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    const HOME: &str = "/home/u";

    #[test]
    fn install_writes_the_definition_then_starts_it_on_each_platform() {
        let core = Path::new("/home/u/.local/bin/perch-core");
        let linux = plan(Verb::Install, Os::Linux, Path::new(HOME), 1000, core, 7788);
        let [Step::Write { path, text }, Step::Run(reload), Step::Run(enable), Step::Run(restart)] =
            &linux[..]
        else {
            panic!("{linux:?}")
        };
        assert_eq!(
            path,
            Path::new("/home/u/.config/systemd/user/perch-core.service")
        );
        assert!(
            text.contains("ExecStart=/home/u/.local/bin/perch-core --port 7788\n"),
            "{text}"
        );
        assert!(text.contains("Restart=on-failure") && text.contains("WantedBy=default.target"));
        assert_eq!(reload.join(" "), "systemctl --user daemon-reload");
        assert_eq!(
            enable.join(" "),
            "systemctl --user enable perch-core.service"
        );
        assert_eq!(
            restart.join(" "),
            "systemctl --user restart perch-core.service",
            "an active unit is restarted onto the new port and binary; an inactive one starts"
        );

        let mac = plan(
            Verb::Install,
            Os::Mac,
            Path::new("/Users/u"),
            501,
            core,
            9000,
        );
        let [Step::Write { path, text }, Step::TryRun(out), Step::Run(boot)] = &mac[..] else {
            panic!("{mac:?}")
        };
        assert_eq!(
            path,
            Path::new("/Users/u/Library/LaunchAgents/com.perch.core.plist")
        );
        assert!(
            text.contains("<string>--port</string>\n    <string>9000</string>")
                && text.contains("<key>KeepAlive</key><true/>")
        );
        assert!(text.contains("/Users/u/.perch/core.log"));
        assert_eq!(
            out.join(" "),
            "launchctl bootout gui/501/com.perch.core",
            "a loaded copy is replaced"
        );
        assert_eq!(
            boot.join(" "),
            "launchctl bootstrap gui/501 /Users/u/Library/LaunchAgents/com.perch.core.plist"
        );
    }

    #[test]
    fn status_changes_nothing_and_uninstall_stops_then_removes() {
        let core = Path::new("");
        for os in [Os::Linux, Os::Mac] {
            let status = plan(Verb::Status, os, Path::new(HOME), 1, core, 7788);
            assert!(matches!(&status[..], [Step::TryRun(_)]), "{status:?}");
            let gone = plan(Verb::Uninstall, os, Path::new(HOME), 1, core, 7788);
            assert!(
                matches!(gone.first(), Some(Step::TryRun(_))),
                "stopped first: {gone:?}"
            );
            assert!(gone
                .iter()
                .any(|s| matches!(s, Step::Remove(p) if p == &definition(os, Path::new(HOME)))));
        }
    }

    #[test]
    fn a_path_with_a_space_is_quoted_for_systemd_and_escaped_for_the_plist() {
        let core = Path::new("/opt/my apps/perch-core");
        let text = definition_text(Os::Linux, core, 1, Path::new(HOME));
        assert!(
            text.contains("ExecStart=\"/opt/my apps/perch-core\" --port 1"),
            "{text}"
        );
        let plist = definition_text(
            Os::Mac,
            Path::new("/opt/a&b/perch-core"),
            1,
            Path::new(HOME),
        );
        assert!(plist.contains("/opt/a&amp;b/perch-core"), "{plist}");
    }

    #[test]
    fn a_dry_run_touches_nothing_and_a_real_write_and_remove_round_trip() {
        let dir = std::env::temp_dir().join(format!("perch-service-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let file = dir.join("a/b/unit");
        let write = Step::Write {
            path: file.clone(),
            text: "x".into(),
        };
        assert!(describe(&write).starts_with("write "));
        assert!(!file.exists(), "describing is not doing");
        perform(&write).unwrap();
        assert_eq!(std::fs::read_to_string(&file).unwrap(), "x");
        perform(&Step::Remove(file.clone())).unwrap();
        perform(&Step::Remove(file)).unwrap(); // already gone is fine
        assert!(perform(&Step::Run(argv(&["false"]))).is_err());
        assert!(perform(&Step::TryRun(argv(&["false"]))).is_ok());
        let _ = std::fs::remove_dir_all(&dir);
    }
}
