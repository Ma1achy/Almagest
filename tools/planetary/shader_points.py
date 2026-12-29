"""Runs functions of a shader on the processor at a list of places (tools/transport-split/wgsl2cpp.py; needs clang++), for proofs against the old makers."""
import pathlib, re, subprocess, sys
import numpy as np
root = pathlib.Path(__file__).resolve().parents[2]
CPP = {'f32': 'float', 'u32': 'uint', 'i32': 'int', 'vec2f': 'float2', 'vec3f': 'float3', 'vec4f': 'float4'}
def cut(text, *names):
    """Functions out of a shader's text."""
    o = ''
    for n in names: line = text[text.index(f'fn {n}('):]; one = line.split('\n')[0]; o += one + '\n' if one.rstrip().endswith('}') else line.split('\n}\n')[0] + '\n}\n'
    return o
def build(out, text, words=None, entry='probe', before='', main=None):
    """text: WGSL with `var<private> got: vec4f` and `fn probe(a: vec4f, b: vec4f)`. Gives a function: rows of eight numbers to rows of four. words: files of whole numbers for storage buffers, by name.
    entry, before, main: another function, C++ before the shader, and a whole program after it, for more than points."""
    out = pathlib.Path(out).resolve(); out.mkdir(parents=True, exist_ok=True); t = re.sub(r'array<(\w+), ?(\d+)>\(', lambda m: f'list{m[2]}_{m[1]}(', text); (out / 'in.wgsl').write_text(t)
    subprocess.run([sys.executable, str(root / 'tools/transport-split/wgsl2cpp.py'), str(out), 'in.wgsl', str(out / 'gen.hpp'), entry], check=True, stdout=subprocess.DEVNULL); g = (out / 'gen.hpp').read_text(); makers = ''
    for n, b in re.findall(r'^struct (\w+) \{\n(.*?)^\};', g, re.M | re.S):
        f = [x.strip().rstrip(';').rsplit(' ', 1) for x in b.strip().split('\n')]; g = re.sub(r'(?<![\w.<])%s\((?=[^)]*[,(])' % n, f'mk_{n}(', g); makers += f"static inline {n} mk_{n}({', '.join(' '.join(x) + '_' for x in f)}) {{ {n} o; {' '.join(f'o.{x[1]} = {x[1]}_;' for x in f)} return o; }}\n"
    if makers: last = [m.end() for m in re.finditer(r'^\};\n', g, re.M)][-1]; g = g[:last] + makers + g[last:]
    (out / 'gen.hpp').write_text(g); lists = ''.join(f'template<class...A>static inline Arr<{CPP[w]},{n}> list{n}_{w}(A...a){{Arr<{CPP[w]},{n}> o;{CPP[w]} v[]={{({CPP[w]})a...}};for(int i=0;i<{n};i++)o.v[i]=v[i];return o;}}\n' for n, w in sorted(set(re.findall(r'list(\d+)_(\w+)\(', t))))
    usual = f'''{''.join(f'static std::vector<uint> D_{n}(){{FILE*g=fopen({chr(34)}{f}{chr(34)},{chr(34)}rb{chr(34)});fseek(g,0,SEEK_END);std::vector<uint>v(ftell(g)/4);rewind(g);size_t n=fread(v.data(),4,v.size(),g);(void)n;fclose(g);return v;}}' + chr(10) for n, f in (words or {}).items())}int main(){{{''.join(f'static auto d_{n}=D_{n}();w::{n}=d_{n}.data();' for n in (words or {}))}float v[8];while(fread(v,4,8,stdin)==8){{w::reset_private();w::probe(float4{{v[0],v[1],v[2],v[3]}},float4{{v[4],v[5],v[6],v[7]}});fwrite(&w::got,4,4,stdout);}}}}'''
    (out / 'run.cpp').write_text(f'''#include "{root}/tools/transport-split/rt.hpp"
static inline uint2 mk2u(float2 a){{return uint2{{(uint)a.x,(uint)a.y}};}}static inline uint3 mk3u(float3 a){{return uint3{{(uint)a.x,(uint)a.y,(uint)a.z}};}}static inline uint3 mk3u(uint2 a,uint b){{return uint3{{a.x,a.y,b}};}}
namespace w{{static inline float3 pow(float3 a,float3 b){{return float3{{::powf(a.x,b.x),::powf(a.y,b.y),::powf(a.z,b.z)}};}}static inline float acos(float x){{return ::acosf(x);}}static inline float asin(float x){{return ::asinf(x);}}static inline float degrees(float x){{return x*57.29577951308232f;}}static inline float3 cross(float3 a,float3 b){{return float3{{a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x}};}}static inline float3 normalize(float3 a){{return a/::sqrtf(a.x*a.x+a.y*a.y+a.z*a.z);}}}}
{lists}{before}#include "gen.hpp"
{usual if main is None else main}''')
    subprocess.run(['clang++', '-std=c++17', '-fwrapv', '-O2', '-w', str(out / 'run.cpp'), '-o', str(out / 'run')], check=True)
    def run(rows):
        a = np.zeros((len(rows), 8), np.float32); r = np.asarray(rows); a[:, :r.shape[1]] = r; return np.frombuffer(subprocess.run([str(out / 'run')], input=a.tobytes(), stdout=subprocess.PIPE, check=True).stdout, np.float32).reshape(-1, 4).astype(float), a.astype(float)
    return run
