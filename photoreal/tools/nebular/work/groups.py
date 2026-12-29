"""groups.py DIR NAME OUT.png: high-ion lines blue, hydrogen green, low-ion lines red, each to its own white (Hubble's palette)."""
import sys,json,glob,numpy as np
sys.path.insert(0,__import__('os').environ['LAB']+'/tmp/bakeoff/nebulae/next/photoreal/tools/nebular/craft')
from tone import show
from PIL import Image
d,n,out=sys.argv[1:4]; m=json.load(open(f'{d}/{n}.json')); s=m['size']
fs=sorted(glob.glob(f'{d}/{n}.p[0-9][0-9]')) or [f'{d}/{n}.parts']
a=np.concatenate([np.fromfile(f,np.float32) for f in fs]).reshape(s,s,18)
rgb=np.stack([a[...,6:9].sum(-1),a[...,3:6].sum(-1),a[...,0:3].sum(-1)],-1).astype(float)
R=2*m['half']/s; y,x=np.mgrid[:s,:s]; inside=np.hypot(x-s/2,y-s/2)*R<m['meanR']
for c,k in enumerate(('low','H','high')):
    q=rgb[...,c][inside]; print(k,'99/50 %.1f 99/10 %.0f'%(np.quantile(q,.99)/np.quantile(q,.5),np.quantile(q,.99)/max(np.quantile(q,.1),1e-30)))
rgb/=np.maximum(np.quantile(rgb,.99,axis=(0,1)),1e-30); Image.fromarray(show(rgb)).save(out)
