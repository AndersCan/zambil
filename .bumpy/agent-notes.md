---
"zambil": minor
---

A note with `agent: true` is an agent note, a Claude Code agent file. zambil does not read its `tools` or `hooks` and never adds its text to the context. `zambil check` now reports an error for `agent: true` in a `SKILL.md`, and in any other note for an `agent` property with a value other than `true`, `false` or empty.
