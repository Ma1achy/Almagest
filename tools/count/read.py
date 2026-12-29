import sys,json,re,numpy as np
d,name,src=sys.argv[1:4]
t=open(src+'/tools/count/instrument.mjs').read()
KINDS=re.findall(r"'([^']+)'",re.search(r"KINDS = \[(.*?)\];",t,re.S).group(1)); PH=re.findall(r"'([^']+)'",re.search(r"PHASES = \[(.*?)\]",t).group(1))
g=lambda n:int(re.search(n+r" = (\d+)",t).group(1)); T,S,CAP=g('TILES'),g('STRIDE'),g('CAP'); N=len(KINDS);P=len(PH);W=N*P;RAY=W+4;H=512
a=np.fromfile(f'{d}/{name}.u32',np.uint32); about=json.load(open(f'{d}/{name}.json'))
tot=a[:H]; w=a[H:H+T*32*RAY*2].reshape(2,T,32,RAY); L=a[H+T*32*RAY*2:].reshape(T,2,CAP,8)
m=w[0]; k=m[...,W]; on=k>0; R=m[on]; n=len(R); c=R[:,:W].reshape(n,P,N).astype(float); K={x:i for i,x in enumerate(KINDS)}
print(f"== {name}: rays {n} of {about['halfW']}x{about['halfH']}, settled {about['settled']}, report {about['report']}")
print('kernels light/dense1/denseN/prim',[int((R[:,W]==i).sum()) for i in (1,2,3,4)])
def st(x): return f'mean {x.mean():.1f} p95 {np.percentile(x,95):.0f} max {x.max():.0f}'
s=c.sum(1)
for x in ['marched steps','closed columns','cloud hits','gap steps','spans','noise','star field','locate calls','tree up','tree down','root starts','enter calls','prims in vt_prims_march','prims in gk_begin','prims in hii_begin','prims elsewhere','prim field','regions in hii_step','tables','node whole','node field','systems']: print(f'  {x:26s}',st(s[:,K[x]]))
ev=s[:,K['marched steps']]+s[:,K['closed columns']]+s[:,K['gap steps']]; print('  evaluations (steps+columns+gap)',st(ev))
cl=w[1][w[1][...,:W].any(-1)][:,:W].reshape(-1,P,N).sum(1).astype(float); print('  sorting pass, a ray: prims',st(cl[:,K['prims elsewhere']]),'locate',st(cl[:,K['locate calls']]),'tables',st(cl[:,K['tables']]))
bt={'tables':16,'node whole':80,'node field':4,'prim whole':96,'prims in vt_prims_march':96,'prims in gk_begin':96,'prims in hii_begin':96,'prims elsewhere':96,'prim field':4,'systems':48,'peak':4,'other buffers':16}
for p in range(P):
    div={0:s[:,K['spans']].sum(),1:s[:,K['spans']].sum(),2:c[:,2,K['marched steps']].sum(),3:c[:,3,K['closed columns']].sum(),4:c[:,4,K['gap steps']].sum()}[p]
    if not div: continue
    q=c[:,p].sum(0); by=sum(q[K[x]]*b for x,b in bt.items()); tex=sum(q[K[x]] for x in KINDS if x.startswith('tex'))
    print(f'  phase {PH[p]:7s} per own unit: buffer bytes {by/div:.0f}, tex {tex/div:.2f}, '+', '.join(f'{x} {q[K[x]]/div:.2f}' for x in KINDS if q[K[x]]/div>.005))
    print(f'     share of all buffer bytes a ray: {by/n:.0f} B, tex {tex/n:.1f}, noise {q[K["noise"]]/n:.1f}')
# group waiting
tl=m[...,W+1].astype(float)*on; mx=tl.max(1); act=on.any(1); print(f'  groups 16x2: work share {tl.sum()/max(1,(mx*32).sum()):.2f} (steps)'); 
wk=(m[...,:W].reshape(T,32,P,N)[...,K['noise']].sum(-1)*on); print(f'  groups by noise: {wk.sum()/max(1,(wk.max(1)*32).sum()):.2f}')
dk=R[:,W+3].copy().view(np.float32); print('  rays ending with least-opaque trans <.01: %.2f, <.001: %.2f'%((dk<.01).mean(),(dk<.001).mean()))
for nm,at in (('fade pass groups',0),('region cells',256)): print('  '+nm,int(tot[at+W]) if at+W<H else '',{KINDS[i%N]:int(v) for i,v in enumerate(tot[at:at+min(W,256)]) if v})
# logs
acc={}
def add(k,v): acc.setdefault(k,[]).append(v)
why=np.zeros(4);lev=np.zeros(16)
for ti in range(T):
  for q,li in ((0,4),(1,27)):
    if not on[ti,li]: continue
    cnt=min(int(m[ti,li,W+2]),CAP); add('entries',cnt)
    if m[ti,li,W+2]>CAP: add('cut',1)
    if not cnt: continue
    l=L[ti,q,:cnt]; f=l.view(np.float32); kind=l[:,0]&15; y=(l[:,0]>>4)&15; nz=(l[:,0]>>8)&255; tx=(l[:,0]>>16)&255; lv=l[:,0]>>24
    A,B,dt,e,tr,l0=[f[:,i].astype(float) for i in range(1,7)]
    o=np.argsort(A,kind='stable') # light alone is summed after or before its span
    ms=kind==1; add('marched',ms.sum()); 
    for i in range(4): why[i]+=(ms&(y==i)).sum()
    np.add.at(lev,np.minimum(lv[ms],15),1)
    tt=e.sum(); 
    if not(tt>0): continue
    eo=e[o]; behind=np.empty(cnt); behind[o]=tt-np.cumsum(eo)+eo
    v=np.maximum(e/tt, (1-np.exp(-dt))*behind/tt) # what the step can change in the picture
    for th in (.1,.05,.01,.001): add(f'after T<{th}',(ms&(tr<th)).sum())
    for th in (.01,.001): add(f'light left<{th}',(ms&(behind<th*tt)).sum()); add(f'noise, light left<{th}',(nz*(ms&(behind<th*tt))).sum())
    add('noise',nz[ms].sum()); add('no dust <1e-4',(ms&(dt<1e-4)).sum()); add('no dust <1e-3',(ms&(dt<1e-3)).sum()); add('noise at no dust<1e-4',nz[ms&(dt<1e-4)].sum()); add('noise at no dust<1e-3',nz[ms&(dt<1e-3)].sum())
    dv=(1-np.exp(-dt))*behind/tt
    for th in (1e-3,3e-4,1e-4): add(f'dust shows <{th}',(ms&(dv<th)).sum()); add(f'noise, dust shows<{th}',nz[ms&(dv<th)].sum()); add(f'step shows <{th}',(ms&(v<th)).sum())
    al=np.isin(kind,(1,2,4)); add('all evals',al.sum())
    # least A: same steps in matter, none in empty, stop at the last visible .1 %
    keep=ms&(dv>=1e-4)&(behind>=1e-3*tt); add('LEAST A steps',keep.sum()); add('LEAST A noise',nz[keep].sum())
    # least B: neighbours joined while together they show less than 1/256 of the ray's light
    x=0.;g_=0
    for z in v[o][al[o]]:
        if x+z>1/256: g_+=1; x=0. if z>1/256 else z
        else: x+=z
    add('LEAST B joined',g_+(x>0))
print('  logged rays',len(acc['entries']),'cut logs',len(acc.get('cut',[])))
M=np.mean(acc['marched'])
for k_,v_ in acc.items(): 
    v_=np.array(v_,float); print(f'    {k_:28s} mean {v_.sum()/len(acc["entries"]):.2f}  p95 {np.percentile(v_,95):.0f} max {v_.max():.0f}')
print('  what sets the step: pixel, star grid, sheet, region/other',(why/max(why.sum(),1)).round(3)); print('  tree level of marched steps',(lev/max(lev.sum(),1)).round(3))
