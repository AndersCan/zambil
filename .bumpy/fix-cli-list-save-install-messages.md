---
"zambil": patch
---

`zambil list` finds a note only when each word of the text is a whole word in its name, alias or description, so `net` no longer finds `internet-setup`. A `--verified` save no longer loads the search model, so a broken model cannot fail it. The message for a missing `zambil` program now also tells you to run `zambil install` after you reinstall it.
