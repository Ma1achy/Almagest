#!/bin/sh
# Quick look: sh look.sh a,b,c [cols] [width] [more draw.ts options]. Small pictures into out/t, one sheet out/s.png
n=$1; c=${2:-2}; w=${3:-900}; [ $# -ge 3 ] && shift 3 || shift $#
o="--book scenes.ts --scale 0.4 --spp 2 --n 512 --out out/t --threads 2 $*"; a=$(echo "$n" | tr , '\n' | awk 'NR%2' | paste -sd,); b=$(echo "$n" | tr , '\n' | awk 'NR%2==0' | paste -sd,)
(node ../land-kinds/draw.ts "$a" $o; ) 2>&1 | grep -vE '^$|"sec"' | cut -c1-140 & [ -n "$b" ] && node ../land-kinds/draw.ts "$b" $o 2>&1 | grep -vE '^$|"sec"' | cut -c1-140; wait
python3 ../land-kinds/sheet.py out/s.png "$c" "$w" $(echo "$n" | tr , '\n' | sed 's#\(.*\)#out/t/\1.png#')
