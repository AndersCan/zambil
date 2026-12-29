---
title: Commands
description: The zambil commands, their options and their exit codes.
---

The commands are:

### `zambil hook`

`zambil hook` is the command that a harness hook runs. It reads the hook JSON on standard input and prints the notes that apply. At `UserPromptSubmit`, it also offers the notes that are similar to the prompt, after `zambil index` or `zambil install` downloaded the model. It always exits with 0. At `SessionStart`, it warns the user in one line when the setup is broken, and points to `zambil doctor`. Run `zambil install` to set up the hooks. [`packages/claude-code/README.md`](https://github.com/AndersCan/zambil/blob/main/packages/claude-code/README.md) describes them.

### `zambil list [<text>] [--tag <tag>]`

`zambil list` prints one line per note: the name, the kind, the path and the description. With a text, it prints only the notes that have each word of the text in the name, an alias or the description. With `--tag`, it prints only the notes with that tag or a tag nested under it, in any case: `--tag jira` finds `jira/web`, but not `jira-web`. A repeated `--tag` requires each tag. It prints at most 100 notes and says how many it left out. `--all` prints every note.

### `zambil check`

`zambil check` prints each problem with its path. It also warns about a hook name that zambil never answers. `--duplicates` also warns about pairs of notes with near-identical descriptions; it uses the model, but never downloads it. An error sets the exit code to 1.

### `zambil doctor`

`zambil doctor` checks the whole setup and changes nothing. It checks Node, `zambil` on the `PATH`, the user configuration file, the notes folder, the problems that `zambil check` finds, the hooks of each installed harness, and the model and the index for similar notes. It compares the hooks with what `zambil install` writes now. For each problem, it prints the command that fixes it. See [When something is wrong](/zambil/guides/troubleshooting/).

### `zambil save <name> (--expires <date> | --no-expires)`

`zambil save` creates a note from standard input. `--rewrite` changes an existing note, and `--verified` with `--expires` records that its claims still hold. `--folder <path>` puts a new note in a folder of the repo, and `--when-expired <name>` names the note that tells how to update this one. It is the one way to write a note. If the model is in the cache, it refuses a new note when a current note scores 0.8 or more against its description, and prints the `--rewrite` command for that note. `--allow-similar` saves the note anyway. It also adds the new description to the index. If the note names a hook that has no zambil hook yet, it prints the `zambil install` command. See [Write a note](/zambil/reference/notes/#write-a-note) in the note format.

### `zambil save-guide`

`zambil save-guide` prints what an agent must know before it writes a note.

### `zambil load <name>[#heading|#^block]`

`zambil load` prints the content of a note, with its embeds, links and expiry warnings. With `#heading` or `#^block`, it prints only that part. A note with its embeds has a [limit of 100,000 characters](/zambil/reference/notes/#rendering). For a skill, it prints `SKILL.md` and the folder, and for an agent, its instructions. For a script, it prints what it does and how to run it, never its source. `--expired` prints an expired note anyway. The [note format](/zambil/reference/notes/) describes the text in [Rendering](/zambil/reference/notes/#rendering).

### `zambil properties <name>`

`zambil properties` prints the properties of a note as JSON, with each value link in a property replaced by its value. A value link that cannot be filled in, an expired note, or a name that no note has prints the reason on standard error and exits with 1. The [Values](/zambil/reference/notes/#values) section describes the links.

### `zambil init [folder]`

`zambil init` sets up zambil in one run. It uses the folder, or the repo that zambil already knows, or `~/zambil-notes`. In a new folder, or a folder with only hidden entries such as `.obsidian`, it writes the starter note `zambil-welcome.md`, which names no hook. A folder with files stays as it is. If the folder is in an Obsidian vault, the next steps tell you to open that vault. Then it saves the folder in the user configuration file, does what `zambil install` does, and checks the notes. `--offline` skips the model download. It never asks a question, and a second run changes nothing.

### `zambil install`

`zambil install` adds a zambil hook to the harness at `UserPromptSubmit` and at each of `SessionStart` and `SubagentStart` that a note names, removes it from the others, and keeps the rest of `settings.json`. It adds no skill, and removes the unedited `zambil-save` skill of an earlier version. It also indexes the notes. `--offline` skips the indexing. With `--repo`, it also saves the repo in the user configuration file. It prints the problems that `zambil check` finds. It never changes a note, and a second run changes nothing. [`packages/claude-code/README.md`](https://github.com/AndersCan/zambil/blob/main/packages/claude-code/README.md) describes what it writes.

### `zambil index`

`zambil index` embeds the description, triggers, name and aliases of each note ahead of time, so that search is fast. The first run downloads the model, about 23 MB, to `$XDG_CACHE_HOME/zambil`, or `~/.cache/zambil`. It never changes a note.

### `zambil preview [--repo <path>] [--cwd <folder>] [--] <prompt>...`

`zambil preview` prints what `zambil hook` would add at a new session's first prompt, and how long it took. It leaves out the `session-start` notes, which the session already holds. It writes no session file. `--cwd` names the folder where the agent works, which decides the notes for projects and paths. Without it, the current folder.

### `zambil rename <name> <new-name>`

Renames a note and updates the links to it in every note. It renames the note file, then rewrites each `[[link]]` and `![[embed]]` to the note. A name that is already used, or that is not a valid name, is refused, and nothing is changed.

### `zambil search <text>`

`zambil search` prints at most 3 notes whose description, a trigger, or its name or an alias is similar to the text, best first, with a score and the text that matched, such as `trigger "deploy it"`. A score of 0.38 or more, out of 1, is a match. It leaves out expired notes, but names each expired note that would match, with the date it expired. [`packages/embed/README.md`](https://github.com/AndersCan/zambil/blob/main/packages/embed/README.md) says how the model and the score threshold were chosen.

### `zambil stats`

`zambil stats` prints one line per note: how many times its content reached the agent (USES), how many times a match offered it (OFFERS), when it was last used, and the size of what `zambil load` prints for it, in words and estimated tokens (one token for each four characters). The most recently used notes come first. zambil logs each use and its reason, `load`, `named` (a `z:<name>`), `hook` or `offer`, in `$XDG_CACHE_HOME/zambil/usage.jsonl` or `~/.cache/zambil/usage.jsonl`. The log stays on your machine, only you can read it, and it keeps its newest half once it passes 1 MiB.

### `zambil uninstall`

`zambil uninstall` removes the zambil hooks from the harness, and the unedited `zambil-save` skill of an earlier version, and nothing else. See [Update, move and uninstall](/zambil/guides/update-and-uninstall/).

### `zambil host [--port <number>] [--host <address>]`

`zambil host [--port <number>] [--host <address>]` serves a page of the notes on `127.0.0.1`, port 4567, until you press Ctrl-C. `--port 0` picks a free port. `--host 0.0.0.0` serves every interface, so a host inside a container is reachable through a mapped port; it then accepts any Host header and warns that anyone who reaches it can edit the notes. See [Browse and edit notes in a browser](/zambil/guides/host/).

### `zambil help`

`zambil help` prints the commands. `zambil help <command>` or `zambil <command> --help` prints the usage and the options of one command. `zambil --version` prints the version.

## Repo

Each command takes `--repo <path>`. Without it, zambil reads `ZAMBIL_REPO`, then `$XDG_CONFIG_HOME/zambil/config.json`. If `XDG_CONFIG_HOME` is not set, the file is `~/.config/zambil/config.json`.

## Harness

`zambil init`, `zambil install`, `zambil uninstall`, `zambil check` and `zambil hook` take `--harness claude-code`, `opencode` or `pi`. Without it, they use Claude Code. See [Harnesses](/zambil/guides/harnesses/).

## Exit codes

The exit codes are:

- 0: the command worked.
- 1: the command ran and found a problem. `zambil check` found an error, `zambil doctor` found something to fix, or `zambil save` refused to save the note. `zambil load` cannot resolve the name, the heading or the block. `zambil index` or `zambil search` cannot get the model. `zambil install`, `zambil init` or `zambil uninstall` cannot read or write the settings file of the harness or the user configuration file. `zambil install` or `zambil init` found an error in the notes. The hooks are installed in that case. The port of `zambil host` is in use.
- 2: the usage is wrong, zambil cannot find the repo, or `zambil install` or `zambil init` cannot find `zambil` on the `PATH`.

`zambil hook` is the exception: it exits with 0 in each of these cases.
