#!/bin/sh
# build.sh [source worktree's photoreal dir] [name]: transpile the shader and compile. Needs python3 and clang++ (Linux: apt install clang).
set -e; cd "$(dirname "$0")"; mkdir -p build; N=${2:-march}
python3 wgsl2cpp.py "${1:-../..}/src/shaders/photometric" dust-volume-march.wgsl build/$N.gen.hpp ks_classify,ks_tail,ks_light,ks_dense1,ks_denseN,ks_prim gamer_noise,stellar_emissivity,vt_gas_direct_with_heights,l_froxel,ks_interval,dust_shear,gamer_phi,vt_gas_at
[ -n "$CAP" ] && sed -i.bak "s/DV_MAX_STEPS = 1024u/DV_MAX_STEPS = ${CAP}u/" build/$N.gen.hpp
sed -i.bak "s/^.*KS_WALK.*= *true.*$/#define KS_WALK (u_acc.walk.x > 0.0f)/" build/$N.gen.hpp
W=$(grep -c "vec4.*walk\|float4 walk" build/$N.gen.hpp || true)
[ "$W" -gt 0 ] && S='-DWALK_SET=u_acc.walk=float4{s.w[0],s.w[1],s.w[2],s.w[3]};' || S='-DWALK_SET=;'
${CXX:-clang++} -std=c++20 -O2 -fno-math-errno -ffp-contract=fast -w "-DGEN=\"build/$N.gen.hpp\"" "$S" march.cpp -o build/$N
