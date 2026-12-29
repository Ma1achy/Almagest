#!/bin/zsh
# schedule.sh: run schedule.mts (needs no GPU, under a second)
cd "${0:h}/../.."; o="${TMPDIR:-/tmp}/schedule-$$.mjs"
npx --no-install esbuild tools/inside-shells/schedule.mts --bundle --platform=node --format=esm --loader:.wgsl=text --log-level=error --outfile="$o" && node "$o"; rm -f "$o"
