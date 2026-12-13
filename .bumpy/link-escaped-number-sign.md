---
"zambil": patch
---

A Markdown link reads an escaped `#` in a destination as part of the path, so `[a](<Sub/x\#y.md>)` names `x#y` instead of being dropped at the `#`.
