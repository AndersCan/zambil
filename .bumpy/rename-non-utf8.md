---
"zambil": patch
---

`zambil rename` refuses, before it writes anything, when a note it would rewrite is not valid UTF-8, instead of replacing its bytes with U+FFFD.
