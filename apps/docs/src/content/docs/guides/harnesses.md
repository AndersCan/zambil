---
title: Claude Code, OpenCode and Pi
description: Connect zambil to Claude Code, OpenCode or Pi.
---

`zambil init` connects Claude Code by default; `--harness` picks another.

## Use OpenCode

`zambil init` connects the notes folder to Claude Code. For a fresh setup with OpenCode, run:

```sh
zambil init --harness opencode
```

To add OpenCode to a setup that already works with Claude Code, run:

```sh
zambil install --harness opencode
```

It writes the plugin `plugins/zambil.ts` and the hooks in `zambil.json`, in the OpenCode config folder: `OPENCODE_CONFIG_DIR`, else `$XDG_CONFIG_HOME/opencode`, else `~/.config/opencode`. It never overwrites a plugin that zambil did not write. Start a new OpenCode session, then type `z:zambil-welcome` in a prompt as in [Quick start](/zambil/quick-start/). `zambil doctor` checks the OpenCode hooks and the plugin.

A hook cannot read from the terminal in OpenCode, because OpenCode cannot lend the terminal to a hook. zambil stops such a hook as soon as it asks for the terminal, and the prompt goes on without its notes. For a hook that reads from the terminal, use [Pi](#use-pi).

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
