# zambil and Obsidian

Obsidian is a Markdown editor that works on a folder of notes, a vault. The notes folder of zambil can be a vault, or a folder in a vault. The root [`README.md`](../README.md#use-an-obsidian-vault-that-you-have) tells you how to connect a vault that you already use.

## Find the notes for a hook

To find every note on a hook, search for the `hooks` property in the search of Obsidian:

| Search                   | Finds                                                            |
| ------------------------ | ---------------------------------------------------------------- |
| `[hooks:SessionStart]`   | Each note whose `hooks` holds `SessionStart`.                    |
| `[hooks:/^PreToolUse$/]` | Each note whose `hooks` holds exactly `PreToolUse`.              |
| `[hooks]`                | Each note that names a hook.                                     |
| `[tools:Bash]`           | Each note for the `Bash` tool.                                   |
| `tag:#ops`               | Each note with the tag `ops`, in the frontmatter or in the text. |

Obsidian ignores case in a search, and it also finds part of a name. So `[hooks:PostToolUse]` also finds `PostToolUseFailure`. The exact search with `/^PreToolUse$/` works only for a list, so write `hooks: [PreToolUse]`, not `hooks: PreToolUse`. Obsidian shows a list as a list property. It shows the short form as text.

These results come from Obsidian 1.15.1 with the sample repo in `packages/core/fixtures/sample-repo`.

## Links and names

`docs/notes.md` describes how zambil reads links, aliases and names in [Names](notes.md#names). Two differences from Obsidian matter most. zambil needs a unique name for each note in the whole folder. A `[[link]]` that uses an alias works in zambil, but Obsidian cannot follow it, so write `[[deploy|ship]]`.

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
    name: By tool
    order:
      - file.name
      - tools
      - hooks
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
      - note["when-expired"]
  - type: table
    name: Expired
    filters:
      and:
        - "note.expires < now()"
    order:
      - file.name
      - expires
      - note["when-expired"]
```

The `Expired` view compares `expires` with the current time in Obsidian. zambil counts a note as expired from its `expires` moment, and also when its `expires` value cannot be read. `zambil check` gives the answer that zambil uses, so use the view to find notes and the check to be sure.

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

Run `zambil init ~/vault/zambil`, as in the [README](../README.md#use-an-obsidian-vault-that-you-have). In Obsidian, open Settings, then Core plugins, then Templates, and set "Template folder location" to `Templates`. Then run "Templates: Insert template" in a new note in the `zambil` folder. The template might look like this:

```markdown
---
description:
hooks: []
---
```

Write the properties in Source mode, because the Properties panel can overwrite a template variable that has no quotation marks.

These steps follow the Templates help page of Obsidian. zambil does not read the template, and it does not use the Templates settings.
