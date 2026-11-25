#!/usr/bin/env bash
set -euo pipefail

node_major() {
  local detected
  detected="$("$1" -p 'Number(process.versions.node.split(".")[0])' 2>/dev/null | tr -cd '0-9')"
  echo "${detected:-0}"
}

if command -v node >/dev/null 2>&1 && [ "$(node_major "$(command -v node)")" -ge 20 ]; then
  exec "$@"
fi

for candidate in \
  "/Users/liweijian/.nvm/versions/node/v20.19.5/bin" \
  "/opt/homebrew/bin" \
  "/usr/local/bin"
do
  if [ -x "$candidate/node" ] && [ "$(node_major "$candidate/node")" -ge 20 ]; then
    export PATH="$candidate:$PATH"
    exec "$@"
  fi
done

echo "Node.js 20+ is required for this Vite build. Install it with nvm and retry." >&2
exit 1
