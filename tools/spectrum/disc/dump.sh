#!/bin/zsh
# dump.sh LABEL TREE
D="${0:a:h}"; J4="${SPECTRUM_OUT:?a folder for results}"; cd "$2"; cp "$D/dump.ts.txt" tests/unit/tmp-dump.test.ts; OUT="$J4/d-$1" npx vitest run tests/unit/tmp-dump.test.ts 2>&1 | grep -E "Tests|rror"; rm tests/unit/tmp-dump.test.ts
