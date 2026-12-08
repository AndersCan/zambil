---
"zambil": patch
---

The note editor answers 403 to a save whose form has every field except the token, as it does for a wrong token. "Saved." stays through the save's own reload, and the next change clears it.
