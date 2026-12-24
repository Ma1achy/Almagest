"""motion.py <scene dir> <out dir> <view> <frame> <blocks> <dx,dy,dz> <positions> <setting...>: slide the camera by the given step and
report how much each setting's error changes from one position to the next (levels), beside the error itself. A march that
pops or crawls changes much more than it is wrong. jit=fixed: one jitter for all; jit=run: each position the next one, as in motion.
Every position has its own reference (1/16 step, 4 phases). JSON in <out>/<TAG>.json, picture: columns settings, rows positions (30x change)."""
import sys,os,subprocess
from score import *
D,O,V,F,B,M,N=sys.argv[1:8]; S=sys.argv[8:]; N=int(N); T=os.environ.get('TAG','motion'); M=np.array([float(x) for x in M.split(',')]); bl=snap(B); K=json.load(open(os.path.join(H,'tone.json'))); k=K.get(V) or K[V.rstrip('0123456789')]
R={}
for jit in ('fixed','run'):
    E=[]
    for i in range(N):
        s=['ref,y=.0625,ph=4,j=20']+[x+(f',j={i}' if jit=='run' else '') for x in S]; f=f'{O}/{T}.f32'
        subprocess.run([os.path.join(H,'build',os.environ.get('BIN','march')),D,V,F,B,f,*s],check=True,env={**os.environ,'MOVE':','.join('%.9g'%x for x in M*i)})
        L=[np.stack([levels(tent(b[:,:,q,1:4].astype('f8')),k) for q in range(len(s))]) for b in load(f,len(s),bl)]; os.remove(f)
        E.append([b[1:]-b[:1] for b in L]); 
        if i==0: ref=L
        shift=np.mean([abs(b[0]-a[0]).mean() for a,b in zip(ref,L)]) if i==1 else (shift if i else 0)
    for q,x in enumerate(S):
        n=x.split(',')[0]; err=np.concatenate([abs(e[b][q]).max(-1).ravel() for e in E for b in range(len(bl))]); ch=np.concatenate([abs(E[i+1][b][q]-E[i][b][q]).max(-1).ravel() for i in range(N-1) for b in range(len(bl))])
        # low-pass change: whole patches stepping together show up here, sample noise does not
        lo=np.concatenate([abs(gauss(E[i+1][b][q]-E[i][b][q],4)).max(-1).ravel() for i in range(N-1) for b in range(len(bl))])
        R[f'{n} {jit}']=r=dict(err=float(np.median(err)),change=float(np.median(ch)),change99=float(np.percentile(ch,99)),patch=float(np.median(lo)),patch99=float(np.percentile(lo,99)))
        print(f'{n:14s} {jit:5s} '+' '.join(f'{a} {b:5.2f}' for a,b in r.items()),flush=True)
    P=[np.concatenate([128+30*(E[i+1][b][q]-E[i][b][q]) for q in range(len(S))],1) for i in range(N-1) for b in range(len(bl))]
    png(f'{O}/{T}-{jit}.png',np.repeat(np.repeat(np.concatenate(P,0),2,0),2,1))
print('camera step moves the reference by %.2f levels (mean)'%shift)
json.dump(R,open(f'{O}/{T}.json','w'),indent=0)
