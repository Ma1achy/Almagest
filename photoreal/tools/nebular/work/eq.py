"""eq.py OURS.txt : size and rms density at equal ionising light, ours beside measured regions."""
import re,sys,math,numpy as np,runpy,io,contextlib
D=__import__('os').environ['LAB']+'/tmp/bakeoff/nebulae/'
with contextlib.redirect_stdout(io.StringIO()): R=runpy.run_path(D+'next/photoreal/tools/milky-way/bright-regions.py')['R']
rms=lambda q,r: math.sqrt(q*1e49/(4/3*math.pi*(r*3.0857e18)**3*2.59e-13))
mw=[(q,2*r) for *_,r,q in R]
rad={};lum={}
for i,l in enumerate(open(D+'scratch/lopez14.txt'),1):
    if 175<i<215:
        m=re.match(r'\s+(N\d+|DEM S74)\s.*?(\d\d:\d\d:\d\d)\s+\S+\s+(\S+)\s+(\S+)',l)
        if m: rad[m[1]]=float(m[4])
    if 438<i<475:
        m=re.match(r'\s+(N\d+|DEM S74)\s+(.*)',l)
        if m: v=[float(x) for x in m[2].split()]; lum[m[1]]=(v[4],v[6])
mc=[(10**lum[k][1]/1e49,2*rad[k]) for k in rad]
ours=[];young=[];old=[]
for l in open(sys.argv[1]):
    m=re.search(r'Q49 (\S+) age (\S+) R (\S+) ',l)
    if m: q,a,r=map(float,m.groups()); ours.append((q,2*r)); (young if a<1 else old).append((q,2*r))
for lo,hi in ((.1,1),(1,3),(3,10),(10,50),(50,1000)):
    for n,s in (('Milky Way list',mw),('Magellanic 32',mc),('ours',ours),('ours <1 Myr',young),('ours >1 Myr',old)):
        v=[(d,rms(q,d/2)) for q,d in s if lo<=q<hi]
        if v: d,e=np.array(v).T; print(f'Q49 {lo}-{hi:4} {n:15s} N {len(v):2d}  D 16/50/84 {np.round(np.quantile(d,[.16,.5,.84]))}  n rms {np.round(np.quantile(e,[.16,.5,.84]),1)}')
