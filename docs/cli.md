# Work on the zambil command

This page is for changing the `zambil` command in `apps/cli`. For what the command does, see the [commands reference](https://anderscan.github.io/zambil/reference/commands/).

## Run it from the repo

Node 24 runs the TypeScript directly, so development needs no build step. Run these commands from the root of the repo, after `pnpm install`:

```sh
node apps/cli/src/main.ts list --repo packages/core/fixtures/sample-repo
node apps/cli/src/main.ts check --repo packages/core/fixtures/sample-repo
node apps/cli/src/main.ts load welcome --repo packages/core/fixtures/sample-repo
node apps/cli/src/main.ts index --repo packages/embed/fixtures/prose-repo
node apps/cli/src/main.ts search "my branch is behind main" --repo packages/embed/fixtures/prose-repo
```

To run the code of your working tree as `zambil`, link `apps/cli/src/main.ts` into a folder of your `PATH` that comes before the global folder of npm or pnpm. Run this command from the root of the repo:

```sh
mkdir -p ~/.local/bin && ln -sf "$PWD/apps/cli/src/main.ts" ~/.local/bin/zambil
```

Then run `zambil install`, so that the hooks run the link. They use your working tree from the next event on. To go back, remove the link and run `zambil install` again.

## The npm package

Node does not run TypeScript inside `node_modules`, so the npm package `zambil` is `apps/cli` with a JavaScript bundle in `dist/`. `apps/cli/vite.config.ts` configures the bundle. `pnpm pack` and `pnpm publish` build it first. The workspace packages are `devDependencies`, because the bundle holds their code. A package that the bundle loads at run time must be in `dependencies` here.

`node scripts/install-smoke.ts` packs the package, installs it with npm and pnpm, and runs it. `docs/releases.md` tells how to publish a release.

## Add a command

Each command lives in its own folder and file, for example `apps/cli/src/load/load-command.ts`.

1. Export a `Command` from that file, named after the file, for example `loadCommand`. The type is in `apps/cli/src/command.ts`.
2. Add one line to `apps/cli/src/commands.ts`, in alphabetical order:

   ```ts
   load: async () => (await import("./load/load-command.ts")).loadCommand,
   ```

3. Parse the arguments with `parseCommandArgs` and spread `sharedOptions` into your options, so that `--repo` works. List each option in the `options` of the `Command`, so that `--help` explains it. If only the agent or a hook runs the command, set `audience: "agent"`. Then `zambil help` lists it apart from the user commands.
4. Load the repo with `openRepo`. If zambil cannot find or read the repo, `openRepo` returns a message for the user.

Commands read the environment only through `CliConfig`. `apps/cli/src/config.ts` reads `process.env` once at startup. A command that needs standard input calls `options.input.readAll()`.

A command that runs as an agent hook must exit with 0, also when it cannot find the repo. It reports the problem on standard error. Some harnesses read exit code 2 from a hook as a blocking error: it stops the prompt or the tool call.

Do not change the notes in `packages/core/fixtures/sample-repo` for a new command, because the tests of `list` and `check` read every note in it. Write the repo for your test with `writeTestRepo` from `@zambil/core/write-test-repo`.

`zambil help` imports every command file. If a command needs a slow module, for example an embedder, import that module inside `run`, not at the top of the file.

## Hook engine

`apps/cli/src/hook-engine` holds the code that answers a hook. It does not know the wording of any harness or the hook input; `packages/claude-code` provides those.

- `answer-hook.ts`: `answerHook` turns a loaded repo and a parsed hook request into the answer. `promptBlocks` lists the blocks of the `UserPromptSubmit` text.
- `similar/`: `findSimilarNotes` searches with the embedder and never downloads, and `similarOffers` offers the matches.
- `context/`: `renderBlock` renders the block of a note, and `fitContext` keeps the context within the size budget.
- `hook-notes/`: the notes that name the hook that runs.
- `recall/`: `z:<name>` in a prompt.
- `session/`: the file for each context that lists the notes that a hook added.

## Loader

`loadRepo` in `packages/core/src/repo` is synchronous. The CLI runs on every prompt, and synchronous reads of many small files are about seven times faster than parallel promises. `loadRepo` reads each note once and keeps its text in `note.content`, the Markdown after the frontmatter. It does not check script files or `when-expired` names, because `checkRepo` does that.
