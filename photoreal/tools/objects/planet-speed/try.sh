#!/bin/bash
# try.sh WORK VIEW TAG EV PX [shot options]: draw, compare, print. Several may run side by side, each with its own browser.
W=$1; v=$2; t=$3; ev=$4; px=$5; shift 5; cd "$(dirname "$0")"; timeout 280 node shot.mjs $W $v --out $t "$@" 2>&1 | grep -v 404 | cut -c1-1200; python3 compare.py $W/c192/ref-$v.lin $W/$t.lin $W/$t --ev $ev --px $px
