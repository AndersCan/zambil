---
title: When something is wrong
description: Find and fix a broken zambil setup with zambil doctor.
---

Run `zambil doctor`. It checks the whole setup and changes nothing. For each problem, it prints a `Fix:` line with the command that fixes it. For example, after you add `hooks: [subagent-start]` to `shell-style.md`, it prints:

```text
fail  The zambil hooks for Claude Code in /home/ada/.claude/settings.json do not match what zambil install writes now.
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
SessionStart:startup says: zambil cannot start, so no note reaches this session. To install zambil again, run: npm install -g zambil, then run: zambil install
```

Run both commands. The second one points the hooks at the new install. Neither changes a note.

`zambil help` lists the commands, and `zambil <command> --help` explains one command. See [Commands](/zambil/reference/commands/).
