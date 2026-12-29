p="src/photometric/volume/shells.ts"; s=open(p).read()
def r(a,b):
    global s; assert s.count(a)==1,(s.count(a),a); s=s.replace(a,b)
r("      const want = radii.map(r => Math.max(o.minFrames, Math.floor(Math.min(o.shellLife, rim, flight * r / radii[base]!))));\n",
'''      // Each life is a whole number of the next nearer one's: they end together without any being cut short.
      const want: number[] = [];
      radii.forEach((r, j) => { const own = Math.max(o.minFrames, Math.min(o.shellLife, rim, flight * r / radii[base]!)), near = j > base ? want[j - 1]! : 1; want.push(near * Math.max(1, Math.floor(own / near + 1e-6))); });
''')
r("return Math.min(WORN, Math.max(1, this.limit / this.travel));","return Math.min(WORN, Math.max(SLACK, this.limit / this.travel));")
r("const LATE = 0.3; ","const SLACK = 1.08;     // a frame or so more than planned is no reason to begin anew\nconst LATE = 0.3; ")
open(p,"w").write(s)
