#!/usr/bin/env python3
"""Draw a black hole with its disc on the processor from the shaders' own text and the engine's own layer (dump.ts): gas store, march and the read of the layer.
draw.py OUT WIDTH ABOVE DISTANCE FOV_HIGH [threads=3] [none|band|net]     needs clang++ and node. Writes OUT/light.f32 (linear screen colours as an eye sees them, share let through) and counts reads."""
import json, pathlib, re, subprocess, sys, time
import numpy as np
here = pathlib.Path(__file__).resolve().parent; root = here.parents[1]; out = pathlib.Path(sys.argv[1]); threads = sys.argv[6] if len(sys.argv) > 6 else '3'; out.mkdir(parents=True, exist_ok=True)
subprocess.run([str(root / 'node_modules/.bin/esbuild'), str(here / 'dump.ts'), '--bundle', '--platform=node', '--format=esm', '--loader:.wgsl=text', '--log-level=error', f'--outfile={out}/dump.mjs'], check=True, cwd=root)
subprocess.run(['node', str(out / 'dump.mjs'), str(out), *sys.argv[2:6], sys.argv[7] if len(sys.argv) > 7 else 'none'], check=True, cwd=root); d = json.loads((out / 'dump.json').read_text())
C = str(root / 'tools/transport-split/wgsl2cpp.py')
for name, want in (('fill', 'store_fill,Fill,fill,made'), ('march', 'bent,View,view' + (',Bent,bent_sky,FsView,fs_view' if d['sky'] else '')), ('look', 'hole_look,Hole,hole')):
    subprocess.run([sys.executable, C, str(out), f'{name}.wgsl', str(out / f'{name}.gen.hpp'), want, *(['one,hole_disc_at,hole_disc_most'] if name == 'march' else [])], check=True, stdout=subprocess.DEVNULL)
    t = (out / f'{name}.gen.hpp').read_text().replace('namespace w{', f'namespace w{{ namespace {name}_{{', 1) + '}\nnamespace %s_ = w::%s_;\n' % (name, name)
    # A struct made by its name: braces in C++.
    for n in re.findall(r'^struct (\w+) \{', t, re.M):
        i = 0
        while (m := re.compile(r'\b%s\(' % n).search(t, i)):
            j, deep = m.end(), 1
            while deep: deep += {'(': 1, ')': -1}.get(t[j], 0); j += 1
            t = t[:m.end() - 1] + '{' + t[m.end():j - 1] + '}' + t[j:]; i = m.end()
    (out / f'{name}.gen.hpp').write_text(t.replace('static long N_', 'static thread_local long N_').replace('static Img out_seen;', 'static ImgU out_seen;'))
(out / 'draw.cpp').write_text('''#include "%s/tools/transport-split/rt.hpp"
#include <thread>
#include <atomic>
static inline int2 mk2i(float2 a){return __builtin_convertvector(a,int2);}static inline uint2 mk2u(uint2 a){return a;}
namespace w{static inline float3 cross(float3 a,float3 b){return float3{a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x};}static inline float3 normalize(float3 a){return a/::sqrtf(a.x*a.x+a.y*a.y+a.z*a.z);}
static inline float asin(float x){return ::asinf(x);}static inline float acos(float x){return ::acosf(x);}static inline float inverseSqrt(float x){return 1/::sqrtf(x);}
static inline int2 clamp(int2 x,int2 a,int2 b){return min(max(x,a),b);}
static inline uint16_t f2h(float f){uint32_t b;memcpy(&b,&f,4);uint32_t s=b>>16&0x8000;float a=::fabsf(f);if(!(a<65520))return s|0x7bff;if(a<6.103515625e-5f)return s|(uint16_t)::lrintf(a*16777216.f);int e=(int)(b>>23&255)-112;uint32_t m=(b&0x7fffff)+0x1000;if(m&0x800000){m=0;e++;}return s|e<<10|m>>13;}
static inline uint pack2x16float(float2 v){return (uint)f2h(v.x)|(uint)f2h(v.y)<<16;}
struct ImgU{int w=0,h=0;uint4*p=nullptr;};static inline void textureStore(ImgU&t,uint2 a,uint4 v){t.p[(size_t)a.y*t.w+a.x]=v;}static inline uint4 textureLoad(const ImgU&t,int2 a,int){return t.p[(size_t)a.y*t.w+a.x];}}
#include "fill.gen.hpp"
#include "march.gen.hpp"
#include "look.gen.hpp"
static std::vector<char> get(std::string f){FILE*g=fopen(f.c_str(),"rb");if(!g)exit(3);fseek(g,0,SEEK_END);std::vector<char>v(ftell(g)+64);rewind(g);fread(v.data(),1,v.size()-64,g);fclose(g);return v;}
template<class F>static void all(int n,int T,F f){std::atomic<int>k{0};std::vector<std::thread>t;for(int i=0;i<T;i++)t.emplace_back([&]{for(int j;(j=k++)<n;)f(j);});for(auto&x:t)x.join();}
int main(int c,char**v){std::string o=v[1];int W=atoi(v[2]),H=atoi(v[3]),T=atoi(v[4]),X=atoi(v[5]),Y=atoi(v[6]),Z=atoi(v[7]),side=atoi(v[8]);
 auto rows=get(o+"/rows.bin"),table=get(o+"/table.bin"),swept=get(o+"/swept.bin"),ages=get(o+"/ages.bin"),fills=get(o+"/fills.bin"),strips=get(o+"/strips.bin"),head=get(o+"/head.bin"),heats=get(o+"/heats.bin");
 fill_::rows=(float4*)rows.data();march_::rows=(float4*)rows.data();march_::path_table=(float4*)table.data();march_::path_all=(float*)swept.data();march_::slice_age=(float*)ages.data();march_::planck_rows=(float4*)heats.data();
 w::Tex*st[2]={&march_::store_0,&march_::store_1};int nf=(fills.size()-64)/32;
 for(int l=0;l<2;l++){st[l]->ch=4;st[l]->data.assign((size_t)4*(X>>l)*(Y>>l)*Z,0);st[l]->m={{X>>l,Y>>l,Z,st[l]->data.data()}};}
 for(int i=0;i<nf;i++){auto&F=fill_::fill;uint*q8=(uint*)(fills.data()+32*i);F.cells=uint3{q8[0],q8[1],q8[2]};F.slice=q8[3];F.row=q8[4];F.first=q8[5];F.stride=q8[6];int l=F.cells.x==(uint)X?0:1;std::vector<uint>made((size_t)F.stride*F.slice*Z);fill_::made=made.data();
  all(Z,T,[&](int z){for(uint y=0;y<F.slice;y++)for(uint x=0;x<F.cells.x;x++)fill_::store_fill(uint3{x,y,(uint)z});});
  for(int z=0;z<Z;z++)for(uint y=0;y<F.slice;y++)for(uint x=0;x<F.cells.x;x++){uint q=made[(z*F.slice+y)*F.stride+x];float*e=&st[l]->data[4*(((size_t)z*F.cells.y+F.first+y)*F.cells.x+x)];e[0]=w::h2f(q&0xffff);e[1]=w::h2f(q>>16);}}
 fprintf(stderr,"store filled in %%d pieces\\n",nf);march_::store_s.u=1;
 std::vector<uint4>seen((size_t)side*side);march_::out_seen.w=march_::out_seen.h=side;march_::out_seen.p=seen.data();
 int ns=(strips.size()-64)/112;{auto&V=march_::view;float*q=(float*)strips.data();uint*n=(uint*)q;auto v=[&](int i){return float3{q[i],q[i+1],q[i+2]};};V.eye=v(0);V.w=q[3];V.right=v(4);V.h=q[7];V.up=v(8);V.pixel=q[11];V.fwd=v(12);V.reach=q[15];V.step=q[16];V.depth=q[17];V.row=n[18];V.unit=v(20);V.rays=q[23];V.frame=n[24];V.finest=q[25];V.aside=float2{q[26],q[27]};}int sw=march_::view.w,sh=march_::view.h;uint second;memcpy(&second,strips.data()+(ns>1?112+76:76),4);
 %s
 march_::view.first=0;std::atomic<long>rays{0},reads{0},looks{0},lit{0};all(sh,T,[&](int y){long a=march_::N_one,b=march_::N_hole_disc_at,e=march_::N_hole_disc_most,l=0;for(int x=0;x<sw;x++){long b0=march_::N_hole_disc_at,a0=march_::N_one;march_::bent(uint3{(uint)x,(uint)y,0});if(march_::N_hole_disc_at>b0)l++;}rays+=march_::N_one-a;reads+=march_::N_hole_disc_at-b;looks+=march_::N_hole_disc_most-e;lit+=l;});fprintf(stderr,"a texel: rays %%.2f, looks for gas %%.0f; a texel with gas (%%.0f %%%%): reads of gas %%.0f\\n",(double)rays/sw/sh,(double)looks/sw/sh,100.*lit/sw/sh,(double)reads/lit);
 fprintf(stderr,"layer %%d x %%d, %%d passes of %%u rows\\n",sw,sh,ns,second);
 float*h=(float*)head.data();auto&G=look_::hole;G.unit=float3{h[0],h[1],h[2]};G.ball=h[3];G.corner=float2{h[4],h[5]};G.texel=h[6];G.km=h[7];G.used=float2{h[8],h[9]};G.ready=h[10];look_::out_seen=march_::out_seen;
 std::vector<float>p((size_t)W*H*4),far((size_t)W*H);for(int y=0;y<H;y++)for(int x=0;x<W;x++){auto q=look_::hole_look(uint2{(uint)x,(uint)y});float*e=&p[((size_t)y*W+x)*4];e[0]=q.light.x;e[1]=q.light.y;e[2]=q.light.z;e[3]=q.through;far[(size_t)y*W+x]=q.dist;}
 {FILE*k=fopen((o+"/dist.f32").c_str(),"wb");fwrite(far.data(),4,far.size(),k);fclose(k);}
 FILE*g=fopen((o+"/light.f32").c_str(),"wb");fwrite(p.data(),4,p.size(),g);fclose(g);}
''' % (root, '''{auto b=get(o+"/bent.bin"),k=get(o+"/sky.bin");float*q=(float*)b.data();auto&B=march_::bent_sky;B.x=float3{q[0],q[1],q[2]};B.k=q[3];B.y=float3{q[4],q[5],q[6]};B.z=float3{q[8],q[9],q[10]};memcpy(&march_::fs_view,k.data(),16);}''' if d['sky'] else ''))
subprocess.run(['clang++', '-O2', '-std=c++17', '-w', str(out / 'draw.cpp'), '-o', str(out / 'draw')], check=True)
side = next(s for s in (512, 1024, 1536) if s >= min(1536, max(np.fromfile(out / 'head.bin', np.float32)[8:10]))); t = time.time()
subprocess.run([str(out / 'draw'), str(out), str(d['width']), str(d['height']), threads, *map(str, d['cells']), str(side)], check=True)
a = np.fromfile(out / 'light.f32', np.float32).reshape(d['height'], d['width'], 4); a[..., :3] /= np.exp(np.array(d['off'], np.float32)); a.tofile(out / 'light.f32'); print('drawn in', round(time.time() - t), 's; finite', bool(np.isfinite(a).all()))
