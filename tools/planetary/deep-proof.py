#!/usr/bin/env python3
"""Builds the march inside a giant (body/deep/march.wgsl) for the processor, for deep-proof.ts. deep-proof.py OUT. Needs clang++."""
import pathlib, re, sys
from shader_points import build, root
out = pathlib.Path(sys.argv[1]).resolve(); out.mkdir(parents=True, exist_ok=True); s = (root / 'src/shaders/photometric/body/deep/march.wgsl').read_text()
for a, b in (('textureLoad(cells, ', 'cells_at('), ('textureDimensions(cells)', 'vec3u(512u, 512u, 200u)'), ('atomicLoad(&asked[at / 32u])', 'asked[at / 32u]'), ('atomicOr(&asked[at / 32u], 1u << (at % 32u));', 'asked[at / 32u] = asked[at / 32u] | (1u << (at % 32u));'), ('array<atomic<u32>>', 'array<u32>')): assert a in s, a; s = s.replace(a, b)
s = re.sub(r'array<Lump, 5>\(', 'lumps5(', s)
before = '''namespace w{
template<class T>using texture_3d=const Tex&;
struct Cell4{unsigned char v[4];};static std::vector<Cell4> D_cells;
static inline float4 cells_at(uint3 c,int){const Cell4&q=D_cells[((size_t)c.z*512+c.y)*512+c.x];return float4{q.v[0]/255.f,q.v[1]/255.f,q.v[2]/255.f,q.v[3]/255.f};}
struct Lump;template<class...A>static inline Arr<Lump,5> lumps5(A...a);
static inline float4 textureLoad(const Tex&t,uint3 c,int){return fetchT(t,t.m[0],(int)c.x,(int)c.y,(int)c.z);}
static inline float4 textureSampleLevel(const Tex&t,Smp s,float2 uv,uint layer,float lod){return textureSampleLevel(t,s,uv,(int)layer,lod);}
static inline void textureStore(Img&t,uint2 a,float4 v){t.p[(size_t)a.y*t.w+a.x]=v;}
}
'''
main = '''namespace w{template<class...A>static inline Arr<Lump,5> lumps5(A...a){Arr<Lump,5>o;Lump v[]={a...};for(int i=0;i<5;i++)o.v[i]=v[i];return o;}}
#include <string>
static std::string dir;
template<class T>static std::vector<T> all(const char*n){FILE*g=fopen((dir+"/"+n).c_str(),"rb");fseek(g,0,SEEK_END);std::vector<T>v(ftell(g)/sizeof(T));rewind(g);size_t k=fread(v.data(),sizeof(T),v.size(),g);(void)k;fclose(g);return v;}
static void tex(w::Tex&t,const char*n,int x,int y,int z,int from,bool whole){size_t N=(size_t)x*y*z;t.ch=4;t.data.assign(N*4,0.f);if(whole){auto a=all<signed char>(n);for(size_t i=0;i<N*from;i++)t.data[i]=a[i]/127.f;}else{auto a=all<uint16_t>(n);for(size_t i=0;i<N;i++)for(int c=0;c<from;c++)t.data[i*4+c]=w::h2f(a[i*from+c]);}t.m.push_back(w::Mip{x,y,z,t.data.data()});}
int main(int c,char**v){dir=v[1];int W=atoi(v[2]),H=atoi(v[3]),part=atoi(v[4]),of=atoi(v[5]);auto now=all<char>("now");memcpy(&w::deep,now.data(),std::min(now.size(),sizeof(w::deep)));fprintf(stderr,now.size()==sizeof(w::deep)?"":"UNIFORM %zu against %zu\\n",now.size(),sizeof(w::deep));
auto bl=all<uint>("blocks");w::blocks=bl.data();std::vector<uint>as(bl.size()/32+1,0);w::asked=as.data();w::D_cells=all<w::Cell4>("cells");auto s=all<int>("sizes");auto g=all<float4>("gas");w::gas=g.data();
tex(w::deep_pages,"pages",s[0],s[1],s[2],2,false);tex(w::beams,"beams",s[3],s[4],s[5],4,false);tex(w::softs,"softs",s[3],s[4],s[5],4,false);tex(w::flows,"flows",s[3],s[4],s[5],4,true);tex(w::lumps,"lumps",128,128,128,1,false);tex(w::suns,"near0",128,128,240,4,false);tex(w::near_softs,"near1",128,128,240,4,false);tex(w::near_flows,"near2",128,128,240,4,true);w::around=w::Smp{1,1,1};
std::vector<float4>a((size_t)W*H),b((size_t)W*H);w::out_light=w::Img{W,H,a.data()};w::out_through=w::Img{W,H,b.data()};
for(int y=0;y<H;y++)if(y/4%of==part)for(int x=0;x<W;x++){w::reset_private();w::deep_march(uint3{(uint)x,(uint)y,0});}
FILE*o=fopen((dir+"/light"+v[4]).c_str(),"wb");fwrite(a.data(),16,a.size(),o);fwrite(b.data(),16,b.size(),o);fclose(o);o=fopen((dir+"/asked"+v[4]).c_str(),"wb");fwrite(as.data(),4,as.size(),o);fclose(o);}
'''
build(out, s, entry='deep_march', before=before, main=main)
