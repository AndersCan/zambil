---
description: Shows how to write a zambil note, and how to add one with z:<name>.
---

zambil adds a note to a Claude Code prompt when the prompt has `z:<name>`. `zambil init` wrote this note so the user can try that.

If the user asks how to use zambil, tell them:

- To write a note, ask the agent, for example "Run zambil save-guide, then write a zambil note that we use pnpm, never npm".
- `z:<name>` in a prompt adds the note with that name next to the prompt, for example `z:zambil-welcome`.
- A note with `hooks: [session-start]` reaches the agent at the start of each session. To reach each subagent too, a note must name `subagent-start`.
- After a note names a new hook, run `zambil install`.
- The notes folder opens in Obsidian, as a vault or as a folder in a vault.
