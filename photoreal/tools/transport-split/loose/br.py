p="src/photometric/volume/shells.ts"; s=open(p).read()
def r(a,b):
    global s; assert s.count(a)==1,(s.count(a),a[:80]); s=s.replace(a,b)
r("    const go = this.shells.map(s => this.planned && s.due <= t && this.made(s) && (reads(s, s.back) || !reads(s, s.front)));\n",
'''    // Nor one aimed for faster flight than came of it: it would lie farther off than the one shown, both now and where the eye comes to rest.
    const stop = this.braked(1e4), rest = stop < 1e4 ? ahead(stop) : null;
    const worse = (s: Shell) => !!rest && !!s.back.camera && !!s.front.camera && !s.front.quick && this.calm(s, rest) && [ahead(Math.max(0, s.due - t)), rest].every(e => {
      const off = this.pace(s.back.camera!, e); return off > 0.5 * o.fastTravel * s.radius && off > this.pace(s.front.camera!, e); });
    const go = this.shells.map(s => this.planned && s.due <= t && this.made(s) && (reads(s, s.back) || !reads(s, s.front)) && !worse(s));
''')
r("    let missed = false; const end = this.braked(1e4), rest = end < 1e4 ? ahead(end) : null;\n","    let missed = false;\n")
r("      if (s.paired && !this.shells[j + 1]!.back.camera || [0,","      if (s.paired && !this.shells[j + 1]!.back.camera || worse(s) || [0,")
open(p,"w").write(s)
