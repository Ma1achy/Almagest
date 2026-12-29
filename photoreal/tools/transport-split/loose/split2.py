import sys; P=sys.argv[1]+"/"
def r(f,a,b):
    s=open(P+f).read(); assert s.count(a)==1,(f,s.count(a),a); open(P+f,"w").write(s.replace(a,b))
V="src/photometric/volume/"
r(V+"shells.ts","const n = this.n = Math.min(SHELLS_MAX, Math.max(1, options.shells));","const n = this.n = shellRadii(options).length;")
r(V+"closure.ts","  farthest: number;\n","  farthest: number;\n  /** Those of them cut in two, nearest 0: where a glow and the dust before it share a shell, one copy cannot part them as the eye moves. */\n  splitShells: number[];\n")
r(V+"closure.ts","farthest: 6, edge: 0,","farthest: 6, splitShells: [], edge: 0,")
r("tests/unit/closure-shells.test.ts","  it('marches every shell up to the sphere the next one starts at","""  it('cuts chosen shells in two and leaves the others where they were', () => {
    const whole = shellRadii(CLOSURE_DEFAULTS), cut = shellRadii({ ...CLOSURE_DEFAULTS, splitShells: [1, 2] });
    expect(cut).toHaveLength(whole.length + 2); whole.forEach(r => expect(cut).toContain(r));
    expect(cut[2]! / cut[1]!).toBeCloseTo(cut[3]! / cut[2]!, 9); expect([...cut].sort((a, b) => a - b)).toEqual(cut);
    const { s, enc } = world({ splitShells: [1, 2] }), obs = new Float32Array(80);
    for (let i = 0; i < 300; i++) expect(s.frame(enc, at(i * 0.000667), obs, 'k', {} as GPUBindGroup) || i === 0).toBe(true);
    expect(s.shells).toHaveLength(8);
  });

  it('marches every shell up to the sphere the next one starts at""")
r("tests/unit/closure-shells.test.ts","rowsTo, type ShellHost","rowsTo, shellRadii, type ShellHost")
