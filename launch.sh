#!/bin/sh
set -eu

config_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
export HERDR_APP_HOME="$config_dir"
exec /opt/homebrew/bin/herdr-app "$@"
