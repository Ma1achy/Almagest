"""Pictures of remnant.cpp's and gpu-check.mjs's linear frames: show.py out.png columns a.f32 b.f32 ...
Colours: H-alpha 656 nm and [O III] 501 nm through the CIE 1931 observer into sRGB, eased into its gamut."""
import numpy as np,sys
from PIL import Image
C=np.array([[1.0,.10,.075],[.07,.78,.50],[.62,.72,1.0]])  # H-alpha group, [O III] group, synchrotron; linear sRGB
def tone(a,q=99.6,s=3):
    a=a.copy(); L=a[...,:2].sum(-1); m=np.percentile(L[L>L.max()*1e-5],q); a[...,:2]/=m
    if a[...,2].max()>0: a[...,2]*=.12/a[...,2].max()
    a=np.maximum(a-.015*(a>0),0)
    I=a.sum(-1,keepdims=True); f=np.arcsinh(s*I)/np.arcsinh(s)/np.maximum(I,1e-9)
    f=f*np.clip(I*f,0,None)**.2; rgb=(a*f)@C; k=rgb.max(-1,keepdims=True); rgb=np.where(k>1,1-(1-rgb/np.maximum(k,1e-9))*np.exp(-(k-1)*.7),rgb)
    rgb=np.clip(rgb,0,1); return np.uint8(255*np.where(rgb<.0031308,12.92*rgb,1.055*rgb**(1/2.4)-.055)+.5)
def load(f):
    a=np.fromfile(f,'f4'); W=int(round((a.size/3)**.5)); return tone(a.reshape(W,W,3))
if __name__=='__main__':
    n=int(sys.argv[2]); ims=[load(f) for f in sys.argv[3:]]
    W=ims[0].shape[0]; m=-(-len(ims)//n); o=np.zeros((m*W,n*W,3),'u1')
    for i,x in enumerate(ims): o[i//n*W:i//n*W+W,i%n*W:i%n*W+W]=x
    Image.fromarray(o).save(sys.argv[1])
