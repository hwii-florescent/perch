//! `source_control::git_command` builds a scratch repository even when this process inherits the variables
//! `git bisect run` and git's hooks export, pointed at another repository: that repository is left as it was. A
//! binary of its own, since the test sets those variables for the whole process.

use perch_core::source_control::git_command;
use std::path::Path;

/// Runs git in `dir`; what it said when it failed.
fn git(dir: &Path, args: &[&str]) -> Option<String> {
    let out = git_command()
        .args([
            "-c",
            "user.name=t",
            "-c",
            "user.email=t@t",
            "-c",
            "core.hooksPath=/dev/null",
        ])
        .args(args)
        .current_dir(dir)
        .output()
        .unwrap();
    (!out.status.success())
        .then(|| format!("git {args:?}: {}", String::from_utf8_lossy(&out.stderr)))
}

/// What a write into `repo` would change: its config (`core.bare`), `HEAD`, branch and index.
fn state(repo: &Path) -> Vec<Option<String>> {
    ["config", "HEAD", "refs/heads/main", "index"]
        .iter()
        .map(|name| {
            std::fs::read(repo.join(".git").join(name))
                .ok()
                .map(|bytes| String::from_utf8_lossy(&bytes).into_owned())
        })
        .collect()
}

#[test]
fn a_scratch_repository_leaves_the_inherited_one_alone() {
    let root = std::env::temp_dir().join(format!("perch-git-env-{}", std::process::id()));
    let (outer, scratch) = (root.join("outer"), root.join("scratch"));
    std::fs::create_dir_all(&outer).unwrap();
    std::fs::create_dir_all(&scratch).unwrap();
    std::fs::write(outer.join("outer.txt"), "outer\n").unwrap();
    for args in [
        &["init", "-q", "-b", "main"][..],
        &["add", "outer.txt"],
        &["commit", "-q", "-m", "outer"],
    ] {
        assert_eq!(git(&outer, args), None);
    }
    let before = state(&outer);

    // As a bisect step sees GIT_DIR, and a pre-commit hook GIT_INDEX_FILE too.
    std::env::set_var("GIT_DIR", outer.join(".git"));
    std::env::set_var("GIT_INDEX_FILE", outer.join(".git/index"));
    std::fs::write(scratch.join("a.txt"), "a\n").unwrap();
    let failed: Vec<String> = [
        &["init", "-q", "-b", "main"][..],
        &["add", "a.txt"],
        &["commit", "-q", "-m", "first"],
    ]
    .into_iter()
    .filter_map(|args| git(&scratch, args))
    .collect();

    assert_eq!(
        state(&outer),
        before,
        "the inherited repository is unchanged"
    );
    assert_eq!(failed, Vec::<String>::new());
    assert!(
        scratch.join(".git/refs/heads/main").exists(),
        "the scratch repository has its own commit"
    );
    std::fs::remove_dir_all(root).unwrap();
}
