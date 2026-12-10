---
"zambil": patch
---

`zambil` now finds the hook command when it sits inside a `$( )` that is in double quotes and is closed right after `hook`, so `uninstall` and `check` no longer skip it.
