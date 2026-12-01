# Review round 1: visuals-p1

Reviewer: Claude `code-review` skill at high effort, on `main...HEAD` (fallback: pi failed with "Codex error: The usage limit has been reached" at 2026-12-01 06:50 UTC).

Verdict: REQUEST_CHANGES (4 important, 3 nits).

```json
[
  {
    "file": "packages/web/src/views/nativeChat/UiBlocksView.tsx",
    "line": 61,
    "severity": "important",
    "summary": "A table whose rows are longer than its columns draws a header cell for every column of the longest row, outside the element budget."
  },
  {
    "file": "packages/web/src/views/nativeChat/UiBlocksView.tsx",
    "line": 62,
    "severity": "important",
    "summary": "On the web a wide perch-ui table no longer scrolls sideways; a long word in a cell spills over its neighbours or is cut."
  },
  {
    "file": "crates/perch-native/mods-runtime/react/markdown.mjs",
    "line": 58,
    "severity": "important",
    "summary": "Natively a reference-style link breaks when its definition is on the other side of a perch-ui block (each run is its own document); the web shares tokens.links."
  },
  {
    "file": "packages/web/src/views/nativeChat/UiBlocksView.tsx",
    "line": 13,
    "severity": "important",
    "summary": "MAX_UI_ELEMENTS is per PerchUi (per fence), not per message; several large fences pass the 50 ms budget."
  },
  {
    "file": "e2e/native-parity/named-elements.json",
    "line": 3617,
    "severity": "nit",
    "summary": "chat-ui-stat, chat-ui-bar and chat-ui-step selectors also match the 'N more … not shown' line."
  },
  {
    "file": "crates/perch-native/mods-runtime/react/markdown.mjs",
    "line": 75,
    "severity": "nit",
    "summary": "A top-level perch-ui fence indented 1-3 spaces is lifted on the web but not natively."
  },
  {
    "file": "crates/perch-native/mods-runtime/react/sdk.mjs",
    "line": 464,
    "severity": "nit",
    "summary": "While streaming, the web draws a block once its JSON parses; natively only once its fence closes."
  }
]
```
