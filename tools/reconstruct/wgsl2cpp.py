#!/usr/bin/env python3
"""Mechanical WGSL -> C++ (clang vector extensions) for everything reachable from ROOTS, compute kernels included.
wgsl2cpp.py <shader dir> <entry file> <out.hpp> <root,root,...>. The CPU then runs the shader's own text."""
import re,sys,os
S,ENTRY,out=sys.argv[1:4]; ROOTS=sys.argv[4].split(',')
def load(p,seen):
    p=os.path.normpath(p)
    if p in seen: return ''
    seen.add(p); t=open(p).read(); r=''
    for l in t.split('\n'):
        m=re.match(r'\s*// #import (\S+)',l)
        r+=load(os.path.join(os.path.dirname(p),m[1]),seen) if m else l+'\n'
    return r
src=load(S+'/'+ENTRY,set())
src=re.sub(r'//[^\n]*','',src)
src=re.sub(r'\balias\s+Light\s*=\s*vec3f;','',src); src=re.sub(r'\bLight\b','vec3f',src)
src=re.sub(r',(\s*)\)',r'\1)',src); src=re.sub(r'\bswitch (\w+) \{',r'switch (\1) {',src); src=src.replace('vec3u(p >= half)','octant(p >= half)')
# split top level
decls=[];i=0;n=len(src)
def skip(i,o,c):
    d=0
    while True:
        if src[i]==o:d+=1
        if src[i]==c:
            d-=1
            if d==0:return i+1
        i+=1
while i<n:
    if src[i].isspace() or src[i]==';': i+=1;continue
    j=i
    while src[j] not in '{;': 
        if src[j]=='(' : j=skip(j,'(',')');continue
        j+=1
    e=skip(j,'{','}') if src[j]=='{' else j+1
    decls.append(src[i:e].strip()); i=e
D={}
for d in decls:
    m=re.search(r'(?:^|\s)(fn|struct|const|override|var(?:<[^>]*>)?)\s+(\w+)',re.sub(r'@\w+(\([^)]*\))?','',d))
    if m: D[m[2]]=(m[1],re.sub(r'@\w+(\([^)]*\))?','',d).strip())
need=[];st=list(ROOTS)
while st:
    x=st.pop()
    if x in need or x not in D: continue
    need.append(x); st+=[w for w in set(re.findall(r'\b[A-Za-z_]\w*\b',D[x][1])) if w in D and w not in need]
T={'f32':'float','u32':'uint','i32':'int','bool':'bool','vec2f':'float2','vec3f':'float3','vec4f':'float4','vec2u':'uint2','vec3u':'uint3','vec4u':'uint4','vec2i':'int2','vec3i':'int3','vec4i':'int4'}
def types(s):
    for a,b in (('f32','f'),('u32','u'),('i32','i')): s=re.sub(r'\bvec([234])<%s>'%a,r'vec\1%s'%b,s); s=re.sub(r'\bmat(\d)x(\d)<%s>'%a,r'mat\1x\2%s'%b,s)
    return s
def expr(s):
    s=types(s)
    s=re.sub(r'\bvec([234])<bool>\(',r'mkb\1(',s); s=re.sub(r'\bvec([234])<bool>',r'int\1',s)
    s=re.sub(r'\bvec([234])([fui])\(',r'mk\1\2(',s)
    s=re.sub(r'\b(f32|u32|i32)\(',r'to_\1(',s)
    s=re.sub(r'\bmat(\d)x(\d)f\(',r'mkm\1\2(',s); s=re.sub(r'\bmat(\d)x(\d)f\b',r'Mat\1\2',s)
    s=re.sub(r'\bvec([234])f\b',r'float\1',s); s=re.sub(r'\bvec([234])u\b',r'uint\1',s); s=re.sub(r'\bvec([234])i\b',r'int\1',s)
    s=re.sub(r'\bf32\b','float',s); s=re.sub(r'\bu32\b','uint',s); s=re.sub(r'\bi32\b','int',s)
    s=re.sub(r'\barray<(uint|float|int)>',r'\1*',s); s=re.sub(r'\barray<',r'Arr<',s); s=re.sub(r'\batomic<(\w+)>',r'\1',s)
    s=re.sub(r'ptr<function,\s*(\w+)>',r'\1*',s)
    # float literals
    s=re.sub(r'(?<![\w.])(\d+\.\d*(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?|\d+[eE][+-]?\d+)(?![\w.])',lambda m:(m[1] if '.' in m[1] or 'e' in m[1].lower() else m[1]+'.')+'f',s)
    s=re.sub(r'\bloop\s*\{','for(;;) {',s)
    return s
def decl(kw,name,ty,init):
    t=expr(ty).strip() if ty else 'auto'
    c='const ' if kw in('let','const','override') else ''
    return f"{c}{t} {name}"+(f" = {expr(init).strip()}" if init else ("{}" if ty else ''))
def body(b):
    # let/var statements
    def f(m): return decl(m[1],m[2],m[3],m[4])
    b=re.sub(r'\b(let|var|const)\s+(\w+)\s*(?::\s*((?:array<[^;=]*?>)|[\w<>, ]+?))?\s*(?:=\s*([^;]*))?(?=;)',lambda m:'\x01'+decl(m[1],m[2],m[3],m[4])+'\x02',b)
    parts=re.split('(\x01.*?\x02)',b,flags=re.S)
    return ''.join(p[1:-1] if p.startswith('\x01') else expr(p) for p in parts)
def sig(d):
    m=re.match(r'fn\s+(\w+)\s*\((.*?)\)\s*(?:->\s*([^{]+?))?\s*\{',d,flags=re.S)
    ps=[];depth=0;cur=''
    for ch in m[2]+',':
        if ch=='<':depth+=1
        if ch=='>':depth-=1
        if ch==',' and depth==0:
            if cur.strip():ps.append(cur.strip())
            cur=''
        else:cur+=ch
    a=', '.join(expr(p.split(':',1)[1]).strip()+' '+p.split(':',1)[0].strip() for p in ps)
    return f"static {expr(m[3]).strip() if m[3] else 'void'} {m[1]}({a})",d[m.end()-1:]
o=[];structs=[];consts=[];protos=[];fns=[];res=[]
order=[k for k in D if k in need]
for k in order:
    kind,d=D[k]
    if kind=='struct':
        f=re.search(r'\{(.*)\}',d,flags=re.S)[1]; fs=[];depth=0;cur=''
        for ch in f+',':
            if ch=='<':depth+=1
            if ch=='>':depth-=1
            if ch==',' and depth==0:
                if cur.strip():fs.append(cur.strip())
                cur=''
            else:cur+=ch
        pk={'VtPrim'}
        structs.append(f"struct {k} {{\n"+''.join('  '+(expr(x.split(':',1)[1]).strip().replace('float3','packed3') if k in pk and 'vec3f' in types(x) else expr(x.split(':',1)[1]).strip())+' '+x.split(':',1)[0].strip()+';\n' for x in fs)+'};')
    elif kind in('const','override'):
        m=re.match(r'(const|override)\s+(\w+)\s*(?::\s*([^=]+?))?\s*=\s*(.*);$',d,flags=re.S)
        consts.append('static '+decl('const',m[2],m[3],m[4])+';')
    elif kind=='var<private>':
        m=re.match(r'var<private>\s*(\w+)\s*:\s*([^=;]+?)\s*(?:=\s*(.*))?;$',d,flags=re.S)
        consts.append(('P',f"static {decl('var',m[1],m[2],m[3])};",m[1]+' = '+(expr(m[3]) if m[3] else expr(m[2]).strip()+'{}')+';'))
    elif kind.startswith('var'):
        m=re.match(r'var(?:<([^>]*)>)?\s*(\w+)\s*:\s*(.*);$',d,flags=re.S); t=m[3].strip()
        a=re.match(r'array<(.*?)(?:,\s*\w+)?>$',t)
        if t.startswith('texture') or t=='sampler': res.append(f"static {'Smp' if t=='sampler' else 'Img' if m[2].startswith(('out_','prev_')) and m[2]!='out_froxel' else 'Tex'} {m[2]};")
        elif a and m[1]!='workgroup': res.append(f"static {expr(a[1])}* {m[2]};")
        else: res.append(f"static {expr(t)} {m[2]};")
    else:
        s,b=sig(d); protos.append(s+';'); fns.append(s+' '+body(b))
cc=[c for c in consts if isinstance(c,str)];pv=[c[1] for c in consts if not isinstance(c,str)]
# consts used by struct array sizes first
fns=[f.replace('.centre.xy','.centre.xy()') for f in fns]
# call counters (argv[5]): N_<fn>++ at entry
CT=sys.argv[5].split(',') if len(sys.argv)>5 else []
fns=[re.sub(r'\{',f'{{N_{m[1]}++;',f,count=1) if (m:=re.match(r'static .*?(\w+)\(',f)) and m[1] in CT else f for f in fns]
res+=[f'static long N_{c}=0;' for c in CT]
open(out,'w').write('// GENERATED by wgsl2cpp.py; do not edit\nnamespace w{\n'+'\n'.join(cc)+'\n'+'\n'.join(structs)+'\n'+'\n'.join(res)+'\n'+'\n'.join(pv)+'\n'+'\n'.join(protos)+'\n'+'\n'.join(fns)+'\nstatic void reset_private(){'+' '.join(c[2] for c in consts if not isinstance(c,str))+'}\n}\n')
print(len(order),'decls')
