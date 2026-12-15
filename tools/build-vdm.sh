#!/usr/bin/env bash
# Builds vdm (the vdm/ folder beside dmforge-v2/ in the monorepo) and puts the finished single file where the server serves it at /vdm
# (dmforge-v2/server/vdm.html). The release branch holds only dmforge-v2, so the ready-made file is what travels to the server.
# Run it from anywhere in the monorepo before a release that should carry a newer vdm; release.sh refuses to release a stale file.
set -euo pipefail
here="$(cd "$(dirname "$0")/.." && pwd)"
repo="$(cd "$here/.." && pwd)"
[ -f "$repo/vdm/build.mjs" ] || { echo "vdm/ was not found next to dmforge-v2/ (is this the monorepo?)" >&2; exit 1; }
( cd "$repo/vdm" && node build.mjs )
cp "$repo/vdm/dist/vdm.html" "$here/server/vdm.html"
echo "vdm $(cat "$repo/vdm/VERSION") -> dmforge-v2/server/vdm.html ($(wc -c < "$here/server/vdm.html") bytes)"
