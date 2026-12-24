"""sheets.py <gpu out dir> <id...>: walk.js pictures against the fine march (settled). Whole native frames: median / p99 / share off by more than 2 levels,
light, one frame and settled; then sheets: whole frame and its high-pass (sigma 24 px) raised 30x, and the worst window of each arm."""
import json; from score import *
D=sys.argv[1]+'/'; W,Y=3024,1890
def blur(a,s):
    r=int(3*s); k=np.exp(-.5*(np.arange(-r,r+1)/s)**2).astype('f4'); k/=k.sum(); n=a.shape
    for ax in (0,1):
        p=np.pad(a,[(r,r) if i==ax else (0,0) for i in range(a.ndim)],'edge'); m=p.shape[ax]+len(k); a=np.take(np.fft.irfft(np.fft.rfft(p,m,axis=ax)*np.fft.rfft(k,m).reshape([-1 if i==ax else 1 for i in range(a.ndim)]),m,axis=ax),range(2*r,2*r+n[ax]),ax).astype('f4')
    return a
for id in sys.argv[2:]:
    J=json.load(open(f'{D}planes/walk-{id}.json')); A=list(J['arms']); rgb=lambda n:np.fromfile(f'{D}planes/walk-{id}-{n}.rgba','u1').reshape(Y,W,4)[...,:3].astype('f4'); lin=lambda n:np.fromfile(f'{D}planes/walk-{id}-{n}.f32','f4').reshape(945,1512,4)[...,1:].astype('f8').mean((0,1))
    T=rgb('fine-mean'); L=lin('fine-mean'); hp=lambda a:128+30*((m:=a.mean(-1))-blur(m,24)); st=lambda a:(lambda e:'%4.1f %5.1f %5.1f%%'%(np.median(e),np.percentile(e,99),(e>2).mean()*100))(abs(a-T).max(-1)); png(f'{D}images/{id}-fine.png',T); png(f'{D}images/{id}-fine-high.png',np.repeat(hp(T)[::2,::2,None],3,2)); R={}
    for n in A:
        if n=='fine': continue
        o,m=rgb(n+'-one'),rgb(n+'-mean'); t=sorted(J['ms'].get(n) or [0]); l=100*(lin(n+'-mean')/L-1); print(f"{id} {n:10s} {t[len(t)//2]:6.1f} ms | one frame {st(o)} | settled {st(m)} | light {' '.join('%+5.1f'%x for x in l)} %",flush=True)
        for q,a in (('one',o),('settled',m)): png(f'{D}images/{id}-{n}-{q}.png',a); png(f'{D}images/{id}-{n}-{q}-high.png',np.repeat(hp(a)[::2,::2,None],3,2))
        d=blur(abs(o-T).max(-1),60)[130:-130,130:-130]; y,x=np.unravel_index(d.argmax(),d.shape); c=lambda a:np.repeat(np.repeat(a[y:y+260,x:x+260],2,0),2,1); png(f'{D}images/{id}-{n}-worst.png',np.concatenate([c(T),c(o),c(m)],1))
