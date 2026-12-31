#!/usr/bin/env bash
# Publishes the committed app as a release: the server (update.sh) follows the dmforge-release branch and installs
# whatever is pushed to it within a minute. Run this after the tests pass and the work is committed.
#
#   tools/release.sh
#
# dmforge-release holds only the dmforge-v2 folder (the app itself) as the root, so the server downloads just that.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
# the ready-made vdm file travels with the app (the release branch holds only dmforge-v2): rebuild it so it can never be stale
[ -f vdm/build.mjs ] && bash dmforge-v2/tools/build-vdm.sh
if [ -n "$(git status --porcelain dmforge-v2)" ]; then echo "There are uncommitted changes in dmforge-v2. Commit them first."; exit 1; fi
# the bar at the top lay over the names beside it three times (0.7.1, 0.9.2, 3.0.0): no release without measuring it
[ ! -f vdm/test/bar-e2e.mjs ] || { bar="$(timeout 100 node vdm/test/bar-e2e.mjs 2>&1)" && echo "The top row: nothing lies over anything."; } || { echo "$bar" | tail -20; echo "NOT released: the bar at the top covers something, or the check could not run."; exit 1; }
version="$(tr -d '\n' < dmforge-v2/VERSION)"
[ ! -f vdm/VERSION ] || [ "$(tr -d '\n' < vdm/VERSION)" = "$version" ] || { echo "vdm/VERSION and dmforge-v2/VERSION differ. They are one version."; exit 1; }
git branch -D dmforge-release-tmp >/dev/null 2>&1 || true
git subtree split --prefix=dmforge-v2 -b dmforge-release-tmp >/dev/null
trap 'git branch -D dmforge-release-tmp >/dev/null 2>&1 || true' EXIT
# Build and start it from a clean copy of exactly what is published, the way the server does (Dockerfile). A file that exists only on this
# machine passes every test here and still stops the server from installing: 3.6.0 to 3.8.0 went out like that.
clean="$(mktemp -d)"
trap 'rm -rf "$clean"; git branch -D dmforge-release-tmp >/dev/null 2>&1 || true' EXIT
git archive dmforge-release-tmp | tar -x -C "$clean"
bash "$clean/tools/check-install.sh" "$clean" || { echo "NOT released: $version does not install from a clean copy."; exit 1; }
git push origin dmforge-release-tmp:refs/heads/dmforge-release
echo "Released $version to dmforge-release. The server installs it within about a minute."
