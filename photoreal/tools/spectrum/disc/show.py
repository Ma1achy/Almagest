import sys,numpy as np
from PIL import Image
ims=[]
for f in sys.argv[2:]:
    a=np.load(f);v=np.arcsinh(a/np.percentile(a,85)*1.5);v/=np.percentile(v,99.8);v=np.clip(v,0,1)
    ims.append(np.stack([v**.9,v**1.05,v**1.25],-1)*255)
w=max(i.shape[1] for i in ims);out=[]
for i in ims:
    im=Image.fromarray(i.astype('u1'))
    if im.width<w:im=im.resize((w,round(im.height*w/im.width)),Image.LANCZOS)
    out.append(np.asarray(im))
Image.fromarray(np.concatenate(out,0)).save(sys.argv[1])
