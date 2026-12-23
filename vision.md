# zambil - Vision

## What it is

A zambil is a magic bag that you can pull anything out of. zambil is a CLI
that feeds an agent the right notes at the right time. You keep your notes,
skills, agents, instructions and scripts in your own private configuration
repo. The bag can hold anything, but nothing comes out of it without a reason.

Nothing is injected by default. A note comes out in three ways. It matches what
you type, so zambil offers it. You invoke it with `z:<name>`. Or you said, in
the note, that it is injected at a certain hook. In this file, a note can also
be a skill, an agent or a script.

zambil works with any harness (the program that runs the agent, for example
Claude Code, OpenCode or Pi). Your notes do not say which one you use.

zambil stores notes, not memories. A note is a Markdown file that you wrote,
or that you asked the agent to write. You can read and edit it.

## Who it is for

A person who uses one or more harnesses and wants their own setup in all of
them. They want to write a note once and see it show up at the right time. They
do not want to copy text into prompts. They want to read and organize their
notes in a normal editor, and Obsidian in particular.

Writing a note is a deliberate act and never automatic. Most often, the user
asks the agent to write the note and then asks it for changes. If the text
must be very specific, the user edits the note by hand in Obsidian. So the
order is: the agent writes first, the agent rewrites, and the user rewrites
last.

Claude Code is the first harness that zambil connects to, but it gets no
special place. OpenCode, Pi and harnesses that nobody has heard of yet must be
able to use zambil with the same notes.

## Goal

A note in a configuration repo reaches the agent in three ways, and no others.
An embed or a link comes with the note that holds it.

1. **A match.** The user types "I want to increase my counter by 5". A note says
   that "counter" means a file in some repository. zambil finds the match and
   tells the agent, in a few words, that there is something to load. The agent
   reads the description and decides if it is relevant. If it is, the agent
   runs `zambil load <name>`.
2. **`z:<name>`.** The user names the note in the prompt. zambil adds its
   content, with no choice for the agent to make.

3. **A hook.** The user said, in the `hooks` property, that a note or a skill is
   injected at a certain hook. zambil adds its content then.

Nobody wants to type the name of each note. A match is how the right note shows
up without it. Each way is fast enough to run on every prompt.

## Visions

What the maintainer wants zambil to be, in order. Each one is worked toward in
small, visible steps. After the last step in
[`docs/ROADMAP.md`](docs/ROADMAP.md), zambil is finished: it gets only fixes and
security updates.

1. **Similar notes are offered.** An embedder (a model that turns text into
   vectors, so that similar meanings are close) matches the prompt against the
   descriptions and triggers of the notes. A question about iterating can find
   a note about for loops. The agent gets the name and the description of each
   match, and the command that loads it. It does not get the content.
   `zambil search <text>` runs the same match from the CLI.
2. **The agent loads what it needs.** `zambil load <name>` prints the content of
   a note or a skill. For an agent, it prints the instructions of that agent.
   For a script, it prints what the script does, where it is and how to run it.
   The name of a note is its ID.
3. **`z:<name>` adds a note.** `z:<name>` works anywhere in a prompt. The prompt
   stays as typed, and zambil adds what `zambil load <name>` prints next to it.
   For an unknown name, the agent gets a clear warning.
4. **A note can opt in to a moment.** A note names the hooks where zambil adds
   its content. Examples are session start and subagent start.
5. **Every harness works the same.** The same notes, offers, hooks and
   `z:<name>` work in Claude Code, OpenCode, Pi and others.
6. **Notes that make claims expire and say how to verify them.** A note that
   makes a claim will probably go out of date. Example: a note says how a module works, but
   the code changed since. The note is then false and confuses the agent. So
   a note can have an `expires` date and a "when expired" note. The "when
   expired" note tells how to update the note or verify its claims. It helps
   before the date too, because a note can become false early. If its claims
   still hold, the result is a new `expires` date with the same content. An
   agent that writes a note decides on its expiry and its "when expired"
   note. A cache is one use: a note holds today's date and expires tomorrow,
   so the agent knows the day without work. An expiry warning can offer an
   update. A "when expired" note saved at the user's request is a standing
   request: when it says how to update the note, the agent follows it and
   saves the result, a new `expires` date included, without asking again.
   Any other change waits until the user asks.
7. **The repo opens in Obsidian.** A user opens their configuration repo in
   Obsidian and gets its features. They search their notes, see the
   properties, and follow links.

## Invariants (not ranked)

Not trade-offs. Nothing is traded against them.

**zambil is lazy.** A harness knows nothing about zambil until there is a
reason. By default, zambil adds nothing to a session: no instructions, no list
of notes, no skill. zambil looks at each prompt, and it stays silent when
nothing matches. It connects to another moment only when a note names it. An
offer tells the agent all that it needs to load the note, so the agent does not
have to know zambil.

**A match offers, and the agent decides.** A match adds the name and the
description of a note, never its content. Only the user's choice adds content:
a `z:<name>`, or the `hooks` property of the note.

**Each note has a clear start and end.** Everything that zambil adds is between
tags, in the style of XML, with one block for each note. The tag gives the name
of the note and the reason why it is there. Tags written in the text of a note can
never close its block or open another one. An embedded note gets its own block
inside. So two notes never read as one.

**No harness is hard-coded.** The core, the note format and the commands work
the same for every harness. Notes use zambil's own hook names, never the names
of one harness. Only an adapter knows what its harness calls a hook, how to
connect to it, and what its input and output look like. A new harness needs a
new adapter. It needs no change to the core, to a note or to another adapter.

**Names are unique.** The filename is the note's name. No two notes share a
name, an alias or a mix of both, in any folder. This is a stated exception to
the Obsidian rule below. Obsidian allows the same name in two folders.

**Expired content is never shown as current.** An expired note is left out of
search, offers and hooks. A link, an embed or a
`z:<name>` that points to it gives a warning in place of the content. The
agent can read it anyway or skip it. A note can have a "when expired" note
that tells how to update or verify it. Then the warning links to it.

**Notes are written on purpose.** Writing a note is never automatic. zambil,
a hook or a background process never writes a note on its own. This includes
an update or a new `expires` date, before or after the note expires. The user
writes the note, or asks the agent to write it. A "when expired" note that
says how to update its note is such a request, made once: the agent follows it
when the note expires.

**Nothing runs because it matched.** A match adds an offer to the context. It
never runs a script. Script source is not added to the context.

**The user's content stays in the user's repo.** zambil holds no notes. It
reads the configuration repo that the user points it at.

**It works on the user's machine.** The embedder runs locally with ONNX.
zambil installs or downloads its model. It does not depend on files that only
exist in a development image.

## Decision principles

Ranked for trade-offs, highest first. For a design review, use these.

1. **Fast enough for every prompt.** zambil runs on each prompt, so any time
   it adds must be worth it. Clearly better results are worth a few more
   milliseconds. Measure both the time and the value before you set a number.
   Indexing can be slow: it embeds the notes ahead of time.
   _If this conflicts with match quality, measure both. Unless the better
   result is clear, speed wins._
   Example: there is no fixed limit such as 200 ms. If loading the model on
   each prompt is too slow, use a smaller model or keep it running in the
   background. A reranker (a second model that reorders matches) stays out
   unless it earns its time.
2. **If Obsidian supports it, zambil supports it.** Built-in Obsidian features
   work by default: properties, tags, aliases, `[[links]]`, heading links and
   `![[embeds]]`. Each exception needs a good reason, and unique names are
   one. Community plugins are decided one at a time.
   _If this conflicts with a simpler format of zambil's own, Obsidian wins._
   Humans can then review what they saved in a tool they know.
3. **Neutral core, thin adapters.** What harnesses can share is in the core. An
   adapter only translates.
   _A feature that only one harness has goes in its adapter, or is left out._
   Example: a moment that only one harness offers does not get a hook name.
4. **Plain properties before smart ones.** A note's properties tell zambil
   where the note applies: `description`, `triggers`, `hooks`, `projects`, `paths`, `expires`. Search matches the description and the triggers. A second description for the LLM can come later.
   _If this conflicts with match quality, a test decides._ A new property
   comes only after the plain description fails that test.

## How notes connect

- `![[name]]` includes the full content of the note, with the same expiry rules.
- A note that points to an expired note gets the expiry warning, not the old
  content.
- A note's "when expired" link points to the note that tells how to update it
  or verify its claims.

## Hooks

A hook is a moment in a session when zambil can add notes. zambil has its own
names for these moments:

| Hook             | The moment               |
| ---------------- | ------------------------ |
| `session-start`  | A session starts.        |
| `prompt`         | The user sends a prompt. |
| `subagent-start` | A subagent starts.       |

Each adapter maps these names to what its harness has. For example, the Claude
Code adapter maps `prompt` to `UserPromptSubmit`. Harnesses differ: one can
lack a moment, and another can have it but give no way to add text there. If
the adapter can get the same result at another moment, it does. Example: a
harness that cannot add text at the start of a session can add it at the first
prompt. Otherwise zambil warns that the note does not reach that harness. The
note still reaches the others.

A name joins the list only when more than one harness has the moment, and a real
note needs it.

zambil always connects to `prompt`, because it needs the text of the prompt for
matches and for `z:<name>`. It does not change the prompt, it adds text next to
it. It connects to each other hook only when a note names it.

## Direction of travel / success

- A user writes a note, or asks the agent to write it, and opens the repo in
  Obsidian. The note is offered when a later prompt is similar to it.
- A note that makes claims has an expiry and a "when expired" note, so the
  agent can verify it before or after the date.
- `z:<name>` and offers feel instant, and the time they take is
  measured.
- A test on prose picks the embedder. Example: "iterating" finds a note about
  for loops. A code embedder is not chosen without this test.
- The same notes work in a second harness. It gets an adapter, with no change to
  the core or to a note.
- A session with no match, no `z:<name>` and no note for its hooks looks the
  same as a session without zambil.
- "I want to increase my counter by 5" finds the note that says what "counter"
  means, also when the note has no trigger.

## Relationship to the others

zambil stands alone. It drives the user's private configuration repo and
depends on no other repo.

## Open questions

None.

## What we will not do

**No memory store.** zambil does not record what the agent learns on its own.
It serves notes. The user writes each note or asks the agent to write it.

**No shared names.** Two notes with the same name are an error, not a choice.

**No content in this repo.** User notes, skills and scripts live in the user's
configuration repo.
