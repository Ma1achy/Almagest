#!/usr/bin/env python3
"""Draw feeding pairs on the processor from the shader's own text, one thread: draw-pair.py OUT WIDTH ID... [--old DIR] [--even]
With --old (raw light, table and points of the study's own program, as its kernel gives them) both are compared pixel by pixel. --even: one ray through the middle of each pixel and every step at its middle, where the study was drawn so too. Needs clang++, node, numpy."""
import json, pathlib, re, subprocess, sys
import numpy as np
here = pathlib.Path(__file__).resolve().parent; root = here.parents[3]; a = [x for x in sys.argv[1:] if x != '--even']; old = None
if '--old' in a: i = a.index('--old'); old = pathlib.Path(a[i + 1]); a = a[:i] + a[i + 2:]
out, W, ids = pathlib.Path(a[0]), a[1], a[2:]; out.mkdir(parents=True, exist_ok=True)
subprocess.run([sys.executable, str(root / 'tools/studies/stars/wgsl2cpp/wgsl2cpp.py'), str(here), 'pair.wgsl', str(out / 'pair.gen.hpp'), 'host,View,view'], check=True)
if '--even' in sys.argv:
    f = out / 'pair.gen.hpp'; s = f.read_text()
    for x, y in ((r'(static float fd_rnd\(uint2 p, uint ray, uint k\) \{ return )[^;]*;', r'\g<1>0.5f;'), (r'side = to_u32\(eye\.w\)', 'side = 1u')): s, n = re.subn(x, y, s); assert n == 1, x
    f.write_text(s)
(out / 'pair.cpp').write_text('''#include "%s/tools/studies/stars/wgsl2cpp/rt.hpp"
static inline int3 mk3i(int a,int b,int c){return int3{a,b,c};}
static inline uint2 mk2u(float2 a){return uint2{(uint)a.x,(uint)a.y};}static inline int2 mk2i(float2 a){return int2{(int)a.x,(int)a.y};}
namespace w{static inline float3 cross(float3 a,float3 b){return float3{a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x};}static inline float3 normalize(float3 a){return a/::sqrtf(a.x*a.x+a.y*a.y+a.z*a.z);}static inline float asin(float x){return ::asinf(x);}static inline float acos(float x){return ::acosf(x);}
static inline float3 pow(float3 a,float3 b){return float3{::powf(a.x,b.x),::powf(a.y,b.y),::powf(a.z,b.z)};}}
static std::vector<float> ROWS;static float4 table_texel(uint first,uint i){const float*q=&ROWS[4*(size_t)i];return float4{q[0],q[1],q[2],q[3]};}
#include "pair.gen.hpp"
using namespace w;
int main(int c,char**v){FILE*f=fopen(v[1],"rb");fseek(f,0,SEEK_END);long n=ftell(f);rewind(f);ROWS.resize(n/4);if(fread(ROWS.data(),1,n,f)!=(size_t)n)return 1;fclose(f);int W=atoi(v[3]),H=atoi(v[4]);view.size=float2{(float)W,(float)H};view.focal=atof(v[5]);
 std::vector<float>o((size_t)W*H*4);
 for(int y=0;y<H;y++)for(int x=0;x<W;x++){auto s=host(x,y);float*q=&o[4*((size_t)y*W+x)];q[0]=s.light.x;q[1]=s.light.y;q[2]=s.light.z;q[3]=s.through;}
 f=fopen(v[2],"wb");fwrite(o.data(),4,o.size(),f);fclose(f);}
''' % root)
subprocess.run(['clang++', '-O3', '-ffast-math', '-fno-finite-math-only', '-std=c++20', '-w', str(out / 'pair.cpp'), '-o', str(out / 'pair')], check=True)
light, flow = (str(old / 'eye.light'), str(old / 'flow.u8')) if old else ('-', '-')
subprocess.run(['node', str(root / 'tools/studies/nebular/craft/run.mjs'), '../../stars/compact/pair-rows.ts', str(out), W, light, flow, *ids], check=True)
for n in ids:
    j = json.loads((out / (n + '.json')).read_text()); subprocess.run([str(out / 'pair'), str(out / (n + '.rows')), str(out / (n + '.f32')), str(j['W']), str(j['H']), repr(j['focal'])], check=True); im = np.fromfile(out / (n + '.f32'), np.float32).reshape(j['H'], j['W'], 4); (out / (n + '.rows')).unlink()
    if old:
        o = np.load(old / (n + '.npy')); m, x = o.reshape(-1, 3).mean(0), im[..., :3]; top = np.quantile(o, .99, axis=(0, 1)); d = np.abs(x - o) / np.maximum(top, 1e-300)
        print(n, 'light over the study\'s', (x.reshape(-1, 3).mean(0) / m).round(4), 'mean difference, % of the bright part', (100 * d.mean((0, 1))).round(3), '99 of 100 pixels under', (100 * np.quantile(d, .99, axis=(0, 1))).round(2), flush=True)
    else: print(n, 'done', im[..., :3].max((0, 1)), flush=True)
