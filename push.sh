#!/bin/sh
# publish the current version from package.json to npm. Publishes from a copy
# with symlinks resolved, as npm leaves them out. Arguments are passed on to
# npm publish, e.g. ./push.sh --dry-run
set -e
cd "$(dirname "$0")"

BUILD=$(mktemp -d)
BIN=$(mktemp -d)
trap 'rm -rf "$BUILD" "$BIN"' EXIT
cp -rL package.json LICENSE $(node -p "require('./package.json').files.join(' ')") "$BUILD"/

# npm ignores a custom browser command and always calls xdg-open, so shadow it
# with the script that shows the login url as a qr code
ln -s "$HOME/bin/qr-browser" "$BIN/xdg-open"
export PATH="$BIN:$PATH"

npm whoami > /dev/null 2>&1 || npm login
cd "$BUILD"
npm publish --access public "$@"
