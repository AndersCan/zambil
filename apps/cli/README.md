# @zambil/cli

The `zambil` command. It reads your configuration repo with `@zambil/core`. `docs/notes.md` in the root of the repo describes the note format.

## Run it

To install `zambil` for daily use, run `npm install -g zambil` or `pnpm add -g zambil`. The README of the repo has the quick start: https://github.com/AndersCan/zambil#quick-start

## Run it from the repo

Node 24 runs the TypeScript directly, so development needs no build step. Run these commands from the root of the repo, after `pnpm install`:

```sh
node apps/cli/src/main.ts list --repo packages/core/fixtures/sample-repo
node apps/cli/src/main.ts check --repo packages/core/fixtures/sample-repo
node apps/cli/src/main.ts show welcome --repo packages/core/fixtures/sample-repo
node apps/cli/src/main.ts index --repo packages/embed/fixtures/prose-repo
node apps/cli/src/main.ts search "my branch is behind main" --repo packages/embed/fixtures/prose-repo
```

To run the code of your working tree as `zambil`, link `apps/cli/src/main.ts` into a folder of your `PATH` that comes before the global folder of npm or pnpm. Run this command from the root of the repo:

```sh
mkdir -p ~/.local/bin && ln -sf "$PWD/apps/cli/src/main.ts" ~/.local/bin/zambil
```

Then run `zambil install`, so that the hooks run the link. They use your working tree from the next event on. To go back, remove the link and run `zambil install` again.

## The npm package

Node does not run TypeScript inside `node_modules`, so the npm package `zambil` is this folder with a JavaScript bundle in `dist/`. `vite.config.ts` in this folder configures the bundle. `pnpm pack` and `pnpm publish` build it first. The workspace packages are `devDependencies`, because the bundle holds their code. A package that the bundle loads at run time must be in `dependencies` here.

`node scripts/install-smoke.ts` packs the package, installs it with npm and pnpm, and runs it. `docs/releases.md` tells how to publish a release.

## Commands

The commands are:

- `zambil hook` is the command that a harness hook runs. It reads the hook JSON on standard input and prints the notes that apply. At `UserPromptSubmit`, it also offers the notes that are similar to the prompt, after `zambil index` or `zambil install` downloaded the model. It always exits with 0. At `SessionStart`, it warns the user in one line when the setup is broken, and points to `zambil doctor`. Run `zambil install` to set up the hooks. `packages/claude-code/README.md` describes them.
- `zambil list [<text>] [--tag <tag>]` prints one line per note: the name, the kind, the path and the description. With a text, it prints only the notes that have each word of the text in the name, an alias or the description. With `--tag`, it prints only the notes with that tag or a tag nested under it, in any case: `--tag jira` finds `jira/web`, but not `jira-web`. A repeated `--tag` requires each tag. It prints at most 100 notes and says how many it left out. `--all` prints every note.
- `zambil check` prints each problem with its path. It also warns about a hook name that zambil never answers. An error sets the exit code to 1.
- `zambil doctor` checks the whole setup and changes nothing. It checks Node, `zambil` on the `PATH`, the user configuration file, the notes folder, the problems that `zambil check` finds, the hooks of each installed harness, and the model and the index for similar notes. It compares the hooks with what `zambil install` writes now. For each problem, it prints the command that fixes it.
- `zambil save <name>` creates or rewrites a note from standard input, or records with `--verified` that its claims still hold. It is the one way to write a note. If the model is in the cache, it refuses a new note when a current note scores 0.8 or more against its description, and prints the `--rewrite` command for that note. `--allow-similar` saves the note anyway. It also adds the new description to the index. If the note names a hook that has no zambil hook yet, it prints the `zambil install` command. See "Write a note" in `docs/notes.md`.
- `zambil save-guide` prints what an agent must know before it writes a note.
- `zambil load <name>` prints the content of a note, with its embeds, links and expiry warnings. For a skill, it prints `SKILL.md` and the folder, and for an agent, its instructions. For a script, it prints what it does and how to run it, never its source. `--expired` prints an expired note anyway. `docs/notes.md` describes the text in [Rendering](../../docs/notes.md#rendering).
- `zambil init [folder]` sets up zambil in one run. It uses the folder, or the repo that zambil already knows, or `~/zambil-notes`. In a new folder, or a folder with only hidden entries such as `.obsidian`, it writes the starter note `zambil-welcome.md`, which names no hook. A folder with files stays as it is. If the folder is in an Obsidian vault, the next steps tell you to open that vault. Then it saves the folder in the user configuration file, does what `zambil install` does, and checks the notes. It never asks a question, and a second run changes nothing.
- `zambil install` adds a zambil hook to the harness at `UserPromptSubmit` and at each of `SessionStart` and `SubagentStart` that a note names, removes it from the others, and keeps the rest of `settings.json`. It adds no skill, and removes the unedited `zambil-save` skill of an earlier version. It also indexes the notes. `--offline` skips the indexing. With `--repo`, it also saves the repo in the user configuration file. It prints the problems that `zambil check` finds. It never changes a note, and a second run changes nothing. `packages/claude-code/README.md` describes what it writes.
- `zambil index` embeds the description, triggers, name and aliases of each note ahead of time, so that search is fast. The first run downloads the model, about 23 MB, to `$XDG_CACHE_HOME/zambil`, or `~/.cache/zambil`. It never changes a note.
- `zambil preview [--repo <path>] [--cwd <folder>] [--] <prompt>...` prints what `zambil hook` would add at a new session's first prompt, and how long it took. It writes no session file. `--cwd` names the folder where the agent works, which decides the notes for projects and paths. Without it, the current folder.
- `zambil search <text>` prints at most 3 notes whose description, a trigger, or its name or an alias is similar to the text, best first, with a score and the text that matched, such as `trigger "deploy it"`. It leaves out expired notes, but names each expired note that would match, with the date it expired. `packages/embed/README.md` says how the model and the score threshold were chosen.
- `zambil stats` prints one line per note: how many times its content reached the agent (USES), how many times a match offered it (OFFERS), when it was last used, and the size of what `zambil load` prints for it, in words and estimated tokens (one token for each four characters). The most recently used notes come first. zambil logs each use and its reason, `load`, `named` (a `z:<name>`), `hook` or `offer`, in `$XDG_CACHE_HOME/zambil/usage.jsonl` or `~/.cache/zambil/usage.jsonl`. The log stays on your machine, only you can read it, and it keeps its newest half once it passes 1 MiB.
- `zambil uninstall` removes the zambil hooks from the harness, and the unedited `zambil-save` skill of an earlier version, and nothing else.
- `zambil host [--port <number>] [--host <address>]` serves a page of the notes on `127.0.0.1` until you press Ctrl-C. `--host 0.0.0.0` serves every interface, so a host inside a container is reachable through a mapped port; it then accepts any Host header and warns that anyone who reaches it can edit the notes. It shows each note as Obsidian does beside the text that `zambil load` gives the agent, with its hooks, triggers, expiry and problems, and under it the notes that link to it. A search box at the top of each page finds notes. You can edit a note, create a note in a folder (with a checkbox for each hook, none ticked), and rename a note, which changes the links to it in every note. A save made from an older version of the note is refused, and the page shows the changes. A `zambil-questions` block shows as a form that you can read but not change. The page reloads when a note changes. The Stats page shows the table of `zambil stats`, each note page shows the note's size and how often the agent used it, and when a note reaches the agent its link flashes and a short notice names it and the reason. The default port is 4567, and `--port 0` picks a free one.

  The Playground page of the host shows what zambil adds to an agent's context, without a harness. Start a session, type a prompt, start a subagent or compact, and each step shows the notes that its hook adds or offers, the notes similar to a prompt with their scores, and the exact text the agent gets. The steps run through the same hooks as a real session, so a note that the context already holds is not added again. Give a working folder to see the notes with `projects` or `paths` for it. The playground writes nothing, and it runs again when a note changes. The steps live in the address, so you can bookmark a session.

  By default the host answers only a request addressed to `localhost` or `127.0.0.1` on its own port. To open it from another machine, for example when the notes are in a container or on a server, forward the same port number: `ssh -L 4567:localhost:4567 <machine>`, then open `http://localhost:4567`. A forward to another port number gets 403. By default a port mapping such as `docker run -p` cannot reach the host, because it listens only on `127.0.0.1`. With `--host 0.0.0.0` it accepts any Host header, so a port mapping does reach it.

- `zambil help` prints the commands. `zambil help <command>` or `zambil <command> --help` prints the usage and the options of one command. `zambil --version` prints the version.

Each command takes `--repo <path>`. Without it, zambil reads `ZAMBIL_REPO`, then `$XDG_CONFIG_HOME/zambil/config.json`. If `XDG_CONFIG_HOME` is not set, the file is `~/.config/zambil/config.json`.

The exit codes are:

- 0: the command worked.
- 1: the command ran and found a problem. `zambil check` found an error, `zambil doctor` found something to fix, or `zambil save` refused to save the note. `zambil load` cannot resolve the name, the heading or the block. `zambil index` or `zambil search` cannot get the model. `zambil install`, `zambil init` or `zambil uninstall` cannot read or write the settings file of the harness or the user configuration file. `zambil install` or `zambil init` found an error in the notes. The hooks are installed in that case. The port of `zambil host` is in use.
- 2: the usage is wrong, zambil cannot find the repo, or `zambil install` or `zambil init` cannot find `zambil` on the `PATH`.

`zambil hook` is the exception: it exits with 0 in each of these cases.

## Add a command

Each command lives in its own folder and file, for example `src/load/load-command.ts`.

1. Export a `Command` from that file, named after the file, for example `loadCommand`. The type is in `src/command.ts`.
2. Add one line to `src/commands.ts`, in alphabetical order:

   ```ts
   load: async () => (await import("./load/load-command.ts")).loadCommand,
   ```

3. Parse the arguments with `parseCommandArgs` and spread `sharedOptions` into your options, so that `--repo` works. List each option in the `options` of the `Command`, so that `--help` explains it. If only the agent or a hook runs the command, set `audience: "agent"`. Then `zambil help` lists it apart from the user commands.
4. Load the repo with `openRepo`. If zambil cannot find or read the repo, `openRepo` returns a message for the user.

Commands read the environment only through `CliConfig`. `src/config.ts` reads `process.env` once at startup. A command that needs standard input calls `options.input.readAll()`.

A command that runs as an agent hook must exit with 0, also when it cannot find the repo. It reports the problem on standard error. Some harnesses read exit code 2 from a hook as a blocking error: it stops the prompt or the tool call.

Do not change the notes in `packages/core/fixtures/sample-repo` for a new command, because the tests of `list` and `check` read every note in it. Write the repo for your test with `writeTestRepo` from `@zambil/core/write-test-repo`.

`zambil help` imports every command file. If a command needs a slow module, for example an embedder, import that module inside `run`, not at the top of the file.

## Hook engine

`src/hook-engine` holds the code that answers a hook. It does not know the wording of any harness or the hook input; `packages/claude-code` provides those.

- `answer-hook.ts`: `answerHook` turns a loaded repo and a parsed hook request into the answer. `promptBlocks` lists the blocks of the `UserPromptSubmit` text.
- `similar/`: `findSimilarNotes` searches with the embedder and never downloads, and `similarOffers` offers the matches.
- `context/`: `renderBlock` renders the block of a note, and `fitContext` keeps the context within the size budget.
- `hook-notes/`: the notes that name the hook that runs.
- `recall/`: `z:<name>` in a prompt.
- `session/`: the file for each context that lists the notes that a hook added.
