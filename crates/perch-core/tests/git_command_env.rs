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
    let outer = root.join("outer");
    std::fs::create_dir_all(&outer).unwrap();
    std::fs::write(outer.join("outer.txt"), "outer\n").unwrap();
    for args in [
        &["init", "-q", "-b", "main"][..],
        &["add", "outer.txt"],
        &["commit", "-q", "-m", "outer"],
    ] {
        assert_eq!(git(&outer, args), None);
    }
    let before = state(&outer);

    // Each alone, so leaving any one of them in fails: a bisect step sees GIT_DIR, a pre-commit hook
    // GIT_INDEX_FILE too, and a hook in a linked worktree GIT_WORK_TREE. GIT_COMMON_DIR is dropped as well but not
    // tried here: git reads it only beside GIT_DIR, and kept alone it leaves the scratch repository its own.
    let git_dir = outer.join(".git");
    for (name, value) in [
        ("GIT_DIR", git_dir.clone()),
        ("GIT_WORK_TREE", outer.clone()),
        ("GIT_INDEX_FILE", git_dir.join("index")),
    ] {
        let scratch = root.join(name);
        std::fs::create_dir_all(&scratch).unwrap();
        std::fs::write(scratch.join("a.txt"), "a\n").unwrap();
        std::env::set_var(name, &value);
        let failed: Vec<String> = [
            &["init", "-q", "-b", "main"][..],
            &["add", "a.txt"],
            &["commit", "-q", "-m", "first"],
        ]
        .into_iter()
        .filter_map(|args| git(&scratch, args))
        .collect();
        std::env::remove_var(name);

        assert_eq!(
            state(&outer),
            before,
            "{name}: the inherited repository is unchanged"
        );
        assert_eq!(failed, Vec::<String>::new(), "{name}");
        assert!(
            scratch.join(".git/refs/heads/main").exists(),
            "{name}: the scratch repository has its own commit"
        );
    }
    std::fs::remove_dir_all(root).unwrap();
}
