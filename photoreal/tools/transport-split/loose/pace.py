import sys
def run(rule,L=(8,16,32,64,128,256),F=(1,1.05,1.2,1.4,2,2),T=2048,slip=0):
    n=len(L); rest=list(F); due=list(L); load=[]; late=0; sl=[]
    for t in range(T):
        for j in range(n):
            if due[j]<=t:
                if rest[j]>1e-9: late+=1
                rest[j]=F[j]; due[j]=t+L[j]
        busy=[j for j in range(n) if rest[j]>1e-9]; pace=0
        for k in busy:
            if rule=="now": w=sum(rest[i]+(due[k]-due[i])*F[i]/L[i] for i in busy if due[i]<=due[k])
            else:           w=sum(rest[i]+(due[k]-due[i])*F[i]/L[i] for i in range(n) if due[i]<=due[k])
            pace=max(pace,w/(due[k]-t))
        left=pace; c=0
        for j in sorted(busy,key=lambda j:(due[j],-j)):
            g=min(rest[j],left)
            if g>1e-12: rest[j]-=g; left-=g; c+=1
        load.append(pace-left); sl.append(c)
    s=sorted(load[512:]); print(rule,"mean %.3f p95 %.3f max %.3f slices %.2f late %d"%(sum(s)/len(s),s[int(.95*len(s))],s[-1],sum(sl[512:])/len(sl[512:]),late), "sum of rates %.3f"%sum(a/b for a,b in zip(F,L)), [round(x,2) for x in load[512:530]])
run("now"); run("all")
