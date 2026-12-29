#!/usr/bin/env python3
"""Draw stars of gas on the processor from the shader's own text, one thread, and hold them to the study's raw light: draw-gas.py OUT ID... --old DIR
DIR has the study's light by channel and its table (ID.npy, ID.light). Its light of black bodies and its two families of lines are compared apart. Needs clang++, node, numpy."""
import json, pathlib, subprocess, sys
import numpy as np
here = pathlib.Path(__file__).resolve().parent; root = here.parents[2]; a = sys.argv[1:]; i = a.index('--old'); old = pathlib.Path(a[i + 1]); a = a[:i] + a[i + 2:]
out, ids = pathlib.Path(a[0]), a[1:]; out.mkdir(parents=True, exist_ok=True)
subprocess.run([sys.executable, str(root / 'tools/transport-split/wgsl2cpp.py'), str(here), 'gas.wgsl', str(out / 'host.gen.hpp'), 'host,View,view'], check=True)
(out / 'host.cpp').write_text('''#include "%s/tools/transport-split/rt.hpp"
static inline int3 mk3i(int a,int b,int c){return int3{a,b,c};}
namespace w{static inline float3 cross(float3 a,float3 b){return float3{a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x};}static inline float3 normalize(float3 a){return a/::sqrtf(a.x*a.x+a.y*a.y+a.z*a.z);}static inline float asin(float x){return ::asinf(x);}static inline float acos(float x){return ::acosf(x);}
static inline float3 pow(float3 a,float3 b){return float3{::powf(a.x,b.x),::powf(a.y,b.y),::powf(a.z,b.z)};}}
static std::vector<float> ROWS;static float4 table_texel(uint first,uint i){const float*q=&ROWS[4*(size_t)i];return float4{q[0],q[1],q[2],q[3]};}
#include "host.gen.hpp"
using namespace w;
int main(int c,char**v){FILE*f=fopen(v[1],"rb");fseek(f,0,SEEK_END);long n=ftell(f);rewind(f);ROWS.resize(n/4);if(fread(ROWS.data(),1,n,f)!=(size_t)n)return 1;fclose(f);int W=atoi(v[3]),H=atoi(v[4]);view.size=float2{(float)W,(float)H};view.focal=atof(v[5]);
 Ball b{};b.dist=atof(v[6]);b.radius=1;b.dir=float3{(float)atof(v[7]),(float)atof(v[8]),(float)atof(v[9])};b.ahead=1;b.at=float2{b.dir.x/-b.dir.z,b.dir.y/-b.dir.z};b.id=0;std::vector<float>o((size_t)W*H*4);
 for(int y=0;y<H;y++)for(int x=0;x<W;x++){auto s=host(b,x,y);float*q=&o[4*((size_t)y*W+x)];q[0]=s.light.x;q[1]=s.light.y;q[2]=s.light.z;q[3]=s.through.y;}
 f=fopen(v[2],"wb");fwrite(o.data(),4,o.size(),f);fclose(f);}
''' % root)
subprocess.run(['clang++', '-O3', '-ffast-math', '-fno-finite-math-only', '-std=c++20', '-w', str(out / 'host.cpp'), '-o', str(out / 'host')], check=True)
def draw(n, H, W, lines):
    subprocess.run(['node', str(root / 'tools/nebular/craft/run.mjs'), '../../stars/compact/gas-rows.ts', str(out), n, str(W), str(H), str(lines), str(old / (n + '.light'))], check=True); j = json.loads((out / (n + '.json')).read_text())
    subprocess.run([str(out / 'host'), str(out / (n + '.rows')), str(out / (n + '.f32')), str(W), str(H), repr(j['focal']), repr(j['far']), *map(repr, j['dir'])], check=True); return np.fromfile(out / (n + '.f32'), np.float32).reshape(H, W, 4)
def held(what, x, o):
    x, o = x.astype(float), o.astype(float)
    if o.max() <= 0: print('   ', what, 'none in the study; ours', x.max()); return
    top = np.quantile(o[o > 0], .99); d = np.abs(np.minimum(x, 4 * top) - np.minimum(o, 4 * top)) / top; c = np.corrcoef(np.minimum(x, 4 * top).ravel(), np.minimum(o, 4 * top).ravel())[0, 1]; print('   ', what, 'light over the study\'s %.4g, alike %.4f, mean difference %.2f %% of the bright part' % (x.mean() / o.mean(), c, 100 * d.mean()), flush=True)
for n in ids:
    o = np.load(old / (n + '.npy')); H, W = o.shape[:2]; plain, both = draw(n, H, W, 0), draw(n, H, W, 1); print(n, W, H); held('black bodies', plain[..., 1], o[..., 1]); np.save(out / (n + '.npy'), np.concatenate([plain, both], -1))
    for c in range(2):
        if o.shape[-1] > 4 + c: held('lines %d' % (c + 1), both[..., c] - plain[..., c], o[..., 3 + c])
    held('let through', plain[..., 3], o[..., -1])
