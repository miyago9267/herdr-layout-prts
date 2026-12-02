#!/bin/sh
# Installs the PRTS layout, theme and mods into ~/.config/herdr-app by copying.
# --link: symlink the mods instead of copying them (for development). keys.json is never touched.
set -e
here=$(cd "$(dirname "$0")" && pwd)
home=${HERDR_APP_HOME:-$HOME/.config/herdr-app}
link=0; [ "$1" = "--link" ] && link=1
mods="prts prts-spaces prts-agents prts-toast prts-tabs prts-files"

put() { # put <source> <target>
  rm -rf "$2"
  if [ "$link" = 1 ] && [ -d "$1" ]; then ln -s "$1" "$2"; else cp -R "$1" "$2"; fi
}
copy() { rm -rf "$2"; cp -R "$1" "$2"; }

mkdir -p "$home/layouts" "$home/themes" "$home/mods"
copy "$here/layouts/prts.json" "$home/layouts/prts.json"
copy "$here/layouts/prts.svg" "$home/layouts/prts.svg"
copy "$here/themes/prts.json" "$home/themes/prts.json"
for m in $mods; do put "$here/mods/$m" "$home/mods/$m"; done
echo "Installed. Switch layout (herdr-app do layout.switch '{\"name\":\"prts\"}') or switch away and back to reload it."
