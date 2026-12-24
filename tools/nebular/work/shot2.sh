#!/bin/zsh
# shot2.sh JOBS SECONDS OUTDIR
export TMPDIR="$LAB/tmp/tmpdir"
cd "$LAB/rosse-worktrees/exp-nebulae/photoreal"
S="$LAB/tmp/bakeoff/nebulae/shots"
zsh "$LAB/tmp/gpulock.sh" perl -e 'alarm shift; exec @ARGV' $2 node tools/studies/_neb_capture.mjs "$S/$3" "$S/$1" 2>&1 | cut -c1-200
