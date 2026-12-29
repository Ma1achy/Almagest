import json,sys
o={"walkFill":[4,-.02,1,1],"openNear":False}
S={"6":1,"8":[1,2,2,1,1,1],"12":2}
A=[[f"n{n}-{t}",f,1,None] for n in S for t,f in (("b",-.07),("0",0),("a",.07))]
r=[.3,.641,1.367,2.918,6.227,13.29]
def rad(n):
    s=S[n]; out=[]; q=r[1]/r[0]
    for k,x in enumerate(r): 
        m=s[k] if isinstance(s,list) else s
        out+=[x*q**(i/m) for i in range(m)]
    return out
# arms with split shells are real thinner shells: each its own place, so its own share of its own radius
print(json.dumps({"view":sys.argv[1],"tag":"cn","query":"","ref":4,"radii":r,"sets":{n:rad(n) for n in S},"arms":[[a[0],a[1],1,{**o,"radii":rad(a[0][1:].split('-')[0])}] for a in A]}))
