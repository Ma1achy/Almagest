#!/bin/zsh
# run.sh <script.js> '<json>' ... from photoreal/. One lock hold, at most 15 minutes.
export CC_OUT="${CC_OUT:-$LAB/tmp/bakeoff/closure-cache}" 
export TMPDIR="$CC_OUT/tmp"; mkdir -p "$TMPDIR"
exec zsh "$LAB/tmp/gpulock.sh" perl -e 'alarm shift; exec @ARGV' 880 node tools/closure-cache/run.mjs "$@"
