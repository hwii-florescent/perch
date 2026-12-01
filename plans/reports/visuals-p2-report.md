# visuals-p2 report

perch show is built on branch phase-visuals-phase-2-perch-show-pictures, d6a411a9 through 4051a82d. It was reviewed for four rounds. Round 4's verdict was REQUEST_CHANGES; every finding from rounds 3 and 4 is now fixed and tested, but those fixes have not been re-reviewed, so this is DONE_WITH_CONCERNS.

What was built: the "perch show <path> [--title]" command, its guide entry and its CLI tests. The core:
- copies the picture with its SHA-256;
- reads the file with no link followed at any step;
- accepts a whole PNG, JPEG, GIF or WebP of at most 16 MP, or a well-formed SVG with no file href. A file is whole when its structure runs to its end marker, whatever an encoder appended after that;
- caps a session at 100 visuals or 200 MiB;
- refuses a show into a deleted session;
- places the visual after the live run block of the showing agent's own conversation, waiting up to 1.5 s for it. A visual shown with no chat open is placed and kept after its run once a snapshot holds that run;
- serves it at visual?id= with the sandbox headers.
The hub leaves a remote core's visuals out of the snapshots it passes on. The web and native chats draw a visual row with a lightbox and an "Open file" action, and ChatVisual is in SDK 1.17. A chat reply's sanitizer now keeps no styles and fetches nothing. The DECISIONS entry dated 2026-11-30 (owner) records the four defaults and the capability-gating deviation, and ARCHITECTURE and MOD-SDK are updated.

Your usvg finding: perch-native now has files::media::sealed_svg, which is usvg reading no file or URL and drawing only inline raster data images. The Files viewer and chat visuals both use it. The regression test media::tests::an_svg_draws_no_file_it_names_but_draws_inline_pictures fails with usvg's default resolver; I checked that. The chat_window pixel test also covers it.
I did not patch vendor/gpui-pre/src/svg_renderer.rs, because crates/perch-native/AGENTS.md requires the owner for new PERCH: patches. So GPUI's own renderer, used by mod icons in react_host.rs and by gpui-kit's text_view, still reads local files an SVG names.
Your earlier "perch send" reply could not be delivered ("that session cannot receive messages").

Checks:
- cargo test -p perch-core: 1280 passed.
- cargo test -p perchd: all passed.
- perch-native lib: 360 passed. chat_window passed, including chat visuals.
- Web tests: all pass except 4 chromeViews.test.tsx failures, which also fail on main.
- check:stock-ui: matches.
- cargo fmt --check: clean.
- cargo clippy --workspace --all-targets: no warnings in touched files.
- e2e chat-visuals.spec.ts (-c native-composer.config.ts): passed with one real claude-haiku-4-5 turn, with the banner checked first, and again after the round-4 fixes. It showed three visuals, including a hostile SVG, and the watch server got zero requests.

Review:
- Round 1: pi gpt-6.2-sol, REQUEST_CHANGES. All 8 findings were fixed.
- Rounds 2 and 3: pi failed with "Codex error: The usage limit has been reached", so Claude Code's code-review skill at high effort reviewed both rounds.
- Round 2: REQUEST_CHANGES. All 3 important findings were fixed (remote visuals at the hub, the quoted url(#id) regex, pictures cut short).
- Round 3: REQUEST_CHANGES. Its 2 important findings and 7 nits were fixed in 248b4afc, after usage reset.
- Round 4, which the lead asked for: pi was still out of usage at 05:42 UTC ("Codex error: The usage limit has been reached"), so the reviewer was again the code-review skill at high effort. The verdict was REQUEST_CHANGES, with 3 important findings and 4 nits. All 7 are fixed (6570dace, 7c386b62, aca7bbac, 4051a82d):
  - an SVG's inline pictures are capped at 16 MP in total;
  - a JPEG's segments are walked to the main scan;
  - a visual lands only in the chat of the agent that showed it;
  - a GIF's blocks are walked to the trailer;
  - a picture is freed per window;
  - the web retries a failed load;
  - native GIFs animate.
- The reports are in plans/reports/review-261130-visuals-p2-round-{1,2,3,4}.md.

Deferred:
- The native memory-script state "a chat with 10 visuals". The script's states run with no signed-in agent, so they have no chat transcript.
- e2e coverage of Codex, a paired phone and the relay. Relay routes are covered by unit tests.

Status: DONE_WITH_CONCERNS
Summary: perch show is built, tested and documented across the core, CLI, web and native chats. SVG drawing in native is sealed against local file reads and memory blow-ups. Every review finding is fixed, but round 4's fixes have not been re-reviewed.
Concerns/Blockers:
(1) The round-4 fixes are covered by tests and e2e, but no reviewer has read them.
(2) Pre-existing: GPUI's default SVG renderer still reads local files for mod icons and text_view. Sealing it needs the owner to approve a PERCH: patch in vendor/gpui-pre.
(3) Limit, marked ponytail: a visual shown with no chat open is matched to its run by the command naming its file or title. A show run from a script, or one whose run is older than the loaded history, is drawn at the end of the chat.
