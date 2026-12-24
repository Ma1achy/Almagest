#!/bin/zsh
# run.sh LABEL [TREE]: face-on column statistics
D="${0:a:h}"; J4="${SPECTRUM_OUT:?a folder for results}"; T="${2:-${0:a:h:h:h:h}}"
cd "$T"; cp "$D/faceon.ts.txt" tests/unit/tmp-faceon.test.ts
OUT="$J4/$1.f32" npx vitest run tests/unit/tmp-faceon.test.ts > "$J4/$1.log" 2>&1; rm tests/unit/tmp-faceon.test.ts; grep -E "Tests|rror" "$J4/$1.log"
/opt/anaconda3/envs/four/bin/python "$D/stats.py" "$J4/$1.f32" 20 "$J4/$1.png"
