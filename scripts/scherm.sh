#!/bin/bash
# Test schermen in een echte browser, elk met een eigen lege database, allemaal tegelijk. Toont alleen fouten, tenzij ALLES=1.
# Gebruik: scripts/scherm.sh [rollen-pc rollen-tel rondes-pc rondes-tel offerte-pc offerte-tel tickets-pc uitleg-pc]
# Schermafdrukken en uitvoer komen in $UIT (standaard /tmp/bor-scherm).
cd "$(dirname "$0")/.." || exit 1
export UIT=${UIT:-/tmp/bor-scherm} NODE_PATH=${NODE_PATH:-$(npm root -g)}; mkdir -p "$UIT"
[ $# = 0 ] && set -- rollen-pc rollen-tel rondes-pc rondes-tel
port=${POORT:-3700}; pids=()
for t in "$@"; do
  port=$((port + 1)); n=${t%-*} k=${t##*-} u=http://localhost:$port/
  rm -f "$UIT/$t".db*
  case $n in rondes) a=("$u" "$k");; uitleg) a=("$u");; *) a=(server "$u" "$k");; esac
  ( HOOFD=$(printf sam@test.nl | sha256sum | cut -c1-64) OPEN_REGISTRATION=0 DB_PATH="$UIT/$t.db" PORT=$port timeout 100 node --disable-warning=ExperimentalWarning server/index.js >/dev/null 2>&1 & s=$!
    sleep 1.5; timeout 90 node "scripts/scherm/$n.cjs" "${a[@]}" >"$UIT/$t.txt" 2>&1; echo "uit $?" >>"$UIT/$t.txt"; kill $s 2>/dev/null ) & pids+=($!)
done
wait "${pids[@]}"; fout=0
for t in "$@"; do
  if grep -qE 'FOUT|STOP|STUK|DICHT|KAPOT' "$UIT/$t.txt" || ! grep -q '^uit 0' "$UIT/$t.txt"; then fout=1; echo "MIS $t"; grep -E 'FOUT|STOP|STUK|DICHT|KAPOT|Error|^uit' "$UIT/$t.txt" | cut -c1-300 | head -8; else echo "goed $t"; fi
  [ "$ALLES" ] && cut -c1-300 "$UIT/$t.txt"
done; exit $fout
