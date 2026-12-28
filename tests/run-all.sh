#!/bin/bash
# Regresi penuh pada DB tempatan BAHARU. Suite dibahagi kepada kumpulan bebas yang berjalan serentak;
# setiap kumpulan ada pangkalan data, Worker dan pelayan mock sendiri (port berasingan).
# Guna: bash tests/run-all.sh   (perlu .dev.vars dengan nilai mock; lihat docs/DEPLOY.md seksyen "Ujian tempatan")
set -u
export NODE_NO_WARNINGS=1
cd "$(dirname "$0")/.."
LOG=${TMPDIR:-/tmp}/etakmir-test; rm -rf "$LOG"; mkdir -p "$LOG"
PIDS=(); trap 'kill "${PIDS[@]}" 2>/dev/null; for d in a b c d; do pkill -f "persist-to $LOG/$d" 2>/dev/null; done' EXIT
for f in db/schema.sql db/seed.sql tests/fixtures/members-ujian.sql; do npx wrangler d1 execute etakmir --local --persist-to "$LOG/asas" --file "$f" >/dev/null 2>&1 || { echo "Gagal muat $f"; exit 1; }; done

# kumpulan <nama> <offset port> <EMAIL_PROVIDER> <suite...>
kumpulan() {
  local n=$1 o=$2 em=$3; shift 3
  local P=$((8800 + o)) fail=0
  cp -r "$LOG/asas" "$LOG/$n"
  export BASE=http://127.0.0.1:$P D1_STATE="$LOG/$n" MOCK_PORT=$((P + 1)) MOCK_BC_PORT=$((P + 2)) MOCK_EMAIL_PORT=$((P + 3))
  node tests/mock-google.mjs > "$LOG/$n-google.log" 2>&1 & local a=$!
  node tests/mock-bayarcash.mjs > "$LOG/$n-bayarcash.log" 2>&1 & local b=$!
  node tests/mock-email.mjs > "$LOG/$n-emel.log" 2>&1 & local c=$!
  npx wrangler dev --local --port $P --inspector-port $((P + 4)) --ip 127.0.0.1 --test-scheduled --persist-to "$LOG/$n" \
    --var "DRIVE_MOCK_URL:http://127.0.0.1:$MOCK_PORT" --var "BAYARCASH_MOCK_URL:$(grep -oP '^BAYARCASH_MOCK_URL=\K.*' .dev.vars | tr -d '"' | sed "s/:8791/:$MOCK_BC_PORT/")" \
    --var "EMAIL_MOCK_URL:http://127.0.0.1:$MOCK_EMAIL_PORT" --var "EMAIL_PROVIDER:$em" > "$LOG/$n-worker.log" 2>&1 & local w=$!
  for i in $(seq 1 60); do curl -s "$BASE/api/health" >/dev/null && break; sleep 0.5; done
  for t in "$@"; do
    local f=tests/$t.test.mjs; [ -f "$f" ] || f=tests/$t.mjs
    if node "$f" > "$LOG/$n-$t.log" 2>&1; then echo "LULUS  $t: $(grep -E '^LULUS' "$LOG/$n-$t.log" | tail -1)"; else echo "GAGAL  $t"; tail -30 "$LOG/$n-$t.log"; fail=1; fi
  done
  kill $a $b $c $w 2>/dev/null
  return $fail
}
FAIL=0
kumpulan a 0 mock fasa2 fasa3 fasa4 fasa5 fasa6 fasa7 fasa8 fasa9 pentest & PIDS+=($!)
kumpulan b 10 mock fasa2 fasa3 fasa4 laman drive emel borang & PIDS+=($!)
kumpulan d 30 mock google alat fasa0 fasa1 & PIDS+=($!)
kumpulan c 20 "" gmail separa kewangan penyata migrasi & PIDS+=($!)
for p in "${PIDS[@]}"; do wait "$p" || FAIL=1; done
for f in public/js/*.js public/js/views/*.js src/*.js src/lib/*.js src/routes/*.js alat/*/sumber/*.js; do node --check "$f" 2>/dev/null || { echo "SINTAKS $f"; FAIL=1; }; done
[ $FAIL -eq 0 ] && echo "SEMUA LULUS" || echo "ADA KEGAGALAN (log: $LOG)"
exit $FAIL
