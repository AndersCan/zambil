---
title: Use an Obsidian vault
---

Obsidian is a Markdown editor that works on a folder of notes, a vault. The notes folder of zambil can be a vault, or a folder in a vault. The searches, tables, links and template steps on this page were checked in Obsidian 1.16.2.

## Connect a vault

zambil reads the same properties, tags, links and embeds as Obsidian. It skips `.obsidian` and the other folders that start with `.`. You can connect a vault in two ways.

To keep the zambil notes in one folder of the vault, run:

```sh
zambil init ~/vault/zambil
```

Use the path of your vault in place of `~/vault`. zambil reads only the `zambil` folder, and writes the starter note there. Your other notes stay out of the sessions. In Obsidian, keep the vault open as before. The notes show in its `zambil` folder.

To use the whole vault, run `zambil init ~/vault`. zambil writes no starter note and changes no file in a folder that has files. So no line comes at the start of a session. To make sure that it works, type `z:<name>` with the name of one of your notes in a prompt. If the name has spaces, write it in brackets, for example `z:[[Meeting notes]]`. The agent then answers with what the note says. A note reaches the agent only in the [three ways](/zambil/guides/write-notes/) that zambil knows. If a daily note has no `hooks` and no `description`, only `z:<name>` brings it to the agent.

zambil needs a unique name for each note in the whole folder. Obsidian allows the same name in two folders, but zambil reports it as an error:

```text
Daily/launch.md: error: the name "launch" is used by 2 notes: Daily/launch.md, Projects/launch.md
```

`zambil init` still connects the hooks, and it lists each error. Rename one of the two notes, and then run `zambil init ~/vault` again.

## Find the notes for a hook

To find every note on a hook, search for the `hooks` property in the search of Obsidian:

| Search                  | Finds                                                            |
| ----------------------- | ---------------------------------------------------------------- |
| `[hooks:session-start]` | Each note whose `hooks` holds `session-start`.                   |
| `[hooks:/^prompt$/]`    | Each note whose `hooks` holds exactly `prompt`.                  |
| `[hooks]`               | Each note that has the `hooks` property, even `hooks: []`.       |
| `tag:#ops`              | Each note with the tag `ops`, in the frontmatter or in the text. |

Obsidian ignores case in a search, and it also finds part of a name. So `[hooks:subagent]` also finds `subagent-start`. The exact search with `/^prompt$/` finds the list `hooks: [prompt]` and also the text `hooks: prompt`. Obsidian shows a list as a list property. It shows the short form as text.

## Links and names

The [note format](/zambil/reference/notes/#names) describes how zambil reads links, aliases and names. Two differences from Obsidian matter most. zambil needs a unique name for each note in the whole folder. A `[[link]]` that uses an alias works in zambil, but Obsidian cannot follow it, so write `[[deploy|ship]]`.

An attachment, such as `![[diagram.png]]`, `[[spec.pdf]]` or `![[board.canvas]]`, is not added. zambil shows only notes, so it says that the link is a file.

## A Bases view of the notes

An Obsidian Bases file (`.base`) shows the notes as tables. zambil does not write this file, so you make it in Obsidian or in a text editor. Put it in the notes folder. zambil reads only the `.md` files, so the `.base` file is not a note.

Make a new file named `notes.base` and paste this YAML. Each view is one table. Use `note.hooks` for a property of a note, and `file.name` for the name of the file.

```yaml
views:
  - type: table
    name: By hook
    groupBy:
      property: hooks
      direction: ASC
    order:
      - file.name
      - hooks
      - description
  - type: table
    name: By project
    order:
      - file.name
      - projects
      - paths
  - type: table
    name: Expires
    order:
      - file.name
      - expires
      - note.when-expired
  - type: table
    name: Expired
    filters:
      and:
        - "note.expires < now()"
    order:
      - file.name
      - expires
      - note.when-expired
```

In a vault with other notes, the tables list those too. Obsidian shows the first view at first. To open another, click its name at the top left, such as `By hook`, and choose the view from the list.

The `Expired` view compares `expires` with the current time in Obsidian, so it lists the notes whose date has passed. A value that is not a date, such as `expires: soon`, is not in it, though the `Expires` view still shows it. zambil counts a note as expired from its `expires` moment, and also when its `expires` value cannot be read. `zambil check` gives the answer that zambil uses, so use the view to find notes and the check to be sure.

## A template for new notes

Obsidian's core Templates plugin inserts a template into a new note. The template must not be in the notes folder that zambil reads. Every `.md` file there is a note, except the files in a folder whose name starts with `.` and in a `node_modules` folder. A template with `{{title}}` or `{{date}}` in its frontmatter may not be valid YAML, and an `expires: {{date}}` line is not a date. Then zambil would give an error, or count the template as expired.

Use a vault whose notes folder is a subfolder, and keep the templates next to it:

```text
vault/
  .obsidian/
  Templates/
    note.md
  zambil/
    deploy.md
```

Run `zambil init ~/vault/zambil`, as in [Connect a vault](#connect-a-vault). In Obsidian, open Settings, then Core plugins, then Templates, and set "Template folder location" to `Templates`. Then run "Templates: Insert template" in a new note in the `zambil` folder. The template might look like this:

```markdown
---
description:
hooks: []
---
```

Write the properties in Source mode, because the Properties panel can overwrite a template variable that has no quotation marks.

Obsidian keeps this setting in `.obsidian/templates.json` in the vault, so you can also write `{"folder": "Templates"}` there.

These steps follow the Templates help page of Obsidian. zambil does not read the template, and it does not use the Templates settings.
