#!/bin/zsh
# shot.sh JOBS SECONDS
export TMPDIR="$LAB/tmp/tmpdir"
cd "$LAB/rosse-worktrees/exp-nebulae/photoreal"
S="$LAB/tmp/bakeoff/nebulae/shots"
zsh "$LAB/tmp/gpulock.sh" perl -e 'alarm shift; exec @ARGV' ${2:-400} node tools/studies/_neb_capture.mjs "$S" "$S/$1" 2>&1 | cut -c1-260
