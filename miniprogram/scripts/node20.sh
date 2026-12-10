#!/bin/sh
set -eu

node_major() {
  "$1" -p 'Number(process.versions.node.split(".")[0])' 2>/dev/null | tr -cd '0-9'
}

if command -v node >/dev/null 2>&1; then
  major="$(node_major "$(command -v node)")"
  if [ -n "$major" ] && [ "$major" -ge 20 ] && [ "$major" -lt 23 ]; then
    exec "$@"
  fi
fi

for candidate in \
  "/Users/liweijian/.nvm/versions/node/v20.19.5/bin" \
  "/Users/liweijian/.nvm/versions/node/v22.23.2/bin" \
  "/opt/homebrew/bin" \
  "/usr/local/bin"
do
  if [ -x "$candidate/node" ]; then
    major="$(node_major "$candidate/node")"
    if [ -n "$major" ] && [ "$major" -ge 20 ] && [ "$major" -lt 23 ]; then
      PATH="$candidate:$PATH"
      export PATH
      exec "$@"
    fi
  fi
done

echo "Taro 需要 Node.js 20-22。请先安装兼容版本。" >&2
exit 1
