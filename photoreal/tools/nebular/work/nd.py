"""nd.py OLD.txt NEW.txt OUT.png : rms electron density x diameter (cm^-3 pc), ours by age beside measured regions."""
import re,sys,math,numpy as np, runpy, io, contextlib
D=__import__('os').environ['LAB']+'/tmp/bakeoff/nebulae/scratch/bin/'
uc=[]
for l in open(D+'kal18.txt'):
    if re.match(r'\s*G\d{3}\.\d{4}',l):
        t=re.sub(r'[†‡?]',' ',l).split()
        if '<' in t: continue
        try:
            d,dg,dia,q,em,ne=map(float,t[1:7])
            if .001<dia<20 and 40<q<52 and 3<em<10 and 1.5<ne<6: uc.append((dia,10**ne))
        except ValueError: pass
with contextlib.redirect_stdout(io.StringIO()): R=runpy.run_path(__import__('os').environ['LAB']+'/tmp/bakeoff/nebulae/next/photoreal/tools/milky-way/bright-regions.py')['R']
big=[(2*r,math.sqrt(q*1e49/(4/3*math.pi*(r*3.0857e18)**3*2.59e-13))) for *_,r,q in R]
def ours(p):
    o=[]
    for l in open(p):
        m=re.search(r'Q49 (\S+) age (\S+) R (\S+) .*n rms x D (\S+)',l)
        if m: q,a,r,nd=map(float,m.groups()); o.append((q,a,2*r,nd))
    return o
sets=[('measured: compact, CORNISH',[d*n for d,n in uc]),('measured: 26 whole regions',[d*n for d,n in big])]
for name,p in zip(('OLD','NEW'),sys.argv[1:3]):
    o=ours(p); sets.append((name+' all',[x[3] for x in o]))
    for a,b in ((0,1),(1,2),(2,3),(3,5)): sets.append((f'{name} {a}-{b} Myr',[x[3] for x in o if a<=x[1]<b]))
e=np.arange(1.5,4.51,.25)
print('log10 of n x D:',' '.join(f'{x:5.2f}' for x in e[:-1]))
for n,v in sets:
    if not v: continue
    v=np.log10(v); h=np.histogram(v,e)[0]; print(f'{n:28s} N {len(v):3d} 16/50/84 % {np.round(10**np.quantile(v,[.16,.5,.84])).astype(int)} ',' '.join(f'{x:5d}' for x in h))
