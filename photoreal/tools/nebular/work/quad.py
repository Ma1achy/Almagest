# quad.py in.png out.png [size]: colour of the three lines, then H-alpha, [O III], [S II] alone in grey
import sys
from PIL import Image;import numpy as np
a=np.asarray(Image.open(sys.argv[1]).convert('RGB')).astype(float)
print(a.shape,[ (round(a[...,c].mean(),1),round((a[...,c]>=250).mean(),4)) for c in range(3)])
t=[a]+[np.repeat(a[...,c:c+1],3,2) for c in range(3)]
s=int(sys.argv[3]) if len(sys.argv)>3 else 1200
Image.fromarray(np.concatenate([np.concatenate(t[:2],1),np.concatenate(t[2:],1)],0).astype('uint8')).resize((s,s)).save(sys.argv[2])
