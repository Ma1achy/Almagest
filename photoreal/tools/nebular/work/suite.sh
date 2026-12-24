#!/bin/zsh
# suite.sh SNAP: the whole unit suite in six parts, each its own turn in the CPU queue
B="$LAB/tmp/bakeoff/nebulae"; export TMPDIR="$LAB/tmp/tmpdir"; cd "$B/shoot/$1/photoreal"
for k in 1 2 3 4 5 6 7 8 9 10; do zsh "$LAB/tmp/cpulock.sh" perl -e 'alarm shift; exec @ARGV' 595 nice node_modules/.bin/vitest run tests/unit --shard=$k/10 --maxWorkers 1 > "$B/scratch/suite-$1-$k.txt" 2>&1; echo "part $k"; grep -a "Test Files\|Tests \|FAIL\|AssertionError\|Timeout" "$B/scratch/suite-$1-$k.txt" | sort | uniq | cut -c1-200; done
