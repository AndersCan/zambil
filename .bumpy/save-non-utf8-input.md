---
zambil: patch
---

`zambil save` refuses text on standard input that is not valid UTF-8. Before, it saved the note with a replacement character in place of each bad byte.
