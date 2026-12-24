#!/bin/bash
# finals.sh WORK [views]: every view at full size beside its reference. Long: minutes a picture in the software driver.
W=$1; shift; d=$(cd "$(dirname "$0")" && pwd); declare -A E=([globe]="0 .0194" [globe-half]=".3 .0194" [hurricane]="0 .039" [towers]=".4 .025" [plane]=".1 .036" [ground]=".5 .047")
for v in ${@:-globe globe-half hurricane towers plane ground}; do set -- ${E[$v]}; node "$d/shot.mjs" "$W" $v --frames 32 --mean 12 --count --out f-$v | grep -v 'status of 404'; python3 "$d/compare.py" "$W/c192/ref-$v.lin" "$W/f-$v.lin" "$W/f-$v" --ev $1 --px $2; done
