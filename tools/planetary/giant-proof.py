#!/usr/bin/env python3
"""The shader's own text for giants and rings on the processor, from the engine's own tables (giant-dump.ts), against the linear light of the old makers.
giant-proof.py OUT VIEW WIDTH HEIGHT [OLD.npy]     Needs clang++ and node. Writes OUT/VIEW.npy: [h, w, 4] X, Y, Z of light over a white face turned to the star, and the share let through.
OLD.npy: the same of views.py, [H, W, 3]. Prints how far apart the two are over the picture, along the ring and down the disc."""
import json, pathlib, re, subprocess, sys
import numpy as np
here = pathlib.Path(__file__).resolve().parent; root = here.parents[1]; name, W, H = sys.argv[2], int(sys.argv[3]), int(sys.argv[4]); out = pathlib.Path(sys.argv[1]).resolve() / name; out.mkdir(parents=True, exist_ok=True)
subprocess.run([str(root / 'node_modules/.bin/esbuild'), str(here / 'giant-dump.ts'), '--bundle', '--platform=node', '--format=esm', '--loader:.wgsl=text', '--define:import.meta.url=__here', '--banner:js=const __here = %s;' % json.dumps((root / 'src/photometric/body/giants/look.ts').as_uri()), '--log-level=error', f'--outfile={out}/dump.mjs'], check=True)
subprocess.run(['node', str(out / 'dump.mjs'), str(out), name, str(W), str(H)], check=True, cwd=root); d = json.loads((out / 'dump.json').read_text()); ring = d['ringed']
t = (out / 'trace.wgsl').read_text() + '''
var<private> got: vec4f;
fn probe(id: vec2u) {
  let p = (vec2f(id) + 0.5 - 0.5 * view.size) / view.focal;
  let q = vec3f(p, -1.0);
  let len = length(q);
  let d = q / len;
  let pixel = 1.0 / (view.focal * len * sqrt(len));
  var light = vec3f(0.0);
  var through = vec3f(1.0);
  var dist = 0.0;
  RING1
  for (var i = 0u; i < view.balls; i++) {
    let b = balls[i];
    RING2
    if (b.id == living.body) {
      let g = giant_meet(b, id, d, pixel);
      if (g.cover > 0.0) { let seen = giant_light(b, g, d, pixel * g.far / b.radius); light += through * g.cover * seen; through *= 1.0 - g.cover; }
      light += through * giant_rim(b, g, d) + giant_tail(b, g, d, id);
    }
  }
  RING3
  got = vec4f(light, through.x);
}
'''.replace('RING1', 'rings_meet(d, p, len, pixel);' if ring else '').replace('RING2', 'if (rings_left > 0u) { rings_upto(ring_limit(b, d, p, len), &light, &through, &dist); }' if ring else '').replace('RING3', 'if (rings_left > 0u) { rings_upto(1e37, &light, &through, &dist); }' if ring else '')
# Lists of numbers inside a function, and the length of a buffer, are not known to the translator.
t = re.sub(r'array<(\w+), ?(\d+)>\(', lambda m: f'list{m[2]}_{m[1]}(', t); t = re.sub(r'arrayLength\(&(\w+)\)', r'length_\1()', t); t = re.sub(r'const PHASES = ', 'let PHASES = ', t); t = t.replace('var o = RingRow();', 'var o: RingRow;').replace('var o = GiantHit();', 'var o: GiantHit;')
(out / 'trace.in.wgsl').write_text(t)
subprocess.run([sys.executable, str(root / 'tools/transport-split/wgsl2cpp.py'), str(out), 'trace.in.wgsl', str(out / 'trace.gen.hpp'), 'probe'], check=True, stdout=subprocess.DEVNULL)
g = (out / 'trace.gen.hpp').read_text()
for n in re.findall(r'^struct (\w+) \{', g, re.M): g = re.sub(r'(?<![\w.<])%s\((?=[^)]*[,(])' % n, f'mk_{n}(', g)
makers = ''
for n, b in re.findall(r'^struct (\w+) \{\n(.*?)^\};', g, re.M | re.S):
    f = [x.strip().rstrip(';').rsplit(' ', 1) for x in b.strip().split('\n')]
    if all(' ' not in x[0] and 'Arr' not in x[0] for x in f): makers += f"static inline {n} mk_{n}({', '.join(' '.join(x) + '_' for x in f)}) {{ {n} o; {' '.join(f'o.{x[1]} = {x[1]}_;' for x in f)} return o; }}\n"
last = [m.end() for m in re.finditer(r'^\};\n', g, re.M)][-1]; g = g[:last] + makers + g[last:]; (out / 'trace.gen.hpp').write_text(g)
# Numbers lie in a buffer as WGSL lays them, a vector of three with the next number in its last place; here each field is taken from where it lies.
SIZE = {'f32': (4, 4), 'u32': (4, 4), 'i32': (4, 4), 'vec2f': (8, 8), 'vec3f': (12, 16), 'vec4f': (16, 16), 'vec2u': (8, 8), 'vec3u': (12, 16), 'vec4u': (16, 16)}; plain = re.sub(r'//[^\n]*', '', t); up = lambda x, a: -(-x // a) * a
def lay(ty):
    ty = ty.strip(); m = re.match(r'array<(\w+), ?(\d+)>', ty)
    if ty in SIZE: return *SIZE[ty], lambda to, at: f'memcpy(&{to},p+{at},{SIZE[ty][0]});'
    if m: s, a, f = lay(m[1]); s = up(s, a); return s * int(m[2]), a, lambda to, at: ''.join(f(f'{to}[{i}]', at + i * s) for i in range(int(m[2])))
    at = 0; most = 4; o = []
    for n, y in re.findall(r'(\w+)\s*:\s*(array<[^>]*>|\w+)', re.search(r'struct %s \{(.*?)\}' % ty, plain, re.S)[1]): s, a, f = lay(y); at = up(at, a); o.append((n, at, f)); at += s; most = max(most, a)
    return up(at, most), most, lambda to, base: ''.join(f(f'{to}.{n}', base + at) for n, at, f in o)
def loader(ty): s, _, f = lay(ty); return f'static void load_{ty}(w::{ty}&o,const char*p){{{f("o", 0)}}}\nstatic const size_t size_{ty}={s};\n'
loaders = loader('Ball') + loader('Source') + loader('Living') + (loader('Rings') if ring else '')
lists = ''.join(f'template<class...A>static inline Arr<{c},{n}> list{n}_{w}(A...a){{Arr<{c},{n}> o;{c} v[]={{({c})a...}};for(int i=0;i<{n};i++)o.v[i]=v[i];return o;}}\n' for n, w, c in {(m[0], m[1], {'f32': 'float', 'vec2f': 'float2', 'vec3f': 'float3', 'vec4f': 'float4'}[m[1]]) for m in re.findall(r'list(\d+)_(\w+)\(', t)})
def tex(var, file, info, ch, kind):
    rows, blob = [], []; at = 0; w, h = info['size'][:2]; deep = info['size'][2] if len(info['size']) > 2 else 1
    for l in range(info['mips']): a = np.fromfile(out / f'{file}-{l}.bin', np.uint8 if kind == 'unorm' else np.float16).astype(np.float32) / (255 if kind == 'unorm' else 1); blob.append(a); rows.append((max(w >> l, 1), max(h >> l, 1), deep, at)); at += a.size
    np.concatenate(blob).tofile(out / f'{var}.f32'); return f'static auto D_{var}=get("{var}.f32");w::{var}.ch={ch};w::{var}.m={{' + ','.join(f'{{{x},{y},{z},(const float*)D_{var}.data()+{o}}}' for x, y, z, o in rows) + '};'
load = tex('t_weather', 'weather-of-a-giant', d['map'], 4, 'unorm') + tex('t_cloud', 'light-of-a-giant', d['light'], 4, 'half') + (tex('t_waves', 'piece-of-a-giant', d['piece'], 4, 'unorm') if d.get('piece') else '')
copy = 'load_Living(w::living,L.data());static std::vector<w::Ball>bs(NB);static std::vector<w::Source>ss(NS);for(int i=0;i<NB;i++)load_Ball(bs[i],B.data()+i*size_Ball);for(int i=0;i<NS;i++)load_Source(ss[i],S.data()+i*size_Source);w::balls=bs.data();w::sources=ss.data();w::pairs=(float4*)Q.data();w::may_cover=(uint*)C.data();' + ('load_Rings(w::rings,R.data());w::ball_warm.ch=4;w::ball_warm.m={{73,37,(int)(T.size()/43216),(const float*)T.data()}};' if ring else '')
(out / 'proof.cpp').write_text('''#include "%(root)s/tools/transport-split/rt.hpp"
namespace w{static inline float3 cross(float3 a,float3 b){return float3{a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x};}static inline float3 normalize(float3 a){return a/::sqrtf(a.x*a.x+a.y*a.y+a.z*a.z);}
static inline float acos(float x){return ::acosf(x);}static inline float asin(float x){return ::asinf(x);}static inline float degrees(float x){return x*57.29577951308232f;}static inline uint firstTrailingBit(uint x){return x?__builtin_ctz(x):~0u;}
static inline bool all(bool a){return a;}static inline bool any(bool a){return a;}
static inline float4 textureLoad(const Tex&t,uint2 a,uint layer,int l){return fetchT(t,t.m[l],a.x,a.y,(int)layer);}static inline float4 textureLoad(const Tex&t,int2 a,int layer,int l){return fetchT(t,t.m[l],a.x,a.y,layer);}
static inline float4 textureLoad(const Tex&t,uint2 a,int l){return fetchT(t,t.m[l],a.x,a.y,0);}static inline float4 textureSampleLevel(const Tex&t,Smp s,float2 uv,float lod){return bil(t,t.m[0],s,uv.x,uv.y,0);}
static inline uint length_pairs();static inline uint length_sources();}
static inline Mat33 mkm33(float3 a,float3 b,float3 c){return{{a,b,c}};}static inline uint3 mk3u(float3 a){return __builtin_convertvector(a,uint3);}static inline uint2 mk2u(float2 a){return __builtin_convertvector(a,uint2);}static inline uint2 mk2u(uint2 a){return a;}static inline int2 mk2i(float2 a){return __builtin_convertvector(a,int2);}
%(lists)s
#include "trace.gen.hpp"
%(loaders)s
static const int NB=%(balls)d,NS=%(sources)d;uint w::length_pairs(){return NB*NB;}uint w::length_sources(){return NS;}
static std::string O="%(out)s/";static std::vector<char> get(std::string f){FILE*g=fopen((O+f).c_str(),"rb");if(!g){fprintf(stderr,"no %%s\\n",f.c_str());exit(3);}fseek(g,0,SEEK_END);std::vector<char>v(ftell(g));rewind(g);size_t n=fread(v.data(),1,v.size(),g);(void)n;fclose(g);return v;}
int main(int c,char**v){int part=atoi(v[1]),of=atoi(v[2]);auto L=get("living.bin"),B=get("balls.bin"),S=get("sources.bin"),Q=get("pairs.bin"),C=get("cover.bin"),T=get("tables.bin");%(rings)s
 %(load)s %(copy)s w::smooth_wrap.u=1;w::view.size=float2{%(W)d,%(H)d};w::view.focal=%(focal).9gf;w::view.balls=NB;w::view.sources=NS;
 std::vector<float4>o;for(int y=0;y<%(H)d;y++)if(y%%of==part)for(int x=0;x<%(W)d;x++){w::reset_private();w::probe(uint2{(uint)x,(uint)y});o.push_back(w::got);}
 FILE*g=fopen((O+"part"+v[1]).c_str(),"wb");fwrite(o.data(),16,o.size(),g);fclose(g);}
''' % dict(root=root, out=out, balls=d['balls'], sources=d['sources'], W=W, H=H, focal=d['focal'], load=load, copy=copy, lists=lists, loaders=loaders, rings='auto R=get("rings.bin");' if ring else ''))
subprocess.run(['clang++', '-fwrapv', '-O2', '-std=c++17', '-w', str(out / 'proof.cpp'), '-o', str(out / 'proof')], check=True)
N = 3; [p.wait() for p in [subprocess.Popen([str(out / 'proof'), str(i), str(N)]) for i in range(N)]]
a = np.empty((H, W, 4), np.float32)
for i in range(N): a[i::N] = np.fromfile(out / f'part{i}', np.float32).reshape(-1, W, 4)
a[..., :3] /= np.array(d['unit'], np.float32); np.save(out.parent / f'{name}.npy', a)
for f in out.glob('*.f32'): f.unlink()
print(name, 'mean', a[..., :3].mean((0, 1)))
if len(sys.argv) > 5:
    b = np.load(sys.argv[5]).astype(np.float32); k = b.shape[1] // W; b = b[:H * k, :W * k].reshape(H, k, W, k, 3).mean((1, 3)); e = np.abs(a[..., :3] - b); lit = b[..., 1] > .02
    print('lit places', lit.sum(), 'mean light old', b[lit].mean(0), 'new', a[lit][:, :3].mean(0)); print('difference over the mean', (e[lit].mean(0) / b[lit].mean(0)).round(4), 'half of all under', np.median(e[lit], 0).round(4), '99 of 100 under', np.percentile(e[lit], 99, 0).round(3))
