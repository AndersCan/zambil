---
title: Browse and edit notes in a browser
description: Run zambil host to browse, edit and test your notes in a local page, and open it from another machine.
---

`zambil host` serves a local page of your notes. You can read, edit and rename them there, and see what the agent reads for each note.

## What the host shows

The host shows each note as Obsidian does beside the text that `zambil load` gives the agent, with its hooks, triggers, expiry and problems, and under it the notes that link to it. A search box at the top of each page finds notes. You can edit a note, create a note in a folder (with a checkbox for each hook, none ticked), and rename a note, which changes the links to it in every note. A save made from an older version of the note is refused, and the page shows the changes. A `zambil-questions` block shows as a form that you can read but not change. The page reloads when a note changes. The Stats page shows the table of `zambil stats`, each note page shows the note's size and how often the agent used it, and when a note reaches the agent its link flashes and a short notice names it and the reason.

## Start the host

```sh
zambil host
```

The host listens on `127.0.0.1` and runs until you press Ctrl-C. The default port is 4567, and `--port 0` picks a free one.

## The Playground

The Playground page of the host shows what zambil adds to an agent's context, without a harness. Start a session, type a prompt, start a subagent or compact, and each step shows the notes that its hook adds or offers, the notes similar to a prompt with their scores, and the exact text the agent gets. The steps run through the same hooks as a real session, so a note that the context already holds is not added again. Give a working folder to see the notes with `projects` or `paths` for it. The playground writes nothing, and it runs again when a note changes. The steps live in the address, so you can bookmark a session.

## Open the host from another machine

By default the host answers only a request addressed to `localhost` or `127.0.0.1` on its own port. To open it from another machine, for example when the notes are in a container or on a server, forward the same port number:

```sh
ssh -L 4567:localhost:4567 <machine>
```

Then open `http://localhost:4567`. A forward to another port number gets 403. By default a port mapping such as `docker run -p` cannot reach the host, because it listens only on `127.0.0.1`.

To let a port mapping reach it, start the host with `--host 0.0.0.0`:

```sh
zambil host --host 0.0.0.0
```

`--host 0.0.0.0` serves every interface, so a host inside a container is reachable through a mapped port. It then accepts any Host header, and anyone who reaches it can edit the notes.
