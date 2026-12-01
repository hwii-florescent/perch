//! The `perch` command's own behaviour: agent verbs and the daemon aliases. No agent, no daemon.
use perchd::agent_cli::{write_core_file, CoreAddress, CORE_FILE};
use std::io::{Read, Write};
use std::net::TcpListener;
use std::path::PathBuf;
use std::process::{Command, Output};

const TOKEN: &str = "perch_agent_test-token-0123456789";

fn temp(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("perch-cli-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    dir
}

fn perch(dir: &std::path::Path, args: &[&str], identity: bool) -> Output {
    let mut command = Command::new(env!("CARGO_BIN_EXE_perch"));
    command
        .args(args)
        .env("PERCHD_DIR", dir)
        .env_remove("PERCH_SESSION")
        .env_remove("PERCH_TOKEN");
    if identity {
        command.env("PERCH_SESSION", "s1").env("PERCH_TOKEN", TOKEN);
    }
    command.output().unwrap()
}

fn text(output: &Output) -> String {
    format!(
        "{}{}",
        String::from_utf8_lossy(&output.stdout),
        String::from_utf8_lossy(&output.stderr)
    )
}

/// A stand-in core that answers one request, and hands back what it was sent.
fn answer_once(body: &'static str) -> (u16, std::thread::JoinHandle<String>) {
    let listener = TcpListener::bind(("127.0.0.1", 0)).unwrap();
    let port = listener.local_addr().unwrap().port();
    let handle = std::thread::spawn(move || {
        let (mut stream, _) = listener.accept().unwrap();
        let mut seen = vec![0u8; 8192];
        let n = stream.read(&mut seen).unwrap();
        write!(stream, "HTTP/1.0 200 OK\r\n\r\n{body}").unwrap();
        String::from_utf8_lossy(&seen[..n]).into_owned()
    });
    (port, handle)
}

#[test]
fn guide_is_served_by_the_binary_itself() {
    let dir = temp("guide");
    let output = perch(&dir, &["guide"], false);
    assert!(output.status.success());
    let guide = text(&output);
    assert!(guide.contains("perch whoami") && guide.contains("perch report"));
    assert!(
        guide.contains("never print"),
        "it must tell agents to keep the token private"
    );
    let _ = std::fs::remove_dir_all(dir);
}

#[test]
fn whoami_without_the_variables_names_them_and_does_not_guess() {
    let dir = temp("novars");
    let output = perch(&dir, &["whoami"], false);
    assert_eq!(output.status.code(), Some(1));
    let message = text(&output);
    assert!(
        message.contains("PERCH_SESSION and PERCH_TOKEN are not set"),
        "{message}"
    );
    assert!(
        message.contains("removed them"),
        "it must say a provider may have scrubbed them"
    );
    let _ = std::fs::remove_dir_all(dir);
}

#[test]
fn the_binary_dispatches_every_agent_verb_and_refuses_only_unknown_ones() {
    let dir = temp("dispatch");
    // A verb that reaches the agent client asks for the session's identity (exit 1); one the binary
    // does not dispatch is a usage error (exit 2) and never gets that far.
    for args in [&["projects"][..], &["reply", "hi"], &["whoami"]] {
        let output = perch(&dir, args, false);
        let message = text(&output);
        assert_eq!(output.status.code(), Some(1), "{args:?}: {message}");
        assert!(
            message.contains("PERCH_SESSION and PERCH_TOKEN are not set"),
            "{args:?}: {message}"
        );
    }
    let output = perch(&dir, &["no-such-verb"], false);
    assert_eq!(output.status.code(), Some(2));
    let usage = text(&output);
    assert!(
        usage.contains("|projects|") && usage.contains("|reply|"),
        "{usage}"
    );
    assert!(!usage.contains("__launch"), "{usage}");
    let _ = std::fs::remove_dir_all(dir);
}

/// A job that names its Project goes to a route only a core that knows `--project` has: an older core
/// refuses it (404) instead of starting the job in the lead's own Project, and the agent is told why.
#[test]
fn a_job_naming_a_project_is_never_sent_where_the_project_would_be_ignored() {
    let dir = temp("older-core");
    let listener = TcpListener::bind(("127.0.0.1", 0)).unwrap();
    let port = listener.local_addr().unwrap().port();
    let seen = std::thread::spawn(move || {
        let (mut stream, _) = listener.accept().unwrap();
        let mut seen = vec![0u8; 8192];
        let n = stream.read(&mut seen).unwrap();
        write!(stream, "HTTP/1.0 404 Not Found\r\n\r\n").unwrap();
        String::from_utf8_lossy(&seen[..n]).into_owned()
    });
    write_core_file(
        &dir,
        &CoreAddress {
            pid: std::process::id(),
            port,
            base_path: "/".into(),
            local_token: None,
        },
    )
    .unwrap();
    let output = perch(
        &dir,
        &[
            "spawn",
            "--agent",
            "claude",
            "--project",
            "web",
            "--task",
            "fix it",
        ],
        true,
    );
    let message = text(&output);
    assert_eq!(output.status.code(), Some(1), "{message}");
    assert!(message.contains("older than --project"), "{message}");
    assert!(seen.join().unwrap().starts_with("POST /agent/v2/spawn "));
    let _ = std::fs::remove_dir_all(dir);
}

/// `perch show`: the path goes to the core made absolute from where the agent runs, the title as given, and
/// the answer is the title the chat shows; a refusal is the core's own reason. The token is never printed.
#[test]
fn perch_show_sends_an_absolute_path_and_says_the_title_or_the_refusal() {
    let dir = temp("show");
    let me = std::process::id();
    for (status, body, expected) in [
        (
            "200 OK",
            r#"{"id":"v1","title":"Latency by region","kind":"picture"}"#,
            "Shown in the chat as \"Latency by region\"",
        ),
        (
            "400 Bad Request",
            r#"{"error":"only PNG, JPEG, GIF, WebP and SVG pictures can be shown; make the chart as one of those"}"#,
            "perch: only PNG, JPEG, GIF, WebP and SVG pictures can be shown",
        ),
    ] {
        let listener = TcpListener::bind(("127.0.0.1", 0)).unwrap();
        let port = listener.local_addr().unwrap().port();
        let seen = std::thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let mut seen = vec![0u8; 8192];
            let n = stream.read(&mut seen).unwrap();
            write!(stream, "HTTP/1.0 {status}\r\n\r\n{body}").unwrap();
            String::from_utf8_lossy(&seen[..n]).into_owned()
        });
        write_core_file(
            &dir,
            &CoreAddress {
                pid: me,
                port,
                base_path: "/".into(),
                local_token: None,
            },
        )
        .unwrap();
        let output = Command::new(env!("CARGO_BIN_EXE_perch"))
            .args(["show", "out/chart.png", "--title", "Latency by region"])
            .current_dir(&dir)
            .env("PERCHD_DIR", &dir)
            .env("PERCH_SESSION", "s1")
            .env("PERCH_TOKEN", TOKEN)
            .output()
            .unwrap();
        let shown = text(&output);
        assert!(shown.contains(expected), "{shown}");
        assert_eq!(
            output.status.success(),
            status.starts_with("200"),
            "{shown}"
        );
        assert!(!shown.contains(TOKEN), "the token is never printed");
        let request = seen.join().unwrap();
        assert!(
            request.starts_with("POST /agent/show HTTP/1.0\r\n"),
            "{request}"
        );
        let sent: serde_json::Value =
            serde_json::from_str(request.split("\r\n\r\n").nth(1).unwrap()).unwrap();
        let cwd = std::fs::canonicalize(&dir).unwrap();
        let path = sent["path"].as_str().unwrap();
        assert!(
            path == cwd.join("out/chart.png").to_str().unwrap()
                || path == dir.join("out/chart.png").to_str().unwrap(),
            "{path}"
        );
        assert_eq!(
            (sent["session"].as_str(), sent["title"].as_str()),
            (Some("s1"), Some("Latency by region"))
        );
    }
    let _ = std::fs::remove_dir_all(dir);
}

#[test]
fn whoami_finds_the_core_through_the_file_on_every_call() {
    let dir = temp("discovery");
    let me = std::process::id();
    for round in 0..2 {
        // A new core on a new port each time, as a desktop launch would be.
        let (port, request) = answer_once(
            r#"{"session":"s1","workspace":"nest","provider":"claude","incarnation":"run-1"}"#,
        );
        write_core_file(
            &dir,
            &CoreAddress {
                pid: me,
                port,
                base_path: "/".into(),
                local_token: None,
            },
        )
        .unwrap();
        let output = perch(&dir, &["whoami"], true);
        let shown = text(&output);
        assert!(output.status.success(), "round {round}: {shown}");
        assert!(
            shown.contains("session   s1") && shown.contains("provider  claude"),
            "{shown}"
        );
        assert!(!shown.contains(TOKEN), "the token is never printed");
        let request = request.join().unwrap();
        assert!(request.starts_with("POST /agent/whoami HTTP/1.0\r\n"));
        assert!(request.contains(&format!("Authorization: Bearer {TOKEN}\r\n")));
        assert!(request.ends_with(r#"{"session":"s1"}"#), "{request}");
    }
    let _ = std::fs::remove_dir_all(dir);
}

#[test]
fn a_dead_or_missing_core_is_an_error_not_a_guess() {
    let dir = temp("nocore");
    let missing = perch(&dir, &["whoami"], true);
    assert_eq!(missing.status.code(), Some(1));
    assert!(text(&missing).contains("no running Perch core"));
    write_core_file(
        &dir,
        &CoreAddress {
            pid: 2_147_483_646,
            port: 1,
            base_path: "/".into(),
            local_token: None,
        },
    )
    .unwrap();
    let dead = perch(&dir, &["whoami"], true);
    assert_eq!(dead.status.code(), Some(1));
    assert!(text(&dead).contains("no longer running"));
    assert!(!text(&dead).contains(TOKEN));
    assert!(
        dir.join(CORE_FILE).exists(),
        "reading never deletes another core's file"
    );
    let _ = std::fs::remove_dir_all(dir);
}

#[test]
fn report_sends_its_text_and_refuses_empty_or_oversized_ones_locally() {
    let dir = temp("report");
    let (port, request) = answer_once(r#"{"ok":true}"#);
    write_core_file(
        &dir,
        &CoreAddress {
            pid: std::process::id(),
            port,
            base_path: "/".into(),
            local_token: None,
        },
    )
    .unwrap();
    let output = perch(&dir, &["report", "done", "with", "it"], true);
    assert!(output.status.success(), "{}", text(&output));
    let sent = request.join().unwrap();
    let body: serde_json::Value =
        serde_json::from_str(sent.split_once("\r\n\r\n").unwrap().1).unwrap();
    assert_eq!(body["text"], "done with it");
    assert_eq!(
        (&body["outcome"], &body["files"]),
        (&serde_json::Value::Null, &serde_json::json!([]))
    );
    let empty = perch(&dir, &["report"], true);
    assert_eq!(empty.status.code(), Some(1));
    assert!(text(&empty).contains("needs text"));
    let long = "x".repeat(perchd::agent_cli::REPORT_MAX_CHARS + 1);
    let too_long = perch(&dir, &["report", &long], true);
    assert_eq!(too_long.status.code(), Some(1));
    assert!(text(&too_long).contains("limited to"));
    let _ = std::fs::remove_dir_all(dir);
}

/// `perch daemon <verb>` is the home of the daemon verbs; `ps`, `cleanup` and `release` keep a
/// bare alias. Both are connect-only: with no daemon they report nothing and create no
/// directory.
#[test]
fn daemon_verbs_work_under_daemon_and_as_the_old_aliases() {
    let dir = std::env::temp_dir().join(format!("perch-cli-alias-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    let path = dir.to_string_lossy().into_owned();
    for args in [
        vec!["ps", "--json", "--dir", &path],
        vec!["daemon", "ps", "--json", "--dir", &path],
        vec!["daemon", "list", "--json", "--dir", &path],
        vec!["cleanup", "--dry-run", "--json", "--dir", &path],
        vec!["daemon", "cleanup", "--dry-run", "--json", "--dir", &path],
    ] {
        let output = perch(&dir, &args, false);
        assert!(output.status.success(), "{args:?}: {}", text(&output));
        assert!(!dir.exists(), "{args:?} must not create state");
    }
    let plain = perch(&dir, &["ps", "--json", "--dir", &path], false);
    let nested = perch(&dir, &["daemon", "ps", "--json", "--dir", &path], false);
    assert_eq!(plain.stdout, nested.stdout);
    let unknown = perch(&dir, &["daemon", "no-such-verb"], false);
    assert_eq!(unknown.status.code(), Some(2));
}

/// `perch daemon service install --dry-run` prints what it would write and run for this platform and touches
/// nothing: the home directory stays empty. A verb it does not know, and a `--core` that is not a file, fail
/// before anything is written.
#[test]
fn service_dry_run_prints_the_plan_and_writes_nothing() {
    let home = temp("service-home");
    let core = home.join("perch-core");
    std::fs::write(&core, "").unwrap();
    let run = |args: &[&str]| {
        Command::new(env!("CARGO_BIN_EXE_perch"))
            .args(["daemon", "service"])
            .args(args)
            .env("HOME", &home)
            .output()
            .unwrap()
    };
    let core_path = core.to_string_lossy().into_owned();
    let output = run(&[
        "install",
        "--dry-run",
        "--port",
        "9001",
        "--core",
        &core_path,
    ]);
    let said = text(&output);
    assert!(output.status.success(), "{said}");
    assert!(
        said.contains("9001") && said.contains("perch-core"),
        "{said}"
    );
    assert!(
        said.contains(if cfg!(target_os = "macos") {
            "launchctl bootstrap"
        } else {
            "systemctl --user restart"
        }),
        "{said}"
    );
    let left: Vec<_> = std::fs::read_dir(&home)
        .unwrap()
        .map(|e| e.unwrap().file_name())
        .collect();
    assert_eq!(left, ["perch-core"], "a dry run writes nothing");
    assert_eq!(run(&["frobnicate"]).status.code(), Some(1));
    let none = run(&["install", "--dry-run", "--core", "/no/such/perch-core"]);
    assert!(text(&none).contains("is not a file"), "{}", text(&none));
    let _ = std::fs::remove_dir_all(&home);
}

/// The bare `list` is the agent's own run, and bare `serve` and `connect` are gone: the first
/// asks the core as an agent, the others are unknown commands that start nothing.
#[test]
fn bare_list_is_the_agents_run_and_bare_serve_and_connect_are_gone() {
    let dir = temp("bare");
    let output = perch(&dir, &["list"], false);
    assert_eq!(output.status.code(), Some(1));
    assert!(
        text(&output).contains("PERCH_SESSION and PERCH_TOKEN are not set"),
        "{}",
        text(&output)
    );
    for verb in ["serve", "connect"] {
        let output = perch(&dir, &[verb, "--dir", &dir.to_string_lossy()], false);
        assert_eq!(output.status.code(), Some(2), "{verb}");
        assert!(text(&output).contains("usage:"), "{verb}");
        assert!(
            !dir.join("perchd.sock").exists(),
            "{verb} must start no daemon"
        );
    }
    let _ = std::fs::remove_dir_all(dir);
}

/// Each new verb sends exactly its request as the calling agent and prints what the core said,
/// and a refusal's own text reaches the agent.
#[test]
fn spawn_list_and_stop_send_their_requests_and_show_the_core_s_answer() {
    let dir = temp("verbs");
    let serve = |body: &'static str| {
        let (port, request) = answer_once(body);
        write_core_file(
            &dir,
            &CoreAddress {
                pid: std::process::id(),
                port,
                base_path: "/".into(),
                local_token: None,
            },
        )
        .unwrap();
        request
    };

    let request = serve(r#"{"session":"c1","agent":"codex","duplicate":false}"#);
    let output = perch(
        &dir,
        &[
            "spawn", "--agent", "codex", "--key", "k1", "--task", "fix", "it",
        ],
        true,
    );
    assert!(output.status.success(), "{}", text(&output));
    assert!(text(&output).contains("started c1"));
    let request = request.join().unwrap();
    assert!(request.starts_with("POST /agent/spawn HTTP/1.0\r\n"));
    let body: serde_json::Value =
        serde_json::from_str(request.split_once("\r\n\r\n").unwrap().1).unwrap();
    assert_eq!(body["session"], "s1");
    assert_eq!(body["agent"], "codex");
    assert_eq!(body["task"], "fix it");
    assert_eq!(body["key"], "k1");
    assert_eq!(body["worktree"], false);

    let request = serve(r#"{"session":"c1","duplicate":true}"#);
    let again = perch(
        &dir,
        &[
            "spawn", "--agent", "codex", "--key", "k1", "--task", "fix it",
        ],
        true,
    );
    assert!(
        text(&again).contains("already started c1"),
        "{}",
        text(&again)
    );
    request.join().unwrap();

    let request = serve(
        r#"{"lead":"s1","members":[{"role":"lead","session":"s1","agent":"claude","state":"working","you":true}]}"#,
    );
    let listed = perch(&dir, &["list"], true);
    assert!(
        text(&listed).contains("lead   s1  claude  working  (you)"),
        "{}",
        text(&listed)
    );
    assert!(request
        .join()
        .unwrap()
        .starts_with("POST /agent/list HTTP/1.0\r\n"));

    let request = serve(r#"{"session":"c1","dispatch":"stopped"}"#);
    let stopped = perch(&dir, &["stop", "c1"], true);
    assert!(
        text(&stopped).contains("c1 is stopped"),
        "{}",
        text(&stopped)
    );
    assert!(request
        .join()
        .unwrap()
        .ends_with(r#"{"session":"s1","target":"c1"}"#));

    // A card for the person: the verb says nothing was started, and the request carries each task
    // with the options written before it.
    let request = serve(
        r#"{"card":"c","duplicate":false,"suggested":true,"suggestions":[{"id":"a"},{"id":"b"}]}"#,
    );
    let suggested = perch(
        &dir,
        &[
            "suggest",
            "--task",
            "fix",
            "the",
            "parser",
            "--agent",
            "codex",
            "--worktree",
            "--task",
            "write docs",
            "--key",
            "k9",
        ],
        true,
    );
    assert!(suggested.status.success(), "{}", text(&suggested));
    assert!(
        text(&suggested).contains("suggested 2 tasks: nothing was started"),
        "{}",
        text(&suggested)
    );
    let request = request.join().unwrap();
    assert!(request.starts_with("POST /agent/suggest HTTP/1.0\r\n"));
    let body: serde_json::Value =
        serde_json::from_str(request.split_once("\r\n\r\n").unwrap().1).unwrap();
    assert_eq!(body["key"], "k9");
    assert_eq!(body["suggestions"][0]["task"], "fix the parser");
    assert_eq!(body["suggestions"][0]["agent"], serde_json::Value::Null);
    assert_eq!(body["suggestions"][1]["task"], "write docs");
    assert_eq!(body["suggestions"][1]["agent"], "codex");
    assert_eq!(body["suggestions"][1]["worktree"], true);
    // `perch spawn` that became a card says the same, not "started".
    let request =
        serve(r#"{"card":"c","duplicate":false,"suggested":true,"suggestions":[{"id":"a"}]}"#);
    let carded = perch(&dir, &["spawn", "--agent", "codex", "--task", "fix"], true);
    assert!(
        text(&carded).contains("nothing was started"),
        "{}",
        text(&carded)
    );
    request.join().unwrap();

    // `perch read` asks for a child's tail and prints it under words that say what it is.
    let request = serve(
        r#"{"session":"c1","agent":"codex","dispatch":"running","turns":2,"cut":false,"text":"Turn 2/2:\n  Said:\n    done"}"#,
    );
    let read = perch(&dir, &["read", "c1", "--turns", "2"], true);
    assert!(read.status.success(), "{}", text(&read));
    let shown = text(&read);
    assert!(
        shown.contains("c1 (codex, running): the last 2 turns"),
        "{shown}"
    );
    assert!(
        shown.contains("not checked") && shown.contains("Turn 2/2:"),
        "{shown}"
    );
    assert!(request
        .join()
        .unwrap()
        .ends_with(r#"{"session":"s1","target":"c1","turns":2}"#));

    // Local mistakes are caught without asking the core.
    for bad in [
        &["read"][..],
        &["read", "c1", "--turns", "x"],
        &["read", "a", "b"],
    ] {
        assert_eq!(perch(&dir, bad, true).status.code(), Some(1), "{bad:?}");
    }
    assert!(text(&perch(&dir, &["suggest"], true)).contains("--task is required"));
    assert_eq!(perch(&dir, &["stop"], true).status.code(), Some(1));
    assert!(text(&perch(&dir, &["spawn", "--task", "x"], true)).contains("--agent is required"));
    let _ = std::fs::remove_dir_all(dir);
}

/// Every read command takes `--json` and prints the core's answer unchanged, so the field names are
/// the core's own and stay stable.
#[test]
fn every_read_command_prints_the_core_s_answer_with_json() {
    let dir = temp("json");
    let cases: [(&[&str], &str, &str); 8] = [
        (
            &["whoami"],
            r#"{"session":"s1","provider":"claude"}"#,
            "/agent/whoami",
        ),
        (&["list"], r#"{"lead":"s1","members":[]}"#, "/agent/list"),
        (&["inbox"], r#"{"inbox":[],"sent":[]}"#, "/agent/inbox"),
        (
            &["suggestions"],
            r#"{"suggestions":[]}"#,
            "/agent/suggestions",
        ),
        (
            &["memory"],
            r#"{"files":[],"folder":"/m"}"#,
            "/agent/memory/list",
        ),
        (&["mod"], r#"{"mods":[],"dir":"/d"}"#, "/agent/mod/list"),
        (
            &["read", "c1", "--turns", "1"],
            r#"{"session":"c1","text":"hi","turns":1}"#,
            "/agent/read",
        ),
        (
            &["search", "needle"],
            r#"{"query":"needle","hits":[],"searched":0}"#,
            "/agent/search",
        ),
    ];
    for (args, body, route) in cases {
        let (port, request) = answer_once(body);
        write_core_file(
            &dir,
            &CoreAddress {
                pid: std::process::id(),
                port,
                base_path: "/".into(),
                local_token: None,
            },
        )
        .unwrap();
        let mut full = args.to_vec();
        full.push("--json");
        let output = perch(&dir, &full, true);
        assert!(output.status.success(), "{args:?}: {}", text(&output));
        let printed: serde_json::Value = serde_json::from_slice(&output.stdout)
            .unwrap_or_else(|error| panic!("{args:?} printed no JSON: {error}: {}", text(&output)));
        assert_eq!(
            printed,
            serde_json::from_str::<serde_json::Value>(body).unwrap(),
            "{args:?}"
        );
        assert!(
            request
                .join()
                .unwrap()
                .starts_with(&format!("POST {route} HTTP/1.0")),
            "{args:?}"
        );
    }
    let _ = std::fs::remove_dir_all(dir);
}

/// `perch open` sends its path and the diff flag as the agent, and says whether a window heard it.
#[test]
fn open_sends_the_path_and_reports_whether_a_window_was_there() {
    let dir = temp("open");
    let serve = |body: &'static str| {
        let (port, request) = answer_once(body);
        write_core_file(
            &dir,
            &CoreAddress {
                pid: std::process::id(),
                port,
                base_path: "/".into(),
                local_token: None,
            },
        )
        .unwrap();
        request
    };
    let request = serve(r#"{"path":"src/a.rs","line":12,"diff":false,"windows":1}"#);
    let shown = perch(&dir, &["open", "src/a.rs:12"], true);
    assert!(
        text(&shown).contains("asked the window to show src/a.rs:12"),
        "{}",
        text(&shown)
    );
    let request = request.join().unwrap();
    assert!(request.starts_with("POST /agent/open HTTP/1.0\r\n"));
    let body: serde_json::Value =
        serde_json::from_str(request.split_once("\r\n\r\n").unwrap().1).unwrap();
    assert_eq!(
        (body["path"].as_str(), body["diff"].as_bool()),
        (Some("src/a.rs:12"), Some(false))
    );

    let request = serve(r#"{"path":null,"diff":true,"windows":0}"#);
    let none = perch(&dir, &["open", "--diff"], true);
    assert!(
        text(&none).contains("no Perch window is open to show the changes"),
        "{}",
        text(&none)
    );
    request.join().unwrap();

    // Nothing to show, or too much, is refused before the core is asked.
    for args in [&["open"][..], &["open", "a", "b"], &["open", "--nope"]] {
        let refused = perch(&dir, args, true);
        assert_eq!(refused.status.code(), Some(1), "{args:?}");
        assert!(
            text(&refused).contains("usage: perch open"),
            "{}",
            text(&refused)
        );
    }
    let _ = std::fs::remove_dir_all(dir);
}
