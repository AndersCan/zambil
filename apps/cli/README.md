<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/AndersCan/zambil/main/apps/docs/src/assets/logo-dark.svg">
  <img alt="zambil" src="https://raw.githubusercontent.com/AndersCan/zambil/main/apps/docs/src/assets/logo-light.svg" height="64">
</picture>

[![CI](https://github.com/AndersCan/zambil/actions/workflows/ci.yml/badge.svg)](https://github.com/AndersCan/zambil/actions/workflows/ci.yml)
[![Docs](https://img.shields.io/badge/docs-github%20pages-blue)](https://anderscan.github.io/zambil/)
[![npm version](https://img.shields.io/npm/v/zambil?logo=npm&logoColor=white)](https://www.npmjs.com/package/zambil)
[![npm downloads](https://img.shields.io/npm/dm/zambil?logo=npm&logoColor=white)](https://www.npmjs.com/package/zambil)
[![npm provenance](https://img.shields.io/badge/SLSA%20provenance-verified-brightgreen?logo=github)](https://www.npmjs.com/package/zambil)
[![Node >=24](https://img.shields.io/badge/node-%3E%3D24-blue?logo=nodedotjs&logoColor=white)](https://nodejs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)

Give your coding agent the right notes at the right time.

**Docs**: [anderscan.github.io/zambil](https://anderscan.github.io/zambil/)

You keep the notes in a folder of Markdown files that you own. zambil adds the notes that apply to each session of Claude Code, OpenCode or Pi. The same folder opens in Obsidian.

**[Watch a session ->](https://anderscan.github.io/zambil/demo/)**

</div>

## Install

```sh
npm install -g zambil
```

You need Node 24 or later. The install downloads zambil and ONNX Runtime, which runs the model for similar notes. Together they take about 300 MB.

On Linux with an x64 processor, the install script of ONNX Runtime also downloads files for NVIDIA GPUs. zambil does not use them. To leave them out, set `ONNXRUNTIME_NODE_INSTALL`:

```sh
ONNXRUNTIME_NODE_INSTALL=skip npm install -g zambil
```

With pnpm, or to use OpenCode or Pi, see the [quick start](https://anderscan.github.io/zambil/quick-start/).

## Get started

Set up zambil:

```sh
zambil init
```

Start a new session, and type `z:zambil-welcome` in a prompt, for example `hello z:zambil-welcome`. The agent gets the starter note, which says how zambil notes work.

If `z:` does nothing, run `zambil doctor`. It checks the whole setup and prints the command that fixes each problem.

## How a note reaches the agent

- You type `z:<name>` in a prompt, for example `Fix the backup script the way z:shell-style says`.
- The note names a hook in its `hooks` property, so the note reaches the agent at that moment of each session.
- The description or a trigger of the note is similar to your prompt, so the agent gets an offer to load it.

## Commands

| Command                              | What it does                                                                                    |
| ------------------------------------ | ----------------------------------------------------------------------------------------------- |
| `zambil init [folder]`               | Set up zambil: a notes folder, the user config file and the Claude Code hooks.                  |
| `zambil doctor`                      | Check the whole setup and print the command that fixes each problem.                            |
| `zambil list [<text>] [--tag <tag>]` | List the notes with their kind, path and description.                                           |
| `zambil load <name>`                 | Print the content of a note, skill or agent, or how to run a script.                            |
| `zambil properties <name>`           | Print the properties of a note as JSON, with each value link filled in.                         |
| `zambil save <name>`                 | Create or rewrite a note, or record that its claims still hold.                                 |
| `zambil check`                       | Report invalid notes and hook names that zambil never answers.                                  |
| `zambil search <text>`               | Find the notes whose description, a trigger, a name or an alias is similar to a text.           |
| `zambil install`                     | Install the hooks that your notes name in the harness.                                          |
| `zambil uninstall`                   | Remove the zambil hooks from the harness.                                                       |
| `zambil index`                       | Embed the note descriptions, triggers, names and aliases ahead of time, so that search is fast. |
| `zambil preview <prompt>`            | Show what zambil adds to the context for a prompt, and how long it takes.                       |
| `zambil rename <name> <new-name>`    | Rename a note and update the links to it in every note.                                         |
| `zambil stats`                       | Show how often each note reached the agent, the most recently used first.                       |
| `zambil host`                        | Serve a local page that shows your notes and what the agent reads.                              |

Run `zambil <command> --help` to see the options of one command. The agent and its hooks run `zambil hook` and `zambil save-guide`, so you do not need them. The [commands reference](https://anderscan.github.io/zambil/reference/commands/) lists every command and its exit codes.

## Learn more

- [Quick start](https://anderscan.github.io/zambil/quick-start/)
- [Write notes](https://anderscan.github.io/zambil/guides/write-notes/)
- [Note format](https://anderscan.github.io/zambil/reference/notes/)
- [Use Obsidian](https://anderscan.github.io/zambil/guides/obsidian/)
- [Troubleshooting](https://anderscan.github.io/zambil/guides/troubleshooting/)
- [Update and uninstall](https://anderscan.github.io/zambil/guides/update-and-uninstall/)
- [Changelog](https://github.com/AndersCan/zambil/blob/main/apps/cli/CHANGELOG.md)
