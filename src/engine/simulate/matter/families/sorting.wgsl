// source: optical area of the second constituent in a folded lamina, width fixed by its volume fraction
fn laminaShare(r: MaterialRow, p: vec3f, fp: f32) -> f32 {
  let share = r.share.y;
  let widthM = 2.0 * r.piece.x;
  let pitchM = widthM / share;
  if (pitchM <= fp) { return share; }
  let normal = normalize(askew(vec3f(mr(r.seed, 1), mr(r.seed, 2), 1.0)));
  let beforeM = heightM;
  let fold = bumps(p, r.own[5], r.own[4], fp, r.seed + 19u);
  let projectedM = dot(p, normal) + (heightM - beforeM);
  heightM = beforeM;
  let cellM = pixelSpanM(normal + fold.xyz, fp);
  let centre = floor(projectedM / pitchM + 0.5);
  let offset = mr(mh(i32(centre), 1, 0, r.seed), 0) - 0.5;
  let distanceM = projectedM - (centre + 0.5 * offset) * pitchM;
  // source: design prior, two strands part round calcite lenses while conserving the sum of their widths
  let split = wave3(p / pitchM, r.seed + 25u).w;
  let pocket = wave3(p / (0.25 * pitchM), r.seed + 26u).w;
  let lensM = widthM * (0.5 + 2.0 * max(0.0, split));
  let strandM = widthM * (1.0 + pocket);
  let leftM = 0.5 * strandM * (1.0 + split);
  let left = line_of(abs(distanceM + lensM), leftM, cellM);
  let right = line_of(abs(distanceM - lensM), strandM - leftM, cellM);
  return mix(share, min(1.0, left + right), shows(pitchM, fp));
}

// #place sorting-main
fn surfaceMaterial(r: MaterialRow, pointM: vec3f, n: vec3f, fp: f32, base: Matter) -> Matter {
  var m = base;
  if (r.family != LOOSE_BED || r.layers == 0u) { m.wet = max(m.wet, surfaceWeather.x); }
  if (r.family == 0u) { return m; }
  // #place sorting-loose
  // #place sorting-crystal
  // #place sorting-brushed
  if (r.layers > 0u) {
    surfaceOptics.enabled = 1.0;
    let baseWrap = select(mix(0.06, 0.35, surfaceOptics.thinShare), 0.35, r.family == CRYSTAL_ROCK || r.family == ICE_BED);
    surfaceOptics.wrap = max(surfaceOptics.wrap, baseWrap);
    // #place sorting-lava
    if (m.wet > 0.0) {
      // source: thin water film smoothed by surface tension over micro-roughness with unresolved slopes added in quadrature
      let macroN = select(n, normalize(surfaceOptics.macroN), dot(surfaceOptics.macroN, surfaceOptics.macroN) > 0.5);
      waterCoat(r, m, macroN);
    }
  }
  return m;
}
