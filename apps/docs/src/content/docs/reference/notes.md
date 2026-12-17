---
title: Note format
description: "The format of a zambil note: its properties, expiry, skills, scripts, agents, links and embeds."
---

A note is a Markdown file in your configuration repo. zambil reads the notes and adds the matching ones to the context of an agent. This file is the contract for the note format. The code in `packages/core` follows it, and each later feature follows it too.

## The configuration repo

The configuration repo is a folder of notes that you own. You can open it as a vault in Obsidian. zambil looks for it in this order:

1. The `--repo <path>` flag of a command.
2. The `ZAMBIL_REPO` environment variable.
3. The `repo` key in the user configuration file, `$XDG_CONFIG_HOME/zambil/config.json`. If `XDG_CONFIG_HOME` is not set, the file is `~/.config/zambil/config.json`.

The user configuration file is JSON:

```json
{ "repo": "~/notes" }
```

A path can start with `~/`. A relative path in the flag or the environment variable is relative to the working folder. A relative path in the configuration file is relative to the folder of that file. zambil does not use the working folder as the repo, because an agent runs zambil from the folder of its project.

## Which files are notes

Each file that ends in `.md` is a note, in every folder of the repo. zambil skips these files and folders:

- Each file or folder whose name starts with `.`, for example `.obsidian`, `.trash` and `.git`.
- Each `node_modules` folder.
- Each file in a skill folder other than its `SKILL.md`. See [Skills](#skills).
- Symbolic links.

## Names

The filename without `.md` is the name of the note. `ops/deploy.md` has the name `deploy`. The folder is not part of the name. A skill takes the name of its folder.

The `aliases` property gives a note more names. A `[[link]]` or a `z:<name>` can use the name or any alias.

Names are unique in the whole repo. No two notes can share a name, an alias, or a name and an alias, in any folder. Obsidian allows the same name in two folders, but zambil does not. zambil compares names without regard to case, because Obsidian resolves links that way. `Deploy` and `deploy` are the same name.

A `[[link]]` with an alias works in zambil, but Obsidian cannot follow it. In a note that you open in Obsidian, write `[[deploy|ship]]`, not `[[ship]]`.

A duplicate name is an error. The message names every file that uses the name, for example:

```text
ops/deploy.md: error: the name "deploy" is used by 2 notes: ops/deploy.md, skills/deploy/SKILL.md
```

zambil still loads both notes. A lookup of that name is ambiguous and returns both notes, so that a later feature can warn the agent.

Obsidian cannot link to a name that has `#`, `^`, `[`, `]` or `|`. zambil gives a warning for such a name or alias.

## Frontmatter

Frontmatter holds the properties of a note. It is YAML between two `---` lines, and the first `---` line is the first line of the file. Without the closing `---` line, the file has no frontmatter. This is the same rule as in Obsidian.

```markdown
---
description: How to deploy the web app.
aliases: [ship]
tags: [ops]
hooks: [session-start]
---

The text of the note.
```

zambil reads the YAML with the YAML 1.2 core schema. Dates stay text, so `expires` keeps the local time that Obsidian writes. If the YAML does not parse, the note gets an error and loads without properties. If that frontmatter has an `expires` line, the note counts as expired.

## Properties

zambil reads the properties in the table. The `properties` field of the note holds every raw frontmatter value, the known ones too. zambil does not use the other properties.

| Property       | Value             | Meaning                                                                                                                                                                                                                                               |
| -------------- | ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `description`  | text              | What the note is for. Similarity search matches the prompt against this text.                                                                                                                                                                         |
| `triggers`     | list of text      | Prompts that the note is for, as you type them, for example `open a PR`. Similarity search matches each one as well. It also matches the name and each alias, from a higher score, so a prompt that uses the name of a note finds it with no trigger. |
| `aliases`      | list of text      | More names for the note.                                                                                                                                                                                                                              |
| `tags`         | list of text      | Obsidian tags. zambil also reads the `#tags` in the text of the note, outside comments.                                                                                                                                                               |
| `hooks`        | list of text      | The hooks where the note applies: `session-start`, `prompt` or `subagent-start`. See [Hooks](#hooks).                                                                                                                                                 |
| `projects`     | list of text      | The projects where the note applies: the remote of a git repo as `owner/name`, or the name of a repo or of a folder, for example `acme/webshop`. See [Scope](#scope).                                                                                 |
| `paths`        | list of text      | The folders where the note applies, as full paths or paths that start with `~/`, for example `"~/git/webshop"`.                                                                                                                                       |
| `expires`      | date or date-time | The claims of the note hold until this moment. See [Expiry](#expiry).                                                                                                                                                                                 |
| `when-expired` | link or name      | The note that tells how to update this note or verify its claims, for example `"[[refresh-today]]"`.                                                                                                                                                  |
| `script`       | path              | Makes the note a script note. The path of the script, relative to the folder of the note. See [Scripts](#scripts).                                                                                                                                    |
| `run-with`     | text              | The program that runs the script, for example `bash`, `node` or `uv run`. Without it, the agent runs the script file itself.                                                                                                                          |
| `name`         | text              | Only in a `SKILL.md` or an agent. Claude Code reads it. It must be the name of the skill folder, or the filename.                                                                                                                                     |
| `agent`        | `true` or `false` | `true` makes the note an agent note. See [Agents](#agents).                                                                                                                                                                                           |
| `values`       | `true` or `false` | `true` makes a plain note a values note. See [Values](#values).                                                                                                                                                                                       |

The model for similarity search knows English only. If you write prompts in another language, write the `triggers` in that language. `packages/embed/README.md` has the numbers.

zambil accepts the same short forms as Obsidian:

- A single text counts as a list. In `aliases`, `hooks`, `projects` and `paths`, commas separate the items. In `tags`, commas and spaces separate the items. In `triggers`, a single text is one trigger, commas included.
- A leading `#` on a tag is removed.
- An empty value, such as `description:` with nothing after it, is the same as no property.
- A number or `true` and `false` becomes text.

A property with the wrong shape, for example a list in `description`, gets an error. zambil then ignores that property and reads the others.

The core does not check the hook names, because it does not depend on one agent tool. The harness adapter checks them, and `zambil check` shows its errors. See [Problems](#problems).

## Scope

A note without `projects` and `paths` applies in every project. A note with one of them applies only where the agent works in that project. The agent tool gives zambil the folder where the agent works.

- `projects` matches the git repo that holds the folder. zambil finds the git repo through the nearest `.git` above the folder. Name the repo by its remote, `owner/name`: zambil reads the URL of the remote `origin`, or else of the first remote, from the repo's git config and keeps the last two folders of its path, so `git@github.com:acme/webshop.git` and `https://github.com/acme/webshop` are both `acme/webshop`. A worktree reads the config of its main clone. The remote is the same in every clone and worktree, whatever the folder is called, so prefer it. A repo also matches the name of its root folder, and for a git worktree the name of the main clone. Outside a git repo, the name is that of the folder itself. Names compare in any case.
- `paths` matches the folder and each folder under it. `~` is your home folder. zambil follows symbolic links in both paths before it compares them.
- If the note has both, either one is enough.

A note for another project is left out of the hook notes and of the similar notes. `z:<name>` still adds it everywhere, because you named it. `zambil search` and `zambil load` do not use the scope.

```markdown
---
description: How to deploy the webshop.
projects: [acme/webshop]
---
```

## Note kinds

zambil knows four kinds of note. The place of the file and the `script` and `agent` properties set the kind. The table gives what `zambil load`, `z:<name>` and a hook add. A match adds only the offer, for every kind.
A note that you name with `z:<name>` and that is too long becomes an offer that tells the agent to load it now.

| Kind     | How you make one                 | What the agent gets                                      |
| -------- | -------------------------------- | -------------------------------------------------------- |
| `note`   | Any other Markdown file.         | The text of the note.                                    |
| `skill`  | A `SKILL.md` file in a folder.   | The text of `SKILL.md`, and the folder of the skill.     |
| `script` | A note with a `script` property. | The description, where the script is, and how to run it. |
| `agent`  | A note with `agent: true`.       | The instructions of the agent: the text of the file.     |

### Skills

A skill is a folder that holds a `SKILL.md` file, the same layout as a skill of a harness. The name of the skill is the name of its folder, so `skills/release/SKILL.md` has the name `release`. This keeps the rule that the filename is the name: for a skill, the folder name is the filename that counts.

```text
skills/
  release/
    SKILL.md        the skill, with the name "release"
    reference.md    part of the skill, not a note
    publish.sh      part of the skill
```

The other files in a skill folder belong to the skill. They are not notes, so two skills can each have a `reference.md`. zambil does not look in the subfolders of a skill folder.

A skill has these rules:

- If `SKILL.md` has a `name` property, it must be the name of the folder. Claude Code reads `name`, so a different value is an error.
- A skill needs a `description`. The agent reads it to decide if it loads the skill. Without one, zambil gives a warning.
- A skill cannot have a `script` property. Describe the scripts of a skill in its `SKILL.md`.
- zambil reads `hooks` in a `SKILL.md` only as a list of names. A `hooks` map belongs to Claude Code, so zambil leaves it alone.
- A `SKILL.md` in the root of the repo is an error, because it has no skill folder.

### Scripts

A script note describes a script. The `script` property makes a note a script note.

```markdown
---
description: Back up the notes to a tar file.
script: backup.sh
run-with: bash
---

Give the folder for the tar file as the first argument.
```

The path in `script` is relative to the folder of the note, and it must stay inside the repo. zambil stores it relative to the repo root, in `note.script.path`. The text of the note tells the agent what the script does and which arguments it takes.

zambil never reads the script, and the source of the script never goes into the context. A link or an embed resolves only to a note. zambil never reads a file that is not a note, so `![[backup.sh]]` does not add the script. `zambil check` makes sure that a file is at the path, with `stat` only. A match adds only the offer, with the description and the load command. It never runs the script.

### Agents

An agent note is a [Claude Code agent file](https://code.claude.com/docs/en/sub-agents). `agent: true` makes a note an agent note.

```markdown
---
agent: true
name: reviewer
description: Reviews a change before you push it.
tools: Read, Grep
---

You review the change.
```

In an agent note, Claude Code owns `tools`, `hooks`, `skills` and `model`. zambil does not read or check them, so the `hooks` of an agent never add the note at a hook. The text of an agent note is the instructions of that agent. `zambil load`, `z:<name>` and an embed give that text. A match or a link gives only the name and the description.

An agent has these rules:

- If it has a `name` property, it must be the filename.
- It needs a `description`. Claude Code reads it to decide when it starts the agent. Without one, zambil gives a warning.
- It cannot have a `script` property.
- A `SKILL.md` cannot have `agent: true`. Any other `agent` value in a `SKILL.md` belongs to Claude Code, for a skill with `context: fork`, so zambil leaves it alone.

In any other file, `agent: false`, or an empty `agent`, leaves the note as it is without the property. Any other value is an error, and the note does not become an agent.

## Expiry

A note that makes claims goes out of date. For example, a note says how a module works, but the code changes after that. The note is then false and confuses the agent. So a note can have an `expires` date and a `when-expired` note. The `when-expired` note tells how to update the note or verify its claims. It helps before the date too, because a note can become false early. If the claims still hold, the result is a new `expires` date with the same content. See [Write a note](#write-a-note).

A cache is one use of `expires`. For example, a note holds the date of today and expires tomorrow, so the agent knows the day without work.

zambil never gives a note a new `expires` date on its own, before or after the date. An expiry warning can offer an update. When the note's `when-expired` note says how to update it, the agent follows it and saves the result, a new `expires` date included, without asking again: a when-expired note saved at the user's request is a standing request. Any other update waits until the user asks.

zambil reads these forms:

| Value                  | Meaning                                             |
| ---------------------- | --------------------------------------------------- |
| `2026-11-28`           | Midnight at the start of that day, local time.      |
| `2026-11-28T09:30`     | That time, local time. Seconds are optional.        |
| `2026-11-28T09:30:00Z` | That moment. An offset such as `+02:00` also works. |

A note is expired from its `expires` moment on. Obsidian writes dates and times without a time zone, so zambil reads them as local time.

If zambil cannot read the value, the note gets an error, and it counts as expired. These cases also count as expired:

- The frontmatter has an `expires` line, but the YAML does not parse.
- `expires` is a list or a mapping, not text.

Expired content is never shown as current.

Each feature that shows notes follows these rules:

1. Search, hook injection and similarity matches leave out each note for which `isExpired` is true. The feature checks `isExpired` with the current time each time it runs a query or a hook, never when it builds an index.
2. A link, an embed or a `z:<name>` resolves the name with `resolveNote`, not with `findNote`. For an expired note, `resolveNote` returns `expired`, never `found`. The feature then shows a warning in place of the content.
3. If the expired note has `when-expired`, `resolveNote` also returns the lookup of that note, and the warning links to it.

If the `when-expired` note does not exist, `zambil check` gives an error.

A `when-expired` note that names no hook is not a similar note to a prompt, because it is for the agent that verifies the other note. The expiry warning and `z:<name>` reach it.

## Write a note

Writing a note is a deliberate act. zambil, a hook or a background process never writes a note on its own. A note changes in three cases only: the user edits it, the user asks the agent to run `zambil save`, or an expired note's `when-expired` note, saved at the user's request, says how to update it and the agent does so. The one exception is `zambil init`: in a new or empty folder, it writes the starter note `zambil-welcome.md`. Most often, the agent writes the first version. At the request of the user, it rewrites the note. Then the user fine-tunes it by hand in Obsidian. `zambil save-guide` prints these rules for the agent.

`zambil save <name>` has three modes:

| Mode    | Command                                          | What it does                                                                                                                        |
| ------- | ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| create  | `zambil save <name>`                             | Writes a new note. Its name and its aliases must be free.                                                                           |
| rewrite | `zambil save <name> --rewrite`                   | Changes an existing note. zambil finds it by its name.                                                                              |
| verify  | `zambil save <name> --verified --expires <date>` | Sets a new `expires` date. The rest of the note stays the same. A date equal to the old one is refused, because it changes nothing. |

The text of the note comes on standard input. It is Markdown, with optional frontmatter. Each property in that frontmatter replaces the same property of the note. The other properties stay line for line, with their comments and their format. The content of the text replaces the old content. In a rewrite, text without content keeps the old content.

A create and a rewrite need a choice about expiry:

- `--expires <date>` sets a date in the future, in a form from [Expiry](#expiry).
- `--no-expires` removes `expires` and `when-expired`, for a note that makes no claims that go out of date.

`--when-expired <name>` links the note that tells how to update this note or verify its claims. That note must exist, or it must be the note itself. If a saved note expires and has no `when-expired` note, zambil prints a reminder. Set `expires` and `when-expired` with these options, not in the frontmatter of the text, so that zambil can check them. `--folder <path>` puts a new note in a folder of the repo. The default is the root.

zambil refuses to save, and changes no file, in these cases:

- A create uses a name or an alias that another note uses. A rewrite or a verify uses a name that no note has, or an alias in place of the name.
- The new note has a name that a filename or an Obsidian link cannot have, a name that starts with `.`, or the name `SKILL`.
- The folder of a new note is outside the repo, starts with `.`, is in `node_modules`, is a symbolic link, or is in a skill folder. zambil does not read notes in these folders.
- The new text gives the note an alias that another note uses.
- A create gives a description that scores 0.8 or more against the description of a current note. zambil prints that note and its `--rewrite` command. `--allow-similar` saves the new note anyway. zambil checks this only when the model is in the cache.
- The `expires` date is not a date, or it is not in the future. The `when-expired` note does not exist.
- The frontmatter of the note does not parse. Or zambil cannot change it line by line without changes to other properties.
- The saved note has an error that the old note did not have. Or the repo gets an error from `zambil check` that it did not have, for example a missing script file, or a `when-expired` name of another note that no longer resolves.

A refusal exits with 1. A wrong usage, such as no choice about expiry, exits with 2.

After a save, zambil adds the descriptions, triggers, names and aliases that are new to the index for similar notes. It does this only when the model is in the cache, so a save never downloads the model. If the index update fails, zambil prints a warning with the `zambil index` command, and the save still exits with 0. The zambil hooks in the harness settings read one repo. If they read this repo, and the note names a hook where they do not run yet, zambil prints the `zambil install` command that connects it.

## Hooks

A note names when it reaches the agent in `hooks`, with zambil's own names:

- `session-start`: the start of a session, and after a `clear`, a `compact` or a resume.
- `prompt`: each prompt. zambil always connects this one, and it adds nothing without a note that matches.
- `subagent-start`: the start of a subagent. A subagent gets no `session-start` note unless a note names `subagent-start`.

A name that zambil does not have is an error in `zambil check`. A harness name, such as `SessionStart`, gets the zambil name in its message. zambil has no tool hooks, so a note has no `tools` property: a note that still has one gets a warning, and zambil ignores the property. An agent file keeps the properties of Claude Code: its `hooks` and `tools` are not zambil's.

## Problems

zambil reports two kinds of problem. An error makes `zambil check` exit with 1. A warning does not change the exit code.

| Problem                                                                   | Kind    |
| ------------------------------------------------------------------------- | ------- |
| Two notes share a name or an alias.                                       | error   |
| The frontmatter is not valid YAML, or not a list of properties.           | error   |
| A property has the wrong shape.                                           | error   |
| `expires` is not a date.                                                  | error   |
| `when-expired` names a note that does not exist.                          | error   |
| `script` points outside the repo, or to a missing file.                   | error   |
| A skill has a `name` that is not its folder name, or a `script`.          | error   |
| A `SKILL.md` is in the root of the repo.                                  | error   |
| An agent has a `name` that is not its filename, or a `script`.            | error   |
| A skill has `agent: true`, or a note has another bad `agent`.             | error   |
| A note cannot be read.                                                    | error   |
| A skill or an agent has no `description`.                                 | warning |
| `when-expired` without `expires`, or `run-with` without `script`.         | warning |
| A path in `paths` is not a full path and does not start with `~/`.        | warning |
| A name in `projects` holds a `/` and is not `owner/name`.                 | warning |
| Obsidian cannot link to a name or an alias.                               | warning |
| A folder cannot be read.                                                  | warning |
| `hooks` names a hook that zambil does not have.                           | error   |
| A note has `tools`, which zambil no longer reads.                         | warning |
| A `zambil-questions` block does not parse, or has no closing fence.       | error   |
| A fenced block names a `zambil-` widget that zambil does not have.        | warning |
| Two notes have near-identical descriptions (`--duplicates`).              | warning |
| `values` is not `true` or `false`.                                        | error   |
| `values: true` is in a skill, an agent or a script, which zambil ignores. | error   |
| A key has no value, several lines of text, or code.                       | error   |
| A key has no name that a link can use.                                    | error   |
| A key cannot be reached, because an earlier heading has its name.         | error   |
| A link points to no value, such as a missing key.                         | warning |

## Widgets

A widget is a fenced code block whose language is `zambil-` and the widget's name. Obsidian, GitHub and the agent see the block as plain text, so it must read well that way. zambil has a fixed list of widgets, and a note never ships code. `zambil check` reports a block that does not parse, and warns about a widget name it does not know.

### Questions

`zambil-questions` holds questions for a person, as a YAML list:

````text
```zambil-questions
- id: storage
  ask: Where do plan files live?
  options: [zambil notes folder, /work/plans]
  recommend: zambil notes folder
  answer:
```
````

- `id` is lowercase letters, digits and `-`, and unique in the block.
- `ask` is the question. `options` lists two or more different choices. Each option is text, so a number needs quotes, as in `"1"`.
- `recommend` and `answer`, when set, are one of the options. An empty `answer` means that the question is open.

The core's `setAnswer` writes an answer into the block and keeps every other byte of the file. It needs each question to start with `- id:`.

## Rendering

`renderNote` turns a note into the text that an agent gets. `zambil load <name>` prints that text. The name can also point to a part of a note, the same way as in a link: `deploy#Steps` is the section under the heading `Steps`, and `deploy#^intro` is the block with the id `intro`.

Each note is a block between two tags, with its name and its kind, for example `<zambil-note name="deploy" kind="note">` and `</zambil-note>`. The tag leaves out the path of the file, so that the agent opens a note with `zambil load` and not as a file. The block starts with the description of the note. When an adapter adds the block to a context, the tag also gives the `reason`: `z` for `z:<name>`, or the hook, such as `prompt`, `session-start` or `subagent-start`. A section also has `section`.

A match does not add a block. It adds an offer, with the description of the note and the command that loads it:

```text
<zambil-offer name="deploy" kind="note" reason="match" load="zambil load deploy">How to deploy the web app.</zambil-offer>
```

zambil escapes the value of each attribute. In the text of a note, it writes the `<` of each zambil tag as `&lt;`, so the text can never close a block or open another one.

Links and embeds work as in Obsidian:

- `[[name]]` stays in the text as written. The block ends with a `Links:` list. Each item gives the name and the description of the linked note, and how to open it. The content of the linked note is not added.
- `![[name]]` puts the block of the note in place of the embed, on lines of its own, inside the block of the note that holds it. The embeds in that note are filled in too.
- `![[name#Heading]]` adds the section from that heading to the next heading of the same or a higher level. `![[name#A#B]]` adds the heading `B` under the heading `A`. zambil compares headings without regard to case.
- `![[name#^id]]` adds the block that ends with `^id`: a paragraph, or a list item with the items under it. An `^id` alone on a line points to the block above it.
- `[[#Heading]]` and `![[#Heading]]` point to the note that holds them.
- A link in a code block or in inline code is plain text.
- A Markdown link to a note works the same way: `[text](deploy.md)`, `[text](ops/My%20note.md#Steps)`, and the embed `![text](deploy.md)`. Only a relative path that ends in `.md` counts. The path is read from the folder of the note. A path that is a note means that note, and a `SKILL.md` path means its skill. A path with no note resolves by its name, as an Obsidian link does. A link to a file that is not a note, such as `reference.md` in a skill folder or a file in a folder that zambil skips, stays as written with no warning. zambil does not read such a file. A URL with a scheme and a file that is not `.md` also stay as written.
- Obsidian comments, `%%text%%`, are not shown. A comment can be on one line or span many lines. A link, an embed, a heading, a block id or a `#tag` inside a comment is not used either. A `%%` in inline code, in a fenced code block or in a code block indented by four spaces stays as written. Inside a list item, zambil counts the four spaces from the start of the line, not from the item's text, so a line there indented by four spaces is read as code even where Obsidian reads it as text. This holds where a code block can start, such as after a blank line or a closing fence. A line right after the item's text, with no blank line between, continues the paragraph and is text, and so does a line after an `===` line there. A comment that is never closed hides the rest of the note, and `zambil check` warns about it. A link path matches a note without regard to capitalisation.

An embed gets a warning in its place when no note has the name, when more than one note has it, or when the note has no such heading or block. It also gets a warning when it embeds itself, directly or through other notes. A link with one of these problems gets the same warning in the `Links:` list.

Expired notes follow the rules in [Expiry](#expiry):

- An expired note gets a warning in place of its content, in an embed and in `zambil load`. The warning names the `when-expired` note, if the note has one. It says that the agent can skip the note or read it anyway. The caller words how to read it anyway, and `zambil load` says `zambil load <name> --expired`. It says that the agent can offer an update, but saves a change only when the user asks for it, or when a when-expired note saved at the user's request says how to update it.
- `--expired`, or the option `expired: "show"`, reads only the named note anyway. An expired note that it embeds still gets the warning.
- A link to an expired note gives its description with a warning, and names its `when-expired` note with the warning of that note too.
- A current note that has `when-expired` names that note as the way to verify its claims, because a note can be wrong before its date. If the `when-expired` note expired too, it gets the expiry warning.

Each kind adds this to its block:

- A note gives its text.
- A skill gives the text of its `SKILL.md`, and the folder that the paths in it are relative to.
- An agent note gives the instructions of the agent: the text of the file.
- A script note gives its description, the full path of the script, the command that runs it, and the text of the note. zambil never reads the script. If no file is at the path, a warning stands in place of the command.

The core names no agent tool. The caller passes a `RenderWording` with how to open a note, how to read an expired note anyway, and the command that loads a note. `zambil load` passes wording that runs `zambil load`. An adapter for an agent tool passes its own wording.

`zambil load` exits with 1 when the name, the heading or the block does not resolve. For an expired note it exits with 0, because the warning is the answer.

### Values

A values note is a plain note with `values: true`. Each key holds one value. A key is a heading with no sub-heading under it. For example, `models.md`:

```markdown
---
description: Models.
values: true
---

# Models

## workhorse

haiku
```

A link points to a value in one of three ways:

- `[[models#workhorse]]` from another note.
- `[[#workhorse]]` from inside the values note.
- `[text](models.md#workhorse)`, a Markdown link.

The text of the link is ignored, so `[[models#workhorse|the fast one]]` also gives `haiku`.

The agent gets the value in place of the link, between tags that name the link:

```text
Spawn a <zambil-value from="models#workhorse">haiku</zambil-value> team.
```

A value link is not listed in `Links:`.

The rules:

- A key is a heading with no sub-heading under it.
- A heading with sub-headings groups keys. A link to it stays a normal link.
- A value is one line of text. A block id (`^id`) and blank lines are ignored. Code, or a second line, is an error.
- Links inside a value are not resolved.

The `from` attribute names the note and the key, as `[[models#workhorse]]` would: a Markdown link and a link with display text give `models#workhorse` too.

These links stay as written and are listed in `Links:`:

- A link to the whole note, to a block, or to a heading that groups keys.
- A link to an expired values note. `Links:` gives the expiry warning.
- A link to a missing key, or to a key with a bad value. `Links:` gives the reason. `zambil check` warns about a link to a missing key in the note that holds the link, and reports a bad value as an error in the values note.

An embed (`![[models#workhorse]]`) stays an embed: it adds the heading and its value as a block.

Keys are headings, so the usual Obsidian tools for heading links work on them, such as link autocomplete and following a link to its heading.

## Claude Code

`packages/claude-code` is the adapter for Claude Code, and `zambil hook` runs it. It connects the three hooks of [Hooks](#hooks), and at each one it adds the current notes whose `hooks` name that hook. A subagent gets no `session-start` note, so a note reaches it only when it names `subagent-start`. It leaves out a note for another project, from the `cwd` of the hook input. At `UserPromptSubmit`, it also adds each note that the prompt names with `z:<name>`, and offers each note that is similar to the prompt. Its README describes the rules, the `z:<name>` syntax and `zambil install`. The hook name errors of `zambil check` come from the harness adapter's name for each hook event.

## The core library

Later features import from `@zambil/core`. Each export is one file. A new export gets its own line in this list, in alphabetical order:

- `@zambil/core/applies-in-place`. `appliesInPlace` tells whether a note with `projects` or `paths` applies where the agent works.
- `@zambil/core/as-record`. `asRecord` reads untyped input, such as parsed JSON, as an object.
- `@zambil/core/check-repo`. `checkRepo` returns every problem, with the checks that the loader skips.
- `@zambil/core/configuration-repo`. The `ConfigurationRepo` and `NameIndex` types.
- `@zambil/core/either`. The `Either` type for expected failures.
- `@zambil/core/find-note`. `findNote` looks up a name or alias. The result is found, missing or ambiguous.
- `@zambil/core/index-names`. `nameKey` returns the form in which two names are the same.
- `@zambil/core/is-expired`. `isExpired` tells whether a note is expired at a given moment.
- `@zambil/core/is-never`. `isNever` is the `default` of an exhaustive `switch`.
- `@zambil/core/load-repo`. `loadRepo` reads every note, with its problems and every duplicate name. With a `cacheFolder`, it parses only the files that changed since the last load.
- `@zambil/core/locate-repo`. `locateRepo` finds the repo from the flag, the environment and the configuration file. `UserEnvironment.cacheHome` is `XDG_CACHE_HOME`, for files that zambil can rebuild.
- `@zambil/core/note`. The `Note` type and its kinds. A note does not hold its text. Rendering reads the file of each note that it shows.
- `@zambil/core/note-file`. The `NoteFile` type: a note file before it is read.
- `@zambil/core/note-problem`. The `NoteProblem` type.
- `@zambil/core/note-tags`. `noteBlock` and `noteOffer` write the tags around what zambil adds, and `escapeTags` keeps the text of a note inside its block.
- `@zambil/core/parse-frontmatter`. `parseFrontmatter` reads frontmatter YAML the same way as the loader.
- `@zambil/core/parse-json`. `parseJson` parses JSON text, or gives `undefined` when the text is not JSON.
- `@zambil/core/parse-link-target`. `parseLinkTarget` returns the note name in a link such as `[[folder/name#heading]]`, or in a plain name.
- `@zambil/core/parse-note`. `parseNote` reads one note from its text.
- `@zambil/core/project-place`. `findProjectPlace` finds the project names of a folder: the name of its git repo and of the folder.
- `@zambil/core/quote-argument`. `quoteArgument` quotes an argument for a POSIX shell, so that a printed command can be pasted as it is.
- `@zambil/core/render-note`. `renderNote` turns a note into the text an agent gets. See [Rendering](#rendering).
- `@zambil/core/render-wording`. The `RenderWording` type: the words of the agent tool that `renderNote` uses.
- `@zambil/core/resolve-note`. `resolveNote` looks up a name and returns `expired`, with the `when-expired` note, for an expired note.
- `@zambil/core/save-note`. `saveNote` creates, rewrites or verifies one note. Only `zambil save` calls it, so that a note is always written on purpose.
- `@zambil/core/split-frontmatter`. `splitFrontmatter` splits the frontmatter from the text, for a feature that rewrites a note.
- `@zambil/core/write-test-repo`. `writeTestRepo` writes a repo into a temporary folder for a test.

The loader is synchronous. The CLI runs on every prompt, and synchronous reads of many small files are about seven times faster than parallel promises. `loadRepo` reads each note once and keeps its text in `note.content`, the Markdown after the frontmatter. It does not check script files or `when-expired` names, because `checkRepo` does that.
