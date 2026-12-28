#!/usr/bin/env python3
"""Draw star surfaces on the processor from the shader's own text (transport-split/wgsl2cpp.py), one thread.
draw.py OUT [size=420] [hours=0]     needs clang++, node and Pillow. Writes OUT/stars.png."""
import json, os, struct, subprocess, sys, pathlib
import numpy as np
from PIL import Image, ImageDraw
here = pathlib.Path(__file__).resolve().parent; root = here.parents[2]; out = pathlib.Path(sys.argv[1]); size = int(sys.argv[2]) if len(sys.argv) > 2 else 420; hours = sys.argv[3] if len(sys.argv) > 3 else '0'
out.mkdir(parents=True, exist_ok=True)
subprocess.run(['node', str(root / 'tools/studies/nebular/craft/run.mjs'), '../../stars/rows.ts', str(out), hours], check=True)
subprocess.run([sys.executable, str(root / 'tools/studies/stars/wgsl2cpp/wgsl2cpp.py'), str(here), 'face.wgsl', str(out / 'face.gen.hpp'), 'face,Star,stars,view'], check=True)
(out / 'face.cpp').write_text('''#include "%s/tools/studies/stars/wgsl2cpp/rt.hpp"
static inline unsigned firstTrailingBit(unsigned bits){return bits ? __builtin_ctz(bits) : 0xffffffffu;}
static inline int3 mk3i(int a,int b,int c){return int3{a,b,c};}
namespace w{static inline float3 cross(float3 a,float3 b){return float3{a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x};}static inline float3 normalize(float3 a){return a/::sqrtf(a.x*a.x+a.y*a.y+a.z*a.z);}}
#include "face.gen.hpp"
using namespace w;
// face ROWS OUT size width distance cx cy  glow rgb  limb rgb
int main(int c,char**v){static Star two[2];FILE*f=fopen(v[1],"rb");if(!f)return 1;size_t n=fread(&two[0],1,sizeof(Star),f);fclose(f);two[1].x.w=-1;if(n!=sizeof(Star)){fprintf(stderr,"rows %%zu, shader %%zu\\n",n,sizeof(Star));return 2;}
 stars=two;int S=atoi(v[3]);float W=atof(v[4]),D=atof(v[5]),X=atof(v[6]),Y=atof(v[7]),Z=c>14?atof(v[14]):1;Ball b{};b.dir=float3{0,0,-1};b.dist=D/Z;b.radius=1;b.id=0;b.glow=float3{(float)atof(v[8]),(float)atof(v[9]),(float)atof(v[10])};b.albedo=float3{(float)atof(v[11]),(float)atof(v[12]),(float)atof(v[13])};
 view.focal=S/W*(D/Z-1.f);std::vector<float>o(S*S*3);
 for(int y=0;y<S;y++)for(int x=0;x<S;x++){float px=X+((x+.5f)/S-.5f)*W,py=Y-((y+.5f)/S-.5f)*W;float3 e{X*D/Z,Y*D/Z,D},t{px,py,Z},d=t-e;d=d/length(d);float bb=dot(e,d),q=bb*bb-(dot(e,e)-1);if(q<0)continue;float3 p=e+d*(-bb-::sqrtf(q));float3 l=face(b,p,-dot(p,d));for(int k=0;k<3;k++)o[(y*S+x)*3+k]=l[k];}
 FILE*g=fopen(v[2],"wb");fwrite(o.data(),4,o.size(),g);fclose(g);}
''' % root)
subprocess.run(['clang++', '-O2', '-std=c++17', '-w', str(out / 'face.cpp'), '-o', str(out / 'face')], check=True)
import develop as D
stars = json.loads((out / 'stars.json').read_text()); sheet = Image.new('RGB', (3 * size, (len(stars) + 2) // 3 * (size + 24)), (12, 12, 14)); pen = ImageDraw.Draw(sheet); big = 2 * size
for i, s in enumerate(stars):
    wide = s['width'] > 1; x, y, z, r = s['spot']; cx, cy = (0, 0) if wide else (y, z); name = s['name'].replace(' ', '-')
    subprocess.run([str(out / 'face'), str(out / (name + '.f32')), str(out / 'a.f32'), str(big), str(s['width']), '400' if wide else '1.6', str(cx), str(cy), *map(str, s['glow']), *map(str, s['limb']), str(1 if wide else x)], check=True)
    a = np.fromfile(out / 'a.f32', np.float32).reshape(big, big, 3); lit = a.max(-1) > 0
    if wide: print(s['name'], 'light of the disc over an even one', (a[lit].mean(0) / np.array(s['glow']) / (1 - np.array(s['limb']) / 3)).round(3))
    a = a.reshape(size, 2, size, 2, 3).mean((1, 3)); W = np.array(s['own']); img = D.develop(a, s['stops'], W.max(), 30 / size, 1., 1.1, fill=not wide); np.save(out / (name + '.npy'), a)
    at = (i % 3 * size, i // 3 * (size + 24)); one = Image.fromarray((255 * img.clip(0, 1)).astype('u1')); one.save(out / (name + '.png')); sheet.paste(one, (at[0], at[1] + 24)); pen.text((at[0] + 6, at[1] + 6), f"{s['name']}: {int(s['spots'])} poles, {int(s['flares'])} flares, cells {s['grain']:.4f} R", fill=(220, 220, 220))
sheet.save(out / 'stars.png')
