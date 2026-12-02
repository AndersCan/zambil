---
"zambil": minor
---

Notes name zambil's own hook names in `hooks`: `session-start`, `prompt` and `subagent-start`. `zambil check` reports any other name as an error, and gives the zambil name for a Claude Code name such as `SessionStart`. `tools` is no longer read: a note that has it gets a warning, and tool hooks are gone.
Breaking: a note that names `SessionStart`, `UserPromptSubmit` or `SubagentStart` must write `session-start`, `prompt` or `subagent-start`, and a note with `tools` loses that filter. `zambil install` now connects `SessionStart` and `SubagentStart` only for those names, and removes the tool hooks it wrote before. Run `zambil install` once after you update.
