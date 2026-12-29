import re
F='src/shaders/photometric/dust-volume-march.wgsl'; s=open(F).read()
pat=re.compile(r'<<<<<<< HEAD\n(.*?)=======\n(.*?)>>>>>>> [^\n]*\n',re.S)
n=[0]
def r(m):
    n[0]+=1; a,b=m.group(1),m.group(2)
    if n[0]==1: return b                       # m_clouds
    if n[0]==2: return a.replace('        var hi = 0u;\n','')  # held, j_star, star_i
    if n[0]==3: return '          let tm = t + m_jit * dt;\n'
    if n[0]==4:
        a=a.replace('if (kd > 0.0 || stars_on) {','let cloud = m_clouds(&mhits, t + dt);\n          if (kd > 0.0 || cloud > 0.0 || stars_on) {')
        a=a.replace('kd * step_w * dust_on, add, tm, true, detail','(kd * step_w + cloud) * dust_on, add, tm, true, detail'); assert 'cloud) *' in a
        return a
    if n[0]==5: return b
s=pat.sub(r,s); assert n[0]==5 and '<<<<' not in s
s=s.replace('let b = min(tt.y, 1e20);','let b = min(tt.y, g.far);').replace('VtRay(g.eye, g.near, g.dir, 1e20,','VtRay(g.eye, g.near, g.dir, g.far,')
o='''const KS_WALK: bool = true;'''; assert o in s
s=s.replace('// false: the plain march, one sample of everything a step (comparisons).\n'+o,'// Off: the plain march, one sample of everything a step. Set for each pipeline (dust-volume.ts).\noverride KS_WALK: bool = false;')
open(F,'w').write(s)
F='src/photometric/dust-volume.ts'; s=open(F).read(); s=pat.sub(lambda m:m.group(1),s); assert '<<<<' not in s
s=s.replace('p.dispatchWorkgroups(gx, gy, 1);\n      p.setPipeline(kp.tail);\n      p.dispatchWorkgroups(Math.ceil(gx / 8), Math.ceil(gy / 4), 1);','p.dispatchWorkgroups(Math.ceil(gx / 8), gy, 1);\n      p.setPipeline(kp.tail);\n      p.dispatchWorkgroups(Math.ceil(gx / 8), Math.ceil(gy / 16), 1);')
assert 'Math.ceil(gy / 16)' in s
open(F,'w').write(s)
