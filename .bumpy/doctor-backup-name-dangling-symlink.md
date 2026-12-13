---
"zambil": patch
---

`zambil doctor` no longer picks a backup name that is already taken by a dangling symlink, so the printed `mv` command does not overwrite it.
