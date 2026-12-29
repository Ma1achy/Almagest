import json,numpy as np
from scipy.ndimage import gaussian_filter as g
H,W=1000,1600
for I in('arm','face','inside'):
    r=lambda n,i=I:np.fromfile(f'lin/{i}.{n}.f32','f4').reshape(3,H,W).astype('f8')
    st=r('darkT'); a=r('gas')-st; cv=r('carve')-st; star=g((st[0]>2*np.median(np.abs(a[0]))).astype('f4'),.7)>.05; ok=~star
    # dust left in the way of the front's own hollow: only lines where fronts removed a real share
    sh=cv[1]/np.maximum(cv[0]+cv[1],1e-30); c=sh>.1; ring=(g(c.astype(float),8)>.05)&~c
    print(I,'hollow px',c.sum(),'of them under stars %.2f'%(star[c].mean() if c.any() else 0))
    u,v=c&ok,ring&ok
    if u.sum()>200:
        for n,k in(('dust',0),('H2',1),('HI',2)): print('   ',n,'inside/ring median %.2f mean %.2f'%(np.median(a[k][u])/np.median(a[k][v]),a[k][u].mean()/a[k][v].mean()))
        print('    removed share median %.2f'%np.median(sh[u]))
    f=r('bands',I+'-fs'); s=slice(None)
    lg=lambda x:np.log(np.maximum(g(np.where(ok,x,0),3)/np.maximum(g(ok.astype(float),3),1e-3),1e-30))
    for n,k,m in(('CO',1,1),('21 cm',2,2)):
        q=(a[m]>np.percentile(a[m],20))&ok&(f[k]>0); x,y=lg(a[m]),lg(f[k]); print('   full-spectrum',n,'corr',np.corrcoef(x[q],y[q])[0,1].round(3),'small-scale',np.corrcoef((x-g(x,60))[q],(y-g(y,60))[q])[0,1].round(3))
    if I=='inside':
        z=np.zeros((H,W),bool); z[:220,350:1000]=True; w=z&ok&(a[1]>3*np.median(a[1][:300][ok[:300]])); print('   web: px',w.sum(),'HI/H2 there %.4f'%np.median(a[2][w]/a[1][w]),'plane %.3f'%np.median((a[2]/np.maximum(a[1],1e-30))[480:530]))
