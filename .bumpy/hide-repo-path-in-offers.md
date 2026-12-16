---
"zambil": patch
---

The commands that the hook prints for the agent, such as `zambil load <name>`, leave out `--repo <path>` when `ZAMBIL_REPO` or the user config file already names the same repo. The agent then opens notes with `zambil load` and not as files.
