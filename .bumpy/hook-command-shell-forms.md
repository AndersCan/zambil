---
"zambil": patch
---

`zambil uninstall`, `check` and the plugins now find a zambil hook after a newline, after a backslash-newline, inside `"$( )"`, and with a backslash in the program name (`\zambil hook`), as the shell runs them.
