"""logmean.py <scene dir> <out dir> <view> <frame> <blocks> <phases> <setting...>: average a texel's frames as depth (log light) instead of light. Only the step
jitter moves (still=5: the ray's place in its pixel is held), so all spread is step noise. Against the fine march of the same rays. Light % and levels."""
import sys,subprocess; from score import *
D,O,V,F,B,N=sys.argv[1:7]; S=sys.argv[7:]; T=os.environ.get('TAG','log'); bl=snap(B); K=json.load(open(os.path.join(H,'tone.json'))); k=K.get(V) or K[V.rstrip('0123456789')]
exe=os.path.join(H,'build',os.environ.get('BIN','march')); run=lambda f,s:subprocess.run([exe,D,V,F,B,f,*s],check=True,env={**os.environ,'SQ':'2'}); f=f'{O}/{T}.f32'
run(f,['r,y=.03125,ph=4,j=100,still=5']); r=load(f,1,bl); run(f,[x+f',ph={N},still=5' for x in S]); m=load(f,len(S),bl); os.remove(f)
for i,x in enumerate(S):
    for w,g in (('light',lambda q:q[:,:,i,1:4].astype('f8')),('depth',lambda q:np.exp(q[:,:,i,8:11].astype('f8')))):
        a=[g(q) for q in m]; b=[q[:,:,0,1:4].astype('f8') for q in r]; e=np.concatenate([abs(levels(tent(p),k)-levels(tent(q),k))[2:-2,2:-2].max(-1).ravel() for p,q in zip(a,b)]); l=100*(sum(p.sum((0,1)) for p in a)/sum(q.sum((0,1)) for q in b)-1)
        print(f"{x.split(',')[0]:10s} averaged as {w}: light {' '.join('%+5.1f'%z for z in l)} % | settled med {np.median(e):.1f} p99 {np.percentile(e,99):.1f} >2 {(e>2).mean()*100:.0f}%",flush=True)
