<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="apps/docs/src/assets/logo-dark.svg">
  <img alt="zambil" src="apps/docs/src/assets/logo-light.svg" height="64">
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

## Quick start

```sh
npm install -g zambil
zambil init
```

Then start a new session and type `z:zambil-welcome` in a prompt. You need Node 24 or later.

For pnpm, OpenCode and Pi, see the [quick start](https://anderscan.github.io/zambil/quick-start/).

## How a note reaches the agent

- You type `z:<name>` in a prompt, for example `Fix the backup script the way z:shell-style says`.
- The note names a hook in its `hooks` property, so the note reaches the agent at that moment of each session.
- The description or a trigger of the note is similar to your prompt, so the agent gets an offer to load it.

## Docs

- [Quick start](https://anderscan.github.io/zambil/quick-start/): install, set up, and send the first note.
- [Write notes](https://anderscan.github.io/zambil/guides/write-notes/): how to make a note and when it reaches the agent.
- [Harnesses](https://anderscan.github.io/zambil/guides/harnesses/): Claude Code, OpenCode and Pi.
- [Obsidian](https://anderscan.github.io/zambil/guides/obsidian/): use the notes of a vault that you have.
- [Host](https://anderscan.github.io/zambil/guides/host/): the page that shows your notes and what the agent reads.
- [Troubleshooting](https://anderscan.github.io/zambil/guides/troubleshooting/): what to do when something is wrong.
- [Update and uninstall](https://anderscan.github.io/zambil/guides/update-and-uninstall/): update, move or remove zambil.
- [Note format](https://anderscan.github.io/zambil/reference/notes/): every property, hook, scope and link of a note.
- [Commands](https://anderscan.github.io/zambil/reference/commands/): every command and its options.

## Packages

- **core**. Reads the notes folder.
- **embed**. Finds the notes whose description is similar to a prompt.
- **host**. The page that `zambil host` serves, with your notes and what the agent reads.
- **claude-code**. Connects zambil to Claude Code: the hooks and `zambil install`.
- **opencode**. Connects zambil to OpenCode.
- **pi**. Connects zambil to Pi.
- **apps/cli**. The `zambil` command, published as the npm package `zambil`.
- **apps/docs**. The documentation site, built with Astro Starlight.
- **apps/site**. The recorded session, served at `/demo/` of the docs site.

## Development

```bash
pnpm install
pnpm test               # run all tests
pnpm run ready          # run before you push
pnpm --filter @zambil/docs dev   # start the docs site
```

[`AGENTS.md`](https://github.com/AndersCan/zambil/blob/main/AGENTS.md) tells you how to set up, test and change the repo. [`vision.md`](https://github.com/AndersCan/zambil/blob/main/vision.md) describes the goals of zambil. [`docs/ROADMAP.md`](https://github.com/AndersCan/zambil/blob/main/docs/ROADMAP.md) lists what comes next.

## Releasing

[`docs/releases.md`](https://github.com/AndersCan/zambil/blob/main/docs/releases.md) tells how a release is made.

## Project Structure

```text
zambil/
├── apps/
│   ├── cli/           # the zambil command (npm package zambil)
│   ├── docs/          # the documentation site (Astro Starlight)
│   └── site/          # the recorded session (/demo/)
├── packages/
│   ├── core/          # reads the notes folder
│   ├── embed/         # similar-note search
│   ├── host/          # zambil host page
│   ├── claude-code/   # Claude Code adapter
│   ├── opencode/      # OpenCode adapter
│   └── pi/            # Pi adapter
├── docs/              # repo docs: releases, the CLI for developers
└── scripts/           # repo checks and the install smoke test
```

## License

zambil is released under the [MIT license](LICENSE).
