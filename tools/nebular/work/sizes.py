import json,sys,math
# like-for-like table: ours against 32 Magellanic regions (Lopez+2014 tables 1 and 3: radius holding 90 % of Halpha, S from Halpha)
R=[10.2,145,45.1,103,75.6,52.4,56.7,64,42.2,85.8,71.3,98.9,40,39.3,30.5,112,47.9,8.87,26.6,12.4,16,44.4,76.3,33.7,23.1,63.9,3.55,55,46.1,39,101,30.2]
S=[49.2,51.0,49.7,50.6,49.9,50.0,50.5,50.2,50.1,50.5,50.4,51.7,51.0,50.1,49.0,50.5,49.1,49.0,49.1,48.8,49.1,49.9,49.8,48.8,49.0,50.6,48.2,50.0,49.7,49.4,50.2,49.5]
A=2.59e-13;PC=3.0857e18
rms=lambda q,D:math.sqrt(q*6/(math.pi*A*(D*PC)**3))
mc=[dict(q=10**s,D90=2*r,n90=rms(.9*10**s,2*r),w=1) for r,s in zip(R,S)]
def qt(v,k,f=(.16,.5,.84)):
    v=sorted((o[k],o['w']) for o in v);W=sum(w for _,w in v);out=[]
    for x in f:
        a=0
        for d,w in v:
            a+=w
            if a>=x*W: out.append(d);break
    return '/'.join('%.3g'%x for x in out)
def slope(v,a,b):
    x=[math.log10(o[a]) for o in v];y=[math.log10(o[b]) for o in v];w=[o['w'] for o in v];W=sum(w)
    mx=sum(p*q for p,q in zip(x,w))/W;my=sum(p*q for p,q in zip(y,w))/W
    s=sum(c*(p-mx)*(q-my) for p,q,c in zip(x,y,w))/sum(c*(p-mx)**2 for p,c in zip(x,w))
    return s,math.sqrt(sum(c*(q-my-s*(p-mx))**2 for p,q,c in zip(x,y,w))/W)
C=[(1,3),(3,10),(10,30),(30,1e4)]
print('Magellanic: light class, n, D90 16/50/84, rms n')
for a,b in C:
    v=[o for o in mc if a*.9<=o['q']/1e49<b]
    print(' Q49 %g-%g'%(a,b),len(v),qt(v,'D90'),qt(v,'n90'))
print(' n~D %.2f sc %.2f; D~Q %.2f sc %.2f'%(slope(mc,'D90','n90')+slope(mc,'q','D90')))
for f in sys.argv[1:]:
    o=json.load(open(f))
    for x in o: x['qk']=x['kept']*x['qH'];x['r']=x['D90']/2/x['R'];x['x']=x['R']/x['even'];x['tot']=x['q']/1e49
    print('\n==',f,len(o),'standing for',sum(x['w'] for x in o))
    for lab,sel in [('all',lambda x:True),('EM50>25 (Halpha survey)',lambda x:x['EM50']>25),('EM50>100',lambda x:x['EM50']>100),('EM50>1000 (radio)',lambda x:x['EM50']>1e3)]:
        k=[x for x in o if sel(x)];print('-',lab,'n·D50 (sphere 1.47 D50)',qt([dict(p=x['nG']*x['D50'],w=x['w']) for x in k],'p') if k else '','n~D %.2f'%slope(k,'D50','nG')[0])
        for a,b in C:
            v=[x for x in k if a<=x['qk']/1e49<b]
            if v: print('  Q49 %5g-%-5g %4d'%(a,b,sum(x['w'] for x in v)),'age',qt(v,'age'),'| D90',qt(v,'D90'),'| D50',qt(v,'D50'),'| E20',qt(v,'E20'),'| E100',qt(v,'E100'),'| n90',qt(v,'n90'),'| EM50',qt(v,'EM50'))
    W=sum(x['w'] for x in o)
    print(' share with E20 > 100 pc',sum(x['w'] for x in o if x['E20']>100)/W,'D50 > 100',sum(x['w'] for x in o if x['D50']>100)/W, 'brightest', max(x['qk'] for x in o)/1e49)
    print(' gas at birth (H cm^-3) within 5, 10, 20 pc; peak; clump Msun; clump sigma pc; giant sigma; front/even')
    for a,b in C:
        v=[x for x in o if a<=x['qk']/1e49<b]
        if v: print('  Q49 %5g-%-5g'%(a,b),*[k+' '+qt(v,k)+' |' for k in ('n5','n10','n20','nPeak','clump','sigma','cloud','x','merged')])
    for a,b in [(0,.5),(.5,1),(1,2),(2,3),(3,4),(4,12)]:
        v=[x for x in o if a<=x['age']<b]
        if v: print('  age %g-%g'%(a,b),sum(x['w'] for x in v),'D90',qt(v,'D90'),'Q',qt(v,'tot'),'EM50',qt(v,'EM50'),'x',qt(v,'x'))
