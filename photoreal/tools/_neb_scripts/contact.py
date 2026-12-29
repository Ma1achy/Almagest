import numpy as np,sys,glob
from PIL import Image
fs=sys.argv[2:];t=[]
for f in fs:
    a=np.fromfile(f,'f4').astype('f8');n=int(round((a.size/7)**.5));a=a.reshape(n,n,7)
    g=lambda a,p=99.5,k=8:np.clip(np.arcsinh(k*a/max(np.percentile(a,p),1e-30))/np.arcsinh(k),0,1)
    H,O,S=a[...,0],a[...,1],a[...,2]
    t.append(np.stack([g(H+.4*S),g(O)*.62+.10*g(H),g(O)*.72+.22*g(H)],-1))
c=6 if len(t)>4 else len(t)
while len(t)%c:t.append(t[0]*0)
Image.fromarray((np.concatenate([np.concatenate(t[i:i+c],1) for i in range(0,len(t),c)],0)*255).astype('u1')).save(sys.argv[1])
