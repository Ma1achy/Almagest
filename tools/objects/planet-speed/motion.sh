#!/bin/bash
# motion.sh WORK VIEW TO_JSON EV PX: 24 moving frames, then the last one beside a settled still from the same place, at quarter size.
W=$1; v=$2; to=$3; ev=$4; px=$5; d=$(cd "$(dirname "$0")" && pwd); O=${OVER:-'{"footprint":0.25}'}
node "$d/shot.mjs" "$W" $v --scale 0.25 --frames 24 --to "$to" --keep 22,23 --over "$O" --out m-$v | grep -v 'status of 404'
node "$d/shot.mjs" "$W" $v --scale 0.25 --frames 16 --mean 1 --view "$to" --over "$O" --out s-$v | grep -v 'status of 404'
python3 "$d/compare.py" "$W/s-$v.lin" "$W/m-$v-023.lin" "$W/m-$v" --ev $ev --px $px
