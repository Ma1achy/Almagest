import re
def res(f, picks):
    t=open(f).read(); i=[0]
    def r(m):
        p=picks[i[0]]; i[0]+=1
        return m.group(1) if p=='o' else m.group(2) if p=='t' else p
    t=re.sub(r'<<<<<<< HEAD\n(.*?)=======\n(.*?)>>>>>>> [^\n]*\n', r, t, flags=re.S)
    assert i[0]==len(picks),(f,i[0]); return t
def sub(t, pairs):
    for a,b in pairs:
        assert t.count(a)==1,(a,t.count(a)); t=t.replace(a,b)
    return t
g='src/photometric/physics/dust/gamer.ts'
G=sub(res(g,['t']),[
 ("  const { q, stretch } = dustFrame(p, world, shear);\n  const { f, band } = gamerSpectrum(g, p.ratio);\n  let x = q[0] / p.topPeriod, y = q[1] / p.topPeriod, zq = q[2] / p.topPeriod;\n",
  "  const { f, band } = gamerSpectrum(g, p.ratio);\n  const twist = eddyShear(p, world, shear);\n  // The coarser strands' shift, added in each octave's own frame.\n  let x = 0, y = 0, zq = 0;\n"),
 ("    const squeeze = Math.max(stretch, p.vertical) * (b ? GAMER_SQUEEZE : 1) / p.topPeriod, shift: number[] = [];\n","    const shift: number[] = [];\n"),
 ("        const path = (1 +","        const { q, stretch } = eddyFrame(p, world, twist, f[k]!);\n        const squeeze = Math.max(stretch, p.vertical) * (b ? GAMER_SQUEEZE : 1) / p.topPeriod;\n        const path = (1 +"),
 ("        const px = x * f[k]!, py = y * f[k]!, pz = zq * f[k]!;\n","        const px = (q[0] / p.topPeriod + x) * f[k]!, py = (q[1] / p.topPeriod + y) * f[k]!, pz = (q[2] / p.topPeriod + zq) * f[k]!;\n"),
])
d='src/shaders/photometric/dust-field.wgsl'
band='''    let h = (j ^ (j >> 1u)) & 1u;
    let frame = dust_eddy_frame(p, sh, frequency);
    let ak = u_dust_field.amp[b][j] * gamer_drive(b, length(p.xy) * scale.x, u_dust_field.shape.zw, frequency);
    driven[h] += ak * ak;
    let width = fp * max(frame.w, scale.w) * frequency;
    let w = vec2f(gamer_resolve(width.x), gamer_resolve(width.y)) * pow(1.0 + gamer_depth / scale.x * frequency, GAMER_PATH);
    unresolved[h] += (1.0 - w * w) * ak * ak;
    if (w.x > 0.0) {
      resolved.x = true;
      resolved.y = resolved.y || w.y > 0.;
      sum[h] += w * ak * gamer_noise(GAMER_ROT[k] * ((frame.xyz + moved) * frequency) + 17.0 * dust_octave_offset(f32(k)) + 31.0 * u_dust_field.phase.xyz);
'''
gsum='''  let p = vec3f(world.xy, world.z * scale.w) / scale.x;
  let sh = dust_shear(length(world.xy)) * scale.z;
  let fp = vec2f(max(footprint, 0.0) / scale.x);
  var moved = vec3f(0.0);
  for (var c = 0u; c < b; c++) {
    moved += gamer_band(p, moved, fp * select(1.0, GAMER_SQUEEZE, c > 0u), sh, c, f0).shift;
    for (var j = 0u; j < 4u; j++) { f0 *= scale.y * GAMER_LAC[4u * c + j]; }
  }
  return gamer_band(p, moved, fp * select(1.0, GAMER_SQUEEZE, b > 0u), sh, b, f0).fine;
'''
ln='''// One LUT slice per band, baked at that band's filament power and floor.
fn gamer_ln_phi(zs: vec2f, band: u32) -> f32 {
  let u = sqrt(min(zs.x, 8.0) / 8.0);
'''
pair='''  let p = vec3f(world.xy, world.z * scale.w) / scale.x;
  let sh = dust_shear(length(world.xy)) * scale.z;
  var fp = max(footprint, vec2f(0)) / scale.x;
  // The coarser strands' shift, added in each octave's own frame.
  var moved = vec3f(0.0);
'''
D=sub(res(d,[band,gsum,ln,pair]),[
 ("    q += r.shift;\n    if (b == 0u) { stretch *= GAMER_SQUEEZE; }\n","    moved += r.shift;\n    if (b == 0u) { fp *= GAMER_SQUEEZE; }\n"),
 ("fn gamer_band(p: vec3f, fp: vec2f,","fn gamer_band(p: vec3f, moved: vec3f, fp: vec2f,"),
 ("gamer_band(p, fp, sh, b, f0);\n    if (r.next","gamer_band(p, moved, fp, sh, b, f0);\n    if (r.next")])
v='src/shaders/photometric/volume/vt-sample.wgsl'
vb='''      let frame = dust_eddy_frame(p, sh, frequency);
      let w = gamer_resolve(fp * max(frame.w, scale.w) * frequency);
      driven[h] += ak * ak;
      unresolved[h] += (1.0 - w * w) * ak * ak;
      if (w > 0.0) {
        resolved = true;
        sum[h] += w * ak * gamer_noise(GAMER_ROT[k] * ((frame.xyz + moved) * frequency) + 17.0 * dust_octave_offset(f32(k)) + 31.0 * phase);
'''
vn='''    let z = gamer_unit(sum, driven, gamer_y);
    phi *= exp(gamer_ln_phi(gamer_pair(z, unresolved, driven), b));
    moved += gamer_shift(z, f0);
    if (b == 0u) { fp *= GAMER_SQUEEZE; }
'''
V=sub(res(v,["  let p = vec3f(world.xy, world.z * scale.w) / scale.x;\n  var moved = vec3f(0.0);\n",vb,vn]),[("  let fp = max(footprint, 0.0) / scale.x;\n  var phi = 1.0;","  var fp = max(footprint, 0.0) / scale.x;\n  var phi = 1.0;")])
u='tests/unit/dust-field.test.ts'
U=res(u,['''  test('gamer_ln_phi reads the LUT at the CPU coordinate', () => {
    const cases: [number, number, number][] = [[0, 0.5, 0], [0.7, 0.1, 1], [3.2, 0.9, 2], [12, 0.3, 3], [0.05, 0.002, 0]];
    const gpu = runWgsl(i => { const c = cases[i]!; return `result[${2 * i}] = gamer_ln_phi(vec2f(${c[0]}, ${c[1]}), ${c[2]}u);`; }, cases.length);
'''])
for f,t in ((g,G),(d,D),(v,V),(u,U)): open(f,'w').write(t)
