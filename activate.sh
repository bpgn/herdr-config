#!/bin/sh
set -eu
src=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd -P)
target="$HOME/.herdr/config"
default="$HOME/.config/herdr-app"
if [ -L "$default" ] && [ "$(readlink "$default")" = "$target" ]; then
  echo "Already linked to $target"
  exit 0
fi
if pgrep -x Herdr >/dev/null || pgrep -x herdr-app >/dev/null; then
  echo "Quit Herdr with Cmd-Q before activating." >&2
  exit 1
fi
for dir in "$target" "$default"; do
  if [ ! -d "$dir" ] || [ -L "$dir" ] || [ -e "$dir/.git" ]; then
    echo "Unexpected existing setup at $dir. Stopping." >&2
    exit 1
  fi
done
test -z "$(git -C "$src" status --porcelain)" || { echo "Commit changes first."; exit 1; }
for item in mods/file-editor mods/editor-links mods/file-explorer mods/git-panel \
  mods/git-diff mods/project-search mods/automations mods/sheet-tabs-powertools \
  mods/chat mods/new-chat mods/chat-agents mods/chat-side mods/chat-menu \
  mods/fullscreen-shortcut layouts/main-edited.json keys.json; do
  diff -qr "$target/$item" "$src/$item" || { echo "Review changes in $item first."; exit 1; }
done
cmp "$default/keys.json" "$src/keys.json"
backup=$(mktemp -d "$HOME/.herdr/backup.XXXXXXXX")
echo "Backups in $backup"
stage="$backup/new"
git clone -q --no-local "$src" "$stage"
git -C "$stage" remote remove origin
for item in shared.json view.json window.json windows.json seen.json data layouts/.state; do
  if [ -e "$default/$item" ]; then cp -R "$default/$item" "$stage/$item"; fi
done
mkdir -p "$stage/layouts/.state"
if [ -f "$target/layouts/.state/main-edited.json" ]; then
  cp "$target/layouts/.state/main-edited.json" "$stage/layouts/.state/"
fi
rollback() {
  if [ -d "$backup/default" ] && [ ! -e "$default" ]; then mv "$backup/default" "$default"; fi
  if [ -d "$backup/config" ]; then
    if [ -d "$target" ]; then mv "$target" "$stage"; fi
    mv "$backup/config" "$target"
  fi
}
trap rollback EXIT
trap 'exit 1' HUP INT TERM
mv "$target" "$backup/config"
mv "$stage" "$target"
mv "$default" "$backup/default"
ln -s "$target" "$default"
trap - EXIT HUP INT TERM
echo "Open Herdr and choose main-edited with Ctrl-Shift-L."
