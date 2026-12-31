# Local Herdr app notes

After activation, edit `~/.herdr/config`. The default app home links there.
Run commands with:

```sh
HERDR_APP_HOME="$HOME/.herdr/config" herdr-app
```

The local `launch.sh` wrapper sets this variable automatically:

```sh
~/.herdr/config/launch.sh
```

Use the same `HERDR_APP_HOME` value for `herdr-app status`, `herdr-app shot`,
`herdr-app check`, and `herdr-app do`.

## User-owned customization

- Herdr Power Tools: `mods/file-editor` + `mods/editor-links` (Cmd-click a
  terminal file path to open the editor pane), `mods/file-explorer` (Files),
  `mods/git-panel` (Changes), `mods/git-diff` (diff/history pane), and
  `mods/project-search` (Search and its 0x0 key listener). Their shortcuts are
  merged in `keys.json`, and `editor-links` is in the layout's root
  `link_handlers`.
- `mods/sheet-tabs-powertools` is a personal clone of `sheet-tabs` with Search
  and Automations panel buttons added. `layouts/main-edited.json` uses it and
  adds `files`, `changes`, `search`, and `automations` to the `panel-body`
  stack plus the 0x0 Search key block.
- Its plus button opens `mods/new-menu-personal`, which shows Codex, Claude
  Code and OpenCode in that order. `programs.json` configures the Codex
  launcher with the xlarge model, high reasoning and approve-for-me.
- Codex and Claude Code in that menu open native herdr-chat tabs through the
  `new-chat` commands. OpenCode remains a terminal launch because herdr-chat
  0.8.0 does not support it. `data/herdr-chat/settings.json` gives Codex chats
  the xlarge model, high reasoning and approve-for-me.
- `herdr-chat` 0.8.0 is installed at `~/.local/share/herdr-chat/current`. Its
  mods are `chat`, `new-chat`, `chat-agents`, `chat-side`, and `chat-menu`;
  `cmd-i` opens the launcher. The layout uses `chat-side` for the agents part
  and `chat-menu` for terminal right-clicks. `hc` templates `claude-chat` and
  `codex-chat` are installed, and the Claude/Codex instruction files contain
  the herdr-chat sub-agent note. Rerun the herdr-chat installer after Herdr
  updates.
- `mods/automations` is the herdr-automations panel. Its CLI is installed at
  `~/.local/bin/herdr-automations`, with the user launchd service installed;
  `~/.config/herdr/plugins/config/dnzzl.automations/automations.yaml` has
  `backend: hc`.
- `mods/fullscreen-shortcut` supplies the `fullscreen-shortcut.toggle` command
  bound to `cmd-ctrl-f` in `keys.json`. Its inert block lives in the 8 px
  `work-bottom` spacer of `layouts/main-edited.json`, keeping a live
  `nextCommand()` listener that calls `window.toggle_fullscreen()`.
- `keys.json` binds `cmd-shift-t` to `new-chat.codex`, opening a Codex chat
  tab with the xlarge model, high reasoning and approve-for-me from
  `data/herdr-chat/settings.json`, plus the Power Tools
  editor/file/search and herdr-chat keys.
- `shared.json` selects `main-edited` as the active layout.
- Removed at the user's request: `branch-changes`, `files-edited`, and
  `win98`. Herdr may recreate the shipped `win98` mod, layout, and theme on its
  next start; remove them again if they reappear.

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
  for m in file-editor editor-links file-explorer git-panel git-diff \
    project-search automations sheet-tabs-powertools chat new-chat \
    chat-agents chat-side chat-menu fullscreen-shortcut; do
    HERDR_APP_HOME="$PWD" herdr-app check "mods/$m"
  done
  ```

- Live sockets, lock files, and telemetry counters are runtime state and should
  not be copied between app homes.
