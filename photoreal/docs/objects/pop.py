import numpy as np
rng=np.random.default_rng(1)
# Kroupa 2001 CC yield per Msun formed (8-100)
m=np.logspace(-2,2,200001)
xi=np.where(m<.08,m**-.3*.08**-1.0,np.where(m<.5,m**-1.3,.5*m**-2.3))
# continuity: at .08: .08^-1.3 = .08^-.3*.08^-1 ok ; at .5 ok
M=np.trapezoid(xi*m,m)
for lo in(8,9):print('Kroupa CC/Msun >',lo,np.trapezoid(np.where(m>=lo,xi,0),m)/M)
# Ia: DTD t^-1.13, 40 Myr..13.7Gyr, 1.6e-3/Msun ; SFH exp declining, SFR now 1.65
t=np.logspace(np.log10(.04),np.log10(13.7),20001);d=t**-1.13;d*=1.6e-3/np.trapezoid(d,t)
for tau in(1e9,10,7,5):
    T=12.;s=1.65*np.exp(np.minimum(t,T)/tau)*(t<T)
    print('tau',tau,'formed',np.trapezoid(1.65*np.exp(np.linspace(0,T,999)/tau),np.linspace(0,T,999)),'Ia/century',100*np.trapezoid(s*1e0*d,t), 'prompt<0.5Gyr frac',np.trapezoid(np.where(t<.5,s*d,0),t)/np.trapezoid(s*d,t))
# remnants: visible time, sizes. KO15 uniform; R=5(E/n)^.2 t3^.4 -> t_sf ; R~t^2/7 after
def model(n,E,ageKyr):
    tsf=44*E**.22*n**-.55; rsf=22.6*E**.29*n**-.42
    rad=ageKyr>tsf
    R=np.where(rad,rsf*(ageKyr/tsf)**(2/7),rsf*(ageKyr/tsf)**.4)
    v=np.where(rad,2/7,.4)*R/ageKyr*978.
    return R,v,rad
for n in(.01,.1,.3,1,3,10,30):
    R,v,rad=model(np.array(n),1.,np.logspace(0,4,4000));a=np.logspace(0,4,4000)
    i=np.where(rad&(v<70))[0][0]; j=np.where(rad)[0][0]
    vs=v[j];LHb=7.44e-6*(vs/100)**2.41*n*4*np.pi*(R[j]*3.086e18)**2
    print(f'n={n:5} t_sf={a[j]:6.1f}kyr r_sf={R[j]:5.1f} v={vs:4.0f} opt until v=70: {a[i]:6.1f}kyr R={R[i]:5.1f} LHa(at sf,x3)={3*LHb:.2e} merge v=10 t={a[np.where(rad&(v<10))[0][0]]:.0f} R={R[np.where(rad&(v<10))[0][0]]:.0f}')
rate=(1.6+.4)/100/1e0 # per yr MW
def pop(rate,nlo,nhi,slope,fsb,T=1000,mult=20):
    N=int(rate*T*1e3*mult);age=rng.uniform(0,T,N)
    u=rng.uniform(size=N); n=nlo*(nhi/nlo)**u if slope==1 else np.exp(rng.normal(np.log(nlo),nhi,N))
    sb=rng.uniform(size=N)<fsb
    E=10**rng.normal(0,.2,N)
    R,v,rad=model(n,E,age)
    opt=(~sb)&rad&(v>70); xr=(~rad)&(~sb)&(n>.03); 
    return R,n,opt,xr,mult
for lab,a in(('rho^-1 .03-30',(rate,.03,30,1,.5)),('rho^-1 .1-10',(rate,.1,10,1,.5)),('lognormal .5 cm-3 s1.2',(rate,.5,1.2,0,.5))):
    R,n,opt,xr,k=pop(*a);D=2*R[opt];
    s=np.sort(D);c=np.arange(1,len(s)+1);w=(s>17)&(s<50);sl=np.polyfit(np.log(s[w]),np.log(c[w]),1)[0]
    h,e=np.histogram(D,np.arange(0,150,6))
    print(lab,'MW optical',opt.sum()/k,'adiabatic X/radio n>.03',xr.sum()/k,'D med',np.median(D),'16-84',np.percentile(D,[16,84]),'peak',e[h.argmax()]+3,'CSD slope 17-50',sl)
# PN
r=np.array([.05,.1,.3,.6,.9]);S=10**(-3.63*np.log10(r)-5.34);print('PN LHa',4*np.pi**2*(r*3.086e18)**2*S,'S',S)
Ms=-4.54;F=10**(-(Ms+13.74)/2.5);print('L5007*',F*4*np.pi*(3.086e19)**2)
Mg=np.linspace(Ms,Ms+8,8001);f=np.exp(.307*Mg)*(1-np.exp(3*(Ms-Mg)));C=np.cumsum(f)/f.sum()
for d in(1,2.5,4):print('PN frac within',d,'mag of M*',C[np.searchsorted(Mg,Ms+d)-1])
print('PN per Msun', 13/38e6, 24000/5e10,'local death*21kyr per kpc3',1.4e-12*21e3*1e9)
