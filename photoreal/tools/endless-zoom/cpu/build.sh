#!/bin/sh
# build.sh ONE_WORLD_PHOTOREAL OUT: one-world's shaders and sky, with the zoom's march
set -e; T=$(cd "$(dirname "$0")" && pwd); O=$1/tools/objects/one-world/cpu; N=$1/tools/nebula-shapes
sh "$O/build.sh" "$2.plain"; python3 "$T/patch.py" "$O/sky.cpp" "$2.cpp"
clang++ -std=c++20 -O3 -march=native -fno-math-errno -ffp-contract=fast -w -I"$N" "-DGEN=\"$2.plain.gen.hpp\"" "$2.cpp" -o "$2"
