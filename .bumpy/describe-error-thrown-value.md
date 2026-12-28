---
zambil: patch
---

zambil no longer fails to report a thrown value that has no text form, such as an object with no prototype. It shows `[object Object]` for it instead.
