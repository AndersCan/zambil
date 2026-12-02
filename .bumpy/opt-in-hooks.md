---
"zambil": minor
---

`zambil install` and `zambil init` connect `UserPromptSubmit`, which finds the notes that match a prompt, and the other hooks that your notes name in `hooks`, remove the other zambil hooks, and install no skill. They and `zambil uninstall` remove the `zambil-save` skill that zambil 0.1.0 wrote, unless you edited it. To let the agent write a note, ask it to run `zambil save-guide`.
Breaking: `SessionStart` and `SubagentStart` are connected only when a note names them, so a session no longer gets the `SessionStart` notes unless one names `SessionStart`. Subagents lose the `SessionStart` fallback unless a note names `SubagentStart`. The `zambil-save` skill is removed, unless you edited it. Run `zambil install` once after you update.
