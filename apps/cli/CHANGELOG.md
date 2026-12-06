# Changelog

## 0.3.0

<sub>2026-12-06</sub>

- _(minor)_
  zambil's hook engine no longer lives in the Claude Code package. A harness is an adapter with one contract in `@zambil/core`, and the Claude Code adapter is one implementation of it. The user-visible text of `zambil install`, `zambil doctor` and `zambil check` now names hooks by zambil's own names (`session-start`, `prompt`, `subagent-start`), not by Claude Code's event names.
  Breaking: none for notes. Messages that named `SessionStart`, `UserPromptSubmit` or `SubagentStart` now name `session-start`, `prompt` or `subagent-start`.
- _(minor)_
  [user]: `zambil install --harness opencode` sets up zambil for OpenCode: it writes a plugin and the hooks in the OpenCode config folder. `zambil install`, `uninstall` and `hook` take `--harness claude-code` (the default) or `opencode`. Without the flag, nothing changes.
  Breaking: none
- _(minor)_ [user]: zambil doctor checks the OpenCode hooks and plugin when OpenCode is installed.
- _(patch)_
  [user]: The README's steps for switching from the install script now save the old clone's branches and tags to a bundle file before the clone is removed.
- _(patch)_ [user]: The CLI text, the doctor and the hook messages name the harness you use, not always Claude Code.

## 0.2.0

<sub>2026-12-02</sub>

- _(minor)_
  A note with `agent: true` is an agent note, a Claude Code agent file. zambil does not read its `tools` or `hooks` and never adds its text to the context. `zambil check` now reports an error for `agent: true` in a `SKILL.md`, and in any other note for an `agent` property with a value other than `true`, `false` or empty.
- _(minor)_
  `zambil list --tag <tag>` finds the notes with a tag, for example a ticket number. Obsidian comments (`%%...%%`) are hidden from the agent, and a Markdown link to a note, `[text](note.md)`, works like `[[note]]`.
- _(minor)_
  A prompt that uses the name or an alias of a note, such as "increase the counter" for the note `counter`, now finds that note with no trigger. `zambil index` embeds names and aliases too, so run it once after you update.
- _(minor)_
  A note that matches your prompt is now only offered: its description and the command that loads it, never its content. `zambil show` is now `zambil load`, and it prints the content of a note, of a skill with its folder, and of an agent. `z:<name>` and `hooks` add the same text. Each note that zambil adds is in its own `<zambil-note>` or `<zambil-offer>` tags, which the text of a note cannot close.
- _(minor)_
  `zambil install` and `zambil init` connect `UserPromptSubmit`, which finds the notes that match a prompt, and the other hooks that your notes name in `hooks`, remove the other zambil hooks, and install no skill. They and `zambil uninstall` remove the `zambil-save` skill that zambil 0.1.0 wrote, unless you edited it. To let the agent write a note, ask it to run `zambil save-guide`.
  Breaking: `session-start` and `subagent-start` are connected only when a note names them, so a session no longer gets the session notes unless one names `session-start`. Subagents lose the session fallback unless a note names `subagent-start`. The `zambil-save` skill is removed, unless you edited it. Run `zambil install` once after you update.
- _(minor)_
  Notes name zambil's own hook names in `hooks`: `session-start`, `prompt` and `subagent-start`. `zambil check` reports any other name as an error, and gives the zambil name for a Claude Code name such as `SessionStart`. `tools` is no longer read: a note that has it gets a warning, and tool hooks are gone.
  Breaking: a note that names `SessionStart`, `UserPromptSubmit` or `SubagentStart` must write `session-start`, `prompt` or `subagent-start`, and a note with `tools` loses that filter. `zambil install` now connects `SessionStart` and `SubagentStart` only for those names, and removes the tool hooks it wrote before. Run `zambil install` once after you update.
- _(patch)_
  A `%%` in a code block indented by four spaces no longer hides the rest of the note, `zambil check` warns about an Obsidian comment that is never closed, and a Markdown link to a note matches the path without regard to capitalisation.

## 0.1.0

<sub>2026-11-30</sub>

- _(minor)_
  This is the first release. zambil adds the notes of your configuration repo to your Claude Code sessions.

  - A note that names a hook, such as `SessionStart` or `PreToolUse`, reaches the agent at that hook.
  - `z:<name>` in a prompt adds that note next to the prompt.
  - The notes whose description is similar to the prompt reach the agent too. A local model finds them, and `zambil search` runs the same match.
  - A note can expire. An expired note is never shown as current, and its `when-expired` note tells how to update it.
  - `zambil save` writes a note for the agent and checks names, links and expiry. If a current note has a very similar description, it refuses the new note.
  - A note comes once in a session or subagent, not again at each prompt and tool call. `z:<name>` and a note at `Stop` come each time.
  - A subagent gets the `SessionStart` notes, and `zambil install` always connects `SubagentStart`.
  - The `projects` and `paths` properties limit a note to some projects or folders.
  - A `when-expired` note that names no hook is no longer a similar note.
  - A note can list `triggers`: prompts that the note is for. Similarity search matches each trigger as well as the description.
  - A hook parses only the notes that changed since the last run, and reads the index of similar notes as one binary file. On 20,000 notes, a tool hook takes about 160 ms in place of 250 ms. An index from an older zambil is not read, and the next `zambil index` writes it again.
  - Saves at the same time keep the entries of each other in the index for similar notes.
  - At `PreToolUse`, `PostToolUse` and `PostToolUseFailure`, the zambil hook runs only for the tools that the notes name, when each note there has `tools`.
  - `zambil list <text>` finds notes by name, alias or description, and prints at most 100 notes.
  - `zambil init`, `zambil install`, `zambil doctor` and `zambil uninstall` set up, check and remove the Claude Code hooks and the `zambil-save` skill.
  - You install and update zambil with npm or pnpm: `npm install -g zambil`. `zambil --version` prints the version.
  - `install.sh` and `zambil update` are gone. The script now only tells how to switch to the npm package.
