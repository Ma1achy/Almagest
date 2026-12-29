import sys; P=sys.argv[1]+"/src/photometric/volume/"
def ed(f,*prs):
    s=open(P+f).read()
    for a,b,n in prs: assert s.count(a)==n,(f,s.count(a),a[:90]); s=s.replace(a,b)
    open(P+f,"w").write(s)
ed("shells.ts",("export const shellRadii = (near: number, n: number, far = 6): number[] => Array.from({ length: n }, (_, j) => near * (far / near) ** (j / n));",
"""export const shellRadii = (o: ClosureOptions): number[] => {
  const n = Math.max(1, Math.min(o.shells, SHELLS_MAX - o.splitShells.length)), q = (o.farthest / o.near) ** (1 / n);
  return Array.from({ length: n }, (_, j) => o.near * q ** j).flatMap((r, j) => o.splitShells.includes(j) ? [r, r * Math.sqrt(q)] : [r]);
};""",1),("shellRadii(this.options.near, this.n, this.options.farthest)","shellRadii(this.options)",2),("shellRadii(o.near, this.n, o.farthest)","shellRadii(o)",1))
s=open(P+"shells.ts").read(); import re; print(re.findall(r"[^\n]*this\.n = [^\n]*",s)[0][:200]); print(re.findall(r"[^\n]*[^.]private base[^\n]*",s)[:2])
