import json,numpy as np
P=json.load(open('prims.json')); C=np.array([p['centre'] for p in P]); MM=np.array([p['rows'] for p in P]); t0=np.array([p['params'][0] for p in P]); fit=np.array([p['params'][2]>0 for p in P]); eye=np.array([8.2/4.727272,0,.0044]); K=4.727272
dist=np.linalg.norm(C-eye,axis=1)*K; near=dist<.5
def col(l,b):
    l,b=np.radians(l),np.radians(b); d=np.array([-np.cos(b)*np.cos(l),np.cos(b)*np.sin(l),np.sin(b)])
    u0=np.einsum('kij,kj->ki',MM,eye-C); v=np.einsum('kij,j->ki',MM,d); vv=(v*v).sum(1); ts=-(u0*v).sum(1)/vv; q=((u0+ts[:,None]*v)**2).sum(1); m=np.where(ts>0,t0*np.exp(-.5*q)/np.sqrt(vv),0); return m
src=open('hl.py').read(); exec(src[:src.index("a=np.array")])
print('b | SFD | fitted clouds, named complexes (<.5 kpc)')
for b in range(-22,31,4):
    r=np.array([col(l,b) for l in range(-24,25,2)]); print('%+3d %.2f | %.2f %.2f'%(b,np.nanmean(sfd(np.arange(-24.,25,2),np.full(25,float(b)))),r[:,near&fit].sum(1).mean(),r[:,near&~fit].sum(1).mean()))
r=np.array([col(l,18) for l in range(-24,25,2)]).mean(0); o=np.argsort(-r)[:8]; print('largest at b 18:',[(int(k),'fitted' if fit[k] else 'named','%.2f'%r[k],'%.0f pc'%(1000*dist[k])) for k in o])
