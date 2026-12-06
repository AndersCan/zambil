#!/bin/sh
# zambil now installs with npm. This file stays for a while, because earlier versions of zambil point
# to it. It changes nothing.

printf '%s\n' \
  "zambil no longer installs with this script. It changed nothing now." \
  "" \
  "To switch to the npm package:" \
  "" \
  "  1. Remove the old command and its clone. These are the default paths." \
  "     If you made commits in the clone, save them first. See the README, Switch from the install script." \
  "       rm ~/.local/bin/zambil" \
  "       rm -rf ~/.local/share/zambil" \
  "  2. Install zambil with npm, or with pnpm:" \
  "       npm install -g zambil" \
  "  3. Point the hooks of your harness at the new command:" \
  "       zambil install" \
  "" \
  "Your notes and your settings stay as they are." >&2
exit 1
