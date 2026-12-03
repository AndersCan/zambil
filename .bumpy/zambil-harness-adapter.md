---
"zambil": minor
---

zambil's hook engine no longer lives in the Claude Code package. A harness is an adapter with one contract in `@zambil/core`, and the Claude Code adapter is one implementation of it. The user-visible text of `zambil install`, `zambil doctor` and `zambil check` now names hooks by zambil's own names (`session-start`, `prompt`, `subagent-start`), not by Claude Code's event names.
Breaking: none for notes. Messages that named `SessionStart`, `UserPromptSubmit` or `SubagentStart` now name `session-start`, `prompt` or `subagent-start`.
