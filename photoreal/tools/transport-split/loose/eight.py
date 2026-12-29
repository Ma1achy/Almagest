import json,sys
# eight.py <view>: six shells, eight, and eight with the farthest two stored at .7 or .5 of the picture each way, moving over a life of the split shells (52 frames at 3.15 pc)
v=sys.argv[1]; fast=v=="fast"; view="disc" if fast else v
r=[.3,.641,1.367,2.918,6.227,13.29]; q=r[1]/r[0]; s=[1,2,2,1,1,1]
r8=[x*q**(i/m) for x,m in zip(r,s) for i in range(m)]
o=dict(walkFill=[64,.012,1,1],openNear=False,soft=.12)
if fast: o["from"]=1
o8=dict(o,radii=r8); o8f=dict(o8); 
A=[["n6",.07,1,0,o],["n6-042",.042,1,0,o],["n8",.07,1,0,o8]]+[[f"n8-{int(10*p)}",.07,1,0,dict(o8,parts=[1]*6+[p,p])] for p in (.7,.5)]
box={"a":[1150,650,800,500],"b":[300,900,800,500],"c":[2100,560,800,500]}
print(json.dumps({"view":view,"tag":"e8"+("f" if fast else ""),"radii":r,"film":{"n":13 if fast else 53,"v":28.6 if fast else 1,"every":1 if fast else 4,"ref":2,"boxes":box,"arms":A}}))
