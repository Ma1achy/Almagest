"""crop.py <gpu out dir> <view id> <out name> <plane> <plane> ... [x,y]: 1000 x 700 native windows side by side, plain and 30x high-pass.
Without x,y: where the first plane is furthest from the last."""
from score import *
D=sys.argv[1]+'/'; id,out,*P=sys.argv[2:]; at=[int(v) for v in P.pop().split(',')] if ',' in P[-1] else None; W,Y=3024,1890; w,h=1000,700
A=[np.fromfile(f'{D}planes/walk-{id}-{n}.rgba','u1').reshape(Y,W,4)[...,:3].astype('f4') for n in P]
if at: x,y=at
else: e=abs(A[0]-A[-1]).max(-1).astype('f8'); s=np.pad(e.cumsum(0).cumsum(1),((1,0),(1,0))); m=s[h:,w:]-s[:-h,w:]-s[h:,:-w]+s[:-h,:-w]; y,x=np.unravel_index(m.argmax(),m.shape)
def blur(a,r):
    k=np.exp(-.5*(np.arange(-3*r,3*r+1)/r)**2); k/=k.sum()
    for ax in (0,1): a=np.apply_along_axis(lambda v:np.convolve(np.pad(v,3*r,'edge'),k,'valid'),ax,a)
    return a
gap=np.full((h,8,3),255.); C=[a[y:y+h,x:x+w] for a in A]; J=lambda L:np.concatenate([z for a in L for z in (a,gap)][:-1],1)
png(f'{D}images/{out}.png',J(C)); png(f'{D}images/{out}-30x.png',J([np.repeat((128+30*(a.mean(-1)-blur(a.mean(-1),24)))[...,None],3,2).clip(0,255) for a in C])); print(out,P,'window',x,y,w,h)
