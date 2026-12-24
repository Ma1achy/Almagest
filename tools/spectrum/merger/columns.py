# columns.py PREFIX TIME TEXEL OUT.png : what the march would draw from the parcels' bricks (deposit.ts.txt with OUT=PREFIX), beside the parcels themselves
# and the stars' own map. Rows: from the pole, edge-on, whole sky from 8 kpc in the first disc. Prints mass by part.
import sys,numpy as np
from numba import njit,prange
from PIL import Image
P,T,H,O=sys.argv[1:5];h=float(H);LAY=.12;FOLD=float(__import__('os').environ.get('FOLD','.5'));L=45.;N=450
D=[]
for g in(0,1):
    n=f'{P}-{T}-{H}-{g}';D.append((np.fromfile(n+'.texels','f4').reshape(-1,9),np.fromfile(n+'.gas','f4').reshape(-1,5),np.fromfile(n+'.stars','f4').reshape(-1,5)))
lo=np.min([d[0][:,:3].min(0) for d in D],0).astype(int)-1;hi=np.max([d[0][:,:3].max(0) for d in D],0).astype(int)+2
def grid(t):
    G=np.zeros((*(hi-lo+1),4),'f4');i=(t[:,:3]-lo).astype(int);S=t[:,3];G[i[:,0],i[:,1],i[:,2]]=np.stack([S,S*t[:,4],S*(t[:,5]**2+t[:,4]**2),t[:,8]],-1);return G
Gs=[grid(d[0]) for d in D]
@njit(inline='always')
def rho(G,lo,x,y,z,h):
    a=x/h-lo[0];b=y/h-lo[1];c=z/h-lo[2];i=int(np.floor(a));j=int(np.floor(b));k=int(np.floor(c))
    if i<0 or j<0 or k<0 or i>=G.shape[0]-1 or j>=G.shape[1]-1 or k>=G.shape[2]-1:return 0.
    a-=i;b-=j;c-=k;S=Z=V=R=0.
    for e in range(8):
        u=e&1;v=e>>1&1;w=e>>2;W=(a if u else 1-a)*(b if v else 1-b)*(c if w else 1-c);g=G[i+u,j+v,k+w];S+=W*g[0];Z+=W*g[1];V+=W*g[2];R+=W*g[3]
    if S<=0:return R
    # One sheet: its column over its own layer. Several (their heights differ by more than the layer): the mass where it is.
    Z/=S;s=max(V/S-Z*Z,0.);q=1.8138/LAY;e=np.exp(-abs(Z)*q);w=min(1.,max(0.,(np.sqrt(s)/LAY-FOLD)/FOLD));w=w*w*(3-2*w);return (1-w)*S*q*e/(1+e)**2+w*R
@njit(parallel=True)
def look(G,lo,h,E,U,V,F,n,step,m,half,sky):
    o=np.zeros((m,2*m if sky else m),'f4')
    for j in prange(m):
        for i in range(o.shape[1]):
            if sky:
                l=np.pi-(i+.5)/m*np.pi;b=np.pi/2-(j+.5)/m*np.pi;d=np.cos(b)*np.cos(l)*F+np.cos(b)*np.sin(l)*U+np.sin(b)*V;p=E;t0=0.
            else:d=F;p=E+U*((i+.5)/m*2-1)*half-V*((j+.5)/m*2-1)*half;t0=-n*step/2
            s=0.
            for q in range(n):
                t=t0+(q+.5)*step;s+=rho(G,lo,p[0]+d[0]*t,p[1]+d[1]*t,p[2]+d[2]*t,h)
            o[j,i]=s*step
    return o
def bin_(x,E,U,V,F,m,half,sky,w):
    d=x-E
    if sky:
        r=np.sqrt((d*d).sum(1));l=np.arctan2(d@U,d@F);b=np.arcsin(np.clip(d@V/r,-1,1));i=((np.pi-l)/np.pi*m).astype(int);j=((np.pi/2-b)/np.pi*m).astype(int);o=np.zeros((m,2*m));w=w/r**2/np.cos(b)/(np.pi/m)**2
    else:i=np.floor((d@U/half+1)/2*m).astype(int);j=np.floor((1-d@V/half)/2*m).astype(int);o=np.zeros((m,m));w=w/(2*half/m)**2
    k=(i>=0)&(j>=0)&(i<o.shape[1])&(j<m);np.add.at(o,(j[k],i[k]),w[k]);return o
from scipy.ndimage import gaussian_filter as GF
X,Y,Z=np.eye(3);g=np.concatenate([d[1] for d in D]);s=np.concatenate([d[2] for d in D]);c=np.average(g[:,:3],0,g[:,3])
c=c.astype(float);half=float(__import__('os').environ.get('HALF',0)) or min(L,1.1*np.percentile(np.abs(g[:,:3]-c),99.7));sun=D[0][1][np.argmin(abs(D[0][1][:,4]-8))][:3].astype(float)+np.array([.01,.01,.3])
rows=[]
for E,U,V,F,sky in((c,X,Y,-Z,False),(c,X,Z,Y,False),(sun,X,Y,Z,True)):
    deep=2.02*np.abs(((np.stack([lo,hi])*h-c)@F)).max() # through all the gas, however deep
    a=sum(look(G,lo,h,E,U,V,F,int(deep*750/half) if not sky else 1000,deep/int(deep*750/half) if not sky else .06,N if not sky else N//2,half,sky) for G in Gs);m=a.shape[0]
    b=GF(bin_(g[:,:3].astype(float),E,U,V,F,m,half,sky,g[:,3]),1.);e=GF(bin_(s[:,:3].astype(float),E,U,V,F,m,half,sky,s[:,3]),1.)
    v=np.percentile(a[a>0],99.5);w=np.percentile(e[e>0],99.5);f=lambda q,r:(255*np.clip(np.arcsinh(30*q/r)/np.arcsinh(30),0,1)).astype('u1')
    if not rows and __import__('os').environ.get('HALF'):np.save(O[:-4],np.stack([a,b]).astype('f4'));break  # one frame of a time sequence
    if not sky:
        S=2/(2*half/N);A,B=GF(a,S),GF(b,S);print('view',len(rows),'mass drawn / parcels %.3f'%(a.sum()/b.sum()),'median |ln ratio| at 2 kpc, where there is gas %.2f'%np.median(abs(np.log(np.maximum(A,1e-12)/B))[B>.002*b.max()]))
        if not rows:
            y,x=np.mgrid[:N,:N];cs=[np.average(d[1][:,:3],0,d[1][:,3]*(d[1][:,4]<4)) for d in D];R=np.min([np.hypot((x+.5)/N*2*half-half+c[0]-q[0],half-(y+.5)/N*2*half+c[1]-q[1]) for q in cs],0)
            for n,k in(('within 8 kpc of a centre',R<8),('8-20 kpc',(R>=8)&(R<20)),('beyond 20 kpc',R>=20)):print('  ',n,'drawn %.3f parcels %.3f of the gas, ratio %.3f'%(a[k].sum()/b.sum(),b[k].sum()/b.sum(),a[k].sum()/max(b[k].sum(),1e-9)))
    rows.append(np.concatenate([f(a,v),f(b,v),f(e,w)],1))
if not rows:sys.exit()
W=max(r.shape[1] for r in rows);Image.fromarray(np.concatenate([np.pad(r,((0,4),(0,W-r.shape[1]))) for r in rows],0)).save(O);print('half width kpc',round(half,1))
