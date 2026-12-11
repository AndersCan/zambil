---
"zambil": patch
---

Renaming a note in `zambil host` refuses, before it writes anything, when a note it would rewrite is not valid UTF-8, as `zambil rename` does, instead of replacing its bytes with U+FFFD.
