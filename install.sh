#!/bin/sh
# zambil now installs with npm. This file stays for a while, because earlier versions of zambil point
# to it. It changes nothing.

printf '%s\n' \
  "zambil no longer installs with this script. It changed nothing now." \
  "" \
  "To switch to the npm package:" \
  "" \
  "  1. Remove the old command and its clone. These are the default paths." \
  "     If you made commits in the clone, keep them first, as the README says under" \
  "     Switch from the install script. Removing the clone deletes them." \
  "       git -C ~/.local/share/zambil bundle create ~/zambil-old-clone-\$(date +%Y%m%d-%H%M%S).bundle --all &&" \
  "       rm ~/.local/bin/zambil &&" \
  "       rm -rf ~/.local/share/zambil" \
  "  2. Install zambil with npm, or with pnpm:" \
  "       npm install -g zambil" \
  "  3. Point the Claude Code hooks at the new command:" \
  "       zambil install" \
  "" \
  "Your notes and your settings stay as they are." >&2
exit 1
