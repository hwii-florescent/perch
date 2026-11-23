# Desktop GPUI bump to the iOS-capable release

Own worktree/branch nm/gpui-bump from main. Read plan.md decision E, task-6-ios-research.md, and the spike report and
spikes/ios-gpui/gpui-kit.patch on branch nm/ios-spike (`git show nm/ios-spike:<path>`), AGENTS.md,
crates/perch-native/AGENTS.md, docs/NATIVE.md, THIRD_PARTY_NOTICES.md, and the vendored PERCH: patches (vendor/gpui-pre,
vendor/gpui-kit: 21 markers in 10 files).
Goal: perch-native on the desktop builds and passes on GPUI gpui-pre 0.3.13 (the release that has gpui-pre-ios), with every
PERCH: patch re-applied or replaced by an upstream equivalent (herdr's image_resource and activation policy are known to be
missing upstream: carry them as patches), gpui-kit updated with the spike's mechanical patch, and no behaviour change on the
desktop. Do it in reviewable commits (vendor bump, re-applied patches, gpui-kit, perch-native API fixes).
Checks: cargo build -p perch-native --release; cargo test -p perch-native (lib and every window harness; list any that
fail on main too); clippy no new warnings; fmt; native parity (`node e2e/native-parity/compare.mjs`) no new failures vs main;
update THIRD_PARTY_NOTICES.md and NATIVE.md for the new pin. No windows that take focus (ask via perch report if needed),
never touch the installed app, never push. Commit messages carry no Co-Authored-By or Claude-Session lines.
Report via perch report: commits, checks vs main, patches carried, risks, Status.
