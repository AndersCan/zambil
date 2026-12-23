---
title: Update, move and uninstall
description: Update zambil, move the notes folder, and remove zambil with or without your notes.
---

## Update zambil

Run:

```sh
npm install -g zambil@latest
zambil doctor
```

With pnpm, run `pnpm add -g zambil@latest`. If the new version writes other hooks, `zambil doctor` tells you to run `zambil install`. [`apps/cli/CHANGELOG.md`](https://github.com/AndersCan/zambil/blob/main/apps/cli/CHANGELOG.md) lists what each release changed, and `zambil --version` prints the version that runs. To install one release, name its version, for example `npm install -g zambil@0.1.0`.

### Switch from the install script

An earlier way to install zambil used `install.sh`. To switch to the npm package, remove the old command and its clone, install zambil, and connect the hooks again. These are the default paths of the script. If you made commits in the clone yourself, first save them to a bundle file, because removing the clone deletes them. `--all` saves every branch and tag, and the commit that is checked out even when no branch holds it. Commits that no branch or tag holds are not in the bundle, unless they are in the history of the checked-out commit. Create a branch for each one you want to keep first. Uncommitted changes are not saved, so commit or copy them first:

```sh
if [ -d ~/.local/share/zambil ]; then
  git -C ~/.local/share/zambil bundle create ~/zambil-old-clone-$(date +%Y%m%d-%H%M%S).bundle --all
fi &&
rm -f ~/.local/bin/zambil &&
rm -rf ~/.local/share/zambil
npm install -g zambil
zambil install
```

If the clone is there and saving the bundle fails, the `&&` stops the steps, so nothing is removed. If there is no clone, the bundle step is skipped. The name has a time stamp, which makes overwriting an older bundle unlikely. To get the commits back, run `git clone ~/zambil-old-clone-<time>.bundle <folder>`, with the file name you see in your home folder. Your notes and your settings stay as they are.

## Move the notes folder

1. Move the folder, for example `mv ~/zambil-notes ~/notes`.
2. Run `zambil init ~/notes`. It saves the new path, and points the hooks at it. It writes no starter note, because the folder has files.
3. Start a new session.

## Uninstall

To disconnect zambil from the harness, run:

```sh
zambil uninstall
```

It removes the zambil hooks from the harness settings, `~/.claude/settings.json` for Claude Code, and the unedited `zambil-save` skill of an earlier version from `~/.claude/skills/zambil-save`. The rest of the file, your own hooks too, stays as it is. If `zambil init` made `settings.json`, the file stays with `{}` in it. Start a new session to stop the hooks.

`zambil uninstall` never changes your notes. It also leaves these files in place:

| What                                                                                                  | Where                                            | Size                                       |
| ----------------------------------------------------------------------------------------------------- | ------------------------------------------------ | ------------------------------------------ |
| zambil and its dependencies                                                                           | The global folder of npm or pnpm                 | About 300 MB                               |
| The path of the notes folder                                                                          | `~/.config/zambil/config.json`                   | One file                                   |
| The model, the index, the parsed notes, the session lists and the usage log that `zambil stats` reads | `~/.cache/zambil`                                | About 23 MB, more for a large notes folder |
| The files of ONNX Runtime, which runs the model                                                       | `~/.cache/Microsoft/DeveloperTools/.onnxruntime` | Less than 1 MB                             |

To remove zambil completely, run these commands after `zambil uninstall`. With pnpm, run `pnpm remove -g zambil` in place of the first one. They keep your notes:

```sh
npm uninstall -g zambil
rm -rf ~/.cache/zambil ~/.config/zambil
```

Other programs can share the files of ONNX Runtime, so these commands keep them. On macOS, they are in `~/Library/Application Support/Microsoft/DeveloperTools/.onnxruntime`. If you set `CLAUDE_CONFIG_DIR`, `XDG_CONFIG_HOME` or `XDG_CACHE_HOME`, the files are in those folders.
