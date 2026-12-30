// source: the largest feature a recipe draws, in metres. A pixel wider than that holds only its average.
// source: unresolved.test.ts, films and exposure flags change the average by up to 28 percent, so such a recipe has no width at which this law holds.
const ALWAYS_RESOLVED_M = 1e9;
fn largestFeatureM(r: MaterialRow) -> f32 {
  let rippleM = r.own[4] * f32(r.family == LOOSE_BED);
  return ALWAYS_RESOLVED_M * f32(r.film != NO_ROW) + ALWAYS_RESOLVED_M * f32(r.flags) + max(max(r.relief, rippleM), max(max(r.piece.x, r.piece.y), max(r.piece.z, r.piece.w)));
}
fn mat_unresolved(source: MaterialRow, pointM: vec3f, n: vec3f, fp: f32) -> Matter {
  let r = arranged(source, pointM, fp); var m = matter_of(r, n);
  heightM = 0.0; grainRank = -1.0; grainGap = 1.0; grainSizeM = 0.0; brushVariance = 0.0; bundleSlope = vec4f(0.0);
  surfaceOptics = SurfaceOptics(0.0, 0.0, vec3f(0.0), 0.0, 0.0, 0.0, 0.0, vec3f(0.0), n, 0.0);
  let grains = f32(r.family == LOOSE_BED);
  let sparse = grains * f32(r.form != 4u);
  m.share = one_of(r.share, 4u - u32(max(sparse, f32(r.family == COURSES_BED))), 0.0, 0.0);
  m.share = mix(m.share, mix(slot(r, 3u), m.share, clamp(r.own[2] * 0.65, 0.0, 1.0)), sparse * f32(r.own[2] > 0.0));
  let spanM = max(r.relief, max(r.piece.x, r.piece.y));
  let widthM = mix(0.3, r.own[6], grains * f32(r.own[6] > 0.0));
  let b = bumps(pointM, r.relief, max(widthM, max(spanM, 0.05)), fp, r.seed + 9u);
  m.n = bend(n, b.xyz);
  m.rough = lose(r.rough, b.w + f32(r.family != 0u) * 0.12 * r.relief / max(spanM, 1e-3));
  return m;
}
