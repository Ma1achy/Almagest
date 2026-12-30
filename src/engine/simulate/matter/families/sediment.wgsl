// source: parabolic section of a decaying root. Its path follows a zero contour, with width tapering between clods.
fn rootSection(r: MaterialRow, p: vec3f, fp: f32, exposed: f32) -> vec4f {
  let diameterM = r.own[9];
  let visible = shows(diameterM, fp);
  if (visible <= 0.0 || diameterM <= 0.0) { return vec4f(0); }
  let lengthM = r.piece.x;
  let path = wave3(p / lengthM, r.seed + 53u);
  let gradient = max(length(path.xyz), 1e-6);
  let distanceM = lengthM * path.w / gradient;
  let taper = wave3(p / lengthM, r.seed + 54u).w;
  let radiusM = diameterM * clamp(0.5 + taper, 0.0, 1.0);
  let side = clamp(distanceM / max(radiusM, 1e-9), -1.0, 1.0);
  let cover = exposed * visible * line_of(abs(distanceM), 2.0 * radiusM, fp);
  heightM += radiusM * (1.0 - side * side) * cover;
  return vec4f(-2.0 * side * path.xyz * cover / gradient, cover);
}

fn interstices(r: MaterialRow, at: Flat, p: vec3f, fp: f32, base: Matter, mean: vec4f, left: f32, grade: f32) -> Matter {
  let fabric = rockFabric(r);
  var m = base;
  let root = rootSection(r, p, fp, left);
  let visible = left - root.w;
  let matrix = slot(r, 3u);
  let granular = mix(matrix, mean, r.own[7]);
  let grain = grainSlope(at, fabric.grainM, visible * r.rough, fp, r.seed + 51u, grade);
  let grainSeen = grainVisible(fabric.grainM, fp);
  let resolved = one_of(granular, 4u, grain.w, grainSeen);
  m.share += visible * (resolved - matrix);
  // source: individual sand grain mineralogical shade variation (amber quartz, pale shell, dark mafic specks) and crystal glints
  if (grainSeen > 0.0 && visible > 0.0) {
    let tone = fract(grain.w * 7.13);
    let darkSpeck = select(1.0, 0.35, tone > 0.91);
    m.shade *= mix(1.0, (0.76 + 0.48 * tone) * darkSpeck, visible * grainSeen);
    if (tone < 0.25 && surfaceOptics.glint <= 0.0) {
      surfaceOptics.glint = visible * grainSeen * 0.55;
      surfaceOptics.glintRough = 0.06;
      surfaceOptics.glintN = normalize(m.n + grain.xyz * 1.8);
    }
  }
  m.n = bend(m.n, root.xyz + grain.xyz);
  if (fabric.shellM > 0.0) { m = inclusions(r, p, fp, m, visible); }
  return m;
}
