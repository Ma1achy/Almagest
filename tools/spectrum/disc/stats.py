import sys,numpy as np
from numpy.fft import fft2,fftshift,fftfreq
# usage: stats.py file half label
f,half=sys.argv[1],float(sys.argv[2])
d=np.fromfile(f,'f4');N=int(round((d.size/3)**.5));d=d.reshape(3,N,N)
px=2*half/N
from scipy.ndimage import gaussian_filter as G
x=(np.arange(N)+.5)*px-half;X,Y=np.meshgrid(x,x);R=np.hypot(X,Y)
def slope(a,l0,l1,rmax=14):
    a=np.where(np.isfinite(a),a,0);w=np.clip((rmax-R)/2,0,1)*np.clip((R-3)/2,0,1);w=w*w*(3-2*w)
    P=np.abs(fft2(a*w))**2;k=fftfreq(N,px);K=np.hypot(*np.meshgrid(k,k))
    e=np.geomspace(1/l1,1/l0,13);c=[];p=[]
    for a0,b0 in zip(e,e[1:]):
        s=(K>=a0)&(K<b0)
        if s.sum()>4:c.append(np.sqrt(a0*b0));p.append(P[s].mean())
    return -np.polyfit(np.log(c),np.log(p),1)[0]
def flat(a):  # divide by the azimuthal mean
    b=np.bincount((R/px/4).astype(int).ravel(),a.ravel())/np.maximum(1,np.bincount((R/px/4).astype(int).ravel()));return a/np.maximum(1e-30,b[(R/px/4).astype(int)])
for n,a in zip(('map','map*detail','H2'),d):
    out=[n]
    for beam in (.04,.167):
        s=G(a,beam/2.355/px) if beam>px else a
        q=flat(s);sel=(R>4)&(R<12)&(q>0)
        l=np.log10(q[sel]);
        o=(R>1)&(R<14)&(s>0);w=np.percentile(np.log10(s[o]),[16,84])
        out.append(f'beam {beam*1000:.0f}pc: beta(.4-10) {slope(s,.4,10):.2f} beta(.15-1.5) {slope(a,.15,1.5):.2f} sigma4-12 {l.std():.2f} dex, width16-84 {w[1]-w[0]:.2f}')
        # power by scale: rms of ln in octave bands of the flattened map
        ln=np.log(np.maximum(q,1e-3))
        bands=[]
        for L in (.17,.35,.7,1.4,2.8):
            b=G(ln,L/4/px)-G(ln,L/2/px);bands.append(b[sel].std())
        out.append('bands .17 .35 .7 1.4 2.8: '+' '.join(f'{b:.2f}' for b in bands))
    if n=='map*detail': out.append(f'mean(map*detail)/mean(map) = {d[1][R<14].mean()/d[0][R<14].mean():.3f}')
    print('\n   '.join(out))
import matplotlib;matplotlib.use('Agg');import matplotlib.pyplot as p
fig,ax=p.subplots(1,3,figsize=(24,8))
for a,m in zip(ax,d):
    a.imshow(np.arcsinh(m/np.percentile(m[R<14],80)*2),cmap='inferno',origin='lower');a.axis('off')
p.subplots_adjust(0,0,1,1,0,0);p.savefig(sys.argv[3],dpi=80)
