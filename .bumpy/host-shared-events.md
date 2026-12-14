---
zambil: patch
---

Stop `zambil host` pages from hanging once three tabs are open: all tabs share one live-update connection, and a hidden tab reloads when it is shown
