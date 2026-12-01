---
"zambil": minor
---

A note with `agent: true` is an agent note, a Claude Code agent file. zambil does not read its `tools` or `hooks` and never adds its text to the context. If a note of yours already has an `agent` property with a value other than `true` or `false`, `zambil check` now reports an error.
