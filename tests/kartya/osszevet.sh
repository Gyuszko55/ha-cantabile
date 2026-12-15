#!/usr/bin/env bash
# A kártya képeinek összevetése egy korábbi változattal (CSS-átalakítás után: pixelre azonos-e).
#   tests/kartya/osszevet.sh [git-ref, alap: HEAD]
# A ref kártyája (a www mappa egészével: 2.9.4-től a polc és a TV külön modulban van) és a munkapéldányé 32-32 képet kap (tests/kartya/ki/, nincs a gitben); az eltérők listája
# és a különbség-képek (ki/kulonbseg/) a végén. Kell: node + playwright-core, chromium, ImageMagick (magick).
set -euo pipefail
GY=$(git -C "$(dirname "$0")" rev-parse --show-toplevel); cd "$GY"
REF=${1:-HEAD}; KI=tests/kartya/ki; K=custom_components/cantabile/www/cantabile-card.js
rm -rf "$KI"; mkdir -p "$KI/kulonbseg"
mkdir -p "$KI/regi-www"; git archive "$REF" "$(dirname "$K")" | tar -x -C "$KI/regi-www"
node tests/kartya/kepek.js "$KI/regi-www/$K" "$KI/regi"
node tests/kartya/kepek.js "$K" "$KI/uj"
elter=0
for f in "$KI"/regi/*.png; do
  n=$(basename "$f"); d=$(magick compare -metric AE "$f" "$KI/uj/$n" "$KI/kulonbseg/$n" 2>&1 || true)
  if [ "$d" != "0" ]; then echo "ELTÉR ($d képpont): $n"; elter=$((elter+1)); else rm -f "$KI/kulonbseg/$n"; fi
done
[ "$elter" = 0 ] && echo "Mind a $(ls "$KI"/regi/*.png | wc -l) kép pixelre azonos ($REF ↔ munkapéldány)." || { echo "$elter kép eltér – lásd $KI/kulonbseg/"; exit 1; }
