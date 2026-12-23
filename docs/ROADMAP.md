# Roadmap

What we do next, and what we leave out. [`vision.md`](../vision.md) says what zambil is for. The numbers of the visions below come from that file. Sizes: S is small.

## Status

**Finish the last items, then zambil is done and maintained.** Three of the seven visions are met. Four fall short.

- **Met:** the agent loads what it needs (2), `z:<name>` (3), and notes that opt in to a moment (4).
- **Works, but noisy:** similar notes (1). In the maintainer's own notes, three notes that are only meant to be loaded by name make 83% of the offers.
- **Partly met:** every harness works the same (5). Pi has no `subagent-start` hook, and `zambil check` warns about it. No test runs the real Pi.
- **Built, but not used yet:** notes expire and say how to verify them (6). None of the maintainer's own notes sets a date.
- **Needs a new check:** the repo opens in Obsidian (7). The searches in the guide were last checked with old hook names.

npm has version 0.9.0. The maintainer's own setup still runs 0.2.0.

## Vision

zambil brings your own Markdown notes to an agent at the right moment, the same way in every harness. A match offers a note, `z:<name>` adds it, or the note opts in to a hook. Silence is normal. Claims expire and say how to verify them, and the folder opens in Obsidian. Then it is finished.

This is a short form of [`vision.md`](../vision.md).

## Now

1. **Notes that are only loaded by name are no longer offered (S).** Give those notes in the maintainer's setup a project scope that matches nowhere. The [scope](https://anderscan.github.io/zambil/reference/notes/#scope) of a note already does this, so it needs no new code and no release.

   _Done when:_ for seven days the log of offers has no new row for a scoped note, `zambil load <name>` and `z:<name>` still work for each of them, and everything that loads them by name still gets them.

2. **The maintainer's own sessions run the current zambil (S).** Make one release, then update the maintainer's setup to it. The release brings [#475](https://github.com/AndersCan/zambil/pull/475) (file links say which folder they start from) and [#476](https://github.com/AndersCan/zambil/pull/476) (a size limit on embeds). The maintainer decides when to release.

   _Done when:_ `zambil --version` in that setup matches npm, `zambil doctor` finds nothing to fix, and the logs of offers and loads still get new rows.

## Next

3. **The Obsidian guide is true today (S).** Try the hook searches and the table view of the [guide](https://anderscan.github.io/zambil/guides/obsidian/) in a current Obsidian, and fix what is wrong.

   _Done when:_ the guide names the version that we checked, without the "check them again" warning.

## Later

Nothing. zambil gets only fixes and security updates, until the maintainer reopens the roadmap.

## Not doing

- **Moving facts about one project into notes.** They stay with that project.
- **A new "never offer" property.** Scope already does it. We think about a property only if the seven-day check of item 1 fails.
- **New matching or a lower threshold.** A lower threshold gave more false matches.
- **A reranker or a bigger model.** Speed ranks first.
- **More harnesses, or more work on Pi.** Vision 5 stays partly met. `vision.md` allows a harness that lacks a moment, if zambil warns about it.
- **Automatic memory, an MCP server or team folders.** They are against the vision, or for users that we do not have.
- **More statistics, a background indexer, an Obsidian plugin or bug sweeps.** There is no need for them.
