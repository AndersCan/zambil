---
"zambil": minor
---

`projects` can name a repo by its git remote as `owner/name`, for example `projects: [acme/webshop]`. zambil reads the remote `origin` (or else the first remote) from the repo's git config, worktrees included, so the note applies in every clone and worktree of that repo whatever its folder is called.
