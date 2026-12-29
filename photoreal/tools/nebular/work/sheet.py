import numpy as np,sys
from PIL import Image
out=[]
for f in sys.argv[2:]:
    a=np.fromfile(f,'f4').astype('f8'); n=int(round((a.size/7)**.5)); a=a.reshape(n,n,7)
    f_=lambda a,p=99.5,k=8:np.clip(np.arcsinh(k*a/max(np.percentile(a,p),1e-30))/np.arcsinh(k),0,1)
    H,O,S,D=a[...,0],a[...,1],a[...,2],a[...,3]
    nat=np.stack([f_(H+.4*S),f_(O)*.62+.10*f_(H),f_(O)*.72+.22*f_(H)],-1); sho=np.stack([f_(S),f_(H)*.85,f_(O)],-1); ir=np.stack([f_(D),f_(D)**1.4*.75,f_(D)**2*.5],-1)
    out.append(np.concatenate([nat,sho,ir],1))
Image.fromarray((np.concatenate(out,0)*255).astype('u1')).save(sys.argv[1])
