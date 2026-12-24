"""pack.py <dump dir> <out.tar.xz>: the captured inputs, shared files stored once. unpack: pack.py -x <out.tar.xz> <dir>."""
import sys,os,json,hashlib,tarfile,glob,io,lzma
def txt(d):
    for f in glob.glob(d+'/*.meta.json'):
        m=json.load(open(f)); t=f[:-10]
        open(t+'.txt','w').write(''.join(f"{n} {x['format']} {len(x['dims'])} "+' '.join(' '.join(map(str,q)) for q in x['dims'])+'\n' for n,x in m['tex'].items()))
if sys.argv[1]=='-x':
    os.makedirs(sys.argv[3],exist_ok=True)
    with tarfile.open(sys.argv[2],'r:xz') as t:
        for m in t: # own archive: plain files and links to files stored earlier
            assert '/' not in m.name and '/' not in (m.linkname or '')
            t.extract(m,sys.argv[3],filter='data')
    txt(sys.argv[3])
else:
    seen={}; out=tarfile.open(sys.argv[2],'w:xz',preset=6)
    for f in sorted(glob.glob(sys.argv[1]+'/*')):
        n=os.path.basename(f)
        if n.endswith(('.rgba','.txt')): continue
        b=open(f,'rb').read(); h=hashlib.sha256(b).digest(); i=tarfile.TarInfo(n)
        if h in seen: i.type=tarfile.LNKTYPE; i.linkname=seen[h]; out.addfile(i)
        else: seen[h]=n; i.size=len(b); out.addfile(i,io.BytesIO(b))
    out.close(); print(os.path.getsize(sys.argv[2])/1e6,'MB')
