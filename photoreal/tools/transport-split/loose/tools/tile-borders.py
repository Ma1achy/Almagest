#!/usr/bin/env python3
"""Do tiles remade at different times show their borders? From three pictures of one camera: every copy fresh, and at the start and the end of its life.
usage: tile-borders.py fresh.png early.png late.png [tile px=32] [out prefix]
A tile's error e(t) = (early or late - fresh) * (its limit / its error) * |phase|^p, phase -1..1 over its life: at both ends of life it is at the limit, never longer than MOST lives.
border: step across a border = mean over the border's length of [2 px on one side - 2 px on the other] of (picture - fresh); 'fine' the rms along it. control: the same on the tiles' middle lines.
change: how much that step changes in one frame, for borders where one of the two tiles was remade. All in 8-bit display levels. json on stdout."""
import sys,json,numpy as np; from PIL import Image
a=sys.argv[1:]; I=lambda f:np.asarray(Image.open(f).convert("RGB"),np.float32).mean(2)
B=int(a[3]) if len(a)>3 else 32; F,E0,E1=map(I,a[:3]); H,W=(n//B*B for n in F.shape); F,E0,E1=(x[:H,:W] for x in (F,E0,E1)); D=[E0-F,E1-F]; P=.49; MOST=8; ny,nx=H//B,W//B
T=lambda x:np.sqrt((x**2).reshape(ny,B,nx,B).mean((1,3))); up=lambda t:np.repeat(np.repeat(t,B,0),B,1); r=np.random.default_rng(1)
bright=F.reshape(ny,B,nx,B).mean((1,3))
def lines(J,off): # vertical and horizontal lines, B long; off 0 borders, B/2 middles
    out=[]
    for x in (J,J.T):
        h,w=x.shape; c=np.arange(B if not off else off,w-1,B); s=.5*(x[:,c]+x[:,c+1]-x[:,c-1]-x[:,c-2]); s=s.reshape(h//B,B,-1); out.append((s.mean(1).ravel(),np.sqrt((s**2).mean(1)).ravel()))
    return [np.concatenate([o[k] for o in out]) for k in (0,1)]
q=lambda v:dict(median=round(float(np.median(np.abs(v))),2),p99=round(float(np.percentile(np.abs(v),99)),2),worst=round(float(np.abs(v).max()),2))
def go(limit,uniform=False):
    e=np.maximum(np.maximum(T(D[0]),T(D[1])),.05); L=limit(e)
    if uniform: k=np.ones_like(e); amp=np.ones_like(e)
    else: k=np.clip((L/e)**(1/P),.5,MOST); amp=k**P
    life=np.maximum(2,14*k) # frames: 14 is a copy's life now at limit .07 for the nearest stored shell
    def J(t): ph=((t+start)%life)/life*2-1; return np.where(up(ph)<0,D[0],D[1])*up(amp*np.abs(ph)**P)
    start=np.zeros_like(e) if uniform else r.random(e.shape)*life
    t=13. if uniform else 40.; a0,a1=J(t),J(t+1); res={"work":round(float((1/k).mean()),2)}
    for n,off in (("border",0),("control",B//2)):
        s0,f0=lines(a0,off); s1,_=lines(a1,off); res[n]=dict(step=q(s0),fine=q(f0),change=q((s1-s0)[np.abs(s1-s0)>.02]) if np.any(np.abs(s1-s0)>.02) else None)
    return res,a0,a1
import warnings; warnings.filterwarnings("ignore")
contrast=np.sqrt(np.maximum(T(F)**2-bright**2,0)); rules={"all at one age (today)":(None,True),"limit 1":(lambda e:1.,False),"limit 2":(lambda e:2.,False),
 "relative (clip(.02 mean + .25 contrast, .5, 4))":(lambda e:np.clip(.02*bright+.25*contrast,.5,4),False)}
out={"tile":B,"files":a[:3],"rules":{}}
for n,(l,u) in rules.items():
    res,a0,a1=go(l or (lambda e:e),u); out["rules"][n]=res
    if len(a)>4:
        tag=n.split(" (")[0].replace(" ","-"); Image.fromarray(np.clip(F+a0,0,255).astype(np.uint8)).save(f"{a[4]}-{tag}.png"); Image.fromarray(np.clip(128+30*a0,0,255).astype(np.uint8)).save(f"{a[4]}-{tag}-x30.png")
print(json.dumps(out,indent=1))
