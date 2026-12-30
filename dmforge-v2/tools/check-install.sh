#!/usr/bin/env bash
# Does this copy of the app install? Does what the Dockerfile does, without Docker: takes only the files it copies, builds, starts the
# server on an empty database and asks for its pages. release.sh runs it on a clean copy before anything is published.
#
#   tools/check-install.sh <folder with a clean copy of dmforge-v2>
set -euo pipefail
from="$(cd "$1" && pwd)"; work="$(mktemp -d)"; pid=""
trap '[ -z "$pid" ] || kill "$pid" 2>/dev/null || true; rm -rf "$work"' EXIT
mkdir -p "$work/src" "$work/app" "$work/data"
cd "$from"
cp package.json package-lock.json build.mjs VERSION "$work/src/"; cp -r src "$work/src/src"
(cd "$work/src" && npm ci --silent --no-audit --no-fund && node build.mjs) || { echo "It does not build."; exit 1; }
# the files the Dockerfile copies out of this folder into the image
grep -E '^COPY server/' Dockerfile | sed -E 's/^COPY //; s/ [^ ]+$//' | tr ' ' '\n' | while read -r f; do cp -r "$f" "$work/app/"; done
cp VERSION "$work/app/"; cp "$work/src/dist/DM-Forge.html" "$work/app/"
port="$(python3 -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1",0)); print(s.getsockname()[1])')"
cd "$work/app"
DMFORGE_TOKEN="only-for-this-check-$RANDOM$RANDOM$RANDOM" DMFORGE_DATA="$work/data" DMFORGE_APP="$work/app/DM-Forge.html" DMFORGE_BIND=127.0.0.1 DMFORGE_PORT="$port" python3 -I dmforge_hosted.py > "$work/log" 2>&1 &
pid=$!
for _ in $(seq 1 40); do curl -fsS -m 2 "http://127.0.0.1:$port/healthz" >/dev/null 2>&1 && ok=1 && break; sleep 0.25; done
[ "${ok:-}" = 1 ] || { echo "It builds but does not start:"; tail -20 "$work/log"; exit 1; }
grep -q "$(cat VERSION)" vdm.html || { echo "vdm.html is not version $(cat VERSION)."; exit 1; }
echo "Installs from a clean copy: $(cat VERSION) builds, starts and is healthy."
