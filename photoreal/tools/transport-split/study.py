"""study.py <scene dir> <out dir> <view> <frame> <blocks> <setting...>: run the kernels, score every setting against the reference (REF, 1/16 step, 4 phases, kept in <out>/ref), write JSON and PNG.
Picture: one column a setting, the reference first; rows plain, then the high-pass (sigma 4 px) raised 30x. Fixed jitter, so results repeat. NP = processes."""
import sys,os,subprocess,hashlib
from score import *
D,O,V,F,B=sys.argv[1:6]; S=sys.argv[6:]; T=os.environ.get('TAG',f'{V}-{F}'); REF=os.environ.get('REF','ref,y=.0625,ph=4,j=20'); os.makedirs(O+'/ref',exist_ok=True); bl=snap(B)
def run(out,s): subprocess.run([os.path.join(H,'build',os.environ.get('BIN','march')),D,V,F,B,out,*s],check=True)
rf=f"{O}/ref/{V}-{F}-{hashlib.sha1((B+REF+''.join(os.environ.get(e,'') for e in ('KEXT','DUST','MOVE'))).encode()).hexdigest()[:8]}.f32"
if not os.path.exists(rf): run(rf+'.part',[REF]); os.rename(rf+'.part',rf)
raw=f'{O}/{T}.f32'; run(raw,S); a=[np.concatenate([r,x],2) for r,x in zip(load(rf,1,bl),load(raw,len(S),bl))]; S=[REF,*S]
K=json.load(open(os.path.join(H,'tone.json'))); k=K.get(V) or K[V.rstrip('0123456789')]; N=[s.split(',')[0] for s in S]; R={}
for i,n in enumerate(N): R[n]=dict(score(a,i,0,k),setting=S[i]); print(row(n,R[n]),flush=True)
json.dump(dict(view=V,frame=int(F),blocks=bl,rows=R),open(f'{O}/{T}.json','w'),indent=0)
P=[]; up=lambda x:np.concatenate([np.repeat(np.repeat(x,2,0),2,1),np.zeros((2*x.shape[0],8,3))],1)
for b in a:
    L=[levels(tent(b[:,:,i,1:4].astype('f8')),k) for i in range(len(S))]
    P+=[np.concatenate([up(x) for x in L],1),np.concatenate([up(128+30*(x-gauss(x,4))) for x in L],1)]
w=max(p.shape[1] for p in P); png(f'{O}/{T}.png',np.concatenate([np.pad(p,((0,8),(0,w-p.shape[1]),(0,0))) for p in P],0))
os.remove(raw)
