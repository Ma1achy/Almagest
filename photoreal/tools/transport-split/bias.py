"""bias.py <scene dir> <out dir> <view> <frame> <blocks> <phases> <setting...>: split a setting's error into bias (mean light of `phases` jitters
less the reference) and grain (spread of one jitter's light about that mean), a band; after 3 x 3 tent also in display levels: settled (the mean
picture) and one frame. Reference: 1/32 step, 8 phases, kept in <out>/ref. All of it as fractions of the reference's light in the block, RMS over texels."""
import sys,subprocess,hashlib; from score import *
D,O,V,F,B,N=sys.argv[1:7]; S=sys.argv[7:]; T=os.environ.get('TAG','bias'); bl=snap(B); K=json.load(open(os.path.join(H,'tone.json'))); k=K.get(V) or K[V.rstrip('0123456789')]
exe=os.path.join(H,'build',os.environ.get('BIN','march')); run=lambda f,s,q:subprocess.run([exe,D,V,F,B,f,*s],check=True,env={**os.environ,**({'SQ':'1'} if q else {})})
R='ref,y=.03125,ph=8,j=100'; os.makedirs(O+'/ref',exist_ok=True); rf=f"{O}/ref/bias-{V}-{F}-{hashlib.sha1((B+R).encode()).hexdigest()[:8]}.f32"
if not os.path.exists(rf): run(rf+'.p',[R],0); os.rename(rf+'.p',rf)
f=f'{O}/{T}.f32'; run(f,[x+f',ph={N}' for x in S],1); m=load(f,len(S),bl); run(f,[x+',j=3,ph=1' for x in S],0); o=load(f,len(S),bl); os.remove(f); r=load(rf,1,bl); out={}
for i,x in enumerate(S):
    n=x.split(',')[0]; e2=lambda g:np.sqrt(np.mean([g(j)**2 for j in range(len(bl))],0)); L=lambda q:q[...,1:4].astype('f8'); R0=[L(r[j][:,:,0]) for j in range(len(bl))]; M=[L(m[j][:,:,i]) for j in range(len(bl))]
    tot=100*(sum(q.sum((0,1)) for q in M)/sum(q.sum((0,1)) for q in R0)-1); nr=[q.mean((0,1)) for q in R0]
    var=[np.maximum(m[j][:,:,i,8:11].astype('f8')-M[j]**2,0)*int(N)/(int(N)-1) for j in range(len(bl))]
    bias=100*e2(lambda j:np.sqrt((np.maximum((M[j]-R0[j])**2-var[j]/int(N),0)).mean((0,1)))/nr[j]); grain=100*e2(lambda j:np.sqrt(var[j].mean((0,1)))/nr[j])
    lv=lambda q:levels(tent(q),k); d=np.concatenate([abs(lv(M[j])-lv(R0[j]))[2:-2,2:-2].max(-1).ravel() for j in range(len(bl))]); d1=np.concatenate([abs(lv(L(o[j][:,:,i]))-lv(R0[j]))[2:-2,2:-2].max(-1).ravel() for j in range(len(bl))])
    c=np.concatenate([o[j][:,:,i,4:].reshape(-1,NC) for j in range(len(bl))]).mean(0); C=dict(zip(CN,map(float,c)))
    out[n]=dict(setting=x,light=tot.tolist(),bias=bias.tolist(),grain=grain.tolist(),settled=[float(np.median(d)),float(np.percentile(d,99)),float((d>2).mean()*100)],one=[float(np.median(d1)),float(np.percentile(d1,99)),float((d1>2).mean()*100)],counts=C,est=cost(C)); q=lambda a:' '.join('%5.1f'%z for z in a)
    print(f"{n:13s} light {' '.join('%+5.1f'%z for z in tot)} % | bias {q(bias)} % grain {q(grain)} % | settled med/p99/>2 {q(out[n]['settled'])} | one frame {q(out[n]['one'])} | est {out[n]['est']:5.0f} ms",flush=True)
json.dump(dict(view=V,blocks=bl,phases=int(N),rows=out),open(f'{O}/{T}.json','w'),indent=0)
