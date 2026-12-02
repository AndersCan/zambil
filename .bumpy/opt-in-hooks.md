---
"zambil": minor
---

`zambil install` and `zambil init` connect `UserPromptSubmit`, which finds the notes that match a prompt, and the other hooks that your notes name in `hooks`, remove the other zambil hooks, and install no skill. They and `zambil uninstall` remove the `zambil-save` skill that zambil 0.1.0 wrote, unless you edited it. To let the agent write a note, ask it to run `zambil save-guide`. `zambil check` now reports a hook name that Claude Code does not have as an error.

Breaking: `z:<name>` and similar notes no longer need a note that names `UserPromptSubmit`. Subagents get the `SessionStart` notes only when a note names `SubagentStart`. The warning about a broken setup at the start of a session needs a note that names `SessionStart`. Run `zambil install` once after you update.
