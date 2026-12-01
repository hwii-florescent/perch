# visuals-p2 report

perch show is built on branch phase-visuals-phase-2-perch-show-pictures in 16 commits, d6a411a9 through 0568b1ef. It was reviewed for three rounds, and the last verdict is REQUEST_CHANGES, so this is DONE_WITH_CONCERNS.

What was built: the "perch show <path> [--title]" command, its guide entry and its CLI tests. The core:
- copies the picture with its SHA-256;
- reads the file with no link followed at any step;
- accepts a whole PNG, JPEG, GIF or WebP of at most 16 MP, or a well-formed SVG with no file href;
- caps a session at 100 visuals or 200 MiB;
- refuses a show into a deleted session;
- places the visual after the live run block, waiting up to 1.5 s for it;
- serves it at visual?id= with the sandbox headers.
The hub leaves a remote core's visuals out of the snapshots it passes on. The web and native chats draw a visual row with a lightbox and an "Open file" action, and ChatVisual is in SDK 1.17. A chat reply's sanitizer now keeps no styles and fetches nothing. The DECISIONS entry dated 2026-11-30 (owner) records the four defaults and the capability-gating deviation, and ARCHITECTURE and MOD-SDK are updated.

Your usvg finding: perch-native now has files::media::sealed_svg, which is usvg reading no file or URL and drawing only inline raster data images. The Files viewer and chat visuals both use it. The regression test media::tests::an_svg_draws_no_file_it_names_but_draws_inline_pictures fails with usvg's default resolver; I checked that. The chat_window pixel test also covers it.
I did not patch vendor/gpui-pre/src/svg_renderer.rs, because crates/perch-native/AGENTS.md requires the owner for new PERCH: patches. So GPUI's own renderer, used by mod icons in react_host.rs and by gpui-kit's text_view, still reads local files an SVG names.
Your earlier "perch send" reply could not be delivered ("that session cannot receive messages").

Checks:
- cargo test -p perch-core: 1280 passed.
- cargo test -p perchd: all passed.
- perch-native lib: 358 passed. chat_window passed, including chat visuals.
- Web tests: all pass except 4 chromeViews.test.tsx failures, which also fail on main.
- check:stock-ui: matches.
- cargo fmt --check: clean.
- cargo clippy --workspace --all-targets: no warnings in touched files.
- e2e chat-visuals.spec.ts: passed with one real claude-haiku-4-5 turn, with the banner checked first. It showed three visuals, including a hostile SVG, and the watch server got zero requests.

Review:
- Round 1: pi gpt-6.2-sol, REQUEST_CHANGES. All 8 findings were fixed.
- Rounds 2 and 3: pi failed with "Codex error: The usage limit has been reached", so Claude Code's code-review skill at high effort reviewed both rounds.
- Round 2: REQUEST_CHANGES. All 3 important findings were fixed (remote visuals at the hub, the quoted url(#id) regex, pictures cut short).
- Round 3: REQUEST_CHANGES, not fixed because my session ran out of usage. The reports are in plans/reports/review-261130-visuals-p2-round-{1,2,3}.md.

Deferred:
- The native memory-script state "a chat with 10 visuals". The script's states run with no signed-in agent, so they have no chat transcript.
- e2e coverage of Codex, a paired phone and the relay. Relay routes are covered by unit tests.

Status: DONE_WITH_CONCERNS
Summary: perch show is built, tested and documented across the core, CLI, web and native chats, and SVG drawing in native is sealed against local file reads. Round 3 of review still requests changes.
Concerns/Blockers:
(1) Important: a valid PNG, GIF or JPEG with bytes after its end marker is refused as "cut short". The fix is to check that the marker is present rather than last.
(2) Important: a visual shown before the chat has any snapshot is anchored to the end of the chat and stays there.
(3) Pre-existing: GPUI's default SVG renderer still reads local files for mod icons and text_view. Sealing it needs the owner to approve a PERCH: patch.
(4) Nits from round 3 remain: a refused show waits up to 1.5 s, a failed native visual has no retry or text, the decode lock has no ponytail: comment, an oversized SVG is parsed before the size check, a failed copy write leaves a partial file, and a visuals query runs per snapshot.
