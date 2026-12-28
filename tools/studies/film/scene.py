"""The test scene of the film page, as light in 27 narrow bands: a stone sill in low sun with balls of known colours, a grey scale, leaves behind, and lamps before a dark wall.
Every colour is a spectrum, so that films can part: skin, leaves with their infrared, lamps of different gases.
python3 tools/studies/film/scene.py <width> <height> <samples> <out without ending> <picture for the view behind>
Writes <out>.f32 (height x width x 27, 380 to 900 nm) and <out>.png for the eye. About ten minutes at 960 640 48. The view behind is a picture of this engine."""
import numpy as np, sys
from PIL import Image
W,H,SPP=[int(x) for x in sys.argv[1:4]]; out=sys.argv[4]; rng=np.random.default_rng(7)
nm=np.arange(380,901,20).astype(float); N=len(nm)
g=lambda c,w: np.exp(-4*np.log(2)*((nm-c)/w)**2)
sig=lambda c,w: 1/(1+np.exp(-(nm-c)/w))
def planck(K): return (555/nm)**3*np.expm1(14387769/(555*K))/np.expm1(14387769/(nm*K))
V=np.exp(-.5*((nm-560)/np.where(nm<560,43,45))**2); Y=lambda s:(s*V).sum()/V.sum()
norm=lambda s:s/Y(s)
SUN=norm(planck(4600)); SKY=norm(planck(5500)*(550/nm)**3.2)
melanin=lambda m: np.exp(-m*(nm/500)**-3.4)
blood=1-.32*(g(545,22)+g(577,20))-.38*g(420,50)
skinA=.68*melanin(.42)*blood*(.72+.28*sig(600,14)); skinB=.62*melanin(1.75)*blood*(.7+.3*sig(600,18))
leaf=.035+.085*g(552,60)+.5*sig(712,11)
MAT={'skinA':skinA,'skinB':skinB,'leaf':leaf*1.25,'red':.04+.62*sig(605,9),'blue':.05+.34*g(455,75)+.35*sig(760,18),'yellow':.05+.74*sig(515,11),'white':.86+0*nm,'grey':.18+0*nm,'black':.03+0*nm,'stone':.42+.10*(nm-380)/520}
hg=lambda *l: sum(w*g(c,12) for c,w in l)
LAMP={'tungsten':norm(planck(2700)),'neon':norm(hg((590,.5),(614,1),(640,1.6),(660,.7),(700,.9))),'sodium':norm(hg((589,1),(570,.12),(616,.1),(820,.25))),'green':norm(hg((546,1),(577,.25),(436,.12))),'blue':norm(g(460,28))}
nrm=lambda v:v/np.linalg.norm(v,axis=-1,keepdims=True)
sun=nrm(np.array([-.72,.40,.42])); SUNL=9.0*SUN; SUNR=.012
# spheres: centre, radius, material, gloss
S=[((-3.05,.62,.1),.62,'skinA',.03),((-1.75,.62,-.35),.62,'skinB',.03),((-.55,.42,.75),.42,'red',.05),((.35,.62,-.3),.62,'leaf',.02),((.55,.34,1.05),.34,'yellow',.05),((1.55,.42,.6),.42,'blue',.05),((-2.35,.34,1.15),.34,'chrome',1),((-1.2,.26,1.35),.26,'white',.02)]
B=[((2.35,1.72,-.2),.10,'tungsten',900),((2.95,2.12,-.5),.085,'neon',260),((3.5,1.62,-.2),.085,'green',260),((4.05,2.05,-.5),.085,'sodium',420),((3.2,1.18,.3),.075,'blue',45)]
C=np.array([s[0] for s in S]+[b[0] for b in B]); R=np.array([s[1] for s in S]+[b[1] for b in B]); ns=len(S)
WALLX=1.95; WALLZ=-1.1
bg=np.asarray(Image.open(sys.argv[5]).convert('RGB'))/255.
bg=np.where(bg<=.04045,bg/12.92,((bg+.055)/1.055)**2.4); bg=bg/(1.06-bg.clip(0,1))**.75
lobeB=1-sig(495,12); lobeR=sig(588,11); lobeG=1-lobeB-lobeR; DAY=norm(planck(5500))
def view(rgb):
    # A picture back into light: three smooth lobes under daylight; what is green has the infrared of leaves.
    L=(rgb[...,0:1]*lobeR+rgb[...,1:2]*lobeG+rgb[...,2:3]*lobeB); green=np.clip((rgb[...,1:2]/np.maximum(np.maximum(rgb[...,0:1],rgb[...,2:3]),1e-4)-1.03)*4,0,1)
    base=np.where(nm>690,0,1)*L+np.where(nm>690,1,0)*rgb[...,0:1]*(550/nm)**1.5
    return DAY*(base+green*np.maximum(rgb[...,1:2],.05)*3.2*sig(712,11)*np.where(nm>690,1,sig(712,11)))
eye=np.array([.2,1.62,8.0]); at=np.array([.24,1.14,0]); fw=nrm(at-eye); rt=nrm(np.cross(fw,[0,1,0])); up=np.cross(rt,fw); tan=.315
def background(o,d):
    x=(d@rt)/(d@fw).clip(.05)/tan/(W/H); y=(d@up)/(d@fw).clip(.05)/tan; h,w=bg.shape[:2]
    u=((x*.5+.5)*.60+.05)*w; v=(.45-y*.36)*h; front=(d@fw)>.2; r=np.empty((len(d),N),np.float32)
    ui=u.clip(0,w-1).astype(int); vi=v.clip(0,h-1).astype(int); r[:]=1.0*view(bg[vi,ui])
    sky=~front|(d[:,1]>.45)|(np.abs(x)>1.4); r[sky]=(.55*SKY*(1.0+.5*(1-d[sky,1:2].clip(0,1)))); down=sky&(d[:,1]<0); r[down]=.10*DAY; return r
def noise(p,f): q=p*f; i=np.floor(q).astype(int); t=q-i; t=t*t*(3-2*t); h=lambda a,b:(np.sin(a*127.1+b*311.7)*43758.5453)%1; return (h(i[:,0],i[:,1])*(1-t[:,0])+h(i[:,0]+1,i[:,1])*t[:,0])*(1-t[:,1])+(h(i[:,0],i[:,1]+1)*(1-t[:,0])+h(i[:,0]+1,i[:,1]+1)*t[:,0])*t[:,1]
def hit(o,d,far=1e9,lamps=True):
    t=np.full(len(o),far); k=np.full(len(o),-1)
    for i in range(len(C) if lamps else ns):
        oc=o-C[i]; b=(oc*d).sum(1); D=b*b-(oc*oc).sum(1)+R[i]**2; ok=D>0; s=-b-np.sqrt(np.where(ok,D,0)); m=ok&(s>1e-3)&(s<t); t[m]=s[m]; k[m]=i
    with np.errstate(divide='ignore',invalid='ignore'):
        s=-o[:,1]/d[:,1]; z=o[:,2]+s*d[:,2]; m=(s>1e-3)&(s<t)&(z>-1.5)&(z<6); t[m]=s[m]; k[m]=100
        s=(WALLZ-o[:,2])/d[:,2]; x=o[:,0]+s*d[:,0]; y=o[:,1]+s*d[:,1]; m=(s>1e-3)&(s<t)&(x>WALLX)&(y>0); t[m]=s[m]; k[m]=101
        # the eave that keeps the lamps in shade
        s=(3.6-o[:,1])/d[:,1]; x=o[:,0]+s*d[:,0]; z=o[:,2]+s*d[:,2]; m=(s>1e-3)&(s<t)&(x>WALLX-.1)&(z<2.6)&(z>-1.2); t[m]=s[m]; k[m]=103
        s=(WALLX-o[:,0])/d[:,0]; y=o[:,1]+s*d[:,1]; z=o[:,2]+s*d[:,2]; m=(s>1e-3)&(s<t)&(y>0)&(y<3.6)&(z>-1.2)&(z<-.62); t[m]=s[m]; k[m]=104
        # the grey scale, a card standing on the sill
        s=(1.55-o[:,2])/d[:,2]; x=o[:,0]+s*d[:,0]; y=o[:,1]+s*d[:,1]; m=(s>1e-3)&(s<t)&(x>1.0)&(x<2.8)&(y>0)&(y<.34); t[m]=s[m]; k[m]=102
    return t,k
def onb(n): a=np.where(np.abs(n[:,:1])>.8,[[0,1,0]],[[1,0,0]]); u=nrm(np.cross(a,n)); return u,np.cross(n,u)
def trace(o,d,depth=0):
    n=len(o); L=np.zeros((n,N),np.float32); 
    if not n: return L
    t,k=hit(o,d); m=k<0; L[m]=background(o[m],d[m])
    lamp=(k>=ns)&(k<100)
    for i,b in enumerate(B): q=k==ns+i; L[q]=b[3]*(.35 if depth else 1)*LAMP[b[2]]
    idx=np.where((k>=0)&~lamp)[0]
    if not len(idx): return L
    o,d,t,k=o[idx],d[idx],t[idx],k[idx]; p=o+d*t[:,None]; nn=np.zeros_like(p); alb=np.zeros((len(p),N),np.float32); gloss=np.zeros(len(p))
    for i,s in enumerate(S):
        q=k==i; nn[q]=(p[q]-C[i])/R[i]; gloss[q]=s[3]; alb[q]=0 if s[2]=='chrome' else MAT[s[2]]
    q=k==100; nn[q]=[0,1,0]; f=.72+.30*noise(p[q][:,[0,2]]+9,3.1)*.6+.22*noise(p[q][:,[0,2]]+3,17)+.12*noise(p[q][:,[0,2]],61); alb[q]=MAT['stone']*(f*.82)[:,None]; gloss[q]=.012
    q=k==101; nn[q]=[0,0,1]; alb[q]=.055*MAT['stone']*(.8+.5*noise(p[q][:,[0,1]]+5,[6,1.3]))[:,None]
    q=(k==103)|(k==104); nn[q]=np.where((k[q]==103)[:,None],[[0,-1,0]],[[-1,0,0]]); alb[q]=.12*MAT['stone']
    q=k==102; nn[q]=[0,0,1]; step=((p[q][:,0]-1.0)/.3).astype(int).clip(0,5); alb[q]=np.array([.88,.55,.33,.18,.08,.03])[step][:,None]
    nn=np.where(((nn*d).sum(1)>0)[:,None],-nn,nn); p=p+nn*2e-3; e=np.zeros((len(p),N),np.float32)
    j=nrm(sun+SUNR*rng.normal(size=p.shape)); c=(nn*j).sum(1).clip(0); w=np.where(c>0)[0]
    if len(w): tt,kk=hit(p[w],j[w],lamps=False); w=w[kk<0]; e[w]+=(c[w][:,None]*SUNL/np.pi).astype(np.float32)
    for i,b in enumerate(B):
        v=C[ns+i]-p; dd=np.linalg.norm(v,axis=1); v/=dd[:,None]; c=(nn*v).sum(1).clip(0); tt,kk=hit(p,v,far=1e9,lamps=False); vis=(kk<0)|(tt>dd); e+=((c*vis*b[3]*np.pi*b[1]**2/dd**2/np.pi)[:,None]*LAMP[b[2]]).astype(np.float32)
    if depth<2:
        u,v=onb(nn); r1,r2=rng.random((2,len(p))); r=np.sqrt(r1); h=nrm(u*(r*np.cos(6.28319*r2))[:,None]+v*(r*np.sin(6.28319*r2))[:,None]+nn*np.sqrt(1-r1)[:,None])
        x=trace(p,h,depth+1); 
        # lamps are counted by themselves above
        big=x.max(1)>60; x[big]=0; e+=x
    Lo=alb*e
    F=gloss+(1-gloss)*.6*(1+(d*nn).sum(1)).clip(0,1)**5*(gloss>0); mirror=np.where((F>.004)&(depth<2))[0]
    if len(mirror):
        r=nrm(d[mirror]-2*(d[mirror]*nn[mirror]).sum(1)[:,None]*nn[mirror]+(.0 if depth else .004)*rng.normal(size=(len(mirror),3))+np.where(k[mirror]==100,.12,0)[:,None]*rng.normal(size=(len(mirror),3)))
        x=np.minimum(trace(p[mirror],r,depth+1),np.where((gloss[mirror]>.5)[:,None],900,8 if depth else 60)); s=(r@sun)>np.cos(.02); 
        if s.any(): x[s]+=(800*SUN).astype(np.float32)
        Lo[mirror]+=F[mirror][:,None]*x
    L[idx]=Lo; return L
acc=np.zeros((H*W,N),np.float32); yy,xx=np.mgrid[0:H,0:W]; 
for s in range(SPP):
    for a in range(0,H*W,65536):
        b=min(H*W,a+65536); x=((xx.ravel()[a:b]+rng.random(b-a))/W*2-1)*tan*W/H; y=(1-(yy.ravel()[a:b]+rng.random(b-a))/H*2)*tan
        d=nrm(fw+x[:,None]*rt+y[:,None]*up); acc[a:b]+=np.minimum(trace(np.repeat(eye[None],b-a,0),d),900)
    if s%8==7: print(s+1,flush=True)
acc/=SPP; acc.reshape(H,W,N).astype(np.float32).tofile(out+'.f32')
# a plain look, for the eye
xb=1.056*np.exp(-.5*((nm-599.8)/np.where(nm<599.8,37.9,31))**2)+.362*np.exp(-.5*((nm-442)/np.where(nm<442,16,26.7))**2)-.065*np.exp(-.5*((nm-501.1)/np.where(nm<501.1,20.4,26.2))**2)
yb=.821*np.exp(-.5*((nm-568.8)/np.where(nm<568.8,46.9,40.5))**2)+.286*np.exp(-.5*((nm-530.9)/np.where(nm<530.9,16.3,31.1))**2); zb=1.217*np.exp(-.5*((nm-437)/np.where(nm<437,11.8,36))**2)+.681*np.exp(-.5*((nm-459)/np.where(nm<459,26,13.8))**2)
X=acc@np.stack([xb,yb,zb],1); w=DAY@np.stack([xb,yb,zb],1); X=X/w*np.array([.9505,1,1.089]); rgb=X@np.array([[3.2406,-.9689,.0557],[-1.5372,1.8758,-.2040],[-.4986,.0415,1.0570]])
rgb=rgb*.42; rgb=np.clip(rgb,0,None); l=rgb.max(1,keepdims=True); rgb=rgb*(1-np.exp(-1.3*l))/np.maximum(l,1e-6); rgb=np.where(rgb<=.0031308,12.92*rgb,1.055*rgb.clip(1e-9)**(1/2.4)-.055)
Image.fromarray((rgb.clip(0,1)*255).astype(np.uint8).reshape(H,W,3)).save(out+'.png')
