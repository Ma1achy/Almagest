#!/bin/zsh
# snap.sh NAME: freeze the working sources for pictures, so edits do not reach a running capture.
S="$LAB/rosse-worktrees/exp-nebulae"; D="$LAB/tmp/bakeoff/nebulae/shoot/$1"
mkdir -p "$D"
rsync -a --delete --exclude node_modules --exclude dist --exclude '.env*' --exclude .git --exclude test-results "$S/" "$D/"
ln -sfn "$S/photoreal/node_modules" "$D/photoreal/node_modules"
[ -e "$S/node_modules" ] && ln -sfn "$S/node_modules" "$D/node_modules"; true
