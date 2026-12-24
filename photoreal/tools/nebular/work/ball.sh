cd "$LAB/tmp/bakeoff/nebulae/shoot/c7/photoreal/tools/nebular/craft"
O="$LAB/tmp/bakeoff/nebulae/scratch/cpu/ball"
node run.mjs ball.ts "$O"; DIFFUSE=0.15 node run.mjs ball.ts "$O"; DIFFUSE=0.03 node run.mjs ball.ts "$O"
