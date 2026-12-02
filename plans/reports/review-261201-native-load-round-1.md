# Review round 1: native-load-sensitivity

pi failed: "Codex error: The usage limit has been reached". Fallback: the code-review skill at high effort on main...HEAD.

Findings (code-review, high): 3 important (doubled budget also in release builds and weakening speed guards; settle returns after one quiet tick; settle runs to its cap on a screen that draws every tick) and 5 nits (settle blind to non-mods harnesses and test-played replies; cut message names the scaled budget without saying so; set_budget_scale cannot restore the default; crates/perch-native/AGENTS.md not updated; no ponytail note on the settle heuristic). All addressed in the next commit.
