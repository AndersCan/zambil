---
"zambil": patch
---

A shell-escaped quote outside quotes is now read as a literal, so a zambil hook after a `;` in such a command is still recognized. A backslash-escaped quote inside double quotes no longer ends the quoted text.
