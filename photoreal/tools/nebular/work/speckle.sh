#!/bin/zsh
# speckle in thin dust: the same 90 px window with one quarter of the step, and with four times the rays
S="$LAB/tmp/bakeoff/nebulae/scratch"
W=(ALL=1 CROP=.1,.12,.25)
zsh "$S/pic.sh" g8 all.base 1 90 3 $W
zsh "$S/pic.sh" g8 all.step 1 90 3 $W STEP=.25
zsh "$S/pic.sh" g8 all.rays 1 90 12 $W
