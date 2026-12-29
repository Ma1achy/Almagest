#!/bin/sh
# planet_pages.sh ONE_WORLD_PHOTOREAL WORK OUT [w h]: a planet from its whole disc to a coast, along one line of sight. WORK holds one-world's prepared weather, airs and land pages (its README).
# Page k is 4 / 2^k planet radii high. The eye stands 40 radii off: perspective differs from infinity by 1/40 at the limb only.
# First: git apply shots/one-world-far.patch in that checkout (four faults that only show from far away), and sea_floor.py $W/home $W/clean.
set -e; H=$(cd "$(dirname "$0")" && pwd); B=$1/tools/objects/one-world/world; export W=$2; O=$3; w=${4:-1920}; h=${5:-1080}; mkdir -p "$O"; cd "$B"; cp "$H/shots/planet.rec" shots/
for k in ${PAGES:-0 1 2 3 4 5 6 7 8 9 10 11}; do
  n=$(printf %02d $k); [ -s "$O/p_$n.lin" ] && continue; set -- $(python3 -c "
import math; k=$k; R=6.371e6; high=4/2**k; d=40.0; print(high, math.degrees(2*math.atan(high*$w/$h/2/d)))
m=high*R; print(*(['14000:3000'] if m>4e6 else ['11000:2000,%d:2200:7:-20'%max(m*1.1e-3,40)] if m>1.2e5 else ['11000:1200,600:1600:7:-20,%d:1700:7:-20'%max(m*1.2e-3,30)])); print(min(max(m/$h/2,1),3000))")
  target/release/world draw shots/planet.rec pages="$W/clean" out="$O/p_$n.lin" x=7300 y=-22200 alt=254840000 az=0 pitch=-90 w=$w h=$h ss=1 fov=$2 sky=$3 finest=$4 ax=7300 ay=-22200 skykey=z$n shade=${SHADE:-16:512:7:-20,150:640,2600:512} 2>&1 | tail -3
  echo $1 > "$O/p_$n.lin.high"; echo "page $k, $1 radii high"
done
