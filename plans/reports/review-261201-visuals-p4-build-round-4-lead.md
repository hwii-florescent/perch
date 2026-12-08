# Lead review, round 4 (Claude Opus fallback; pi out of usage at 17:16 UTC)

Warning: Code Mode (experimental) isn't available: claude -p and Agent SDK apps get it only when CLAUDE_CODE_EXPERIMENTAL_CODE_MODE is in the env block of --settings (the SDK's settings option). Starting with the ordinary tools.
I found no blocker. Two important issues and three nits hold up. The SVG rewrite, the route's auth, the relay allowlist and the native pixel cap all check out. I checked by reading the code and the dependency sources; the only thing I ran was a Node probe that writes nothing. I did not run cargo or browser tests, because they write build output.

### Findings

1. **Important — `crates/perch-core/src/diagrams.rs:92` (cache write at :123).** Only successful conversions are cached; a refusal is never cached. Every conversion in the process shares one queue (`TURN` plus the converter mutex), and nothing limits how long that queue gets.
   - **Scenario:** an agent's message has 20 Mermaid blocks that each run into the 2 s `DEADLINE`. Every time a client opens that chat, the core converts all 20 again, about 40 s with the single converter locked. Diagrams in every other chat, and on the phone, wait behind it.
   - **Effect on native:** the native client times out at 15 s (`REPLY_TIMEOUT`), so the later blocks come back `Failed`. They show as code and are asked for again every 10 s.
   - **Effect on the web:** the route sends `no-store`, so the browser never caches either. Each remount of the message re-queues the same work.
   - **What is bounded:** each single conversion is (merman's deadline and its own resource caps; latex-rust nests at most 32 deep and has no macros). The total work per message is not.
   - **Fix:** cache refusals by the same key, at least those that hit the deadline.

2. **Important — `crates/perch-native/src/mods/chat_visuals.rs:444` (with :389 and :427).** A diagram can go permanently blank across windows: no picture and no code.
   - **Why:** `release` drops `DIAGRAM_SOURCES[key]` when the last window that has *drawn* the key lets go. A window that has called `show(key)` but not drawn yet is not counted.
   - **Scenario:** window A has K drawn. Window B mounts the same message and calls `show(K)`, which does nothing because the source is unchanged. A unmounts K before B's first frame, so the source is removed. B's draw then finds no source and returns an empty div. B never calls `show` again, because its effect depends only on `[key]`.
   - **The reverse:** a slot that is shown and released before its first draw returns early at :427. Its source string is never removed.
   - **Tests:** the round-3 test covers a block moving within one window only.
   - **Fix:** the key is already `` `${lang}:${source}` `` (`sdk.mjs`). The engine can split lang and source out of the key, which lets you delete `DIAGRAM_SOURCES` and the `perch-diagrams` module.

3. **Nit — `crates/perch-native/src/mods/chat_visuals.rs:373` / `:361`.** A long block keeps flickering between code and blank on native.
   - **Why:** hyper rejects a URI over 65,534 bytes with 414 before the handler runs. A block of about 22 KiB or more, encoded, crosses that. `refused()` treats only 422 as final, so a 414 becomes `Failed`.
   - **Scenario:** a 25 KiB Mermaid block shows as code, goes blank, refetches and shows code again, every 10 s, for as long as it is mounted. The web shows it as code once and stops.
   - **Fix:** skip the request on both clients when the source is over `MAX_SOURCE_BYTES`, or treat any 4xx as final.

4. **Nit — `packages/web/src/views/nativeChat/displayMath.ts:76`.** `fenceDisplayMath` rewrites `$$…$$` lines that sit inside a raw HTML block.
   - **Verified with Node and `marked`:** `<details>\n$$E=mc^2$$\n</details>` becomes a single HTML token containing a `` ```math `` fence, so the chat shows the backticks as literal text. Before this branch it showed `$$E=mc^2$$`.

5. **Nit — misplaced doc comments and a copied constant.**
   - **`diagrams.rs:79`:** `render`'s doc line now sits on `cached`, and the public `render` has none.
   - **`client.rs:44`:** `percent_encode`'s doc now sits on `DIAGRAM_MAX_BYTES`. That constant also copies `perch_core::visuals::MAX_SVG_BYTES` (public, and perch-native already depends on perch-core).
   - **`Cargo.toml:63`:** the Keychain comment now sits above merman instead of `security-framework`.

6. **Nit — `crates/perch-core/src/server/diagrams.rs:44`.** The turn permit belongs to the request future, not the blocking task. If a request is dropped mid-conversion, the next waiter starts a blocking thread that then waits on the converter mutex. That contradicts "queues no threads". It is limited in practice because a conversion is short next to the 15 s timeout. Moving the permit into the `spawn_blocking` closure (`acquire_owned`) fixes it.

### Checked, no finding
- **Rewrite:** usvg gets only Inter, refuses every image reference, and writes back paths. `offence` then refuses text, links, images, `foreignObject`, style and external `url()`/`href`. Tests fail if the rewrite is removed: `<text` would trip `offence`, and `the_rewrite_is_what_makes_a_hostile_diagram_safe` covers it directly.
- **Panics:** the workspace keeps `panic = unwind`, so a panic in a converter ends that request, not the core. The poisoned locks are recovered.
- **Route:** agent token gets 403 and no token gets 401 (tested). It is served with the sandbox headers. It is listed under `chat.diagrams.v1` and both clients check that capability first.
- **Phone tunnel:** `transport.ts` and `host.rs` carry the same route set, enforced by a new test. The relay's 16-request cap applies only while a request is being uploaded.
- **`preserve_order`:** nothing hashes serialized JSON. `before_paths` is a `Vec`. `Value` equality ignores key order. Persisted JSON now keeps insertion order, which is a cosmetic change only. perchd is built and tested alone with `-p perchd`, so its behaviour stays the same.
- **Native memory:** at most 8 MiB per side of the theme, decoded one at a time and rounded within the cap, and dropped on the last `release`.

VERDICT: REQUEST_CHANGES
[stderr]

Shell cwd was reset to /Users/hwiii/Github/perch
