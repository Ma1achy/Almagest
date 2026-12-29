// source: optical area of the second constituent in a folded lamina, width fixed by its volume fraction
fn laminaShare(r: MaterialRow, p: vec3f, fp: f32) -> f32 {
  let share = r.share.y;
  let widthM = 2.0 * r.piece.x;
  let pitchM = widthM / share;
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
  let rightM = strandM - leftM;
  let left = line_of(abs(distanceM + lensM), leftM, cellM);
  let right = line_of(abs(distanceM - lensM), rightM, cellM);
  return mix(share, min(1.0, left + right), shows(pitchM, fp));
}

fn surfaceMaterial(r: MaterialRow, pointM: vec3f, n: vec3f, fp: f32, base: Matter) -> Matter {
  var m = base;
  m.wet = max(m.wet, surfaceWeather.x);
  if (r.family == 0u) { return m; }
  if (r.family == LOOSE_BED && m.wet > 0.0 && m.wet < 1.0 && r.piece.y > 0.0) {
    // source: water table through a half buried bed. The capillary fringe spans the grain relief and drains first at exposed crests.
    let riseM = 0.5 * r.piece.y;
    let lineM = m.wet * riseM;
    let fringeM = max(fp, r.relief);
    let inundated = past_line(lineM - heightM, fringeM);
    m.wet = mix(m.wet, inundated, shows(r.piece.x, fp) * 4.0 * m.wet * (1.0 - m.wet));
  }
  if ((r.flags & VEINS) != 0u && r.share.y > 0.0) {
    let vein = laminaShare(r, pointM, fp);
    m.share = vec4f(1.0 - vein, vein, 0.0, 0.0);
  }
  if ((r.flags & SORTED) != 0u && r.own[4] > 0.0) {
    // source: design prior, wind winnows dense grains onto the exposed slope, reverse slope gives the same amount back
    let sorted = min(m.share.x, m.share.y) * rippleSorting;
    m.share += vec4f(-sorted, sorted, 0.0, 0.0);
  }
  if ((r.flags & DRIFTED) != 0u) {
    // source: fine crystals accumulate in sheltered patches up to the relief scale of the crust
    let drift = patches_of(pointM, r.relief, r.share.y, 0.12, fp, r.seed + 17u);
    m.share = vec4f(1.0 - drift.w, drift.w, 0.0, 0.0);
  }
  if ((r.flags & BRUSHED) != 0u) {
    m.n = bend(m.n, bundleSlope.xyz);
    m.rough = sqrt(max(0.0, m.rough * m.rough - bundleSlope.w));
    brushVariance -= bundleSlope.w;
  }
  return m;
}
