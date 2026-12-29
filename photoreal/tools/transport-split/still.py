"""still.py <gpu out dir> <view id> <arm...>: moving and settled pictures against the fine march (step limit lifted), from walk.js planes.
Light: whole frame, and per block of 32 half-resolution texels (mean size of the error, worst block). Displayed picture: levels off, and detail
in three bands of native pixels (4-16, 16-64, 64-256): strength over the truth's / correlation with it. Grain dominates the finest band: look before believing it."""
import os; from score import *
D=sys.argv[1]+'/'; id=sys.argv[2]; B=32; W,Y=3024,1890; p=lambda n,e:f'{D}planes/walk-{id}-{n}.{e}'
def light(n): x=np.fromfile(p(n,'f32'),'f4').reshape(945,1512,4)[...,1:].astype('f8').mean(-1); h,w=945//B*B,1512//B*B; return x[:h,:w].reshape(h//B,B,w//B,B).mean((1,3))
def rgb(n): return np.fromfile(p(n,'rgba'),'u1').reshape(Y,W,4)[...,:3].astype('f4')
fy=np.fft.fftfreq(Y)[:,None]; fx=np.fft.rfftfreq(W)[None]; f=np.hypot(fy,fx); BD=((4,16),(16,64),(64,256)); bands=[((f>1/hi)&(f<1/lo)).astype('f4') for lo,hi in BD]
def calm(a): # points and compact sources flattened to their surroundings' level, so that they do not count as dust texture
    m=np.minimum(a.mean(-1),np.percentile(TR.mean(-1),99)); return np.fft.rfft2(m)
TL,TR=light('fine-mean'),rgb('fine-mean'); TD=[np.fft.irfft2(calm(TR)*b,(Y,W)) for b in bands]; OK=[abs(t)<np.percentile(abs(t),99) for t in TD]
def detail(a):
    F=calm(a); o=[]
    for b,t,k,(lo,hi) in zip(bands,TD,OK,BD): v=np.fft.irfft2(F*b,(Y,W))[k]; t=t[k]; o.append('%d-%d px %.2f/%.2f'%(lo,hi,np.sqrt((v*v).mean()/(t*t).mean()),(v*t).mean()/np.sqrt((v*v).mean()*(t*t).mean())))
    return ', '.join(o)
for a in sys.argv[3:]:
    for q in ('one','mean'):
        if not os.path.exists(p(f'{a}-{q}','rgba')): continue
        s=f'{id:12s} {a:10s} {"moving" if q=="one" else "still "}'
        if os.path.exists(p(f'{a}-{q}','f32')): L=light(f'{a}-{q}'); e=100*(L/TL-1); s+=f' light {100*(L.mean()/TL.mean()-1):+6.1f}% blocks mean {abs(e).mean():5.1f}% worst {e.flat[abs(e).argmax()]:+6.1f}%'
        else: s+=' '*49
        x=rgb(f'{a}-{q}'); d=abs(x-TR).max(-1); print(s+f' | level {x.mean()-TR.mean():+5.2f}, off: median {np.median(d):4.1f} p99 {np.percentile(d,99):5.1f} >2 {(d>2).mean()*100:5.1f}% | detail '+detail(x),flush=True)
