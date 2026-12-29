#!/bin/zsh
# run.sh SNAP NAME CMD..: a CPU job in a frozen copy, in the queue; output in scratch/NAME.txt
S="$LAB/tmp/bakeoff/nebulae/scratch"; export TMPDIR="$LAB/tmp/tmpdir"; cd "$S/../shoot/$1/photoreal" || exit 1; O="$S/$2.txt"; shift 2
zsh "$LAB/tmp/cpulock.sh" perl -e 'alarm shift; exec @ARGV' 590 nice "$@" </dev/null > "$O" 2>&1; echo "exit $?"; tail -${LINES_OUT:-25} "$O" | cut -c1-900
