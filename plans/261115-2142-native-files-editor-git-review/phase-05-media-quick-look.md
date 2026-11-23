---
phase: 5
title: "Media: images natively, PDF/audio/video in Quick Look or the default app"
status: pending
effort: 0.5 week (+1 day if the Quick Look responder spike fails and the fallback is chosen)
depends_on: [2, 3]
---

# Phase 5: media, the `FileAsset` engine

## Context (scouted on `feat/native-mods` at `5bfd0a47`)

- On the web `FileAsset` is a host component, not part of the screen: `files.tsx:579-581` places
  `<FileAsset key={selectedPath} workspaceId metadata>` when `showAsset` (`files.tsx:467`: not dirty, and the
  document is in `error` or `assetKind(mediaType)` is set). `sdk.ts:450,620` exports it; `perch-sdk.d.ts` declares it.
  Natively it is therefore a host engine placed through phase 2's `engine` node, like `CodeEditor`.
- `WorkspaceFileAsset.tsx` (the contract to match): header with the path and, when local, Download (archives:
  Extract with `extracting…`, then a status or an error line); body by `assetKind` (`workspaceFileKind.ts`:
  `image/*`, `video/*`, `audio/*`, `application/pdf`, zip/tar/gzip archives). Unavailable states, title and line:
  remote ("Remote media is not available yet" / "Use your SSH tools…"), archive, oversized image
  (`MAX_IMAGE_BYTES` 50 MiB, "Image too large to preview" / "This image is N MB…"), decode failure ("Preview
  unavailable" / "The image may be corrupt…"), no viewer ("No preview for this file type").
- `WorkspaceImage.tsx`: toolbar `−`, `+`, `Fit`, `100%` (pressed state), status `W × H · Fit|N%`; `STEP` 1.25,
  `MIN_SCALE` 0.05, max scale `min(8, 16384 / max side)`; keys `+`/`=`, `-`, `0` (no modifiers); pan by scrolling,
  arrows, and mouse drag (grab cursor when not Fit); an SVG without intrinsic size allows only Fit.
- Bytes: the core's `GET {base}workspace-file?workspaceId&path[&download=1]` (`perch-core/src/server/fs.rs:467`),
  confined by `open_content` (`filesystem.rs:532`), byte ranges, `no-store`. **Remote workspaces answer 501**
  ("Remote media/download transport is not available"): the core has no remote media transport today.
- The native client already speaks raw HTTP/1.1 with `Authorization: Bearer` (`client.rs` `post`, `upload`), and its
  tests stub the core with a `tokio::net::TcpListener` (`client.rs:2030-2180`).
- GPUI: `Image::from_bytes(ImageFormat, bytes).to_image_data(svg_renderer)` decodes png, jpeg, webp, gif (frames),
  svg (usvg, no script), bmp, tiff, ico (`gpui-pre/src/platform.rs:3268`); AVIF is not decodable. `RenderImage::size`
  gives the natural size; `img(ImageSource::Render(..))` draws it; `window.drop_image` frees its atlas tiles.
  `cx.open_with_system(path)` is `open -- path` on a background thread (the default app). There is no Quick Look in
  GPUI or in Perch; `objc2 0.6`, `objc2-foundation 0.3` and `objc2-app-kit 0.3` are already in `Cargo.lock` through
  `gpui-pre-macos` (no new crate download).
- Test seam to copy: `terminal/clipboard.rs` reads the system through a trait tests replace.

## Requirements

1. **Images** (every `image/*` GPUI decodes: png, jpeg, gif, webp, svg, bmp, ico, tiff) draw natively with the web's
   toolbar, numbers, keys and drag-pan above. Decode runs off the UI thread; the first frame shows `Loading…`.
   Files over 50 MiB, or whose header says a side over 16,384 px, are not decoded and show "Image too large to
   preview". Decode failure or an unsupported format (AVIF) shows the web's "Preview unavailable" card.
2. **PDF, audio, video** show a card: name, size, kind (`PDF document`, `Audio`, `Video`, with the media type), and
   two buttons, **Quick Look** and **Open with Default App**. No pane renders or plays them. The image failure card
   and the "no preview" card get the same two buttons (the person can still look at the file).
3. **Archives** keep the web's Extract button and its status/error lines, through the files store's extract action
   (phase 3).
4. **Remote workspaces** show the web's remote card, without buttons. No download happens: the core answers 501 for
   remote media (see "Plan errors" in the report; a remote transport is a core and protocol change, out of scope).
5. Opening (lead, 2026-11-16): a **local** workspace on a core on this machine opens the **real absolute path**
   (workspace root joined with the file's relative path) in Quick Look and the default app, exactly as the Tauri
   app's `open_in_default_app` (`crates/perch-desktop/src/main.rs:80`): absolute and existing only, the path never
   starts with `-` (`open -- path`), no copy, so edits made in the default app land in the workspace file. A private
   copy is made only where it is unavoidable: a local-host workspace whose core is on another machine (the client's
   core authority is not loopback). Then the file is fetched from `workspace-file` into `$TMPDIR/perch-media-<pid>/`
   (0700, file 0600, named after the file), removed when the engine is released unless Quick Look still shows it
   (then when the panel closes), the whole directory on quit, stale `perch-media-*` directories of dead processes at
   start; while fetching the clicked button reads `Preparing…` and both are disabled; a failure shows the core's
   reason in the card's error line. Remote workspaces: requirement 4, no buttons.
6. **Quick Look** uses `QLPreviewPanel` with a proper controller; the app is activated only because the person
   clicked. **Default app** uses `cx.open_with_system`. Both go through a `MediaOpener` trait; tests install a fake
   and never show a panel or start an app.
7. Colours are theme tokens (`mods/theme.rs`), sizes match the web's Tailwind classes, and the gate's named
   elements in the header match the web (body names only where the web has the same element).

## Design

- `crates/perch-native/src/files/media.rs`:
  - `pub enum AssetKind { Image, Video, Audio, Pdf, Archive }` and `asset_kind(media_type)`: port of
    `workspaceFileKind.ts` (one table, the same three-way comment as the web: keep in step with the core's
    `media_type_for_name` and `renders_inline`).
  - `pub struct ImageZoom { zoom: Option<f32> /* None = Fit */, natural: Option<Size<u32>> }` with `zoom_in`,
    `zoom_out`, `actual`, `fit`, `max_scale`, `label()`: the web's arithmetic, pure, unit-tested.
  - `pub struct FileAsset` (GPUI view, `Render`): state `Loading | Image(Arc<RenderImage>, ImageZoom) | Card(Card)`,
    a `ScrollHandle` for pan, drag origin, focus handle for keys, and `Option<LocalCopy>`. Fetch and decode run in
    `cx.spawn` + background executor; results carry the engine's generation and are dropped if it was released or
    re-keyed. On release: `window.drop_image`, remove the copy (or hand it to the Quick Look controller).
  - `pub trait MediaOpener { fn quick_look(&self, path: &Path, window: &mut Window, cx: &mut App);
    fn open_default(&self, path: &Path, cx: &mut App); }`, a GPUI global; `SystemOpener` is the default.
  - `fn open_target(workspace, metadata, core_is_local) -> Target { RealPath(PathBuf) | Copy | None }`: pure,
    unit-tested. `RealPath` only when the workspace's host is local and the core authority is loopback; the root is
    the workspace path the native model already holds (`sidebar.rs` workspace `path`), joined with the relative
    path, refused unless absolute, existing, and not starting with `-`.
  - `LocalCopy { path }` with `Drop` removing the file; `sweep_stale(dir_root)` at start (copy case only).
- `crates/perch-native/src/files/quick_look.rs` (macOS only, `#[cfg(target_os = "macos")]`): `SystemOpener::quick_look`.
  A `PerchPreviewController` (`objc2::define_class!`, subclass of `NSResponder`) implements
  `acceptsPreviewPanelControl:`, `beginPreviewPanelControl:` (sets itself as data source),
  `endPreviewPanelControl:` (releases the copy), `numberOfPreviewItemsInPreviewPanel:` (1) and
  `previewPanel:previewItemAtIndex:` (an `NSURL` file URL). It is inserted into the window's responder chain after
  the `NSWindow` (`setNextResponder:`, no GPUI patch), then `QLPreviewPanel.sharedPreviewPanel` is ordered front.
  `QLPreviewPanel` is reached with `AnyClass::get` after linking `Quartz.framework` (`#[link]`), so no
  `objc2-quick-look-ui` crate. Other platforms: `quick_look` falls back to `open_default`.
- `crates/perch-native/src/client.rs` (copy case only): `Client::fetch_file(workspace_id, path, max: Option<u64>, sink: impl
  AsyncWrite)`: one `GET {base}workspace-file?workspaceId&path&download=1` with the bearer token; streams the body to
  `sink`; a non-2xx keeps the core's reason (as `post` does); a body over `max` stops with "too large" (images: 50 MiB
  into memory; copies: no cap, to the file).
- Engine registration: the `FileAsset` engine kind in phase 2's registry (`react_host.rs` or `editor/host.rs`,
  whichever phase 2 names), props `{ workspaceId, metadata }` with the web's names; released on unmount (no parking:
  the web re-creates it per `selectedPath`). The extract action and its state come from phase 3's store.
- `crates/perch-native/Cargo.toml`: `image` gets `jpeg`, `webp`, `gif`, `ico` (already compiled through GPUI; made
  explicit so the header-size read in requirement 1 does not depend on feature unification); macOS-only
  `objc2 = "0.6"`, `objc2-foundation = "0.3"` (`NSURL`, `NSString`), `objc2-app-kit = "0.3"` (`NSResponder`,
  `NSWindow`), versions pinned to what the lock already has.

## Files

- New: `crates/perch-native/src/files/media.rs`, `crates/perch-native/src/files/quick_look.rs`,
  `crates/perch-native/tests/files_media.rs` (`harness = false`, registered in `Cargo.toml`), fixtures under
  `crates/perch-native/tests/fixtures/media/` (a 64×48 png, a 1×1 gif with two frames, an svg with and one without
  `width`/`height`, a corrupt png, a tiny pdf; all generated or hand-written, under 20 KB total).
- Change: `src/files/mod.rs` (module, from phase 3), `src/client.rs` (`fetch_file` + tests), `src/main.rs` (sweep
  at start, install `SystemOpener`), the phase 2 engine registry (one entry), `Cargo.toml`.
- No change to `packages/web`, the core, the protocol, `vendor/`, or `mods/` (the files screen already places
  `FileAsset`).

## Steps

1. Merge `feat/native-mods` (with phases 2 and 3) into `nm/editor-p5`; re-scout the engine registry and the files
   store's document/extract API, which do not exist yet at `5bfd0a47`.
2. Spike (half a day, local commit, then kept or dropped): the Quick Look controller in a throwaway `examples/`
   binary. Proven only by a person's click on a lit screen, so the spike stops at "compiles, panel class found,
   controller accepted by `respondsToSelector`"; the visible check is listed for phase 7's person pass. If the
   responder insertion is refused, fall back to `qlmanage -p <copy>` (a separate process, no focus taken by Perch)
   and report it.
3. `asset_kind`, `ImageZoom` with unit tests (below).
4. `Client::fetch_file` with stub-server tests.
5. `FileAsset` view: loading, image, cards, toolbar, keys, drag, copy lifecycle; `MediaOpener` and the fake.
6. Engine registration; mount through `stock:files` with an isolated core and a scratch workspace holding the
   fixtures.
7. Gate states and the validation checks of `plan.md`.

## Tests (each named)

Unit (`media.rs`):
- `asset_kind_matches_the_web_table`: every media type of the core's `media_type_for_name` maps as
  `workspaceFileKind.ts` does; unknown and `None` give no kind.
- `zoom_steps_clamp_like_the_web`: `+` from Fit on a 64 px image uses the fitted scale, caps at 8, floors at 0.05;
  a 10,000 px side caps at 1.6384; `0` gives 100 %; labels `Fit`, `125%`.
- `svg_without_size_allows_only_fit`.

Client (`client.rs`):
- `fetch_file_sends_the_token_and_streams_the_body`.
- `fetch_file_keeps_the_core_reason_on_refusal` (a 501 "Remote media…" body comes back as the error text).
- `fetch_file_stops_past_the_cap`.

Headless window (`tests/files_media.rs`, `render_to_image`, offscreen, no focus):
- `png_draws_fitted_with_its_size_and_fit_pressed` (status `64 × 48 · Fit`; pixel probe at the centre is the
  fixture's colour).
- `zoom_buttons_and_keys_change_the_scale` (`+`, `-`, `0`, `=`; modifiers ignored).
- `drag_pans_when_zoomed_and_not_when_fitted` (scroll offset after a dispatched mouse drag).
- `gif_and_svg_decode`, `svg_without_size_disables_zoom`.
- `corrupt_image_shows_preview_unavailable_with_open_buttons`.
- `image_over_50_mib_is_not_fetched` (metadata size only; the stub core sees no request).
- `pdf_audio_video_show_the_card` (name, size, kind, both buttons).
- `local_workspace_opens_the_real_path` (fake opener records the absolute workspace path; no request to the core,
  nothing under `$TMPDIR/perch-media-*`).
- `open_target_refuses_relative_missing_and_dash_paths` (unit, `media.rs`).
- `non_loopback_core_opens_a_private_copy` (fake opener records the copy; bytes equal the fixture, mode 0600,
  directory 0700; `Preparing…` while the stub delays).
- `copy_is_removed_on_release_and_kept_while_quick_look_shows_it` (fake reports "showing" until told to end).
- `remote_workspace_shows_the_remote_card_and_fetches_nothing`.
- `archive_extract_shows_progress_then_status`.
- `stale_media_dirs_are_swept_at_start` (a dir named after a dead pid goes; ours stays).
- `released_image_drops_its_atlas_entry` (`Image::is_asset_cached` false after release).

## Acceptance

- All tests above pass; `cargo test -p perch-native` (alone), `npm run build:mods-runtime -- --check`,
  `cargo fmt --check`, `cargo clippy --workspace --all-targets` with no new warnings.
- Gate (lead, 2026-11-16: states are named `<screen>.<state>`; this phase owns their fixtures, captures and named
  elements, phase 7 only verifies them): `files.image` and `files.pdf-card`, dark and light, pass `compare.mjs`.
  The `FileAsset` engine slot is named by its box; inside it the shared named elements are the asset header, path
  title, image toolbar and status. `files.pdf-card`'s body is native-only (the web shows PDF.js), so its body
  elements are unnamed and only its pixel difference is reported. Fixtures: the `tests/fixtures/media/` png and pdf,
  served from a scratch workspace by an isolated core for both the web reference and the native capture.
- Openers for phase 7's `test_mode`: this phase owns none of them; both states are reached with phase 3's `file`
  opener on a media path (`file <workspace> photo.png`, `file <workspace> doc.pdf`). If phase 3's opener does not
  route media to `FileAsset`, that routing is added here.
- Timing (release, headless, printed under `PERCH_MEDIA_REPORT=1`; with `PERCH_BUDGET_STRICT=1` the budgets below
  fail without the 2x CI margin, otherwise with it): a 4,000 × 3,000 PNG from a local core shows
  `Loading…` in the first frame and the image within 500 ms; a zoom step costs at most 8 ms per frame.
- Memory: that image open costs at most +60 MB physical footprint, and closing the file returns it within 5 s
  (measured as in `measurements.md`; appended there).
- No test opens Quick Look or another app; no process outlives the tests; `$TMPDIR/perch-media-*` is empty after the
  suite.

## Risks

- **Quick Look needs a controller in the responder chain.** Setting a data source without one is deprecated and may
  raise. Inserting an `NSResponder` after the window is standard AppKit but untested against GPUI's window; the spike
  settles compile-level questions, a person's click settles the rest (phase 7). Fallback: `qlmanage -p`.
- **Real path bypasses the core's symlink confinement** for local files (a symlink inside the workspace opens its
  target). Accepted by the lead: same behaviour as the Tauri app's `open_in_default_app`, and only on a person's click.
- **Copies** (core on another machine only): a large video is copied before it opens; edits in the default app go to
  the copy. Rare case, button shows `Preparing…`.
- **Huge decoded images.** Capped by the 50 MiB file size and 16,384 px side; a 16,384² image is still about 1 GB
  decoded. Add a pixel cap (64 MP) if the memory measurement shows the atlas holding it twice.
- **Gate references.** The web reference for `files.pdf-card` shows a PDF viewer, not a card; the gate compares only
  shared named elements. Phase 7 owns the final rule.

## Rollback

Additive: unregistering the `FileAsset` engine makes the native files screen show the "No preview" card for media
(phase 3's fallback); the client method and deps are unused then and can be reverted with the commits.

## Implementation notes (2026-11-16, supersede the text above where they differ)

- **No private copy at all.** `client.rs` accepts only a loopback core (`split_base_url`: the local token works
  from this machine alone), so a local workspace's file is always on this computer: Quick Look and the default app
  always get the real path; remote workspaces get the card. `LocalCopy`, the temp directory, its sweep and the
  copy tests are dropped.
- **Chrome in the screen, picture in the engine.** The parity probe names only elements the runtime draws
  (`gpui_shell::probe::wrap` is crate-private), so `FileAsset` is drawn by the native `@perch/sdk`
  (`mods-runtime/react/fileAsset.mjs`: the web's markup, classes, zoom arithmetic and keys) and only the picture is
  an engine node, `data-perch-engine="image"`, drawn by `perch-media`'s `Image` component. Quick Look and Open
  with Default App sit in the header (the web's Download slot) for every local kind; PDF, audio and video get a
  card with name, kind and size.
- **`perch-media`** (`src/files/media.rs`): `open(key, file)` (fetch through `Core::fetch_file`, decode off the UI
  thread, natural size or `too-large`/reason), `setZoom`, `fitScale`, `release`, `quickLook(path)`,
  `openDefault(path)` (existing absolute paths only), component `Image`. Quick Look in `src/files/quick_look.rs`.
- **Host contract asked of phase 3** (the files screen's host object): `perch.mediaFile(workspaceId, path)` →
  `{ root: string | null, extraction: { state, destination?, error? } | null }` (`root`: the workspace's absolute
  folder, null when remote) and the command `files.extract { workspaceId, path }`; `perch.media` bound to the
  `perch-media` module and `perch-media` registered with the window's `Core` as its `Fetch`.
- **Asked of phase 2:** `files.engine("image", key)` → `perch-media`'s `Image.new(key)` (one line in `host.js`).

## Follow-ups (out of scope)

- Remote workspace media: the core answers 501 (`server/fs.rs:480`); needs a remote media transport in the core and
  protocol before the native or web client can preview or open remote media.

## Needs from earlier phases

- Phase 2: the engine registry and its release-on-unmount hook, and how an engine gets focus for keys.
- Phase 3: `src/files/mod.rs`, the files screen mounted natively, document metadata (`FileMetadata` with
  `mediaType`, `size`, `name`), the workspace's host (local or remote), and the store's archive extract action.

## Lead note 2026-11-16: engine contract (from phase 2, merged bb940faa)

`files.engine(engine, key)` is generic (perch-engine `Engine.new(key, {engine})`), so host.js needs no line for
`image`. Implement `perch_native::mods::engines::EngineKind` for the media store: `draw(key, window, cx) -> AnyElement`
(an empty box for an unknown key), optional `release(key, cx)` and `focus_handle(key, cx)`; register it next to the
editor in `mods::start_in`: `host.engines().register("image", store.clone())`. Screens place it with
`<div data-perch-engine="image" data-perch-key={key}>`. perch-media's own functions stay its own host module.
Reference: `src/mods/engines.rs`, `tests/mods_engines.rs` on feat/native-mods. Session paused to free a slot; the
next phase 5 session resumes from `nm/editor-p5` (60e1d175) and this file, once phases 2 and 3 are merged.
