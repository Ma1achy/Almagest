#!/bin/bash
# try.sh WORK VIEW TAG EV PX [shot options]: draw, compare, print. Stops if the drawing fails, so an old picture is never compared.
set -o pipefail; W=$1; v=$2; t=$3; ev=$4; px=$5; shift 5; cd "$(dirname "$0")"
timeout 280 node shot.mjs "$W" "$v" --out "$t" "$@" 2>&1 | { grep -v 'status of 404' || true; } | cut -c1-1200 || { echo "$v: drawing failed"; exit 1; }
python3 compare.py "$W/c192/ref-$v.lin" "$W/$t.lin" "$W/$t" --ev "$ev" --px "$px"
