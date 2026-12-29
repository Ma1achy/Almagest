"""owner.py <gpu out dir> <id> [arm] [x y w h]: today | the arm | the fine march, one frame and settled, plain and 30x high-pass, side by side.
Without a window: 1000 x 700 where today is furthest from the fine march."""
from score import *
D=sys.argv[1]+'/'; id=sys.argv[2]; arm=sys.argv[3] if len(sys.argv)>3 else 'w2_012'; W,Y=3024,1890
def blur(a,r):
    k=np.exp(-.5*(np.arange(-3*r,3*r+1)/r)**2); k/=k.sum()
    for ax in (0,1): a=np.apply_along_axis(lambda v:np.convolve(np.pad(v,3*r,'edge'),k,'valid'),ax,a)
    return a
rd=lambda n:np.fromfile(f'{D}planes/walk-{id}-{n}.rgba','u1').reshape(Y,W,4)[...,:3].astype('f4'); T=rd('fine-mean')
if len(sys.argv)>7: x,y,w,h=map(int,sys.argv[4:8])
else:
    w,h=1000,700; e=abs(rd('today-one')-T).max(-1).astype('f8'); s=np.pad(e.cumsum(0).cumsum(1),((1,0),(1,0))); m=s[h:,w:]-s[:-h,w:]-s[h:,:-w]+s[:-h,:-w]; y,x=np.unravel_index(m.argmax(),m.shape)
gap=np.full((h,8,3),255.)
for q,s in (('one','one'),('settled','mean')):
    A=[a[y:y+h,x:x+w] for a in (rd('today-'+s),rd(arm+'-'+s),T)]; join=lambda L:np.concatenate([L[0],gap,L[1],gap,L[2]],1); png(f'{D}images/owner-{id}-{q}.png',join(A))
    f=lambda a:np.repeat((lambda m:128+30*(m-blur(m,24)))(a.mean(-1))[...,None],3,2).clip(0,255); png(f'{D}images/owner-{id}-{q}-30x.png',join([f(a) for a in A]))
print(id,arm,'window',x,y,w,h)
