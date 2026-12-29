import subprocess,sys,collections
B=sys.argv[1]; g=lambda *a: subprocess.run(['git',*a],capture_output=True,text=True,errors='replace').stdout
subj={l[:12]:l[41:] for l in g('log','--format=%H %s',B+'..HEAD').splitlines()}
theirs=set(g('diff','--name-only',B,'exp/full-spectrum-near').split()); FS=('71e7b757','c2c1af6a','35e3e1dc','fd484347')
conf=set(l.split(' in ')[-1] for l in g('merge-tree','--write-tree','--name-only','HEAD','exp/full-spectrum-near').splitlines() if l.startswith('CONFLICT'))
for f in g('diff','--name-only',B,'HEAD').split():
    if f not in theirs or f.endswith(('.r16f','.json','.mjs','.py','.sh','.txt')): continue
    c=collections.Counter(l[:12] for l in g('blame','-l','-s','HEAD','--',f).splitlines()); c={h:n for h,n in c.items() if h in subj}
    fs=sum(n for h,n in c.items() if h.startswith(FS))
    print('X' if f in conf else ' ',f.replace('photoreal/',''),'| fs',fs,'|','; '.join(f'{n} {subj[h][:52]}' for h,n in sorted(c.items(),key=lambda x:-x[1]) if not h.startswith(FS)))
