# loops(img, s): ridges of ln column at scale s px (blur s minus blur 4s), brightest 15 %: closed loops and pieces per (10 s)^2, length over width of the pieces
import os,sys,numpy as np
from scipy.ndimage import gaussian_filter as G,label,binary_fill_holes
def loops(l,s,fr=.3):
    d=G(l,s/2.355)-G(l,4*s/2.355);m=int(2*s);d=d[m:-m,m:-m];t=d>np.quantile(d,1-fr);A=d.size/(10*s)**2
    lab,n=label(t,np.ones((3,3)));bg,h=label(~t);edge=np.unique(np.r_[bg[0],bg[-1],bg[:,0],bg[:,-1]]);sz=np.bincount(bg.ravel());small=[i for i in range(1,h+1) if i not in edge and sz[i]>=(.4*s)**2]
    # length over width: perimeter^2 / (4 area) of a strip is length / width
    p=np.zeros_like(d)
    for ax in(0,1):
        q=np.diff(t.astype(int),axis=ax)!=0
        if ax==0:p[:-1]+=q;p[1:]+=q
        else:p[:,:-1]+=q;p[:,1:]+=q
    gy,gx=np.gradient(d);W=2.5*s;xx,yy,xy=G(gx*gx,W),G(gy*gy,W),G(gx*gy,W);co=(np.sqrt((xx-yy)**2+4*xy**2)/(xx+yy)).mean()
    P=np.bincount(lab.ravel(),(p*t).ravel())[1:]*np.pi/4;a=np.bincount(lab.ravel())[1:];k=a>s*s;return len(small)/A,k.sum()/A,(P[k]**2/4/a[k]*a[k]).sum()/a[k].sum(),co
if __name__=='__main__':
    from PIL import Image
    b=np.asarray(Image.open(os.environ['ALMAGEST_REFS']+'/dust/earth-view/hips/rhooph12x10_car_herschel_spire_250_350_500.jpg').convert('RGB')).astype(float)[...,0]
    for n,c in(('Oph streamers Herschel',b[480:700,20:390]),('Oph north Herschel',b[130:290,130:290])):
        print(n,c.shape,' | '.join('s %.2f pc: loops %.2f pieces %.2f len/w %.0f align %.2f'%(s*.0244,*loops(np.log(c+8),s)) for s in(3,5,8)))
    g=np.load(os.environ['ALMAGEST_REFS']+'/dust/earth-view/renders/planck_gnilc_tau353_gc60x40_car_1500x1000_float32.npy').astype(float)[::-1]
    from astropy.io import fits;h=fits.getheader(os.environ['ALMAGEST_REFS']+'/dust/earth-view/hips/gc60x40_car_sfd98_ebv.fits');px=abs(h['CDELT2'])
    for n,l0,l1,b0,b1 in(('Ophiuchus Planck',345,359.5,8,20),('Lupus Planck',331,344,4,18),('Pipe Planck',354,363,2,9)):
        x=[(((l-h['CRVAL1']+180)%360)-180)/h['CDELT1']+h['CRPIX1']-1 for l in(l1,l0)];y=[(v-h['CRVAL2'])/h['CDELT2']+h['CRPIX2']-1 for v in(b0,b1)];c=g[int(y[0]):int(y[1]),int(min(x)):int(max(x))]
        print(n,' | '.join('s %.2f pc: loops %.2f pieces %.2f len/w %.0f align %.2f'%(s*px*2.44,*loops(np.log(c),s)) for s in(3,5,8,12)))
    for n in sys.argv[1:]:
        A=np.asarray(Image.open(n+'.png')).astype(float);r=[]
        for q in range(16):
            v=A[q//4*400:q//4*400+396:2,q%4*400:q%4*400+396:2][:196,:196];v=(v/255)**(1/.6)
            if v.mean()>.01:r.append([loops(np.log(v+.02),s) for s in(3,5,8,12)])
        r=np.mean(r,0);print(n,len(r),' | '.join('s %d px: loops %.2f pieces %.2f len/w %.0f align %.2f'%(s,*r[i]) for i,s in enumerate((3,5,8,12))))
