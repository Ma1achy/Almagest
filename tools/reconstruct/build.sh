#!/bin/sh
# The reconstruction shaders turned into C++ and run on a small made-up scene. Needs python3 and clang++. The translator is the one of tools/psf-sampling.
set -e; cd "$(dirname "$0")"; mkdir -p build
python3 wgsl2cpp.py ../../src/shaders/photometric picture-average.wgsl build/taa.gen.hpp average,put_back
python3 - <<'P'
import re
s=open('build/taa.gen.hpp').read()
s=s.replace('static Tex old;','static UTex old;').replace('static Tex next;','static UTex next;').replace('static Tex ','static FTex ').replace('xy()z','xyz')
# a structure before the one that holds it
b=re.search(r'struct RcBall \{.*?\n\};\n',s,re.S)[0]; s=s.replace(b,'').replace('struct RcMotion {',b+'struct RcMotion {')
open('build/taa.gen.hpp','w').write(s)
P
${CXX:-clang++} -std=c++20 -O2 -fno-math-errno -w average.cpp -o build/average
python3 wgsl2cpp.py ../../src/shaders/photometric dust-layers.wgsl build/layers.gen.hpp depths,gains,accumulate,shrink,soften,resolve
python3 - <<'P'
import re
p='build/layers.gen.hpp'; s=open(p).read()
s=re.sub(r'static (?:Tex|Img) (in_l|old|next);',r'static UTex \1;',s); s=re.sub(r'static (?:Tex|Img) ',r'static FTex ',s).replace('xy()z','xyz')
b=re.search(r'struct RcBall \{.*?\n\};\n',s,re.S)[0]; s=s.replace(b,''); m=re.search(r'struct RcMotion \{.*?\n\};\n',s,re.S)[0]; s=s.replace(m,'').replace('struct View {',b+m+'struct View {')
open(p,'w').write(s)
P
${CXX:-clang++} -std=c++20 -O2 -fno-math-errno -w lights.cpp -o build/lights
${CXX:-clang++} -std=c++20 -O2 -fno-math-errno -w split.cpp -o build/split
