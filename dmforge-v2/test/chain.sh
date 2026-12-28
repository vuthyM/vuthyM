#!/bin/bash
# The whole browser regression, one suite after another (about 35 minutes). Run it from anywhere:
#   test/chain.sh                      the Classic layout (what everyone has today)
#   DMF_SHELL=cockpit test/chain.sh    the same suites on the Cockpit layout (see test/open-nav.mjs for the little it does to reach pages)
# Results go to $OUT (default /tmp/dmforge-chain): chain.log has one block per suite (exit code, passes, any FAIL lines).
# Build first (node build.mjs): the suites open dist/DM-Forge.html. Hosted suites start their own server on a spare port, so run one chain at a time.
cd "$(dirname "$0")/.." || exit 1
OUT=${OUT:-/tmp/dmforge-chain}; mkdir -p "$OUT"; : > "$OUT/chain.log"
# suites that must not have the nav preload (they set up their own settings or are not about navigation)
NOPRE=" atlaspath75 art76 tablelink80 prefs62 cockpit65 cockpit66 screen68 tome70 tomeshell70 combat55 overview56 palette57 ui29 gap30 update30 resume30 clocks31 loc32 maps33 group35 find36 cast37 safe38 tools39 prep40 sb41 table42 bold43 island44 polish45 fix48 enc48 settings48 seed49 monster50 appears51 "
for t in session combat2 party rename tools24 story25 onboard26 library28 lib30 gap30 update30 resume30 clocks31 loc32 maps33 group35 find36 cast37 safe38 tools39 prep40 sb41 table42 bold43 island44 polish45 showcase ui29 e2e e2e2 generate snapshot claude claudetables helper opfs tidy47 leftoff47 fix48 enc48 settings48 seed49 monster50 appears51 hosted hosted-offline move-settings moveenc54 combat55 overview56 palette57 atlas58 hosted59 server60 slots61 workshop61 workshop-hosted61 workshop62 workshop63 workshop64 prefs62 cockpit65 cockpit66 screen68 tome70 tomeshell70 paths73 atlaspath75 art76 tablelink80; do
  echo "=== $t" >> "$OUT/chain.log"
  PRE="--import ./test/open-nav.mjs"; case "$NOPRE" in *" $t "*) PRE="";; esac
  timeout 600 node $PRE test/$t.mjs > "$OUT/$t.out" 2>&1
  echo "exit $?" >> "$OUT/chain.log"
  grep -c "^PASS" "$OUT/$t.out" >> "$OUT/chain.log"
  grep "^FAIL" "$OUT/$t.out" >> "$OUT/chain.log"
  tail -1 "$OUT/$t.out" >> "$OUT/chain.log"
done
echo "=== core, atlas and server tests" >> "$OUT/chain.log"
node --test test/core.test.mjs test/atlas.test.mjs test/tablelink.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)" >> "$OUT/chain.log"
python3 -I -m unittest discover -s server 2>&1 | tail -3 >> "$OUT/chain.log"
timeout 600 python3 test/update_test.py > "$OUT/update.out" 2>&1; echo "update_test exit $?" >> "$OUT/chain.log"
echo DONE >> "$OUT/chain.log"
