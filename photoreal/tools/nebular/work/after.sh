#!/bin/zsh
# GPU pairs once the shader check of the same shaders has passed
B="$LAB/tmp/bakeoff/nebulae"; for i in {1..720}; do [ -f "$B/scratch/wgsl8.txt" ] && grep -q "modules compiled" "$B/scratch/wgsl8.txt" && break; sleep 15; done
grep -q "modules compiled, 0 faults" "$B/scratch/wgsl8.txt" || { echo "shader check did not pass"; tail -5 "$B/scratch/wgsl8.txt" | cut -c1-1500; exit 1; }
sleep 5; grep -q "Never compiled\|never ran" "$B/scratch/wgsl8.txt" && { grep "Never compiled\|never ran" "$B/scratch/wgsl8.txt"; exit 1; }
SNAP=g9 zsh "$B/scratch/gpu3.sh" p3n0 c3 p3n1 p3n2
