---
title: Write notes
description: Write a note by asking the agent or by hand, check that it reaches the agent, and rename it.
---

A note is a Markdown file in the notes folder. The filename without `.md` is the name of the note.

## Ask the agent to write a note

To let the agent write a note, ask for it in a prompt:

```text
Write a zambil note that we use pnpm, never npm.
```

The agent chooses a name, for example `use-pnpm`, and a description. It saves the note with `zambil save`. The harness asks you to allow the `zambil` commands. Allow them. Apart from the starter note, zambil never writes a note on its own. The agent writes a note only on your request. `zambil save` also adds the note to the search for similar notes. If the note names a hook that zambil does not connect yet, the agent tells you to run `zambil install`.

## Write a note by hand

To write a note yourself, make a file in the notes folder, for example `~/zambil-notes/shell-style.md`:

```markdown
---
description: How to write shell commands in my projects.
---

Quote every path. Use `set -euo pipefail` in scripts.
```

The part between the `---` lines is YAML. Put quotes around a value that contains a colon and a space, as in `description: "Refund rule: 14 days"`.

To see what zambil would add for a prompt, and how long that takes, run `zambil preview "fix the deploy script"`. It prints the same context that the hook would add at the first prompt of a new session, and writes no session file. It leaves out the `session-start` notes: they reach Claude Code before that prompt, and OpenCode together with it. To see those, run `echo '{"hook_event_name":"SessionStart"}' | zambil hook`. The time counts from the start of the command, as each hook call is a new process. Add `--repo <path>` to read another repo, and `--cwd <folder>` for the folder where the agent works.

## How a note reaches the agent

A note reaches the agent in three ways:

- You type `z:<name>` in a prompt, for example `Fix the backup script the way z:shell-style says`.
- The note names a hook in its `hooks` property. A hook is a moment in a session where the harness runs a command. With `hooks: [session-start]`, the note reaches the agent at the start of each session. A subagent gets it only if the note names `subagent-start` too.
- The description of the note, or one of its `triggers`, is similar to your prompt. So is its name or one of its `aliases`, when a word of your prompt is very close to it. Then the agent gets only an offer: the description and a `zambil load` command. The agent runs it if the note fits the task. The harness asks you to allow it.

After you add or change notes in your editor, run `zambil index`. It keeps the search for similar notes fast. If a note names a hook that no note named before, run `zambil install` too. `prompt` (the `UserPromptSubmit` hook) is always connected, and zambil connects the other two hooks only when a note names them. Then start a new session.

`zambil list` lists your notes, `zambil list --tag <tag>` lists those with a tag, and `zambil load <name>` prints the content of a note. [The note format](/zambil/reference/notes/) describes every property, expiry, skills, scripts, agents, links and embeds.

## Rename a note

To rename a note, run `zambil rename <name> <new-name>`, for example `zambil rename draft-plan plan`. It renames the file, and it rewrites each `[[link]]` and `![[embed]]` to the note in every other note. If the new name is already used, or is not a valid name, nothing changes and zambil says why.
