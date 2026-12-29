# Paper sum: live part to R, then a chain of shells each 1.3 times farther. ms are the picture's working size, 1512 x 945.
import numpy as np
def cum(p): x=np.log([a for a,_ in p]); y=[b for _,b in p]; return lambda r: float(np.interp(np.log(r),x,y))
# near curve: measured ms with interpolated gas and the 2% rule (measured points at .3 and 1 kpc, .64 1.37 2.92), shape between from counted samples; beyond: measured copies, far two shells at half width and height
sun=cum([(71,0),(100,8),(130,13),(170,23),(220,40),(300,60),(400,69),(550,80),(750,104),(1000,122),(1370,140),(6230,171),(6231,171)])
disc=cum([(71,0),(80,9),(100,15),(130,26),(170,37),(220,46),(300,56),(400,66),(550,79),(750,90),(1000,103),(1370,120),(3760,198),(10330,237)])
arm=cum([(71,0),(80,9),(130,13),(300,22),(550,28),(1000,36),(1370,43),(2000,55),(2001,55),(10330,75)])  # no GPU time: the Sun's ms per sample on the arm's counted samples
views=dict(Sun=(sun,57,6230),arm=(arm,25,10330),disc=(disc,36,10330))
O,RD=3.0,.77
def plan(C,far,rf,v,R,use,fixed=True,cap=64,ratio=1.3):
    live=C(R); r=R; tot=0; n=0; rows=[]
    while r<rf:
        e=min(r*ratio,rf); c=C(e)-C(r); L=min(cap,max(1,2*use*r/v)); m=(c+(O if fixed else 0))/L; rows.append((r,L,c,m)); tot+=m; n+=1; r=e
    L=min(cap,max(1,2*use*r/v)); tot+=(far+(O if fixed else 0))/L; n+=1; rows.append((r,L,far,far/L))
    return live,tot,n*RD if fixed else 0,n,rows
if __name__=="__main__":
    for name,(C,far,rf) in views.items():
        for lab,v in ((("slow",.158) if name!="disc" else ("slow",4.5)),(("leg",3.15) if name!="disc" else ("leg",90)),(("leg at 100 ms",18.9) if name!="disc" else ("leg at 100 ms",540)),("app key",14)):
            for use in (.14,.042):
                res=[(sum(plan(C,far,rf,v,R,use)[:3]),R) for R in (71,80,100,130,170,220,300,400,550,750,1000,1370,2000,2900,3700)]
                t,R=min(res); l,s,rd,n,rows=plan(C,far,rf,v,R,use); lo=min((sum(plan(C,far,rf,v,q,use,False)[:2]),q) for q in (71,80,100,130,170,220,300,400,550,750,1000,1370,2000,2900,3700))
                print(f"{name:4s} {lab:14s} {v:6.2f} pc/frame reach {use}: end {R:5d} pc live {l:5.1f} fills {s:5.1f} reads {rd:4.1f} = {t:5.1f} ms, {n} shells {n*34} MB; no overheads {lo[0]:5.1f} at {lo[1]}")
                if use==.14 and lab=="leg": print("    r pc, life, fill ms, ms/frame: "+"; ".join("%d %.1f %.0f %.1f"%x for x in rows))
