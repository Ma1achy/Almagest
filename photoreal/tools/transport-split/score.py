"""Scoring of march.cpp output, numpy only. Levels are 8-bit display values through the view's own tone fit (tone.json)."""
import numpy as np,json,os,sys,zlib,struct
H=os.path.dirname(os.path.abspath(__file__)); LU=np.array([.212639006,.715168679,.072192315]); NC=8
CN=['noise','star','gas','light','intervals','shear','phi','fetch']
def tone(c,q=9.2):
    y=np.maximum(c@LU,1e-12); m=np.arcsinh(q*y)/np.arcsinh(q); W=.98; d=(c-y[...,None])*(m/y)[...,None]; hi=d.max(-1); lo=-d.min(-1); ch=np.ones_like(y)
    ch=np.where(hi>W-m,(W-m)/np.maximum(hi,1e-9),ch); ch=np.where(lo>m,np.minimum(ch,m/np.maximum(lo,1e-9)),ch)
    x=np.clip(m[...,None]+d*ch[...,None],0,1); return 255*np.where(x<=.0031308,12.92*x,1.055*np.maximum(x,1e-9)**(1/2.4)-.055)
def levels(e,k):
    x=e*np.array(k['w']); y=np.maximum(x@LU,1e-20); b=k['b']; d=y-b; s=.5*(d+np.sqrt(d*d+(.2*b)**2))/y if b>0 else np.ones_like(y)
    return tone(x*s[...,None]*k['G'])
def tent(a):
    for ax in (0,1):
        p=np.pad(a,[(1,1) if i==ax else (0,0) for i in range(a.ndim)],'edge'); n=a.shape[ax]; t=lambda i:np.take(p,range(i,i+n),ax); a=.25*t(0)+.5*t(1)+.25*t(2)
    return a
def gauss(a,s):
    r=int(3*s+1); k=np.exp(-.5*(np.arange(-r,r+1)/s)**2); k/=k.sum()
    for ax in (0,1): a=np.apply_along_axis(lambda v:np.convolve(np.pad(v,r,'edge'),k,'valid'),ax,a)
    return a
def load(f,ns,blocks):
    a=np.fromfile(f,'f4').reshape(-1,ns,4+NC); out=[]; o=0
    for x,y,w,h in blocks: out.append(a[o:o+w*h].reshape(h,w,ns,4+NC)); o+=w*h
    return out
def snap(s): return [((x//16)*16,(y//8)*8,(w+15)//16*16,(h+1)//2*2) for x,y,w,h in (tuple(map(int,b.split(':'))) for b in s.split(';'))]
BANDS=((.7,1.4),(1.4,2.8),(2.8,5.6))
def score(B,i,r,k,s=0):
    """setting i against r (indices) over blocks; s: use one tent on both"""
    E=[];L=[];tx=[];lin=[]
    for b in B:
        A=levels(tent(b[:,:,i,1:4].astype('f8')),k); R=levels(tent(b[:,:,r,1:4].astype('f8')),k); d=(A-R)[2:-2,2:-2]; E.append(abs(d).max(-1).ravel()); L.append(d.mean((-1)).ravel())
        lin.append((b[:,:,i,1:4].sum((0,1)),b[:,:,r,1:4].sum((0,1)))); ya,yr=A@LU,R@LU
        for lo,hi in BANDS: da,dr=(gauss(y,lo)-gauss(y,hi) for y in (ya,yr)); tx.append((da[6:-6,6:-6].ravel(),dr[6:-6,6:-6].ravel()))
    e=np.concatenate(E); n=len(BANDS); t=[]
    for q in range(n):
        a=np.concatenate([tx[j][0] for j in range(q,len(tx),n)]); c=np.concatenate([tx[j][1] for j in range(q,len(tx),n)]); t.append((a.std()/max(c.std(),1e-9),float((a*c).mean()/max(a.std()*c.std(),1e-12))))
    la,lr=(sum(x[j] for x in lin) for j in (0,1)); cn=np.concatenate([b[:,:,i,4:].reshape(-1,NC) for b in B]).mean(0)
    return dict(med=float(np.median(e)),p99=float(np.percentile(e,99)),over2=float((e>2).mean()*100),bias=float(np.concatenate(L).mean()),light=[float(100*(x/y-1)) for x,y in zip(la,lr)],texture=[round(x[0],3) for x in t],match=[round(x[1],3) for x in t],counts={n:float(x) for n,x in zip(CN,cn)})
# cost in ms of the whole native Sun-size march (1.43 M rays, M3), from measured variants: see README
def cost(c): return 72+.62*c['gas']+.70*c['star']+.10*c['light']+.312*c['noise']+.25*c['fetch']
def row(n,q): return f"{n:26s} med {q['med']:4.1f} p99 {q['p99']:5.1f} >2 {q['over2']:5.1f}% bias {q['bias']:+5.2f} light {q['light'][1]:+6.1f}% | contrast {' '.join('%.2f'%x for x in q['texture'])} match {' '.join('%.2f'%x for x in q['match'])} | gas {q['counts']['gas']:6.0f} star {q['counts']['star']:5.0f} fetch {q['counts']['fetch']:5.0f} noise {q['counts']['noise']:7.0f} est {cost(q['counts']):5.0f} ms"
def png(f,a):
    a=np.clip(np.round(a),0,255).astype('u1'); h,w=a.shape[:2]; c=lambda t,d:struct.pack('>I',len(d))+t+d+struct.pack('>I',zlib.crc32(t+d))
    open(f,'wb').write(b'\x89PNG\r\n\x1a\n'+c(b'IHDR',struct.pack('>IIBBBBB',w,h,8,2,0,0,0))+c(b'IDAT',zlib.compress(np.concatenate([np.zeros((h,1),'u1'),a.reshape(h,-1)],1).tobytes(),9))+c(b'IEND',b''))
