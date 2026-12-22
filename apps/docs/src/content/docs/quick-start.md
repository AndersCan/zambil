---
title: Quick start
description: Install zambil, set it up, and check the first note.
---

You need Node 24 or later and a harness: Claude Code, OpenCode or Pi. The steps work on Linux and macOS.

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

   On the first run, `zambil init` makes the notes folder `~/zambil-notes` with one starter note. It connects the folder to the harness. It also downloads a model of 23 MB that finds similar notes. To keep the notes in another folder, run `zambil init <folder>` in place of `zambil init`. If you use Obsidian, read [Use an Obsidian vault that you have](/zambil/guides/obsidian/) first. The output of zambil calls the notes folder the configuration repo. The output ends with a check and the next steps:

   ```text
   Checked 1 note: no problems.

   Next:
     1. Start a new Claude Code session, and type z:zambil-welcome in a prompt to add the zambil-welcome note to it.
     2. Ask the agent for a note, for example: "Run zambil save-guide, then write a zambil note that we use pnpm, never npm."
     3. Open ~/zambil-notes in Obsidian to read and edit the notes.

   Run zambil init again after you change the version of Node.
   To keep the notes in another folder, run zambil init <folder>.
   ```

3. In that session, type `z:zambil-welcome` in a prompt, for example `hello z:zambil-welcome`. The agent gets the starter note, which says how zambil notes work. A session that started before `zambil init` has no zambil hooks. If `z:` does nothing, run `zambil doctor`. See [When something is wrong](/zambil/guides/troubleshooting/).

## Next

- [Write notes](/zambil/guides/write-notes/)
- [Harnesses](/zambil/guides/harnesses/)
