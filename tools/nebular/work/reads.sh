#!/bin/zsh
S="$LAB/tmp/bakeoff/nebulae/scratch"; W=(ALL=1 CROP=.1,.12,.25)
for d in .02 .008 .003; do zsh "$S/pic.sh" g8 all.read$d 1 90 3 $W READ_DEPTH=$d; done
