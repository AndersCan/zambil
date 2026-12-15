# zambil

zambil gives an AI agent the right notes at the right time. [Watch a session](https://anderscan.github.io/zambil/) to see it work. You keep the notes in a folder of Markdown files that you own. zambil adds the notes that apply to each session of the harness that you use. The same folder opens in Obsidian, so you can read and edit the notes there.

## Quick start

You need Node 24 or later and a harness: Claude Code or OpenCode. The steps work on Linux and macOS.

1. Install zambil with npm:

   ```sh
   npm install -g zambil
   ```

   With pnpm, run `pnpm setup` once. If it cannot infer your shell, it changes no shell config file, but it still creates pnpm's own folders, so add the lines that it prints to your shell config file. Then open a new terminal and run `pnpm add -g zambil`. Without `pnpm setup`, pnpm stops with `ERR_PNPM_GLOBAL_BIN_DIR_NOT_IN_PATH`.

   The install downloads zambil and ONNX Runtime, which runs the model for similar notes. Together they take about 300 MB.

   On Linux with an x64 processor, the install script of ONNX Runtime also downloads files for NVIDIA GPUs. zambil does not use them. To leave them out, set `ONNXRUNTIME_NODE_INSTALL`:

   ```sh
   ONNXRUNTIME_NODE_INSTALL=skip npm install -g zambil
   ```

2. Set up zambil:

   ```sh
   zambil init
   ```

   On the first run, `zambil init` makes the notes folder `~/zambil-notes` with one starter note. It connects the folder to the harness. It also downloads a model of 23 MB that finds similar notes. To keep the notes in another folder, run `zambil init <folder>` in place of `zambil init`. If you use Obsidian, read [Use an Obsidian vault that you have](#use-an-obsidian-vault-that-you-have) first. The output of zambil calls the notes folder the configuration repo. The output ends with a check and the next steps:

   ```text
   Checked 1 note: no problems.

   Next:
     1. Start a new session, and type z:zambil-welcome in a prompt to add the zambil-welcome note to it.
   ```

3. In that session, type `z:zambil-welcome` in a prompt, for example `hello z:zambil-welcome`. The agent gets the starter note, which says how zambil notes work. A session that started before `zambil init` has no zambil hooks. If `z:` does nothing, run `zambil doctor`. See [When something is wrong](#when-something-is-wrong).

## Use OpenCode

`zambil init` connects the notes folder to Claude Code. For a fresh setup with OpenCode, run:

```sh
zambil init --harness opencode
```

To add OpenCode to a setup that already works with Claude Code, run:

```sh
zambil install --harness opencode
```

It writes the plugin `plugins/zambil.ts` and the hooks in `zambil.json`, in the OpenCode config folder: `OPENCODE_CONFIG_DIR`, else `$XDG_CONFIG_HOME/opencode`, else `~/.config/opencode`. It never overwrites a plugin that zambil did not write. Start a new OpenCode session, then type `z:zambil-welcome` in a prompt as in step 3. `zambil doctor` checks the OpenCode hooks and the plugin.

## Use Pi

For Pi, use `--harness pi` in the same way:

```sh
zambil init --harness pi
```

or, to add Pi to a setup that already works:

```sh
zambil install --harness pi
```

It writes the extension `extensions/zambil.ts` and the hooks in `zambil.json`, in the Pi agent folder: `PI_CODING_AGENT_DIR`, else `~/.pi/agent`. It never overwrites an extension that zambil did not write. Pi has no hook that runs before the first prompt, so the session's start notes come with the first prompt. `zambil doctor` checks the Pi hooks and the extension.

## Write your first note

A note is a Markdown file in the notes folder. The filename without `.md` is the name of the note.

To let the agent write a note, ask for it in a prompt:

```text
Write a zambil note that we use pnpm, never npm.
```

The agent chooses a name, for example `use-pnpm`, and a description. It saves the note with `zambil save`. The harness asks you to allow the `zambil` commands. Allow them. Apart from the starter note, zambil never writes a note on its own. The agent writes a note only on your request. `zambil save` also adds the note to the search for similar notes. If the note names a hook that zambil does not connect yet, the agent tells you to run `zambil install`.

To write a note yourself, make a file in the notes folder, for example `~/zambil-notes/shell-style.md`:

```markdown
---
description: How to write shell commands in my projects.
---

Quote every path. Use `set -euo pipefail` in scripts.
```

To see what zambil would add for a prompt, and how long that takes, run `zambil preview "fix the deploy script"`. It prints the same context that the hook would add at the first prompt of a new session, and writes no session file. The time counts from the start of the command, as each hook call is a new process. With OpenCode, the notes for `session-start` come with that first prompt too. Add `--repo <path>` to read another repo, and `--cwd <folder>` for the folder where the agent works.

A note reaches the agent in three ways:

- You type `z:<name>` in a prompt, for example `Fix the backup script the way z:shell-style says`.
- The note names a hook in its `hooks` property. A hook is a moment in a session where the harness runs a command. With `hooks: [session-start]`, the note reaches the agent at the start of each session. A subagent gets it only if the note names `subagent-start` too.
- The description of the note, or one of its `triggers`, is similar to your prompt. So is its name or one of its `aliases`, when a word of your prompt is very close to it. Then the agent gets only an offer: the description and a `zambil load` command. The agent runs it if the note fits the task. The harness asks you to allow it.

After you add or change notes in your editor, run `zambil index`. It keeps the search for similar notes fast. If a note names a hook that no note named before, run `zambil install` too. `prompt` (the `UserPromptSubmit` hook) is always connected, and zambil connects the other two hooks only when a note names them. Then start a new session.

`zambil list` lists your notes, `zambil list --tag <tag>` lists those with a tag, and `zambil load <name>` prints the content of a note. [`docs/notes.md`](docs/notes.md) describes every property, expiry, skills, scripts, agents, links and embeds.

## Rename a note

To rename a note, run `zambil rename <name> <new-name>`, for example `zambil rename draft-plan plan`. It renames the file, and it rewrites each `[[link]]` and `![[embed]]` to the note in every other note. If the new name is already used, or is not a valid name, nothing changes and zambil says why.

## Use an Obsidian vault that you have

zambil reads the same properties, tags, links and embeds as Obsidian. It skips `.obsidian` and the other folders that start with `.`. You can connect a vault in two ways.

To keep the zambil notes in one folder of the vault, run:

```sh
zambil init ~/vault/zambil
```

Use the path of your vault in place of `~/vault`. zambil reads only the `zambil` folder, and writes the starter note there. Your other notes stay out of the sessions. In Obsidian, keep the vault open as before. The notes show in its `zambil` folder.

To use the whole vault, run `zambil init ~/vault`. zambil writes no starter note and changes no file in a folder that has files. So no line comes at the start of a session. To make sure that it works, type `z:<name>` with the name of one of your notes in a prompt. If the name has spaces, write it in brackets, for example `z:[[Meeting notes]]`. The agent then answers with what the note says. A note reaches the agent only in the three ways above. If a daily note has no `hooks` and no `description`, only `z:<name>` brings it to the agent.

zambil needs a unique name for each note in the whole folder. Obsidian allows the same name in two folders, but zambil reports it as an error:

```text
Daily/launch.md: error: the name "launch" is used by 2 notes: Daily/launch.md, Projects/launch.md
```

`zambil init` still connects the hooks, and it lists each error. Rename one of the two notes, and then run `zambil init ~/vault` again. [`docs/obsidian.md`](docs/obsidian.md) tells you how to find the notes for a hook in the search of Obsidian.

## When something is wrong

Run `zambil doctor`. It checks the whole setup and changes nothing. For each problem, it prints a `Fix:` line with the command that fixes it. For example, after you add `hooks: [subagent-start]` to `shell-style.md`, it prints:

```text
fail  The zambil hooks in /home/ada/.claude/settings.json do not match what zambil install writes now.
      subagent-start has no zambil hook, but the note shell-style.md names it.
      Fix: zambil install
```

Fix the problems from the top down, because a later problem can come from an earlier one. Then run `zambil doctor` again. When the setup is good, it says `Nothing to fix.`

With Claude Code, a warning also shows at the start of a session when the setup is broken. An example is a notes folder that you moved:

```text
SessionStart:startup says: zambil: The configuration repo /home/ada/zambil-notes does not exist. No note reaches this session. Run zambil doctor to see the fix.
```

If zambil is gone, for example after you changed the version of Node with a version manager such as nvm or fnm, your shell says that it cannot find `zambil`. With Claude Code, this warning shows at each hook:

```text
SessionStart:startup says: zambil cannot start, so no note reaches this session. To install zambil again, run: npm install -g zambil
```

Run that command, and then `zambil install`, which points the hooks at the new install. It changes no note.

`zambil help` lists the commands, and `zambil <command> --help` explains one command.

## Update zambil

Run:

```sh
npm install -g zambil@latest
zambil doctor
```

With pnpm, run `pnpm add -g zambil@latest`. If the new version writes other hooks, `zambil doctor` tells you to run `zambil install`. [`apps/cli/CHANGELOG.md`](apps/cli/CHANGELOG.md) lists what each release changed, and `zambil --version` prints the version that runs. To install one release, name its version, for example `npm install -g zambil@0.1.0`.

### Switch from the install script

An earlier way to install zambil used `install.sh`. To switch to the npm package, remove the old command and its clone, install zambil, and connect the hooks again. These are the default paths of the script. If you made commits in the clone yourself, first save them to a bundle file, because removing the clone deletes them. `--all` saves every branch and tag, and the commit that is checked out even when no branch holds it. Commits that no branch or tag holds are not in the bundle, unless they are in the history of the checked-out commit. Create a branch for each one you want to keep first. Uncommitted changes are not saved, so commit or copy them first:

```sh
if [ -d ~/.local/share/zambil ]; then
  git -C ~/.local/share/zambil bundle create ~/zambil-old-clone-$(date +%Y%m%d-%H%M%S).bundle --all
fi &&
rm -f ~/.local/bin/zambil &&
rm -rf ~/.local/share/zambil
npm install -g zambil
zambil install
```

If the clone is there and saving the bundle fails, the `&&` stops the steps, so nothing is removed. If there is no clone, the bundle step is skipped. The name has a time stamp, which makes overwriting an older bundle unlikely. To get the commits back, run `git clone ~/zambil-old-clone-<time>.bundle <folder>`, with the file name you see in your home folder. Your notes and your settings stay as they are.

## Move the notes folder

1. Move the folder, for example `mv ~/zambil-notes ~/notes`.
2. Run `zambil init ~/notes`. It saves the new path, and points the hooks at it. It writes no starter note, because the folder has files.
3. Start a new session.

## Uninstall

To disconnect zambil from the harness, run:

```sh
zambil uninstall
```

It removes the zambil hooks from the harness settings, `~/.claude/settings.json` for Claude Code, and the unedited `zambil-save` skill of an earlier version from `~/.claude/skills/zambil-save`. The rest of the file, your own hooks too, stays as it is. If `zambil init` made `settings.json`, the file stays with `{}` in it. Start a new session to stop the hooks.

`zambil uninstall` never changes your notes. It also leaves these files in place:

| What                                            | Where                                            | Size                                       |
| ----------------------------------------------- | ------------------------------------------------ | ------------------------------------------ |
| zambil and its dependencies                     | The global folder of npm or pnpm                 | About 300 MB                               |
| The path of the notes folder                    | `~/.config/zambil/config.json`                   | One file                                   |
| The model, the index and the parsed notes       | `~/.cache/zambil`                                | About 23 MB, more for a large notes folder |
| The files of ONNX Runtime, which runs the model | `~/.cache/Microsoft/DeveloperTools/.onnxruntime` | About 40 KB                                |

To remove zambil completely, run these commands after `zambil uninstall`. With pnpm, run `pnpm remove -g zambil` in place of the first one. They keep your notes:

```sh
npm uninstall -g zambil
rm -rf ~/.cache/zambil ~/.config/zambil
```

Other programs can share the files of ONNX Runtime, so these commands keep them. If you set `CLAUDE_CONFIG_DIR`, `XDG_CONFIG_HOME` or `XDG_CACHE_HOME`, the files are in those folders.

## Learn more

- [`docs/notes.md`](docs/notes.md) describes the note format: every property, expiry, skills, scripts, agents, links and embeds.
- [`apps/cli/README.md`](apps/cli/README.md) describes every command and its exit codes.
- [`packages/claude-code/README.md`](packages/claude-code/README.md) describes what the hooks add, and what `zambil install` writes.
- [`docs/obsidian.md`](docs/obsidian.md) tells you how to search the notes in Obsidian.
- [`vision.md`](vision.md) describes the goals of zambil.

## Work on zambil

The repo is a pnpm workspace with five packages. `packages/core` reads the notes folder, `packages/embed` finds notes with a similar description, `packages/claude-code` connects zambil to Claude Code, `packages/opencode` connects it to OpenCode, `packages/pi` connects it to Pi, and `apps/cli` is the `zambil` command.

Run `pnpm install` and then `pnpm test` in the root of the repo. Run `pnpm run ready` before you push. [`AGENTS.md`](AGENTS.md) tells you how to set up, test and change the repo.
