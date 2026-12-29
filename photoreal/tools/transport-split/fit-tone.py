"""fit-tone.py <scene dir> <view...>: fit score.py's display curve (gain, black level, band weights) to the captured picture; adds to tone.json."""
import sys; from score import *
from scipy.optimize import minimize
D=sys.argv[1]+'/'; f=os.path.join(H,'tone.json'); K=json.load(open(f))
for v in sys.argv[2:]:
    o=tent(np.fromfile(D+v+'.out','f4').reshape(945,1512,4)[...,1:].astype('f8')); r=np.fromfile(D+v+'.rgba','u1').reshape(1890,3024,4)[...,:3].astype('f8'); r=(r[::2,::2]+r[1::2,::2]+r[::2,1::2]+r[1::2,1::2])/4
    g=np.random.default_rng(1); i=g.integers(20,925,20000),g.integers(20,1490,20000); o,r=o[i],r[i]; y=np.median(o@LU)
    un=lambda p:dict(G=float(np.exp(p[0])/y),b=float(np.exp(p[1])*y),w=[float(np.exp(p[2])),1.0,float(np.exp(p[3]))]); c=lambda p:float(np.minimum(abs(levels(o,un(p))-r),12).mean())
    best=min((minimize(c,(a,b,0,0),method='Nelder-Mead',options=dict(maxiter=600,xatol=1e-4,fatol=1e-4)) for a in (-4,-2,0) for b in (-4,-1)),key=lambda q:q.fun)
    k=un(best.x); d=abs(levels(o,k)-r).max(-1); print(v,k,'median error %.2f p90 %.2f levels'%(np.median(d),np.percentile(d,90)),flush=True); K[v]=k
json.dump(K,open(f,'w'))
