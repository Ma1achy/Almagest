"""Every call and struct constructor against its definition: argument counts, over all shader files; names defined twice list all counts."""
import re,sys,glob
root=sys.argv[1]; T={}
for f in glob.glob(root+'/**/*.wgsl',recursive=True):
    t=re.sub(r'/\*.*?\*/',lambda m:re.sub(r'[^\n]',' ',m[0]),open(f).read(),flags=re.S); T[f]=re.sub(r'//[^\n]*','',t)
def args(t,i):  # t[i]=='('
    d=0;n=0;any_=False;k=i;a=0
    while k<len(t):
        c=t[k]
        if c in '([{': d+=1
        elif c in ')]}':
            d-=1
            if d==0: return (n+1 if any_ else 0),k
        elif c==',' and d==1 and a<=0:
            n+=1; any_=False; k+=1; continue
        elif c=='<' and re.search(r'(vec\d|mat\dx\d|array|ptr|atomic|bitcast)$',t[max(0,k-9):k]): a+=1
        elif c=='>' and a>0: a-=1
        if d>=1 and k>i and not c.isspace(): any_=True
        k+=1
    return None,k
def cnt(t,i):
    n,k=args(t,i); 
    # trailing comma
    j=k-1
    while t[j].isspace(): j-=1
    return n,k
D={}
for f,t in T.items():
    for m in re.finditer(r'\bfn\s+(\w+)\s*\(',t): D.setdefault(m[1],{}).setdefault(cnt(t,m.end()-1)[0],[]).append(f)
    for m in re.finditer(r'\bstruct\s+(\w+)\s*\{([^}]*)\}',t):
        D.setdefault(m[1],{}).setdefault(len(re.findall(r'\b\w+\s*:',re.sub(r'@\w+\([^)]*\)','',m[2]))),[]).append(f)
bad=0
for f,t in T.items():
    for m in re.finditer(r'(?<![\w.])(\w+)\s*\(',t):
        if m[1] not in D or re.search(r'fn\s+$',t[:m.start()][-8:]): continue
        n,_=cnt(t,m.end()-1)
        if n not in D[m[1]] and not (n==0 and t[m.end()-1:m.end()+1]=='()'):
            bad+=1; print(f.split('photometric/',1)[-1],t[:m.start()].count('\n')+1,m[1],'given',n,'wants',sorted(k for k in D[m[1]]))
print(len(D),'definitions,',bad,'mismatches')
