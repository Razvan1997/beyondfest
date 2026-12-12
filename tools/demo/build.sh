#!/usr/bin/env bash
# Builds one commit into a folder the always-on demo instance can be started from.
#
#   bash tools/demo/build.sh [commit]          (default: main)
#
# The sources are checked out in a worktree of their own (next to the repository, in ../BeyondFest-demo,
# or in $BF_DEMO_DIR), so the build never contains unfinished work and /health reports the commit that
# really runs. Development (dotnet watch, Vite) keeps running meanwhile: nothing here touches its files.
# The last line printed is APP=<folder>; start it with tools/demo/run.ps1.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
WORK="${BF_DEMO_DIR:-$ROOT/../BeyondFest-demo}"
COMMIT="${1:-main}"
SHA="$(git -C "$ROOT" rev-parse --short=7 "$COMMIT^{commit}")"
SRC="$WORK/src"

mkdir -p "$WORK"
WORK="$(cd "$WORK" && pwd)"
SRC="$WORK/src"

if [ -e "$SRC/.git" ]; then
  git -C "$SRC" checkout --quiet --detach "$SHA"
else
  git -C "$ROOT" worktree add --quiet --detach "$SRC" "$SHA"
fi

# The client's packages are installed again only when the lock file changed.
if ! cmp -s "$SRC/client/package-lock.json" "$WORK/installed-lock.json"; then
  (cd "$SRC/client" && npm ci --prefer-offline --no-audit --no-fund --loglevel=error)
  cp "$SRC/client/package-lock.json" "$WORK/installed-lock.json"
fi

APP="$WORK/app-$(date +%H%M%S)-$SHA"
dotnet publish "$SRC/src/BeyondFest.Server" -c Release -o "$APP" --nologo -v quiet

# The client is built straight into the published server's wwwroot (one origin for /, /api, /hubs).
# BF_ENV_DIR: the build reads the client's .env files from the main copy, where the map key is kept.
rm -rf "$APP/wwwroot"
(cd "$SRC/client" && BF_ENV_DIR="$(cygpath -m "$ROOT/client")" npx vite build --outDir "$(cygpath -m "$APP/wwwroot")" --emptyOutDir --logLevel warn)
test -f "$APP/wwwroot/index.html"

# Older builds are removed; the last three stay (the running one cannot be deleted anyway).
ls -dt "$WORK"/app-* 2>/dev/null | tail -n +4 | while read -r old; do rm -rf "$old" 2>/dev/null || true; done

echo "APP=$(cygpath -m "$APP")"
