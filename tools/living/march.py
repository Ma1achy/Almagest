#!/usr/bin/env python3
"""The cloud march of a living planet on the processor, one thread, from the shaders' own text and the engine's own tables (dump.ts): every ray that a view at rest is made of, for a piece of the picture.
march.py OUT VIEW.json X Y W H [grade=usual]     piece in pixels of the cloud planes (half the picture for `usual`). Needs clang++ and node.
Writes OUT/rays.f32: [rays a pixel][H][W][5] light, share let through, distance. Ends with 1 where the rays of one pixel differ by more than a twentieth of their light (median):
such a sky shows its 4 x 4 blocks as scales. In the view docs/ports/port-living-planet.md names it is a hundredth."""
import json, pathlib, re, subprocess, sys
import numpy as np
here = pathlib.Path(__file__).resolve().parent; root = here.parents[1]; out = pathlib.Path(sys.argv[1]).resolve(); X, Y, W, H = map(int, sys.argv[3:7]); grade = sys.argv[7] if len(sys.argv) > 7 else 'usual'
out.mkdir(parents=True, exist_ok=True)
subprocess.run([str(root / 'node_modules/.bin/esbuild'), str(here / 'dump.ts'), '--bundle', '--platform=node', '--format=esm', '--loader:.wgsl=text', '--log-level=error', f'--outfile={out}/dump.mjs'], check=True)
subprocess.run(['node', str(out / 'dump.mjs'), str(out), sys.argv[2], grade], check=True, cwd=root); d = json.loads((out / 'dump.json').read_text())

def texture(label, ch, kind, layers=1, level=0):
    """Last written of each layer, as 32-bit floats."""
    parts = {}
    for t in d['textures']:
        if t['label'] == label and t['level'] == level: parts[t['layer']] = t
    a = [np.fromfile(out / parts[k]['file'], {'half': np.float16, 'unorm': np.uint8, 'snorm': np.int8}[kind]) for k in sorted(parts)[:layers]]
    a = np.concatenate(a).astype(np.float32)
    return (a / 255 if kind == 'unorm' else np.maximum(a / 127, -1) if kind == 'snorm' else a), parts[0]['size'][:2], ch
# The clock stands on a whole step: the earlier of the two states has all the weight.
pages = 4; tex = {'t_sun': (texture('sun', 4, 'half'), 1), 't_mean': (texture('mean', 4, 'half'), 1), 't_phase': (texture('phase', 4, 'half'), 1), 't_block': (texture('billows', 4, 'snorm'), 128),
    't_heights': (texture('cloud heights of two states', 4, 'half', pages), pages), 't_ext': (texture('cloud extinction of two states', 4, 'half', pages), pages), 't_kind': (texture('cloud kind of two states', 4, 'unorm', pages), pages)}
blob, table = [], []
for name, ((a, size, ch), deep) in tex.items(): table.append((name, [(size[0], size[1], deep, sum(len(b) for b in blob))])); blob.append(a)
levels = []
for l in range(1 + max(t['level'] for t in d['textures'] if t['label'] == 'cloud span')):
    a, size, ch = texture('cloud span', 4, 'half', pages, l); levels.append((size[0], size[1], pages, sum(len(b) for b in blob))); blob.append(a)
table.append(('t_span', levels)); np.concatenate(blob).tofile(out / 'textures.f32')

def generate(name, roots):
    t = (out / f'{name}.wgsl').read_text()
    for a, b in (('o_cloud', 'out_cloud'), ('o_where', 'out_where'), ('o_shade', 'out_shade')): t = t.replace(a, b)
    # The compiler reads what stands behind a // as gone: the text is whole lines, so that holds here too.
    (out / f'{name}.in.wgsl').write_text(t)
    subprocess.run([sys.executable, str(root / 'tools/transport-split/wgsl2cpp.py'), str(out), f'{name}.in.wgsl', str(out / f'{name}.gen.hpp'), roots], check=True, stdout=subprocess.DEVNULL)
    g = (out / f'{name}.gen.hpp').read_text()
    for n in re.findall(r'^struct (\w+) \{', g, re.M): g = re.sub(r'(?<![\w.])%s\((?=[^)]*[,(])' % n, f'mk_{n}(', g)
    makers = ''
    for n, b in re.findall(r'^struct (\w+) \{\n(.*?)^\};', g, re.M | re.S):
        f = [x.strip().rstrip(';').rsplit(' ', 1) for x in b.strip().split('\n')]
        if all(' ' not in x[0] and 'Arr' not in x[0] for x in f): makers += f"static inline {n} mk_{n}({', '.join(' '.join(x) + '_' for x in f)}) {{ {n} o; {' '.join(f'o.{x[1]} = {x[1]}_;' for x in f)} return o; }}\n"
    # Values made of a struct come after its maker.
    late = re.findall(r'^static const [^\n]*mk_[^\n]*;\n', g, re.M); g = re.sub(r'^static const [^\n]*mk_[^\n]*;\n', '', g, flags=re.M); makers += ''.join(late)
    last = [m.end() for m in re.finditer(r'^\};\n', g, re.M)][-1]; g = g[:last] + makers + g[last:]
    g = g.replace('Img out_shade', 'Img3 out_shade').replace('namespace w{', f'namespace w{{ namespace {name[6:]}_{{', 1) + '}\nnamespace %s_ = w::%s_;\n' % (name[6:], name[6:]); (out / f'{name}.gen.hpp').write_text(g)
generate('cloud-light', 'light'); generate('cloud-march', 'march')
load = lambda ns, names: '\n'.join(f'{ns}::{n}.ch=4;{ns}::{n}.m={{' + ','.join(f'{{{w},{h},{z},T+{at}}}' for w, h, z, at in m) + '};' for n, m in table if n in names)
used = lambda name: re.findall(r'^static Tex (\w+);', (out / f'{name}.gen.hpp').read_text(), re.M); s = d['set']
(out / 'march.cpp').write_text('''#include "%(root)s/tools/transport-split/rt.hpp"
#include <chrono>
struct Mat34{float4 c[3];const float4&operator[](size_t i)const{return c[i];}};
static inline Mat33 mkm33(float3 a,float3 b,float3 c){return{{a,b,c}};}
static inline int2 mk2i(float2 a){return __builtin_convertvector(a,int2);}static inline uint2 mk2u(uint2 a){return a;}static inline uint2 mk2u(float2 a){return __builtin_convertvector(a,uint2);}
static inline uint3 mk3u(uint2 a,uint b){return uint3{a.x,a.y,b};}static inline int3 mk3i(int2 a,int b){return int3{a.x,a.y,b};}
static inline float4 mk4f(float2 a,float b,float c){return float4{a.x,a.y,b,c};}
namespace w{static inline float3 cross(float3 a,float3 b){return float3{a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x};}static inline float3 normalize(float3 a){return a/::sqrtf(a.x*a.x+a.y*a.y+a.z*a.z);}
static inline float acos(float x){return ::acosf(x);}static inline float step(float a,float b){return b>=a?1.f:0.f;}static inline float3 step(float3 a,float3 b){return float3{step(a.x,b.x),step(a.y,b.y),step(a.z,b.z)};}
static inline float2 textureDim2(const Tex&t,int l){return float2{(float)t.m[l].w,(float)t.m[l].h};}
struct Img3{float2*p=nullptr;int side=0;};static inline void textureStore(Img3&t,uint3 a,float4 v){auto q=[](float x){return ::floorf((x<0?0:x>1?1:x)*255+.5f)/255;};t.p[((size_t)a.z*t.side+a.y)*t.side+a.x]=float2{q(v.x),q(v.y)};}
static inline uint2 textureDimensions(const Tex&t,int l){return uint2{(uint)t.m[l].w,(uint)t.m[l].h};}
static inline float4 textureLoad(const Tex&t,int2 a,uint layer,int l){return fetchT(t,t.m[l],a.x,a.y,(int)layer);}static inline float4 textureLoad(const Tex&t,int2,int){return float4{0,0,0,0};}
static inline float4 textureSampleLevel(const Tex&t,Smp s,float2 uv,float){return bil(t,t.m[0],s,uv.x,uv.y,0);}static inline float4 textureSampleLevel(const Tex&t,Smp s,float2 uv,uint layer,float lod){return textureSampleLevel(t,s,uv,(int)layer,lod);}
static inline float2 textureStoreNone(){return float2{0,0};}static inline void textureStore(Img&t,uint2 a,float4 v){t.p[0]=v;}}
#include "cloud-light.gen.hpp"
#include "cloud-march.gen.hpp"
static std::vector<char> get(std::string f){FILE*g=fopen(f.c_str(),"rb");if(!g){fprintf(stderr,"no %%s\\n",f.c_str());exit(3);}fseek(g,0,SEEK_END);std::vector<char>v(ftell(g)+64);rewind(g);size_t n=fread(v.data(),1,v.size()-64,g);(void)n;fclose(g);return v;}
int main(int c,char**v){std::string o=v[1];int X=atoi(v[2]),Y=atoi(v[3]),W=atoi(v[4]),H=atoi(v[5]),F=%(frames)d,B=%(block)d,side=%(side)d,sl=%(slices)d*4;auto t=get(o+"/textures.f32"),u=get(o+"/frames.bin");const float*T=(const float*)t.data();
 %(light)s
 %(march)s
 march_::s_rep.u=march_::s_rep.v=march_::s_rep.w=1;static uint none[8];march_::tally=none;
 std::vector<float2>sh((size_t)side*side*sl);light_::out_shade.p=sh.data();light_::out_shade.side=side;memcpy(&light_::P,u.data(),sizeof(light_::P));light_::P.light=float4{(float)side,(float)sl/4,0,(float)sl};
 auto t0=std::chrono::steady_clock::now();for(uint z=0;z<(uint)sl;z++)for(uint y=0;y<(uint)side;y++)for(uint x=0;x<(uint)side;x++){light_::reset_private();light_::light(uint3{x,y,z});}
 fprintf(stderr,"shade %%.0f s\\n",std::chrono::duration<double>(std::chrono::steady_clock::now()-t0).count());
 std::vector<float4>s4(sh.size());for(size_t i=0;i<sh.size();i++)s4[i]=float4{sh[i].x,sh[i].y,0,1};march_::t_shade.ch=4;march_::t_shade.m={{side,side,sl,(const float*)s4.data()}};
 int R=F/(B*B)+1;std::vector<float>p((size_t)R*H*W*5,NAN);std::vector<int>n((size_t)W*H);float4 a,b;march_::out_cloud.p=&a;march_::out_where.p=&b;
 for(int f=0;f<F;f++){memcpy(&march_::P,u.data()+(size_t)f*%(bytes)d,sizeof(march_::P));uint cx=march_::P.frame.y,cy=march_::P.frame.z;
  for(int y=Y;y<Y+H;y++)for(int x=X;x<X+W;x++)if((uint)x%%B==cx&&(uint)y%%B==cy){march_::reset_private();march_::march(uint3{(uint)x/B,(uint)y/B,0});int i=(y-Y)*W+x-X,k=n[i]++;if(k<R){float*q=&p[((size_t)k*H*W+i)*5];q[0]=a.x;q[1]=a.y;q[2]=a.z;q[3]=a.w;q[4]=b.x;}}}
 FILE*g=fopen((o+"/rays.f32").c_str(),"wb");fwrite(p.data(),4,p.size(),g);fclose(g);fprintf(stderr,"%%d rays a pixel, %%.0f s\\n",R,std::chrono::duration<double>(std::chrono::steady_clock::now()-t0).count());}
''' % dict(root=root, frames=d['frames'], block=s['block'], side=s['lightSide'], slices=s['lightSlices'], bytes=d['bytes'], light=load('light_', used('cloud-light')), march=load('march_', used('cloud-march'))))
subprocess.run(['clang++', '-O2', '-std=c++17', '-w', str(out / 'march.cpp'), '-o', str(out / 'march')], check=True)
subprocess.run([str(out / 'march'), str(out), *map(str, (X, Y, W, H))], check=True)
a = np.fromfile(out / 'rays.f32', np.float32).reshape(-1, H, W, 5)[..., 1]; m = np.nanmean(a, 0); lit = m > 1e-9
apart = float(np.median((np.nanstd(a, 0) / np.maximum(m, 1e-9))[lit])) if lit.any() else 0.0; print(f'rays of one pixel apart by {apart:.3f} of their light'); sys.exit(apart > 0.05)
