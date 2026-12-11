---
"zambil": patch
---

A Markdown link reads an escaped `>` in an angle destination and an escaped `%` as literal characters, so `[a](<Sub/x\>y.md>)` names `x>y` and `[a](Sub/a\%20b.md)` names `a%20b`. Renaming a note to a name with `#`, `<`, `>` or `%` writes an angle-bracket link that still resolves to it.
