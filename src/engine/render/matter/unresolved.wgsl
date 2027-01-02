fn largestFeatureM(r: MaterialRow) -> f32 {
  // source: OURS, a leaf that dies and a bark with furrows know their own mean, which their first substance alone is not
  let ownMean = r.family == LEAF_BED || (r.family == COAT_BED && r.form == 2u && r.sub.y != NO_ROW);
  return largest_feature(ownMean || r.film != NO_ROW || r.flags != 0u, r.relief, r.own[4] * f32(r.family == LOOSE_BED), r.piece.x, r.piece.y, r.piece.z, r.piece.w);
}
fn mat_unresolved(source: MaterialRow, pointM: vec3f, n: vec3f, fp: f32) -> Matter {
  let r = arranged(source, pointM, fp); var m = matter_of(r, n);
  heightM = 0.0; grainRank = -1.0; grainGap = 1.0; grainSizeM = 0.0; brushVariance = 0.0; bundleSlope = vec4f(0.0);
  surfaceOptics = SurfaceOptics(0.0, 0.0, vec3f(0.0), 0.0, 0.0, 0.0, 0.0, vec3f(0.0), n, 0.0, 0.0);
  let grains = f32(r.family == LOOSE_BED);
  m.share = one_of(r.share, 4u - u32(r.family == COURSES_BED), 0.0, 0.0);
  // #place far-grains
  let spanM = max(r.relief, max(r.piece.x, r.piece.y));
  let widthM = mix(0.3, r.own[6], grains * f32(r.own[6] > 0.0));
  let b = bumps(pointM, r.relief, max(widthM, max(spanM, 0.05)), fp, r.seed + 9u);
  m.n = bend(n, b.xyz);
  m.rough = lose(r.rough, b.w + f32(r.family != 0u) * 0.12 * r.relief / max(spanM, 1e-3));
  return m;
}
