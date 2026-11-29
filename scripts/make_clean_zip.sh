#!/bin/sh
set -eu
repo_dir=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
output=${1:-"${TMPDIR:-/tmp}/vakilvaani-source.zip"}
mkdir -p "$(dirname -- "$output")"
cd "$repo_dir"
zip -qr "$output" . \
  -x '.git/*' 'node_modules/*' 'dist/*' 'dist-ssr/*' '.DS_Store' '*/.DS_Store' \
     '.Rhistory' '*/.Rhistory' '__MACOSX/*' '*/__MACOSX/*' '*.zip'
printf 'Created %s\n' "$output"
