import numpy as np,time
from scipy.ndimage import map_coordinates
from scipy.special import erf
rng=np.random.default_rng(7)
# octahedral-free test: w(n)=sum of octaves of band-limited 3D noise evaluated on the unit sphere
G=64;k=np.fft.fftfreq(G)*G;K=np.sqrt(sum(a**2 for a in np.meshgrid(k,k,k,indexing='ij')))
def band():
    f=np.fft.ifftn(np.fft.fftn(rng.normal(size=(G,)*3))*((K>=6)&(K<12))).real;return f/f.std()
B=[band() for _ in range(6)]
# octave o: ~8 cells of wavelength ~ G/8.5 texels; wavelength on unit sphere lam=0.8/2^o
def w(p,octs,aol=.05):
    r=np.linalg.norm(p,axis=0);n=p/np.maximum(r,1e-9);s=np.zeros(r.shape)
    for o in octs:
        lam=.8/2**o;q=n/lam*(G/8.5)
        s+=aol*lam/np.sqrt(2)*map_coordinates(B[o],q+17*o,order=1,mode='grid-wrap')
    return s
def f(p,octs):return np.linalg.norm(p,axis=0)-1-w(p,octs)
def Q(u):return .5*erf(u/np.sqrt(2))   # antiderivative of unit gaussian layer
def analytic(X,Y,octs,de,N,A):
    b2=X**2+Y**2;out=np.zeros(X.shape)
    hi=np.sqrt(np.maximum((1+A)**2-b2,0));lo=np.sqrt(np.maximum((1-A)**2-b2,0))
    for sg in(-1,1):
        s=np.linspace(0,1,N+1);T=[sg*(lo+(hi-lo)*u) for u in s]
        F=[f(np.stack([X,Y,t]),octs) for t in T]
        for i in range(N):
            dt=np.abs(T[i+1]-T[i]);df=F[i+1]-F[i];m=np.abs(df)>1e-3*de
            g=np.where(m,(Q(F[i+1]/de)-Q(F[i]/de))/np.where(m,df,1),np.exp(-.5*(F[i]/de)**2)/np.sqrt(2*np.pi)/de)
            out+=dt*g*(hi>0)
    return out
def brute(X,Y,octs,de,A,M):
    return analytic(X,Y,octs,de,M,A)
def grid(c,h,n):
    a=np.linspace(-h,h,n,endpoint=False)+h/n;return np.meshgrid(a+c[0],a+c[1],indexing='xy')
O=range(5);A=.09;de=.002
X,Y=grid((0,0),1.12,256);ref=brute(X,Y,O,de,A,400);
print('sheet area conserved: sum I dA /4pi =',ref.sum()*(2.24/256)**2/4/np.pi)
def blur(a,k=1):
    from scipy.ndimage import gaussian_filter;return gaussian_filter(a,k)
for N in(4,8,16,32):
    t=time.time();a=analytic(X,Y,O,de,N,A);
    print('N per side',N,'mean abs err/mean',np.abs(a-ref).mean()/ref.mean(),'after 1px blur',np.abs(blur(a)-blur(ref)).mean()/ref.mean(),'total',a.sum()/ref.sum())
# LOD: drop unresolved octaves, widen layer
for keep in(3,2,0):
    un=[o for o in O if o>=keep];s=np.sqrt(sum((.05*.8/2**o/np.sqrt(2))**2 for o in un))
    d=np.sqrt(de**2+s**2);a=analytic(X,Y,range(keep),d,64,A+3*s if 1 else A)
    c=lambda z,k:z.reshape(256//k,k,256//k,k).mean((1,3))
    k=2**max(0,6-keep-1);k=min(k,32)
    print('LOD keep',keep,'layer',round(d,4),'total ratio',a.sum()/ref.sum(),'err at',k,'px bins',np.abs(c(a,k)-c(ref,k)).mean()/ref.mean())
from PIL import Image
Xz,Yz=grid((.62,.62),.28,512);z=analytic(Xz,Yz,O,.0008,96,A)
Xf,Yf=grid((0,0),1.12,768);full=analytic(Xf,Yf,O,de,64,A)
sm=analytic(Xf,Yf,[],.01,32,A)
from scipy.ndimage import zoom
g=lambda a:np.uint8(255*np.clip(np.arcsinh(a/1.5)/np.arcsinh(40/1.5),0,1)[::-1])
Image.fromarray(np.hstack([g(sm),g(full),g(zoom(z,1.5,order=1))])).save('shell.png')
P=np.abs(np.fft.fft2((z-z.mean())*np.outer(np.hanning(512),np.hanning(512))))**2
kk=np.hypot(*np.meshgrid(np.fft.fftfreq(512)*512,np.fft.fftfreq(512)*512));kb=np.arange(4,100);p1=np.array([P[(kk>=q)&(kk<q+1)].sum() for q in kb])
print('1D power slope of zoom, k 4-100:',np.polyfit(np.log(kb),np.log(p1),1)[0])
