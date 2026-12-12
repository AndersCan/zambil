---
"zambil": patch
---

`zambil uninstall` and `zambil check` no longer treat a line as a zambil hook when `zambil hook` appears only after a closed `$( )` inside double quotes, so such a line is kept.
