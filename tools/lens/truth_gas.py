"""Numbers of the gas of the old fall for tests/unit/lens/gas.test.ts: python3 tools/lens/truth_gas.py OLD OUT, where OLD is photoreal/tools/objects of the branch cloud/relativity-2. Writes gas.json: places of the structure, the plunge
table, and at five depths of the fed and the starving fall 20 x 12 rays: sky, light let through, XYZ of the gas; chance fixed at one half, 28 steps, and the mean of 16 chances at 40 steps."""
import sys, os, json, math, time
OLD, OUT = sys.argv[1], sys.argv[2]; [sys.path.insert(0, os.path.join(OLD, d)) for d in ('compact-objects', 'moving-observer', 'relativity-2')]
import numpy as np, hole as H, gas as G, fly as F
t=time.time(); out={'tile':{}, 'falls':[]}
M=G.tile(5); print('tile', time.time()-t, flush=True)
raw = G._tile(5); mean=float(raw.mean()); print('mean', mean, 'other seeds', [float(G._tile(s).mean()) for s in (6,)], flush=True)
rng=np.random.default_rng(1); idx=np.concatenate([rng.integers(0,G.TA*G.TY*G.TU,60), rng.integers(0,G.TA*180,20)])
out['tile']={'seed':5,'mean':mean,'at':idx.tolist(),'v':[float(M[i]) for i in idx]}
o2=G.TA*G.TY*G.TU; o3=o2+o2//4
out['tile']['coarse']=[[int(i),float(M[i])] for i in np.concatenate([o2+rng.integers(0,o2//4,10), o3+rng.integers(0,o2//16,10)])]
shots={(.9,77,9.):[9,2.2,1.25,.85,.62],(0.,79,1.2e-11):[8,2.4,1.5,.6,.2]}
for (a,th,tau),rs in shots.items():
    g=G.Gas(a,tau=tau); fl=F.Fly(a,th=math.radians(th),gas=g,rend=(H.rminus(a)+.002) if a else .01); aim=dict(zip(rs,[(6,84),(18,100),(62,104),(100,104),(285,100)] if a else [(0,86),(14,100),(50,104),(250,104),(266,90)]))
    out['falls'].append(dict(a=a,th=th,tau=tau,p=g.p.tolist(),rows=[[int(i),float(g.x[i]),*map(float,g.tab[i])] for i in (0,1,100,2500,5000,5998)],shots=[]))
    for r in rs:
        s=fl.state(r); yaw,fov=aim[r]; c=F.aim(yaw,-4 if r==.85 else 0); side=np.cross(c,[0,0,1]); side/=np.linalg.norm(side); up=np.cross(side,c); h=math.tan(math.radians(fov/2)); D=[]
        for j in range(12):
            for i in range(20): d=c+((i+.5)/20*2-1)*h*side+(1-(j+.5)/12*2)*h*.5625*up; D.append(d/np.linalg.norm(d))
        D=np.array(D); q=D@F.B.T; x=r/H.rplus(a); ref=1-float(F.smooth((x-1)/.4)); pix=2*h/1920
        # chance taken out: the mean of many rays with other chances, and one as it is
        many=[]; one=None
        geo=H.ks(*s[0,1:],a); 
        for k in range(16):
            o,C=G._many(s,q,a,40,1/H.rplus(a),g.p,g.x,g.tab,M,pix,np.array([1.,1.]),np.full(len(q),(k+.5)/16),ref); many.append((o.copy(),C.copy()))
        o,C=G._many(s,q,a,28,1/H.rplus(a),g.p,g.x,g.tab,M,pix,np.array([1.,1.]),np.full(len(q),.5),ref)
        out['falls'][-1]['shots'].append(dict(r=r,ref=ref,pix=pix,state=s.tolist(),d=np.round(q,9).tolist(),dir=np.round(o[:,:4],7).tolist(),clear=np.round(o[:,5],7).tolist(),light=[[float('%.7g'%v) for v in c] for c in C],clear40=np.round(np.mean([m[0][:,5] for m in many],0),6).tolist(),light40=[float('%.6g'%v) for v in np.mean([m[1][:,1] for m in many],0)]))
        print(a,r,'Y',np.percentile(C[:,1],[10,50,90,100]),'clear',np.percentile(o[:,5],[10,50,90]),flush=True)
bb=np.geomspace(300,1e6,400); out['bb']=[[float('%.6g'%t),*[float('%.6g'%G.bbx(t,k)) for k in range(3)]] for t in bb]
json.dump(out,open(f'{OUT}/gas.json', 'w'),separators=(',',':')); print(time.time()-t)
