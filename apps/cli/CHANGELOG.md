# Changelog

## 0.10.0

<sub>2026-12-29</sub>

- _(minor)_
  `zambil check` warns about a value link in a note's properties that leads nowhere, such as a misspelled key, or that has no quotes. A property such as `model: "[[models#workhorse]]"` gets its value from the values note, as text does.
- _(minor)_
  `zambil properties <name>` prints a note's properties as JSON, with each value link filled in, such as `"model": "haiku"` for `model: "[[models#workhorse]]"`.
- _(patch)_ Update the js-yaml dependency to 5.6.0.
- _(patch)_ A remote URL ending in `.GIT` in any case now gives the same owner/name ID as `.git`.
- _(patch)_ Keep the CRLF line endings of a note when a verify or a save changes its frontmatter.
- _(patch)_ The package is now released under the MIT license.
- _(patch)_
  `zambil preview` now passes the project place lookup on to the preview, so a scoped note is matched from the place of the folder, the same as in `zambil hook`.
- _(patch)_
  The playground leaves `--repo` out of the commands it prints when a bare command finds the repo, the same as `zambil hook`.
- _(patch)_
  Leave links, embeds and tags as plain text in a fenced code block that is indented under a list item, and in a code span with more than one backtick.
- _(patch)_
  Read remote URLs from git config the way git does: comments after a URL, a remote section header followed by its url on the same line, and a .git suffix followed by extra slashes no longer change the repo ID.
- _(patch)_ The notes host no longer stops or hangs on a note with very deep quotes or very many `$` or `[` signs.
- _(patch)_
  Refuse to save, verify or edit a note whose file is not valid UTF-8, because the change would replace its other characters.
- _(patch)_
  Keep the line ending of every line that a save, a verify or an edit in the notes host does not change, also in a note with both CRLF and LF. A changed line keeps the ending of the line it replaces, and an added line takes the ending of the line above it.
- _(patch)_
  Find and remove zambil's hook when the path of the zambil program has an apostrophe, and keep a settings file that is a symbolic link to a file that does not exist yet.
- _(patch)_
  A named note too long for the context is still offered with its load command, without its description when the description does not fit.
- _(patch)_
  Stop every process of a hook that runs too long in Pi. In Pi and OpenCode, stop a hook that still runs when the agent ends. In Pi and OpenCode, no longer drop the notes of a hook that leaves a process running in the background. Read a `zambil.json` that starts with a byte order mark, as some Windows editors write it. Run `zambil install` again to update the extension or plugin file.
- _(patch)_ Read a settings file or a zambil `config.json` that starts with a byte order mark, as some Windows editors write it.
- _(patch)_
  The page of `zambil host` no longer counts old note uses again after one failed read of the usage log. The help of `zambil stats` now says that the log keeps its newest half once it passes 1 MiB.
- _(patch)_
  The playground no longer lists a `z:<name>` that no note has among the notes the agent got. The turn still shows its warning.
- _(patch)_
  A note with a relative link to a file, such as `[runbook](./runbook.pdf)`, now says which folder its paths start from. An open session gets such a note one more time.
- _(patch)_
  A note no longer grows without end through its embeds. When a note with its embeds would pass 100,000 characters, a warning stands in place of the first 5 embeds that do not fit, and says how to open them. The last line counts the others. Twenty notes that each embed the next one twice took 15 seconds to load, and gave 125 million characters.
- _(patch)_
  `zambil save` refuses text on standard input that is not valid UTF-8. Before, it saved the note with a replacement character in place of each bad byte.
- _(patch)_
  `zambil stats --watch` no longer prints old lines again after the folder of the usage log could not be read for a moment.
- _(patch)_
  A link or an embed in an HTML comment, such as `<!-- ![[plan]] -->`, now stays as written. Before, zambil filled in the embed and listed the link.
- _(patch)_ A git remote URL split over two lines with a trailing backslash now gives the right project ID.
- _(patch)_ The host page counts the uses logged while the usage log could not be read, once it can be read again.
- _(patch)_
  zambil no longer fails to report a thrown value that has no text form, such as an object with no prototype. It shows `[object Object]` for it instead.
- _(patch)_
  A note linked with a space before the `#` part, such as `z:[[Deploy #Steps]]` or `z:[[Deploy.md #Steps]]`, is now listed in the playground and reaches the agent.
- _(patch)_ A stray backtick no longer hides an HTML comment in a note, so an embed in the comment is left as written.
- _(patch)_ A hook command that Node cannot start no longer drops the notes of the other hooks.
- _(patch)_ A fence indented by a tab under a list item is now code, and a line of just `#` ends a section for an embed.
- _(patch)_ A host page with many `[` characters in one note renders in a fraction of the time.
- _(patch)_ An error whose message is not text no longer gives a non-text description.
- _(patch)_ A git config line that continues a value of another key no longer gives a wrong repo ID.
- _(patch)_
  A hook that reads the terminal works in Pi. In OpenCode it cannot: zambil stops such a hook at once, and the prompt goes on without its notes.
- _(patch)_ The playground lists no note for a name that two notes use, so the agent is not shown a note the hook could not pick.
- _(patch)_ A stray backtick in a heading or list item no longer hides a comment in a note.
- _(patch)_ A repo whose git config has `[remote.origin]` now gets its `owner/name` ID.
- _(patch)_ A Pi hook that reads the terminal gets the line typed at it, and Pi's screen comes back afterwards.
- _(patch)_ A comment in a quote is no longer hidden when a stray backtick stands in the paragraph above it.
- _(patch)_ The playground lists the note that a section link adds when a longer name of it is ambiguous, as the hook does.
- _(patch)_ A link without quotes whose heading has a comma now gets the warning to put it in quotes.

## 0.9.0

<sub>2026-12-17</sub>

- _(minor)_
  A note with `values: true` holds one value under each heading. A link such as `[[models#workhorse]]` shows that value in place of the link, and `zambil check` reports bad values and links to keys that do not exist.
- _(patch)_
  A note named with `z:<name>` that is too long for the hook now tells the agent to load it now, instead of offering it as optional.
- _(patch)_
  The `<zambil-note>` tag no longer gives the path of the note file. The agent opens a note with `zambil load` and not as a file.
- _(patch)_
  The commands that the hook prints for the agent, such as `zambil load <name>`, leave out `--repo <path>` when `ZAMBIL_REPO` or the user config file already names the same repo. The agent then opens notes with `zambil load` and not as files.
- _(patch)_ Control characters in a link target are escaped in its Links echo.
- _(patch)_ `zambil preview` checks the `--cwd` folder through the command's options, so its unit tests no longer read the disk.

## 0.8.0

<sub>2026-12-14</sub>

- _(minor)_
  `projects` can name a repo by its git remote as `owner/name`, for example `projects: [acme/webshop]`. zambil reads the remote `origin` (or else the first remote) from the repo's git config, worktrees included, so the note applies in every clone and worktree of that repo whatever its folder is called.
- _(patch)_
  A Markdown link reads an escaped `>` in an angle destination and an escaped `%` as literal characters, so `[a](<Sub/x\>y.md>)` names `x>y` and `[a](Sub/a\%20b.md)` names `a%20b`. Renaming a note to a name with `#`, `<`, `>` or `%` writes an angle-bracket link that still resolves to it.
- _(patch)_
  `zambil doctor`, when the configured notes folder sits under a file, prints an `mv` that moves that file out of the way, so the printed commands work when run in order.
- _(patch)_
  Renaming a note in `zambil host` refuses, before it writes anything, when a note it would rewrite is not valid UTF-8, as `zambil rename` does, instead of replacing its bytes with U+FFFD.
- _(patch)_ Say the plugin cannot run the hooks when its file is missing
- _(patch)_
  A note whose name starts with `~` is quoted in the hints zambil prints, so the shell no longer expands it to a home directory when the hint is pasted.
- _(patch)_
  A Markdown link reads an escaped `#` in a destination as part of the path, so `[a](<Sub/x\#y.md>)` names `x#y` instead of being dropped at the `#`.
- _(patch)_
  A hook command whose first line is a backslash-newline before `zambil hook` is found by `zambil uninstall` and `zambil check`, as the shell runs it.
- _(patch)_
  `zambil uninstall` and `zambil check` no longer treat a line as a zambil hook when `zambil hook` appears only after a closed `$( )` inside double quotes, so such a line is kept.
- _(patch)_ Load a note whose name contains # or | by its whole name
- _(patch)_
  `zambil doctor` no longer picks a backup name that is already taken by a dangling symlink, so the printed `mv` command does not overwrite it.
- _(patch)_ A named note that does not fit the context budget is now logged as used when its pointer reaches the agent.
- _(patch)_
  `zambil host` rename checks UTF-8 only on the notes it would rewrite, so a rename no longer refuses because an unrelated note in the repo is not valid UTF-8.
- _(patch)_
  Indented lines under a list item are measured from the item's content column, so a `%%` on a line indented four spaces past a list item heading opens a comment as it does in Obsidian.
- _(patch)_
  A rename no longer drops a note error that the rename leaves unchanged, so `zambil rename` reports the error that was already there instead of treating it as new and refusing the rename.
- _(patch)_
  Make the printed `zambil init` line fail before zambil runs until the new folder is named, instead of creating a folder with the placeholder's name
- _(patch)_
  `zambil doctor` now single-quotes the `<new folder>` placeholder in the `zambil init` fix line, so the printed fix list can be pasted and run in order.
- _(patch)_
  The saved note page shows the hook hint for the note's own hooks that are not connected, computed from the note and the install state, and no longer reads a hint from the query string.
- _(patch)_
  A top-level blockquote after a list item no longer keeps the list's content indent, so indented code after it is read as code and a `%%` there does not open a comment.
- _(patch)_ A `%%` comment in indented code after a blockquote and a blank line no longer hides the rest of the note.
- _(patch)_
  A rename no longer refuses when the new name contains `$&` or `$'`, and an error the rename leaves unchanged is kept as before.
- _(patch)_
  Make saves and playground runs in `zambil host` faster: the host loads the search model once instead of on every save and replay
- _(patch)_
  Stop `zambil host` pages from hanging once three tabs are open: all tabs share one live-update connection, and a hidden tab reloads when it is shown

## 0.7.0

<sub>2026-12-11</sub>

- _(minor)_
  [user]: `zambil host` has a Playground page. Start a session, type a prompt, start a subagent or compact, and see the notes that each hook adds or offers and the exact text that the agent gets, without a harness.
- _(minor)_
  zambil now keeps a log, on your machine only, of each time a note reaches the agent and why: `zambil load`, a `z:<name>` in a prompt, a hook the note names, or an offer from a match. `zambil stats` shows how often each note was used and offered, when it was last used, and its size in words and estimated tokens, the most recently used first. `zambil host` has the same table at `/stats`, shows the usage and size of a note on its page, and flashes a note in the sidebar when it reaches the agent.
- _(minor)_
  `zambil host --host <address>` sets the address to listen on. `--host 0.0.0.0` serves every interface, so a host inside a container is reachable through a mapped port.
- _(patch)_
  Each harness now brings its own settings path, extra files and abilities, so the commands treat Claude Code and OpenCode the same way. `zambil doctor` checks every harness that zambil is installed in.
- _(patch)_
  `zambil install --harness pi` sets up zambil for Pi: it writes an extension and the hooks in the Pi agent folder. `zambil install`, `uninstall`, `check`, `doctor`, `init` and `hook` take `--harness pi` too.
- _(patch)_
  A quoted search in `zambil host` now finds a note whose words are split by several spaces or a line break, as the page shows them.
- _(patch)_
  `zambil list` with a word no longer matches a note where a Thai, Lao, Khmer, Myanmar or Han digit touches the word, as it does not for `1`.
- _(patch)_
  `zambil uninstall`, `check` and the plugins now find a zambil hook after a newline, after a backslash-newline, inside `"$( )"`, and with a backslash in the program name (`\zambil hook`), as the shell runs them.
- _(patch)_ `zambil doctor --repo <path>` under a file now prints an `mv` of that file, so the printed commands run.
- _(patch)_
  `zambil rename` no longer refuses an agent note whose name already differs from its filename, and counts the renamed note when its own links to itself change.
- _(patch)_ `zambil search` quotes the note name in its hint for an expired match, so `zambil load 'My Note'` runs as printed.
- _(patch)_
  `zambil check` and `doctor` no longer say the plugin cannot run the hooks when the plugin only differs from what `zambil install` writes; they say the files that run the hooks are not the ones install writes.
- _(patch)_ `zambil doctor` no longer prints an `mv` onto a backup name held by a symlink whose target is gone.
- _(patch)_
  A Markdown link after a `[text](<` that never closes is now found, with its own text, instead of being swallowed by the broken link before it.
- _(patch)_
  `zambil rename` and the rename in `zambil host` now change Markdown links to the note, such as `[text](old.md)`, as they change wikilinks.
- _(patch)_
  `zambil check` now warns about each pair of near-identical notes when two of them share a name, instead of folding pairs into one warning.
- _(patch)_
  `zambil rename` refuses, before it writes anything, when a note it would rewrite is not valid UTF-8, instead of replacing its bytes with U+FFFD.
- _(patch)_
  A Markdown link destination in angle brackets now ends at a `<` that follows an escaped backslash (`\\<`), as in CommonMark.
- _(patch)_
  An `===` or `--` line under a list item's or a quote's paragraph now continues that paragraph, as in CommonMark, so a `%%` on the indented line after it opens a comment.
- _(patch)_
  An angle-bracketed Markdown link destination now ends at every `>`, including one after a backslash, so a link written `[a](<Sub/host.md\>)` no longer runs on into the next link.
- _(patch)_
  `zambil` now finds the hook command when it sits inside a `$( )` that is in double quotes and is closed right after `hook`, so `uninstall` and `check` no longer skip it.
- _(patch)_
  A Markdown link whose destination escapes a punctuation character, such as `[a](<Sub/other\<.md>)`, now names `other<`, without the backslash.

## 0.6.1

<sub>2026-12-10</sub>

- _(patch)_
  `zambil check --harness opencode` warns when the OpenCode hooks cannot run: the `zambil.json`, the plugin, or the zambil command is missing or no longer matches `zambil install --harness opencode`.

## 0.6.0

<sub>2026-12-09</sub>

- _(minor)_
  zambil host shows under each note the notes that link to it, has a form to create a note in a folder, and can rename a note, changing the links to it in every note.
- _(minor)_
  The new-note form of zambil host has a checkbox for each hook, `session-start`, `prompt` and `subagent-start`. None is ticked, and each one you tick goes into the new note's `hooks`.
- _(minor)_ `zambil init` and `zambil check` take `--harness` to set up or check OpenCode instead of Claude Code.
- _(minor)_ `zambil rename <name> <new-name>` renames a note and updates the links to it in every note.
- _(minor)_ Adds `zambil preview`, which shows what zambil would add to the context for a prompt, and how long that takes.
- _(minor)_
  `zambil search` now shows which text of a note matched the search, and names each expired note that would have matched, with the date it expired.
- _(patch)_ The README says what `zambil host` can do now, and how to open it from another machine with an SSH forward.
- _(patch)_
  `zambil host` now shows a note written in the first moments after it starts, instead of missing it until the next change.
- _(patch)_
  An embed or link to an attachment file, such as a PNG or a PDF, now says that the file is not a note, instead of that no note has the name.
- _(patch)_ The `zambil check --duplicates` flag warns about pairs of notes whose descriptions are near-identical.

## 0.5.0

<sub>2026-12-09</sub>

- _(minor)_
  The Edit page of `zambil host` can load a source editor script from `/assets/editor.js` and adds it to the page when one is supplied.
- _(patch)_ The Edit page in zambil host now loads the CodeMirror editor from the installed package.

## 0.4.0

<sub>2026-12-08</sub>

- _(minor)_ `zambil check` reports a `zambil-questions` block that does not parse, and a `zambil-` widget that zambil does not have.
- _(minor)_ `zambil host` serves a local, read-only page that shows each note as Obsidian does beside the text the agent reads.
- _(minor)_
  An expired note's `when-expired` note is now a standing request: when it says how to update the note, the agent follows it and saves the result, a new `expires` date included, without asking again. The expiry warning and `zambil save-guide` say so.
- _(minor)_
  `zambil host` shows notes as folders: a sidebar tree, a page per folder with cards and breadcrumbs, and a restyled note page that fits phones and dark mode.
- _(minor)_
  The hosted notes gain an Edit page: change a note in the browser, see a diff when the file changed on disk, and get the reason when a save is refused.
- _(minor)_
  `zambil host` gains a search box at the top of every page. It finds notes by name, alias, description, tag and text, ranks them and shows the matching line. `tag:`, `hook:`, `kind:` and `path:` narrow a search and replace the old tag and hook filter. A search for a note's exact name opens it, and `/` jumps to the box.
- _(patch)_
  A Markdown link to a note whose name has parentheses, such as `[text](Sub/with%20(paren).md)`, now resolves to that note instead of being dropped.
- _(patch)_
  The OpenCode plugin now stops a hook that runs too long along with every process it started, so a message is answered at the 10 second limit instead of waiting for a leftover background command.
- _(patch)_
  A request with a malformed address now gets a 400 reply and the host keeps running, and a Markdown link written with a tab inside a leading double slash is no longer emitted as a link to another site.
- _(patch)_
  Installing for OpenCode now keeps your own commands at every hook in zambil.json, and only replaces the zambil commands.
  Installing for OpenCode no longer writes the zambil plugin when zambil.json cannot be read or changed, so the error is accurate.
- _(patch)_
  A `%%` in an indented code line right after a heading no longer hides the rest of the note.
  A zambil tag split across two lines of a note is now escaped, so it can no longer close the note's block early.
- _(patch)_
  The note cache key now also covers the helpers outside the parser folders that the note parser imports, so a change to one of them parses every note again.
- _(patch)_
  A question's options must be text. An option that is a number, such as `options: [1, 2, 3]`, now gives an error that says to quote it, as in `"1"`.
  A note with an empty `tools:` line now gets the same warning as one that lists tools.
- _(patch)_
  `zambil list` finds a note only when each word of the text is a whole word in its name, alias or description, so `net` no longer finds `internet-setup`. A `--verified` save no longer loads the search model, so a broken model cannot fail it. The message for a missing `zambil` program now also tells you to run `zambil install` after you reinstall it.
- _(patch)_
  Doctor now reports a foreign OpenCode plugin even when the OpenCode settings hold no zambil hook, and names the harness in its hooks failure line.
  The OpenCode session-start hook no longer sends a system message about a missing notes folder, since OpenCode does not show it.
- _(patch)_
  When another zambil comes first on the PATH, doctor gives the PATH line too when `~/.local/bin` is not on the PATH, or says to remove the other zambil when it comes first. The fix line for a missing notes folder says that a bare `zambil init` starts over with a new, empty folder.
- _(patch)_ The note cache reads and writes files only through handlers it is given, so its tests see every read.
- _(patch)_ A numbered item nested beside a bullet at the same depth now starts its own list.
- _(patch)_ An unquoted number in a question's answer or recommend now says to quote it, when the quoted option matches.
- _(patch)_
  List search now finds Thai, Lao, Khmer and Myanmar words inside unspaced text, and finds Latin words that touch Japanese or Chinese text.
- _(patch)_ `zambil doctor` prints a link command that works when the zambil folder path has a space in it.
- _(patch)_
  `zambil doctor` no longer suggests `zambil init` to start over when the configured notes path is a file, and offers a `mv` that moves the file out of the way first.
- _(patch)_
  `zambil doctor` no longer offers a move that overwrites an earlier backup: the plugin and notes folder moves now go to the first free `.mine`, `.mine.1`, `.mine.2`, ... name, and the printed path is quoted as a whole.
- _(patch)_
  A Markdown link whose destination has nested balanced parentheses, such as `[text](Sub/a(b(c)).md)`, now resolves to its note instead of being dropped.
- _(patch)_ An indented `%%` line right after a closing code fence no longer hides the rest of the note.
- _(patch)_ A command that only mentions `zambil hook` inside another command is kept when zambil connects or disconnects hooks.
- _(patch)_ Keep a Claude Code hook of the user's that only mentions `zambil hook`, as the OpenCode install already does.
- _(patch)_ The OpenCode plugin stops waiting for a hook at the timeout, even when a child of the hook started its own session.
- _(patch)_
  The OpenCode plugin runs the zambil hook command from `zambil.json` for each message, even when the user has their own prompt hook first.
- _(patch)_ `zambil uninstall --harness opencode` leaves a zambil.json with no zambil hooks as it was.
- _(patch)_
  Uninstalling for OpenCode with no `zambil.json` reports that there were no hooks to remove, and no longer writes the file.
- _(patch)_ saveNote gains a replace mode that writes the whole text of an existing note as given.
- _(patch)_
  The Edit page of a hosted note now offers to discard your text and reload the note when the file changed on disk, and says "Saved." after a save.
- _(patch)_ A long unbroken note or folder name wraps on a phone instead of making the hosted page scroll sideways.
- _(patch)_
  Similarity search reads the end of a prompt, so a question after a long pasted log still counts. Note descriptions still read from their start.
- _(patch)_
  The note editor answers 403 to a save whose form has every field except the token, as it does for a wrong token. "Saved." stays through the save's own reload, and the next change clears it.
- _(patch)_
  Connect and disconnect no longer treat a user's hook as zambil's when `zambil hook` appears after a `;` or other operator inside quotes.
- _(patch)_
  Doctor's printed fix for a notes path given by --repo that is a file now moves the file aside first, so the fix works when pasted.
- _(patch)_
  A shell-escaped quote outside quotes is now read as a literal, so a zambil hook after a `;` in such a command is still recognized. A backslash-escaped quote inside double quotes no longer ends the quoted text.

## 0.3.0

<sub>2026-12-06</sub>

- _(minor)_
  zambil's hook engine no longer lives in the Claude Code package. A harness is an adapter with one contract in `@zambil/core`, and the Claude Code adapter is one implementation of it. The user-visible text of `zambil install`, `zambil doctor` and `zambil check` now names hooks by zambil's own names (`session-start`, `prompt`, `subagent-start`), not by Claude Code's event names.
  Breaking: none for notes. Messages that named `SessionStart`, `UserPromptSubmit` or `SubagentStart` now name `session-start`, `prompt` or `subagent-start`.
- _(minor)_
  `zambil install --harness opencode` sets up zambil for OpenCode: it writes a plugin and the hooks in the OpenCode config folder. `zambil install`, `uninstall` and `hook` take `--harness claude-code` (the default) or `opencode`. Without the flag, nothing changes.
  Breaking: none
- _(minor)_ zambil doctor checks the OpenCode hooks and plugin when OpenCode is installed.
- _(patch)_
  The README's steps for switching from the install script now save the old clone's branches and tags to a bundle file before the clone is removed.
- _(patch)_ The CLI text, the doctor and the hook messages name the harness you use, not always Claude Code.

## 0.2.0

<sub>2026-12-02</sub>

- _(minor)_
  A note with `agent: true` is an agent note, a Claude Code agent file. zambil does not read its `tools` or `hooks`. `z:<name>` adds its text to the context. `zambil check` now reports an error for `agent: true` in a `SKILL.md`, and in any other note for an `agent` property with a value other than `true`, `false` or empty.
- _(minor)_
  `zambil list --tag <tag>` finds the notes with a tag, for example a ticket number. Obsidian comments (`%%...%%`) are hidden from the agent, and a Markdown link to a note, `[text](note.md)`, works like `[[note]]`.
- _(minor)_
  A prompt that uses the name or an alias of a note, such as "increase the counter" for the note `counter`, now finds that note with no trigger. `zambil index` embeds names and aliases too, so run it once after you update.
- _(minor)_
  A note that matches your prompt is now only offered: its description and the command that loads it, never its content. `zambil show` is now `zambil load`, and it prints the content of a note, of a skill with its folder, and of an agent. `z:<name>` and `hooks` add the same text. Each note that zambil adds is in its own `<zambil-note>` or `<zambil-offer>` tags, which the text of a note cannot close.
- _(minor)_
  `zambil install` and `zambil init` connect `UserPromptSubmit`, which finds the notes that match a prompt, and the other hooks that your notes name in `hooks`, remove the other zambil hooks, and install no skill. They and `zambil uninstall` remove the `zambil-save` skill that zambil 0.1.0 wrote, unless you edited it. To let the agent write a note, ask it to run `zambil save-guide`.
  Breaking: `session-start` and `subagent-start` are connected only when a note names them, so a session no longer gets the session notes unless one names `session-start`. Subagents lose the session fallback unless a note names `subagent-start`. The `zambil-save` skill is removed, unless you edited it. Run `zambil install` once after you update.
- _(minor)_
  Notes name zambil's own hook names in `hooks`: `session-start`, `prompt` and `subagent-start`. `zambil check` reports any other name as an error, and gives the zambil name for a Claude Code name such as `SessionStart`. `tools` is no longer read: a note that has it gets a warning, and tool hooks are gone.
  Breaking: a note that names `SessionStart`, `UserPromptSubmit` or `SubagentStart` must write `session-start`, `prompt` or `subagent-start`, and a note with `tools` loses that filter. `zambil install` now connects `SessionStart` and `SubagentStart` only for those names, and removes the tool hooks it wrote before. Run `zambil install` once after you update.
- _(patch)_
  A `%%` in a code block indented by four spaces no longer hides the rest of the note, `zambil check` warns about an Obsidian comment that is never closed, and a Markdown link to a note matches the path without regard to capitalisation.

## 0.1.0

<sub>2026-11-30</sub>

- _(minor)_
  This is the first release. zambil adds the notes of your configuration repo to your Claude Code sessions.

  - A note that names a hook, such as `SessionStart` or `PreToolUse`, reaches the agent at that hook.
  - `z:<name>` in a prompt adds that note next to the prompt.
  - The notes whose description is similar to the prompt reach the agent too. A local model finds them, and `zambil search` runs the same match.
  - A note can expire. An expired note is never shown as current, and its `when-expired` note tells how to update it.
  - `zambil save` writes a note for the agent and checks names, links and expiry. If a current note has a very similar description, it refuses the new note.
  - A note comes once in a session or subagent, not again at each prompt and tool call. `z:<name>` and a note at `Stop` come each time.
  - A subagent gets the `SessionStart` notes, and `zambil install` always connects `SubagentStart`.
  - The `projects` and `paths` properties limit a note to some projects or folders.
  - A `when-expired` note that names no hook is no longer a similar note.
  - A note can list `triggers`: prompts that the note is for. Similarity search matches each trigger as well as the description.
  - A hook parses only the notes that changed since the last run, and reads the index of similar notes as one binary file. On 20,000 notes, a tool hook takes about 160 ms in place of 250 ms. An index from an older zambil is not read, and the next `zambil index` writes it again.
  - Saves at the same time keep the entries of each other in the index for similar notes.
  - At `PreToolUse`, `PostToolUse` and `PostToolUseFailure`, the zambil hook runs only for the tools that the notes name, when each note there has `tools`.
  - `zambil list <text>` finds notes by name, alias or description, and prints at most 100 notes.
  - `zambil init`, `zambil install`, `zambil doctor` and `zambil uninstall` set up, check and remove the Claude Code hooks and the `zambil-save` skill.
  - You install and update zambil with npm or pnpm: `npm install -g zambil`. `zambil --version` prints the version.
  - `install.sh` and `zambil update` are gone. The script now only tells how to switch to the npm package.
