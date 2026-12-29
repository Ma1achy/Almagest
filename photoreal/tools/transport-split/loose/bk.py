p="src/photometric/volume/shells.ts"; s=open(p).read()
def r(a,b):
    global s; assert s.count(a)==1,(s.count(a),a[:80]); s=s.replace(a,b)
r("  /** Frames at the present speed that take","  /** Frames at the mean speed of the history (`ahead` goes on at that) that take")
r("    const q = Math.pow(this.pace(h[n]!, h[n + 1]!) / Math.max(this.pace(h[0]!, h[1]!), 1e-12), 1 / n);\n    return q < 0.99 ? Math.min(k, (1 - Math.pow(q, k)) / (1 - q)) : k;",
"    const now = this.pace(h[n]!, h[n + 1]!), q = Math.pow(now / Math.max(this.pace(h[0]!, h[1]!), 1e-12), 1 / n), mean = this.pace(h[0]!, h[n + 1]!) / (n + 1);\n    return q < 0.99 ? Math.min(k, now / Math.max(mean, 1e-12) * q * (1 - Math.pow(q, k)) / (1 - q)) : k;")
open(p,"w").write(s)
