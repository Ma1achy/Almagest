"""Jobs for matching pictures: the same complex in both builds, chosen by rule: brightest, median and faintest of each age bin in the old one."""
import json
B=__import__('os').environ['LAB']+'/tmp/bakeoff/nebulae/'; old,new=(json.load(open(f'{B}scratch/reg-{b}.json')) for b in ('g12c','g19'))
both=sorted((s for s in old if s in new),key=lambda s:-old[s]['q']); print(len(old),len(new),'in both',len(both)); sets=[]
for a,b in ((0,1),(1,2),(2,3),(3,5)):
    v=[s for s in both if a<=old[s]['age']<b]; print(a,b,len(v))
    for k,i in (('bright',0),('middle',len(v)//2),('faint',len(v)-1)): sets.append((f'{a}-{b}Myr-{k}',v[i]))
for n,(name,s) in enumerate(sets):
    o,w=old[s],new[s]; print(f"{name:16s} {s:8s} old Q {o['q']/1e49:6.2f} age {o['age']:.1f}  new Q {w['q']/1e49:6.2f} age {w['age']:.1f}  R {o['R']:.0f}"); R=max(o['R'],w['R'])
    J=[]
    for view,D in (('near',4*R),('wide',max(700,8*R))):
        for lab,x,b in (('old',o,'g12c'),('new',w,'g21')):
            J.append(dict(preset='milky_way',params=dict(gatheredClouds=True,liveEddies=True,regionHistory=True),root=f'{B}shoot/{b}/photoreal',width=1000,height=1000,settle=4000,id=f'{n:02d}-{name}-{view}-{lab}',
              camera=dict(mode='fly',flyPos=[p+d*D/x['pc'] for p,d in zip(x['at'],x['d'])],flyQuat=x['quat'],flyBankRad=0,fovYDeg=50,flyVel=[0,0,0],nearClip=1e-5),shots=[dict(id='e1',**{'raise':1}),dict(id='e6',**{'raise':6}),dict(id='e30',**{'raise':5})]))
    json.dump(J,open(f'{B}shots/m{n:02d}.json','w'))
# Whole galaxy from above and the view from the Sun, both builds. The first job also reads the gas back from the chip.
W=json.load(open(f'{B}shots/wide.json')); sun=next(j for j in W if j['id']=='sun-centre')['camera']; J=[]
face=dict(mode='fly',flyPos=[0,0,8.5],flyQuat=[0,0,0,1],flyBankRad=0,fovYDeg=50,flyVel=[0,0,0],nearClip=1e-5)
for n,cam in (('face',face),('sun',sun)):
    for lab,b in (('old','g12c'),('new','g21')):
        J.append(dict(preset='milky_way',params=dict(gatheredClouds=True,liveEddies=True,regionHistory=True),root=f'{B}shoot/{b}/photoreal',width=1200 if n=='face' else 1600,height=1200 if n=='face' else 900,settle=4000,id=f'whole-{n}-{lab}',camera=cam,shots=[dict(id='e1',**{'raise':1}),dict(id='dust',dbg=0),dict(id='e30',**{'raise':30})]))
for j in J: j['shots']=[s for s in j['shots'] if s['id']!='dust']
json.dump(J,open(f'{B}shots/m12.json','w'))
for n in range(12):
    J=json.load(open(f'{B}shots/m{n:02d}.json'))
    for j in J:
        if j['id'].endswith('near-new'): j['gas']=True
    json.dump(J,open(f'{B}shots/m{n:02d}.json','w'))
