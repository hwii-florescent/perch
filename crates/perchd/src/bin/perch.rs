//! The user-facing `perch` command. Agent verbs (`perchd::agent_cli::VERBS`) talk to the running core
//! as the calling agent (`perchd::agent_cli`); daemon verbs inspect and clean up terminal runtimes
//! without booting a core. `perch daemon <verb>` is the home of the daemon verbs (`list`, `ps`,
//! `cleanup`, `release`, ...); only `ps`, `cleanup` and `release` keep a bare alias. Bare `list` is
//! the agent's own run, and `serve` and `connect` are the daemon's (`perch daemon serve`).
use perchd::agent_cli::VERBS;

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match args.first().map(String::as_str) {
        // `__launch` is not for people: what a Perch shell's agent shim runs in place of the agent.
        Some(command) if VERBS.contains(&command) => {
            std::process::exit(match perchd::agent_cli::run(command, &args[1..]) {
                Ok(()) => 0,
                Err(error) => {
                    eprintln!("perch: {error}");
                    1
                }
            });
        }
        Some("daemon") => std::process::exit(perchd::cli_main(&args[1..], vec!["perchd".into()])),
        Some("ps" | "cleanup" | "release") => {
            std::process::exit(perchd::cli_main(&args, vec!["perchd".into()]))
        }
        None | Some("help" | "--help" | "-h") => match args.get(1) {
            Some(verb) => match perchd::agent_cli::verb_help(verb) {
                Some(text) => print!("{text}"),
                None => {
                    eprintln!("perch: unknown command: {verb}");
                    std::process::exit(2);
                }
            },
            None => {
                print!("{}", perchd::agent_cli::short_guide());
                println!("\nperch ps|cleanup|release|daemon <verb>  (terminal runtimes)");
            }
        },
        _ => {
            let verbs: Vec<&str> = VERBS
                .into_iter()
                .filter(|verb| !verb.starts_with('_'))
                .collect();
            eprintln!(
                "usage: perch {}  (inside a Perch agent session)\n       perch ps|cleanup|release|daemon <verb>  (terminal runtimes)",
                verbs.join("|")
            );
            std::process::exit(2);
        }
    }
}
