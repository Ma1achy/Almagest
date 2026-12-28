# Measured habits of the pen, from the owner's scans (read only).
import numpy as np, json, os
from PIL import Image
from scipy import ndimage as nd
R=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../../assets/drawings/')
def sheet(n): return np.asarray(Image.open(R+'bitmap/%s.png'%n).convert('RGBA'))[...,3].astype(float)/255, json.load(open(R+'bitmap/%s.json'%n))
a,j=sheet('dots'); c=j['cell']; asp=[];area=[];ang=[];edge=[];clip=0;n=0; round_=[]
for i in range(j['n']):
    t=a[(i//j['cols'])*c:(i//j['cols']+1)*c,(i%j['cols'])*c:(i%j['cols']+1)*c]; m=t>.5
    if m.sum()<4: continue
    n+=1; clip+= bool(m[0].any()or m[-1].any()or m[:,0].any()or m[:,-1].any())
    y,x=np.nonzero(m); w,v=np.linalg.eigh(np.cov(np.vstack([x,y]))+np.eye(2)/12); asp.append((w[1]/w[0])**.5); ang.append(np.degrees(np.arctan2(v[1,1],v[0,1]))%180); area.append(m.sum())
    edge.append(((t>.1)&(t<.9)).sum()/max(1,(m^nd.binary_erosion(m)).sum()))
q=lambda v:np.round(np.percentile(v,[10,25,50,75,90]),2)
s=np.array(j['size']); print('dots n',n,'touch cell edge',clip,'aspect',q(asp),'diam px',q(2*np.sqrt(np.array(area)/np.pi)),'meta size',q(s),'edge width px',q(edge))
k=np.array(asp)>1.25; print('  lean of long dots, deg (0=right, y down)',np.histogram(np.array(ang)[k],bins=6,range=(0,180))[0])
a,j=sheet('strokes'); W=[];cv=[];den=[];taper=[];rough=[];spec=[]
for i in range(j['n']):
    if j['kind'][i] not in('plain','faint','broken','spurred'): continue
    t=a[i*64:(i+1)*64]; lab,nl=nd.label(t>.5)
    for l,o in enumerate(nd.find_objects(lab),1):
        m=lab[o]==l; h,w=m.shape
        if w<60 or m.sum()/w>9: continue
        col=m.sum(0); 
        runs=(np.diff(np.vstack([np.zeros((1,w)),m]),axis=0)>0).sum(0)
        if (runs>1).mean()>.05: continue
        yc=(m*np.arange(h)[:,None]).sum(0)/np.maximum(col,1); x=np.arange(w)
        sl=np.gradient(nd.gaussian_filter1d(yc,4)); th=col*np.cos(np.arctan(sl))
        core=th[8:-8]; W.append(np.median(core)); cv.append(core.std()/core.mean())
        taper.append((th[2:6].mean()/np.median(core), th[-6:-2].mean()/np.median(core)))
        r=yc-np.polyval(np.polyfit(x,yc,5),x); rough.append(r.std()/np.median(core))
        ti=t[o]; den.append(np.std([ti[:,u].max() for u in range(8,w-8)]))
        if w>=128:
            f=np.abs(np.fft.rfft((r-r.mean())*np.hanning(w)))**2; fr=np.fft.rfftfreq(w)
            g=(fr>1/80)&(fr<1/8); spec.append(-np.polyfit(np.log(fr[g]),np.log(f[g]+1e-9),1)[0])
taper=np.array(taper)
print('single strokes',len(W),'width px',q(W),'width variation (std/mean)',q(cv),'wander off smooth curve / width',q(rough),'slope of wobble spectrum',q(spec),'\n  start/end width against middle',q(taper[:,0]),q(taper[:,1]),'density variation along',q(den))
