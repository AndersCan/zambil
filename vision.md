# zambil - Vision

## What it is

A zambil is a magic bag that you can pull anything out of. zambil is a CLI
that feeds an agent the right notes at the right time. You keep your notes,
skills, agents, instructions and scripts in your own private configuration
repo. The bag can hold anything, but nothing comes out of it without a reason.
zambil reads that repo and adds only the matching notes to the agent's context.
A note matches at a hook that it names. A note that you name in a prompt also
matches. So does a note that is similar to what you ask.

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

A note in a configuration repo reaches the agent's context in three ways. It
comes in at the hook that the note names. It comes in after the user types
`z:<name>`. It comes in as a similar note to the prompt. The last two run at the `prompt`
hook, so they work when a note opts in to that hook. Each way is fast enough to
run on every prompt.

## Visions

What the maintainer wants zambil to be, in order. Each one is worked toward in
small, visible steps.

1. **Hooks inject notes.** A note names the hooks where it applies. Examples
   are session start, subagent start, and the moment before a given tool runs.
   At each hook, zambil adds the matching notes to the context.
2. **`z:<name>` recalls a note.** `z:<name>` works anywhere in a prompt. The
   prompt stays as typed, and a hook adds the note's content next to it. For
   an unknown name, the agent gets a clear warning.
3. **Similar notes are found.** An embedder (a model that turns text into
   vectors, so that similar meanings are close) matches the prompt against
   note descriptions. A question about iterating can find a note about for
   loops. `zambil search <text>` runs the same match from the CLI.
4. **Skills and scripts are offered, not forced.** For a skill named with
   `z:<name>`, the agent is told that the user opted in. For a skill that
   matches by similarity, it is told that the skill matched. In both cases it
   is told how to load the skill. A hook cannot load a skill itself. For a script, the agent
   is told what it does, where it is and how to run it.
5. **Notes that make claims expire and say how to verify them.** A note that
   makes a claim will probably go out of date. Example: a note says how a module works, but
   the code changed since. The note is then false and confuses the agent. So
   a note can have an `expires` date and a "when expired" note. The "when
   expired" note tells how to update the note or verify its claims. It helps
   before the date too, because a note can become false early. If its claims
   still hold, the result is a new `expires` date with the same content. An
   agent that writes a note decides on its expiry and its "when expired"
   note. A cache is one use: a note holds today's date and expires tomorrow,
   so the agent knows the day without work. An expiry warning can offer an
   update. The agent saves a change, a new `expires` date included, only
   when the user asks.
6. **The repo opens in Obsidian.** A user opens their configuration repo in
   Obsidian and gets its features. They search for every note on a given hook,
   see the options, and follow links.

## Invariants (not ranked)

Not trade-offs. Nothing is traded against them.

**zambil is lazy.** A harness knows nothing about zambil until there is a
reason. By default, zambil adds nothing to a session: no instructions, no list
of notes, no skill, and no hook that always runs. The reason is the user's
choice, and the user writes it in a note. The `hooks` property says if the note
is injected, and when. A note reaches only the hooks that it names. A note
without `hooks` stays in the bag until somebody asks for it: by name, with a
search, or with a prompt that is similar to it. To connect a harness, zambil
adds only the hooks that the notes name. When no note matches, a hook adds
nothing.

**No harness is hard-coded.** The core, the note format and the commands work
the same for every harness. Notes use zambil's own hook names, never the names
of one harness. Only an adapter knows what its harness calls a hook, how to
connect to it, and what its input and output look like. A new harness needs a
new adapter. It needs no change to the core, to a note or to another adapter.

**Names are unique.** The filename is the note's name. No two notes share a
name, an alias or a mix of both, in any folder. This is a stated exception to
the Obsidian rule below. Obsidian allows the same name in two folders.

**Expired content is never shown as current.** An expired note is left out of
search, hook injection and similarity matches. A link, an embed or a
`z:<name>` that points to it gives a warning in place of the content. The
agent can read it anyway or skip it. A note can have a "when expired" note
that tells how to update or verify it. Then the warning links to it.

**Notes are written on purpose.** Writing a note is never automatic. zambil,
a hook or a background process never writes a note on its own. This includes
an update or a new `expires` date, before or after the note expires. The user
writes the note, or asks the agent to write it.

**Nothing runs because it matched.** A match adds text to the context. It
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
   where the note applies: `description`, `hooks`, `tools`, `expires`. Search matches the
   description. A second description for the LLM can come later.
   _If this conflicts with match quality, a test decides._ A new property
   comes only after the plain description fails that test.

## How notes connect

- `[[name]]` brings in only the linked note's name and description. The agent
  can then open the note.
- `![[name]]` includes the full content of the note, with the same expiry rules.
- A note that points to an expired note gets the expiry warning, not the old
  content.
- A note's "when expired" link points to the note that tells how to update it
  or verify its claims.

## Hooks

A hook is a moment in a session when zambil can add notes. zambil has its own
names for these moments:

| Hook             | The moment                       |
| ---------------- | -------------------------------- |
| `session-start`  | A session starts.                |
| `prompt`         | The user sends a prompt.         |
| `before-tool`    | A tool is about to run.          |
| `after-tool`     | A tool has run.                  |
| `subagent-start` | A subagent starts.               |
| `turn-end`       | The agent is done with its turn. |

Each adapter maps these names to what its harness has. For example, the Claude
Code adapter maps `prompt` to `UserPromptSubmit`. Harnesses differ: one can
lack a moment, and another can have it but give no way to add text there. If
the adapter can get the same result at another moment, it does. Example: a
harness that cannot add text at the start of a session can add it at the first
prompt. Otherwise zambil warns that the note does not reach that harness. The
note still reaches the others.

A name joins the list only when more than one harness has the moment.

At `prompt`, zambil gets the text of the prompt but does not change it. So
`z:<name>` adds content next to the prompt.

## Direction of travel / success

- A user writes a note, or asks the agent to write it, and opens the repo in
  Obsidian. The note shows up in the next session where it applies.
- A note that makes claims has an expiry and a "when expired" note, so the
  agent can verify it before or after the date.
- `z:<name>` and similarity matches feel instant, and the time they take is
  measured.
- A test on prose picks the embedder. Example: "iterating" finds a note about
  for loops. A code embedder is not chosen without this test.
- The same notes work in a second harness. It gets an adapter, with no change to
  the core or to a note.
- A session in which no note has a reason to appear looks the same as a session
  without zambil.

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
