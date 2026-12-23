# preview.py DUMP OUT.npy incl az zoomkpc W H : dust light at an optically thin wavelength (dust x a smooth heating law), CPU
import sys,json,os,numpy as np
from numba import njit,prange
D,O=sys.argv[1:3];inc,az,half=map(float,sys.argv[3:6]);W,H=map(int,sys.argv[6:8])
J=json.load(open(D+'.json'));k=J['k'];M=np.fromfile(D+'.map','f4').reshape(512,512,4);A=np.fromfile(D+'.aux','f4').reshape(512,512,4);P=np.fromfile(D+'.params','f4');L=np.fromfile(D+'.lut','f4').reshape(4,64,64)
T=P[16:16+8*64].reshape(64,8);bub=P[4:12];lift=P[12]
rot=np.array(J['rot']).reshape(16,3,3);off=np.array(J['off']);f=np.array(J['f']);band=np.array(J['band']);sh=np.array(J['shear']['turn']);maxR=J['shear']['maxR']/k;SH=float(os.environ.get('SH',2.4));LIGHT=float(os.environ.get('LIGHT',4));ph=np.array([.279,.916,.766])
@njit(inline='always')
def U(x):return np.uint32(x)
@njit(inline='always')
def noise(x,y,z):
    ix=int(np.floor(x));iy=int(np.floor(y));iz=int(np.floor(z));fx=x-ix;fy=y-iy;fz=z-iz
    ux=fx*fx*fx*(fx*(fx*6-15)+10);uy=fy*fy*fy*(fy*(fy*6-15)+10);uz=fz*fz*fz*(fz*(fz*6-15)+10);n=0.
    for c in range(8):
        a=c&1;b=(c>>1)&1;d=c>>2
        h=(((ix+a)*0x8da6b343)+((iy+b)*0xd8163841)+((iz+d)*0xcb1ab31f))&0xffffffff
        h=((h^(h>>16))*0x7feb352d)&0xffffffff;h=((h^(h>>15))*0x846ca68b)&0xffffffff;h=h^(h>>16)
        r=((h>>2)*0x55555556)&0xffffffff;dx=fx-a;dy=fy-b;dz=fz-d
        p=dy if r>=0x80000000 else dx;q=dy if r<0x40000000 else dz
        n+=(ux if a else 1-ux)*(uy if b else 1-uy)*(uz if d else 1-uz)*((-p if h&1 else p)+(-q if h&2 else q))
    return n
@njit(inline='always')
def ss(a,b,x):
    t=min(1.,max(0.,(x-a)/(b-a)));return t*t*(3-2*t)
@njit
def gamer(x,y,z,fp):
    r=np.hypot(x,y);u=min(14.999,15*np.sqrt(r/maxR));i=int(u);g=sh[i+1]-sh[i];th=SH*W_*(sh[i]+(u-i)*g);st=SH*abs(.5*u*g)
    c=np.cos(th);s=np.sin(th);qx=(c*x-s*y)/TP;qy=(s*x+c*y)/TP;qz=z*1.0872/TP;stretch=max(.5*(st+np.sqrt(4+st*st)),1.0872);out=0.
    for b in range(4):
        zz2=0.;su=0.;ax=ay=az=0.;sq=stretch*(1.5 if b else 1.)
        for h in range(2):
            zr=0.;un=0.;dv=0.
            for o in ((4*b,4*b+3) if h==0 else (4*b+1,4*b+2)):
                w=1-ss(.25,.5,fp/TP*sq*f[o]);e=band[o]*(1. if b or r>=DRIVE else 1-ss(1.,2.,1/(max(CORE+(1-CORE)*r/DRIVE,.25)*f[o])));dv+=e*e;un+=(1-w*w)*e*e
                if w<=0:continue
                R=rot[o];X=qx*f[o];Y=qy*f[o];Z=qz*f[o]
                zr+=w*e*noise(R[0,0]*X+R[0,1]*Y+R[0,2]*Z+17*off[o,0]+31*ph[0],R[1,0]*X+R[1,1]*Y+R[1,2]*Z+17*off[o,1]+31*ph[1],R[2,0]*X+R[2,1]*Y+R[2,2]*Z+17*off[o,2]+31*ph[2])
            zz2+=zr*zr/(dv*.0729);su+=.5*un/dv;zr*=.1/f[4*b]/np.sqrt(dv*.0729)
            if h==0:ax+=.36*zr;ay+=.48*zr;az+=.8*zr
            else:ax+=.8*zr;ay-=.6*zr
        qx+=ax;qy+=ay;qz+=az
        su=min(1.,np.sqrt(su))
        if su>=1:break
        xx=min(62.999,max(0.,np.sqrt(min(np.sqrt(zz2),8)/8)*64-.5));yy=min(62.999,su*63);i=int(xx);j=int(yy);a=xx-i;d=yy-j
        out+=(1-d)*((1-a)*L[b,j,i]+a*L[b,j,i+1])+d*((1-a)*L[b,j+1,i]+a*L[b,j+1,i+1])
    return np.exp(out)
DRIVE,CORE=J['drive'];CALM=.81;LOSS=J['loss']  # vt-sample.wgsl VT_CALM, gas-maps.ts CALM_LOSS
W_=J['winding'];TP=.35/k;rMin=J['rMin'];ln=J['ln']
@njit
def rho(x,y,z,fp):
    r=np.hypot(x,y);u=np.log(max(r,1e-6)/rMin)/ln
    if u>=.999:return 0.  # inside the first row the map keeps its value, as the renderer does
    q=min(62.999,max(0,u*64-.5));i=int(q);a=q-i;R=(1-a)*T[i]+a*T[i+1]
    t=(np.arctan2(y,x)-R[3])/(2*np.pi);v=(t-np.floor(t))*512-.5;w=min(510.999,max(0.,u*512-.5));i=int(w);j=int(np.floor(v));a=w-i;b=v-j
    m0=m1=m2=m3=zz=mc=yg=0.
    for p in range(2):
        for s in range(2):
            c=(a if p else 1-a)*(b if s else 1-b);e=M[i+p,(j+s)%512];g=A[i+p,(j+s)%512];m0+=c*(e[0]+g[3]);mc+=c*g[3];yg+=c*g[2];m1+=c*e[1];m2+=c*e[2];m3+=c*e[3];zz+=c*g[0]
    d=abs(z-zz);n=0.
    sm=0.;q=0
    for c,h in ((m0,R[0]),(m1,R[1]),(m2,R[2])):
        rate=1.8138/h;e=np.exp(-d*rate);v=c*rate*e/((1+e)*(1+e));n+=v
        if q==2:sm+=v*CALM*np.exp(-LOSS*yg)
        q+=1
    v=m3*np.exp(-d/lift)/(2*lift);n+=v
    if n<1e-5:return 0.
    return (sm+(n-sm)*gamer(x,y,z-zz,fp))*(.15+np.exp(-(r*k-8)/LIGHT))
@njit(parallel=True)
def go(W,H,half,inc,az):
    out=np.zeros((H,W),np.float32);ci,si=np.cos(inc),np.sin(inc);ca,sa=np.cos(az),np.sin(az);px=2*half/W/k;edge=ci<.2
    for j in prange(H):
        for i in range(W):
            X=(i+.5-W/2)*px;Y=(H/2-j-.5)*px
            # ray: point = X*right + Y*up + t*dir ; dir=(0,si... ) in tilted frame
            if edge: n=1100;t0=-26/k;dt=52/k/n
            else: n=90;tc=-Y*si/ci;t0=0.;dt=0.
            jit=((i*73856093^j*19349663)&1023)/1024.;s=0.
            for q in range(n):
                t=t0+(q+jit)*dt
                if not edge:w=8*(q+jit)/n-4;t=tc+1.4/k/ci*np.sinh(w)/27.29;dt=1.4/k/ci*np.cosh(w)/27.29*8/n
                yy=Y*ci+t*-si if False else Y*ci-t*si;zz=Y*si+t*ci
                x=ca*X-sa*yy;y=sa*X+ca*yy
                if abs(zz)<3.2/k:s+=rho(x,y,zz,max(px,.4*dt))*dt
            out[j,i]=s
    return out
a=go(W,H,half,np.radians(inc),np.radians(az));np.save(O,a)
