#!/bin/bash
# try-all.sh WORK [views]: the standard quarter-size check of each view, one after another, with the full-size picture's level of detail.
W=$1; shift; d=$(cd "$(dirname "$0")" && pwd); declare -A E=([globe]="0 .0194" [globe-half]=".3 .0194" [hurricane]="0 .039" [towers]=".4 .025" [plane]=".1 .036" [ground]=".5 .047")
for v in ${@:-globe globe-half hurricane towers plane ground}; do "$d/try.sh" "$W" $v q-$v ${E[$v]} --scale 0.25 --frames 16 --mean 1 --count --over "${OVER:-{\"footprint\":0.25\}}" $MORE 2>&1; done
