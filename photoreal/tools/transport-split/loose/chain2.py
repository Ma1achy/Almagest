# chain.py's sum with the shells' own measured times (7 shells from 71 pc, x2.2, full size, exclusive, 2% rule, interpolated gas)
R=[71,156,344,756,1663,3660,8050]
F=dict(sun=[29,62,78,62,77,140,271],arm=[13,20,25,33,85,133,227],disc=[28,41,63,72,95,181,235])
live=dict(sun=[2.3,69*.89*1.0,75,104,140],arm=[2.7,16,22,33,55],disc=[2.7,35,60,90,125]) # live part to shell j's start (earlier times; the arm's are its own fills summed)
read=4.5; other=.8+2.5 # tent, cover
def total(v,f,sp,cap=64,half=0,blend=False,ang=1.0):
    best=None
    for j in range(5):
        s=0
        for k in range(j,7):
            L=min(cap,max(1,2*f*R[k]/sp)); s+=F[v][k]*ang*(.4 if k<half else 1)/L
        t=live[v][j]+s+read*(7-j)/7*(1.7 if blend else 1)+other
        if best is None or t<best[0]: best=(t,j,s)
    return best
if __name__=="__main__":
    for v,sp in (('sun',3.15),('sun',15),('arm',3.15),('arm',15),('disc',90),('disc',13.5)):
        a=dict(sun=1,arm=1,disc=.57)[v]
        for lab,kw in (('7%',dict(f=.07)),('11% blended',dict(f=.11,blend=True)),('7%, cap 256',dict(f=.07,cap=256)),('11% blended, cap 256',dict(f=.11,blend=True,cap=256)),('  + first two at half size',dict(f=.11,blend=True,cap=256,half=2))):
            t,j,s=total(v,sp=sp,ang=a,**kw); print(f"{v} {sp} pc {lab}: {t:.0f} ms (live to {R[j]} pc, fills {s:.0f})")
