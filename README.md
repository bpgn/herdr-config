# Personal Herdr configuration

Run ./activate.sh from the prepared checkout once with Herdr closed. It backs up both existing folders under ~/.herdr/backup.*, installs an independent Git checkout at ~/.herdr/config and links ~/.config/herdr-app to it. The backup contains local state and should stay private.

Work in ~/.herdr/config after activation. Open Herdr and select main-edited with Ctrl-Shift-L. The current window state is kept locally. To switch from the command line while the app is running, use:

    ./launch.sh do layout.switch '{"name":"main-edited"}'

The layout uses the Herdr Power Tools editor, explorer, Git, diff, and search mods, herdr-chat, herdr-automations, and the fullscreen shortcut. See AGENTS.local.md for details.

Add personal mod directories, layouts and themes to the allowlist in .gitignore. Check git status before committing. Herdr writes its own defaults and runtime files on launch. Keep these out of Git.

To restore the original folders, quit Herdr, verify ~/.config/herdr-app is the link created here, unlink it, move ~/.herdr/config aside, then move the backup's config and default directories back to ~/.herdr/config and ~/.config/herdr-app respectively.
