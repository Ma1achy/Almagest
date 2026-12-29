#!/bin/zsh
# snap.sh NAME : frozen copy of next's HEAD
B="$LAB/tmp/bakeoff/nebulae"; D="$B/shoot/$1"; rm -rf "$D"; mkdir -p "$D"
git -C "$B/next" archive HEAD | tar -x -C "$D"
ln -s "${ROSSE_MODULES:?set it to a node_modules folder}" "$D/photoreal/node_modules"
