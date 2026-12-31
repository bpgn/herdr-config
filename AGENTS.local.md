# Local Herdr app notes

After activation, edit `~/.herdr/config`. The default app home links there.
Run commands with:

```sh
HERDR_APP_HOME=~/.herdr/config herdr-app
```

The local `launch.sh` wrapper sets this variable automatically:

```sh
~/.herdr/config/launch.sh
```

Use the same `HERDR_APP_HOME` value for `herdr-app status`, `herdr-app shot`,
`herdr-app check`, and `herdr-app do`.

## User-owned customization

- `mods/file-editor` is the Herdr Power Tools File Editor pane. It edits and
  previews files in a split beside the terminal and binds its commands under
  `mod:file-editor` / `mod:file-editor > Input` in `keys.json`. Its companion
  `editor-links` handler was removed, so terminal Cmd-click links do not open it.
- `layouts/main-edited.json` is the personal main layout. Its Files and Changes
  panels use the shipped `files` and `changes` mods.
- `mods/fullscreen-shortcut` supplies the `fullscreen-shortcut.toggle` command
  bound to `cmd-ctrl-f` in `keys.json`. Its inert block lives in the 8 px
  `work-bottom` spacer of `layouts/main-edited.json`, keeping a live
  `nextCommand()` listener that calls `window.toggle_fullscreen()`.
- `keys.json` binds `cmd-shift-t` to `tab.new` with
  `codex --no-daemon --model enablers/xlarge --approve-for-me`.
- `shared.json` selects `main-edited` as the active layout.
- Removed at the user's request: `branch-changes`, `files-edited`,
  `editor-links`, and `win98`. Herdr may recreate the shipped `win98` mod,
  layout, and theme on its next start; remove them again if they reappear.

## Maintenance rules

- Do not edit the shipped `mods/files`, `mods/changes`, or `layouts/main.json`;
  Herdr restores those files from its embedded defaults.
- When a new Herdr release arrives, keep this directory and run
  `HERDR_APP_HOME="$PWD" herdr-app` so the app can refresh generated defaults
  while preserving personal layouts and mods.
- Herdr rewrites `AGENTS.md`, `gpui-kit.d.ts`, `herdr.d.ts`, `frame/`, and
  `icons/` as part of normal operation. Put lasting local notes in this file.
- Check changed mods with:

  ```sh
  HERDR_APP_HOME="$PWD" herdr-app check mods/fullscreen-shortcut
  HERDR_APP_HOME="$PWD" herdr-app check mods/file-editor
  ```

- Live sockets, lock files, and telemetry counters are runtime state and should
  not be copied between app homes.
