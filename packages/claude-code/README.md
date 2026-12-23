# @zambil/claude-code

The Claude Code adapter of zambil. Claude Code runs `zambil hook` at each hook, and the adapter adds the notes that apply to the context of the agent. The [note format](../../apps/docs/src/content/docs/reference/notes.md) describes the note format.

## What the hook adds

`zambil hook` reads the JSON that Claude Code sends to a hook on standard input. It prints one JSON object with the text to add, in the shape that the [Claude Code hooks reference](https://code.claude.com/docs/en/hooks) requires:

```json
{ "hookSpecificOutput": { "hookEventName": "SessionStart", "additionalContext": "..." } }
```

It adds the content of two kinds of note, and offers a third:

1. Each current note whose `hooks` property names the hook that runs. A subagent starts with a context of its own and gets no `session-start` notes, so a note reaches it at `subagent-start` only when it names `subagent-start`. A note with `projects` or `paths` applies only when the `cwd` of the hook input is in that project or under that path. See the Scope section of [the note format](../../apps/docs/src/content/docs/reference/notes.md).
2. At `UserPromptSubmit`, each note that the user names with `z:<name>` in the prompt. See [Name a note in a prompt](#name-a-note-in-a-prompt).
3. At `UserPromptSubmit`, an offer for each current note whose description is similar to the prompt. See [Similar notes](#similar-notes).

Everything that it adds is in tags, one block for each note. The Rendering section of [the note format](../../apps/docs/src/content/docs/reference/notes.md) describes them. The tag gives the reason: `z`, `match`, or the hook name: `prompt`, `session-start` or `subagent-start`.

zambil adds or offers each note once in a context. See [A note comes once in a context](#a-note-comes-once-in-a-context).

zambil connects three Claude Code hooks. A note names them by zambil's own names, and zambil answers no other hook:

| zambil name      | Claude Code hook   | What zambil reads                                        |
| ---------------- | ------------------ | -------------------------------------------------------- |
| `session-start`  | `SessionStart`     | The `source`: `startup`, `resume`, `clear` or `compact`. |
| `prompt`         | `UserPromptSubmit` | The `prompt`.                                            |
| `subagent-start` | `SubagentStart`    | The `agent_id`.                                          |

`prompt` is always connected. The other two are connected only when a note names them. At every other hook, `zambil hook` prints nothing.

## Name a note in a prompt

Type `z:<name>` anywhere in a prompt, for example `Ship it the way z:deploy says`. The prompt stays as you typed it. The hook adds what `zambil load deploy` prints next to it: the content of a note, a skill or an agent, and for a script how to run it.

- `z:deploy` names the note `deploy` by its name or an alias, in any case.
- `z:[[on call rota]]` names a note that has spaces in its name.
- `z:deploy#Steps` and `z:[[deploy#Steps]]` name the section under the heading `Steps`. `z:deploy#^intro` names a block.
- A comma ends a plain name. Punctuation, Markdown emphasis or a possessive `'s` at the end of a plain name is not part of it: `z:deploy.`, `**z:deploy**` and `z:deploy's` name `deploy`.
- A `z:` in inline code or in a code block is text. A `z:` after a letter, a digit or a `/`, as in `xyz:abc`, is text too. So is `z:[[` without its closing `]]`.

If no note has the name, or more than one note has it, the agent gets a warning in a block. The warning tells it how to list the names. If the note has no such heading or block, the warning tells it how to open the note. A name that you type twice is added once. A note that the prompt names in full and that also names `UserPromptSubmit` is added once.

## Similar notes

At `UserPromptSubmit`, the hook finds the notes whose `description`, one of whose `triggers`, or whose name or one of whose `aliases` is similar to the prompt, with the model of `packages/embed`. It offers at most 3 notes that score 0.38 or more, best first. A question about iterating finds a note about for loops. `packages/embed/README.md` says how the model and the threshold were chosen.

An offer gives the name, the kind, the description and the command that loads the note, never a line of its content:

```text
<zambil-offer name="counter" kind="note" reason="match" load="zambil load counter --repo /home/ada/notes">What "counter" means.</zambil-offer>
```

The agent runs the command if the note fits the task. Claude Code asks you to allow it.

Run `zambil install` or `zambil index` once before you use the hook. Each downloads the model, about 23 MB, and embeds the descriptions ahead of time. `zambil save` adds the description of each note that it writes to the index. Run `zambil index` again after you change descriptions in your editor.

The offers come after the notes that the prompt names and the notes of the hook. A note comes only once. A note that the prompt names with `z:<name>`, also in part, is not offered. Neither is a note that the hook already added. A note that names `session-start` and has no `projects` or `paths` is not offered either, because it is in the context for the whole session. A `session-start` note with a scope can come as an offer when the context does not hold it yet, for example after the agent moved to its project.

A note that another note names in `when-expired`, and that names no hook itself, is not a similar note either. It tells how to verify the other note, so it is for the agent that reads the expiry warning, not for a prompt about the topic. The expiry warning and `z:<name>` still reach it. A helper note that names a hook is a note of its own, so it can still match. A note for another project or path is not a similar note either.

The hook never blocks or slows a prompt for long:

- If the model is not in the cache, the hook offers no similar notes. It does not download the model. It prints a message on standard error that tells you to run `zambil index`. With the model in the cache, the hook needs no network.
- If the index is missing or stale, the hook embeds at most 10 of the texts that are not in the index, descriptions and triggers before names. It does not score the others. It prints on standard error how many it did not score. The hook never writes the index or a note.
- If the embedder cannot load or fails, the hook prints a message on standard error and still adds the other notes.
- A slash command, such as `/compact`, and a prompt with no letter get no search. The hook does not load the model for them.
- A very long prompt is cut: the model reads its first 256 tokens. A short reply such as "yes" or "continue" scores under the threshold.

## Skills, scripts and expired notes

A match offers a skill, a script or an agent like every other note. With `z:<name>`, or at a hook that it names, a skill gives the text of its `SKILL.md` and its folder. With `z:<name>`, an agent gives its instructions.

A script note gives what the script does, the full path of the script and the command that runs it. zambil never runs the script, and the source of the script never goes into the context.

An expired note is left out of the offers and of the hooks. For an expired note that you name with `z:<name>`, the agent gets the expiry warning in place of the content. A current note that has a `when-expired` note names it as the way to verify its claims. zambil and its hooks never write a note. An expiry warning can offer an update. The agent saves the update when you ask, or when the `when-expired` note says how to update the note.

## How much text one hook adds

Claude Code saves a hook text over 10,000 characters to a file and gives the agent only a preview. So zambil keeps each text under 9,500 characters. Blocks use up to 8,000 characters, in order: first the notes that the prompt names, then the notes of the hook, then the offers. Each block that does not fit becomes an offer at the end, with its `load` command. A note the prompt names with `z:<name>` that does not fit becomes an offer that tells the agent to run its load command now. If not all of those fit, a `<zambil-more>` tag counts the rest. When no note applies, or the context already holds each note that applies, the hook prints nothing and adds nothing.

## A note comes once in a context

A note that a hook added stays in the context of the agent, and so does an offer. So zambil adds and offers each note once in a context, and not again at each prompt or tool call. A context is a session, or a subagent in it. Each subagent has its own context, so it gets the notes again.

zambil keeps one small file for each context in `$XDG_CACHE_HOME/zambil/sessions/`, or in `~/.cache/zambil/sessions/`. The file has the name of the `session_id` of the hook input, and the `agent_id` in a subagent. It lists the name and a hash of each note that a hook added in full or offered. At the next hook, zambil leaves out each note with the same name and the same hash. These rules apply:

- A note that you change gets a new hash, so it comes again at its hook. A note in the context, in any version, takes no place among the offers, so a lower match can take that place.
- An offer is not the note. A later `z:<name>` or the hook of the note still adds the content. A note that was offered takes no place among the offers until it changes.
- A note that you name with `z:<name>` always comes, because you asked for it.
- A note that did not fit, and became an offer at the end, is not in the file. It can come in full at a later hook.
- `session-start` starts the list again, for each `source`: `startup`, `resume`, `clear` and `compact`. After `clear` or `compact`, the context lost the notes. After `resume`, zambil adds them again, because a repeat costs less than a lost note. `subagent-start` starts the list of its subagent.
- `session-start` also removes the files that no hook changed for 7 days.
- Two hooks that run at the same moment in one context can each add the same note, and a note can come again at a later hook. zambil installs one hook for each event, so this needs a second zambil hook in your settings, or one session open in two terminals. A repeat costs less than a lost note, so the hooks do not wait for each other.
- A hook input without `session_id` gets no file, so the hook adds every note that applies. So does an id with a character other than a letter, a digit, `_` or `-`.
- A rewind (`/rewind`, or Esc twice) sends no hook. A note that a prompt after the rewind point added or offered is not in the context any more, but the file still lists it. It stays out until a clear, a compact or a new session. To get it back now, name it with `z:<name>`.

If zambil cannot write the file, it prints why on standard error. The next hook can then add the notes again.

## Install the hooks

Run `zambil install`. The root `README.md` tells you how to install `zambil` first. `zambil install` does these steps:

1. It adds one hook handler to the Claude Code settings for `UserPromptSubmit`, and for `SessionStart` and `SubagentStart` when a note names `session-start` or `subagent-start`, and for no other hook. The `UserPromptSubmit` hook is silent when no note matches the prompt, and `z:<name>` works without a note that names it. A subagent gets the `session-start` notes only when a note names `subagent-start`, and the warning in [The hook never blocks a session](#the-hook-never-blocks-a-session) needs a note that names `session-start`. The file is `$CLAUDE_CONFIG_DIR/settings.json`, or `~/.claude/settings.json`. A handler that is already there keeps its place, its other fields such as `timeout`, and gets the new command. A zambil handler at a hook that no note names any more goes away. The other keys and handlers stay as they are.
2. It removes the `zambil-save` skill of an earlier version, `skills/zambil-save/SKILL.md` in the same folder, if the file is the text that zambil 0.1.0 wrote. It keeps any other text, and says so. zambil installs no skill. To let the agent write a note, ask it to run `zambil save-guide`.
3. It indexes the descriptions with `@zambil/embed`, the same as `zambil index`. The first run downloads the model.

`--offline` skips step 3. If step 3 fails, `zambil install` prints why and does the other steps. If the settings file is not valid JSON, or its `hooks` value has the wrong shape, it changes nothing and exits with 1. If `zambil` is not on the `PATH`, it prints how to install it and exits with 2. With `--repo`, it also saves the repo in the user configuration file. At the end, it prints the problems that `zambil check` finds, and it exits with 1 if one is an error.

Each handler runs this command, with full paths:

```sh
[ -x /usr/local/bin/zambil ] || { printf '%s\n' '{"systemMessage":"zambil cannot start, so no note reaches this session. To install zambil again, run: npm install -g zambil"}'; exit 0; }; PATH=/opt/homebrew/bin:/opt/homebrew/Cellar/node/24.1.0/bin${PATH:+:$PATH} NODE_COMPILE_CACHE=/home/ada/.cache/zambil/node-compile-cache /usr/local/bin/zambil hook --repo /home/ada/notes
```

The first part runs when `zambil` is gone, for example after you removed it or changed the version of Node. Without it, the shell exits with 127, and Claude Code shows only that the shell cannot find `zambil`. With it, Claude Code shows the warning with the install command, and the session goes on.

With fnm, the folder of `zambil` on the `PATH` can be a link that lives only as long as one shell. Then the command uses the folder that the link points to.

`zambil` starts with `#!/usr/bin/env node`, and Claude Code can start without `node` on its `PATH`, for example when a version manager adds `node` only in the profile of your shell. So the command puts two folders first on the `PATH`: the folder of the `node` that your shell finds, and the folder of the file that it links to. The first one stays valid when Homebrew, asdf, Volta or the shims of mise change the version. If the folder itself is a link that lives only as long as one shell, as with fnm, zambil uses only the second one. The folders of nvm and of `mise activate` hold one version, so they go stale when you remove that version. Then the `PATH` of Claude Code still applies. Run `zambil install` again after you change the version of Node.

`NODE_COMPILE_CACHE` lets Node keep the compiled code between runs. It must be set before Node starts. With the full path of `zambil`, the hook does not depend on the `PATH` of Claude Code to find `zambil`. The full path of the repo makes it work from every project folder. `--repo` comes after `hook`, because `zambil --repo <path> hook` is a usage error that exits with 2, and Claude Code then blocks the event. Its `timeout` is 10 seconds.

zambil connects no tool hook, so no `matcher` is written. Handlers that an earlier zambil wrote at tool hooks go away at the next `zambil install`. A `tools` property on a note is ignored, and `zambil check` warns about it.

zambil knows its handlers by the words `zambil hook` in the command. `zambil uninstall` removes each such handler, and the `zambil-save` skill by the rule in step 3. If zambil emptied an event or the `hooks` object, it removes that too. It keeps an event that was empty before.

To make sure that the hook finds your notes, run the command of a handler with a `SessionStart` payload. It must print a JSON object with your `session-start` notes. If no note names `session-start`, it prints nothing. A note with `projects` or `paths` applies only when `cwd` is in that project or under that path, so run the command from that project:

```sh
echo '{"hook_event_name":"SessionStart","source":"startup","cwd":"'"$PWD"'"}' | zambil hook --repo ~/notes
```

If it prints a message that starts with `zambil hook:`, fix that problem first.

## The hook never blocks a session

Claude Code reads exit code 2 from a hook as a blocking error. `zambil hook` always exits with 0. Bad input, a wrong option, or a repo that zambil cannot find or read prints a message on standard error and adds nothing. Claude Code does not show that message in the session. To see it, start Claude Code with `claude --debug=hooks`, or run the command in [Install the hooks](#install-the-hooks). A note with a problem still loads, and the other notes still apply. If Node itself fails, it exits with 1, and Claude Code reads that as an error that does not block.

At `SessionStart`, the hook also checks the setup and warns the user in one short line. Claude Code shows the `systemMessage` field to the user and keeps it out of the context. The hook warns in these cases:

- zambil cannot find or read the notes folder, for example after you moved it.
- A note names a hook that has no zambil handler in the user settings, for example after a new note. If the user settings have no zambil handler at all, the hook runs from other settings, such as those of a project, and this case gives no warning.
- zambil cannot read the user settings of Claude Code.
- A note has a description, but the model for similar notes is missing.

The warning ends with `Run zambil doctor to see the fix.` It comes when a session starts, resumes or clears, and not after `compact`. The check reads the settings file and the sizes of the two model files, so it adds a few milliseconds to `SessionStart` only. If the check itself fails, the hook gives no warning and adds its notes as before. The warning comes only when a note names `session-start`, because only then does zambil run there.

## Speed

Each event starts a new Node process that loads the whole repo. Measured in the development container (aarch64), with 20 runs each:

| Case                                      | Without `NODE_COMPILE_CACHE` | With it      |
| ----------------------------------------- | ---------------------------- | ------------ |
| `node -e 0`, for comparison               | 10 ms                        | not measured |
| Sample repo, `UserPromptSubmit` with `z:` | 67 ms                        | 27 ms        |
| 1,000 notes, `PreToolUse`                 | 86 ms                        | 46 ms        |
| A hook that cannot add context            | not measured                 | 22 ms        |

The tables of this section were measured at `PreToolUse`, a hook that zambil no longer connects. The first table was also measured before the similarity search. At `UserPromptSubmit`, the search loads the model in each new process. `packages/embed/measurements.md` times the whole hook from a cold start, with `NODE_COMPILE_CACHE`. On the prose repo of 50 notes, the search adds about 60 ms to a short prompt. It adds about 100 ms to a prompt of 300 words. A slash command and a prompt with no letter add nothing, because the hook does not load the model for them. `packages/embed/README.md` says why zambil has no background process that keeps the model loaded.

zambil supports up to 20,000 notes in one repo. The CLI keeps the parsed notes in a cache, `$XDG_CACHE_HOME/zambil/notes/`. A note in the cache is used again while its file keeps its size, its modified time and its status change time. A change of time zone parses every note again. So a hook reads only the files that changed, and the text of each note that it adds. These times are the median of 7 runs on generated folders, without `NODE_COMPILE_CACHE`, before and after the cache:

| Notes  | `PreToolUse`     | `UserPromptSubmit`, with search |
| ------ | ---------------- | ------------------------------- |
| 1,000  | 91 ms to 80 ms   | 177 ms to 160 ms                |
| 5,000  | 131 ms to 96 ms  | 247 ms to 193 ms                |
| 20,000 | 252 ms to 164 ms | 463 ms to 285 ms                |

The first hook after an update of zambil parses every note again. So does a hook in the 2 seconds after a file changes, for that file. `packages/core/src/note-cache/parse-note-files.test.ts` loads 10,000 notes of about 1.5 KB. If a load from the cache takes more than three quarters of the time of a full parse, the test fails. Today it takes less than half.

## Code

- `src/harness.ts`: `claudeCodeHarness`, the adapter that fills the `Harness` of `@zambil/core/harness`. It maps the Claude Code events to zambil's names, and it writes the output and the settings.
- `src/hook-input/parse-hook-input.ts`: `parseHookInput`, which reads the JSON from Claude Code for the hooks that zambil connects.
- `src/hook-names/hook-names.ts`: the Claude Code event of each zambil hook name.
- `src/install/settings-hooks.ts`: the changes to the Claude Code settings for `connect`, `disconnect` and `report`.
- `src/install/save-skill.ts`: the text of the old `zambil-save` skill, for `zambil install` and `zambil uninstall`.
- `src/format-hook-output.ts`: the JSON that a hook writes.

The engine that picks the notes is in `apps/cli/src/hook-engine/`. It knows only zambil's hook names.
