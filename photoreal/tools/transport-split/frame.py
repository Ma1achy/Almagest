"""frame.py <scene dir> <out dir> <view> <frame> <tiles> <setting...>: whole-frame light and work from a stratified set of 16 x 2 tiles (seeded).
Light against the reference (1/16 step, 4 phases) a band, with the standard error over tiles; counts a ray; estimated ms. JSON in <out>/<TAG>.json."""
import sys,os,subprocess
from score import *
D,O,V,F,N=sys.argv[1:6]; S=['ref,y=.0625,ph=4,j=20',*sys.argv[6:]]; T=os.environ.get('TAG','frame'); W,Y=1512,945
a=int(round((int(N)*W/Y)**.5)); b=-(-int(N)//a); g=np.random.default_rng(7); B=[]
for j in range(b):
    for i in range(a): B.append((min(int((i+g.random())*W/a)//16*16,W//16*16-16),min(int((j+g.random())*Y/b)//8*8,Y//8*8-8),16,2))
f=f'{O}/{T}.f32'; subprocess.run([os.path.join(H,'build',os.environ.get('BIN','march')),D,V,F,';'.join('%d:%d:%d:%d'%x for x in B),f,*S],check=True)
x=np.fromfile(f,'f4').reshape(len(B),32,len(S),4+NC).astype('f8').mean(1); os.remove(f); R={}
for i,s in enumerate(S):
    d=x[:,i,1:4]-x[:,0,1:4]; m=x[:,0,1:4].mean(0); c={n:float(v) for n,v in zip(CN,x[:,i,4:].mean(0))}
    R[s.split(',')[0]]=r=dict(setting=s,light=(100*d.mean(0)/m).tolist(),se=(100*d.std(0)/len(B)**.5/m).tolist(),counts=c,est=cost(c))
    print(f"{s.split(',')[0]:14s} light {' '.join('%+5.1f'%v for v in r['light'])} % (se {' '.join('%.1f'%v for v in r['se'])}) | gas {c['gas']:5.0f} fetch {c['fetch']:5.0f} star {c['star']:4.0f} light {c['light']:5.0f} noise {c['noise']:6.0f} est {r['est']:5.0f} ms",flush=True)
json.dump(dict(view=V,frame=int(F),tiles=len(B),rows=R),open(f'{O}/{T}.json','w'),indent=0)
