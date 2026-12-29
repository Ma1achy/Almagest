# table of a price log: mean of both orders, and ms a frame when each shell is renewed once in its life (frames given)
import re,sys,json
R={}
for l in open(sys.argv[1]):
    m=re.search(r"-p\d-(\w+?)([ab]) CC (\w+) radii.*? ms (\{.*\})",l)
    if m: R.setdefault((m[3],m[1]),[]).append(json.loads(m[4]))
life=[13.3,28.5,60.7,129.7,276.7,590.7]
for k,v in R.items():
    a=[sum(x[f"shell{j}"] for x in v)/len(v) for j in range(6)]; sp=max(abs(v[0][f"shell{j}"]-v[-1][f"shell{j}"]) for j in range(6))
    print(f"{k[0]:5}{k[1]:8}","live",round(sum(x["near"] for x in v)/len(v),1)," fills",*[f"{x:6.1f}" for x in a]," a frame at full lives %.1f"%sum(x/y for x,y in zip(a,life))," repeat differs by %.0f %%"%max(100*abs(v[0][f"shell{j}"]-v[-1][f"shell{j}"])/v[0][f"shell{j}"] for j in range(6)),"n",len(v))
