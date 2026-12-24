"""Speckle: pixel against its 3x3 neighbours' median, in dust in front and in light; three pictures of one window"""
import numpy as np, json
from PIL import Image
def med(a):
    p=np.pad(a,1,'edge'); s=np.stack([p[1+i:p.shape[0]-1+i,1+j:p.shape[1]-1+j] for i in(-1,0,1) for j in(-1,0,1)]); return np.median(s,0)
out=[]
ref=None
import os
for n in [q for q in ['all.base','all.read.02','all.read.008','all.read.003','all.step','all.rays'] if os.path.exists(f'cpu/{q}/01a.json')]:
    m=json.load(open(f'cpu/{n}/01a.json')); k=m['size']; P=np.fromfile(f'cpu/{n}/01a.parts',np.float32).reshape(k,k,21); I=np.fromfile(f'cpu/{n}/01a.f32',np.float32).reshape(k,k,3).sum(-1)
    r=[]
    for a in (P[...,17],I):
        d=a/np.maximum(med(a),1e-9)-1; r+= [np.sqrt(np.mean(np.clip(d,-3,3)**2)), np.mean(np.abs(d)>.3)]
    print(f'{n:9s} dust rms {r[0]:.3f} over 30% {r[1]:.3f} | light rms {r[2]:.3f} over 30% {r[3]:.3f} | mean dust {P[...,17].mean():.3f} light {I.mean():.4g}')
    ref = ref or np.percentile(I,99.5); out.append(np.concatenate([np.clip(I/ref,0,1)**.45*255,np.clip(P[...,17]/5,0,1)*255],0))
im=Image.fromarray(np.concatenate(out,1).astype(np.uint8)); im.resize((im.width*5,im.height*5),0).save('speck.png')
