---
"zambil": patch
---

`zambil host` rename checks UTF-8 only on the notes it would rewrite, so a rename no longer refuses because an unrelated note in the repo is not valid UTF-8.
