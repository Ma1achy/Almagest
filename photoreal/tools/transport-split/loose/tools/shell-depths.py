#!/usr/bin/env python3
"""What is lost when a stored shell is moved for another eye, by how its depth is kept. From tools/closure-cache/slices.js.
usage: shell-depths.py raw.json image-dir [out prefix]; eyes: 0 the frame's, then one an entry of `pairs` (group, share of its radius) in order."""
import sys,json,numpy as np
J=json.load(open(sys.argv[1])); D=sys.argv[2]; w,h=J["w"],J["h"]; F=J["focal"]; N=len(J["radii"]); R=np.array(J["radii"]); K=np.array(J["k"]); kv=K.mean(); rot=np.array(J["rot"]).reshape(3,3); eyes=np.array(J["eyes"])
px,py=np.meshgrid(np.arange(w)+.5-w/2,np.arange(h)+.5-h/2); d=(rot[0]*(px/F)[...,None]+rot[1]*(py/F)[...,None]-rot[2]); dl=np.linalg.norm(d,axis=-1); u=d/dl[...,None]
def load(i):
    a=np.stack([np.fromfile(f"{D}/slices-{J['view']}-{i}-{j}.f32",np.float32).reshape(h,w,4) for j in range(N)])
    return dict(E=a[...,0]/dl**3,x=a[...,1],s=R[:,None,None]/np.maximum(a[...,2],.02)) # radiance, column, distance of the dust's middle
def group(S,a,b): # slices a..b as one: light dimmed by the slices in front of it, column, and the distances asked for
    E=np.zeros((h,w)); tr=np.ones((h,w)); X=S["x"][a:b].sum(0); acc=np.zeros((h,w)); wl=np.full((h,w),1e-30); il=np.zeros((h,w)); mid=np.zeros((h,w)); have=np.zeros((h,w),bool); m1=np.zeros((h,w)); m2=np.zeros((h,w))
    for j in range(a,b):
        e=tr*S["E"][j]; v=1/S["s"][j]; E+=e; wl+=e; il+=e*v; q=S["x"][j]; new=acc+q; hit=(~have)&(new>=.5*X)&(X>0); mid[hit]=v[hit]; have|=hit; acc=new; m1+=q*v; m2+=q*v*v; tr=tr*np.exp(-kv*q)
    none=1/(1.4*R[a]); m1/=np.maximum(X,1e-30); sd=np.sqrt(np.maximum(m2/np.maximum(X,1e-30)-m1**2,0))
    return dict(E=E,x=X,dust=np.where(X>0,mid,none),light=np.where(wl>1e-29,il/wl,none),mean=np.where(X>0,m1,none),sd=sd,lo=R[a],hi=R[b] if b<N else R[-1]**2/R[-2])
def halves(S,a,b): # cut where each texel's own column is halved
    X=S["x"][a:b].sum(0); acc=np.zeros((h,w)); A=dict(E=S["E"].copy(),x=S["x"].copy(),s=S["s"]); B=dict(E=S["E"].copy(),x=S["x"].copy(),s=S["s"])
    for j in range(a,b):
        q=S["x"][j]; f=np.clip((.5*X-acc)/np.maximum(q,1e-30),0,1); f=np.where(X>0,f,1. if j<(a+b)//2 else 0.); A["E"][j]=S["E"][j]*f; A["x"][j]=q*f; B["E"][j]=S["E"][j]*(1-f); B["x"][j]=q*(1-f); acc=acc+q
    return group(A,a,b),group(B,a,b)
def read(m,ix,iy):
    ix=np.clip(ix-.5,0,w-1.001); iy=np.clip(iy-.5,0,h-1.001); a=ix.astype(int); b=iy.astype(int); fx=ix-a; fy=iy-b
    return (m[b,a]*(1-fx)+m[b,a+1]*fx)*(1-fy)+(m[b+1,a]*(1-fx)+m[b+1,a+1]*fx)*fy
def find(inv,off,lo,hi): # where the frame's ray meets what is stored as seen from the eye at -off: the first meeting from near to far, 8 tries, then 4 halvings
    def at(v): # v: inverse distance from the copy's eye
        o=off; b=(u*o).sum(-1); s=np.sqrt(np.maximum(b*b-(o@o)+1/v**2,0))-b; p=o+u*s[...,None]; z=-(p@rot[2]); return w/2+F*(p@rot[0])/z,h/2+F*(p@rot[1])/z
    vs=[1/lo+(1/hi-1/lo)*(i+.5)/8 for i in range(8)]; near=np.full((h,w),1/lo); far=np.full((h,w),1/hi); done=np.zeros((h,w),bool)
    for v in vs:
        V=np.full((h,w),v); past=read(inv,*at(V))>=v; far=np.where(~done&past,v,far); near=np.where(~done&~past,v,near); done|=past
    for _ in range(5):
        V=.5*(near+far); past=read(inv,*at(V))>=V; far=np.where(past,V,far); near=np.where(past,near,V)
    return at(.5*(near+far))
def move(g,off,how):
    if how=="spread":
        a=find(np.clip(g["mean"]+g["sd"],1/g["hi"],1/g["lo"]),off,g["lo"],g["hi"]); b=find(np.clip(g["mean"]-g["sd"],1/g["hi"],1/g["lo"]),off,g["lo"],g["hi"]); T=.5*np.exp(-kv*read(g["x"],*a))+.5*np.exp(-kv*read(g["x"],*b)); return .5*read(g["E"],*a)+.5*read(g["E"],*b),-np.log(np.maximum(T,1e-30))/kv
    at=find(g["mean" if how=="mean" else "dust"],off,g["lo"],g["hi"]); l=find(g["light"],off,g["lo"],g["hi"]) if how=="light" else at
    return read(g["E"],*l),read(g["x"],*at)
def over(parts):
    E=0; tr=1
    for e,x in parts: E=E+tr*e; tr=tr*np.exp(-kv*x)
    return E
S0=load(0); truth=over([(S0["E"][j],S0["x"][j]) for j in range(N)]); G=N//2; ref=np.median(truth); show=lambda E:np.clip(70*(np.maximum(E,0)/ref)**.45,0,255)
T=show(truth); m=(slice(12,-12),slice(100,-100)); low=lambda x,b:x[:x.shape[0]//b*b,:x.shape[1]//b*b].reshape(x.shape[0]//b,b,x.shape[1]//b,b).mean((1,3)); rms=lambda x:round(float(np.sqrt((x**2).mean())),2)
print("capped rays",J["cut"],"k",K,"truth levels p10 50 90",np.percentile(T,[10,50,90]).round())
print("share of the radius | way of keeping depth: rms, rms of 8 px means, share of today's squared error left")
pics={"truth":T}
for f,ei in ((.07,(1,2)),(.14,(3,4))):
    S=[load(i) for i in ei]; off=[eyes[0]-eyes[i] for i in ei]; base=None; rng=((0,G),(G,N))
    ways={"one depth: middle of the dust (today)":lambda g:[move(group(S[g],*rng[g]),off[g],"dust")],"one depth: column mean":lambda g:[move(group(S[g],*rng[g]),off[g],"mean")],
     "light read at its own mean depth":lambda g:[move(group(S[g],*rng[g]),off[g],"light")],"mean and spread, two reads":lambda g:[move(group(S[g],*rng[g]),off[g],"spread")],
     "two halves, cut at a fixed distance":lambda g:[move(group(S[g],a,b),off[g],"dust") for a,b in ((rng[g][0],rng[g][0]+G//2),(rng[g][0]+G//2,rng[g][1]))],
     "two halves, cut at each texel's middle":lambda g:[move(x,off[g],"dust") for x in halves(S[g],*rng[g])],
     "four at fixed distances":lambda g:[move(group(S[g],a,a+G//4),off[g],"dust") for a in range(*rng[g],G//4)],
     "eight (every slice its own depth)":lambda g:[move(group(S[g],a,a+1),off[g],"dust") for a in range(*rng[g])]}
    for n,way in ways.items():
        P=show(over([p for g in (0,1) for p in way(g)])); e=(P-T)[m]; r=rms(e); base=base or r; print(f"{f:.2f} {n:44s} {r:6.2f} {rms(low(e,8)):6.2f} {r*r/base/base:6.2f}"); pics[f"{f}-{n[:12]}"]=P
if len(sys.argv)>3:
    from PIL import Image
    Image.fromarray(np.concatenate([T]+[np.clip(p,0,255) for k,p in pics.items() if k.startswith("0.07")],0).astype(np.uint8)).save(sys.argv[3]+".png")
    Image.fromarray(np.concatenate([np.clip(128+4*(p-T),0,255) for k,p in pics.items() if k.startswith("0.07")],0).astype(np.uint8)).save(sys.argv[3]+"-x4.png")
