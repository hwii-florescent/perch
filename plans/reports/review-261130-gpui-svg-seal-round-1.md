# gpui-svg-seal review, round 1

pi (openai-codex/gpt-6.2-sol) produced no output in 2.5 hours (6 s of CPU) and was stopped. A fresh
`pi -p --no-session --model openai-codex/gpt-6.2-sol "Reply with the single word ok."` then answered:

    Codex error: The usage limit has been reached

The review gate's fallback applies: Claude's `code-review` skill at high effort on `main...HEAD`.

## Fallback review (code-review skill, high effort, main...HEAD), round 1

Verdict: no blockers; one finding rated important and five nits. The reviewer confirmed the seal holds (`<image>` and `feImage` go through the resolver; nested SVG has images disabled by usvg).

- important, svg_renderer.rs:346: nested `data:image/svg+xml` and `text/plain` data URLs no longer draw. **Rejected:** the owner's task says only inline PNG, JPEG, GIF and WebP draw, as `sealed_svg` already does; this is the intended rule.
- nit, svg_renderer.rs:236: the pixel cap reports `InvalidSize` ("SVG has an invalid size"). Open.
- nit, media.rs:733: the `file://` case was never read even unpatched (usvg treats href as a path); a relative path case would be stronger, and the doc comment overstates `file:`. Open. The absolute-path case does fail unpatched (verified).
- nit, media.rs:758: the cap check asserts only `is_err()`. Open.
- nit, svg_renderer.rs:381: an inline picture whose size cannot be read refuses the whole SVG (same rule as `sealed_svg`). Open.
- nit, DECISIONS.md:33: "refuse" vs "draws nothing" wording. Open.
