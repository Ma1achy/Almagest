#!/bin/zsh
# the rest of the CPU list, detached so that a closed session does not end it: shader check, second half of the picture pairs, unit tests
S="$LAB/tmp/bakeoff/nebulae/scratch"
for k in 1 2 3; do zsh "$S/run.sh" g8 wgsl8 npm run compile:wgsl; grep -q "modules compiled" "$S/wgsl8.txt" && break; done
zsh "$S/pic.sh" g8 now 1 360 3 ALL=0
LINES_OUT=60 zsh "$S/run.sh" g8 unit8 node_modules/.bin/vitest run --maxWorkers 1 tests/unit/hii-light.test.ts tests/unit/nebula-causes.test.ts tests/unit/nebula-front.test.ts tests/unit/dust-field.test.ts tests/unit/step-rewrites.test.ts
