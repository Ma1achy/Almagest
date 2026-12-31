// The law of a place, asked at each pixel for ground as wide as that pixel: the page gives the shape and the place.
var<private> lawTexelM: f32;
// a pixel feels its slope from three askings of the law, and all three stand in the same hollow
var<private> lawHollowOf: vec2f;
fn lawHollow(reachM: f32) -> f32 {
  if (lawHollowOf.x == reachM) { return lawHollowOf.y; }
  let x = lawAt.x;
  let y = lawAt.y;
  let r = 0.7 * reachM;
  // source: patterns/place.ts Broad, ground read through nodes a quarter to a half as far apart as it reaches, and none finer than the texel
  let wideM = max(lawTexelM, 0.35 * reachM);
  let round_ = lawBase(x + reachM, y, wideM) + lawBase(x - reachM, y, wideM) + lawBase(x, y + reachM, wideM) + lawBase(x, y - reachM, wideM)
    + lawBase(x + r, y + r, wideM) + lawBase(x - r, y + r, wideM) + lawBase(x + r, y - r, wideM) + lawBase(x - r, y - r, wideM);
  lawHollowOf = vec2f(reachM, (round_ / 8.0 - lawBase(x, y, wideM)) / reachM);
  return lawHollowOf.y;
}
fn lawRise(reachM: f32) -> f32 {
  let wideM = max(lawTexelM, 0.35 * reachM);
  let here = lawBase(lawAt.x, lawAt.y, wideM);
  var most = 0.0;
  for (var i = 0; i < 8; i++) {
    let a = 0.7854 * f32(i);
    most = max(most, (lawBase(lawAt.x + reachM * cos(a), lawAt.y + reachM * sin(a), wideM) - here) / reachM);
  }
  return most;
}
var<private> lawAt: vec3f;

// the middle of the place is taken off in whole cells first, for the ball is too wide for a grain in 32 bits
fn lawPlace(cell: vec3i, restM: vec3f, altitudeM: f32) -> vec2f {
  let from_ = vec3f(cell - LAW_CELL) * GROUND_CELL + (restM - LAW_REST);
  return vec2f(dot(from_, LAW_EAST), dot(from_, LAW_NORTH)) * (LAW_RADIUS_M / (LAW_RADIUS_M + altitudeM));
}

fn lawSkin(cover: GroundCover, face: Facet, restM: vec3f, up: vec3f, altitudeM: f32, eye: vec3f, texelM: f32, fp: f32) -> GroundSkin {
  let place = lawPlace(face.cell, restM, altitudeM);
  let x = place.x;
  let y = place.y;
  lawAt = vec3f(x, y, altitudeM - LAW_LIFT_M);
  lawTexelM = max(texelM, LAW_FINEST_M);
  lawHollowOf = vec2f(0.0);
  let e = lawTexelM;
  let slope = vec2f(lawBase(x + e, y, e) - lawBase(x - e, y, e), lawBase(x, y + e, e) - lawBase(x, y - e, e)) / (2.0 * e);
  let here = lawMatter(lawAt, slope, fp);
  // source: cloud/land-kinds render.ts, the small relief is felt over seven tenths of a pixel
  let d = max(0.7 * fp, 2e-5);
  let beside = lawMatter(lawAt + vec3f(d, 0.0, slope.x * d), slope, fp).heightM;
  let below = lawMatter(lawAt + vec3f(0.0, d, slope.y * d), slope, fp).heightM;
  let tilt = slope + vec2f(beside - here.heightM, below - here.heightM) / d;
  let east = normalize(LAW_EAST - up * dot(LAW_EAST, up));
  var n = normalize(up - tilt.x * east - tilt.y * normalize(cross(up, east)));
  // a face that a pixel sees leans to the eye at least a little
  n = normalize(n + eye * max(0.02 - dot(n, eye), 0.0));
  var most = 0u;
  for (var i = 1u; i < 9u; i++) { if (cover.weights[i] > cover.weights[most]) { most = i; } }
  var skin: GroundSkin;
  skin.index = most;
  skin.recipe = unpack_material(cover.rows[most]);
  skin.matter = matter_of(skin.recipe, n);
  skin.matter.wet = here.wet;
  skin.optics = matter_skin(skin.matter);
  skin.optics.n = n;
  skin.optics.coat_n = n;
  skin.optics.glint_n = n;
  skin.optics.glint = 0.0;
  skin.optics.coat = 0.0;
  skin.optics.sent = paintSent(clamp(here.sent, vec3f(0.0), vec3f(1.0)));
  skin.optics.warm = vec3f(1.0) - skin.optics.sent;
  skin.optics.front = mix(here.f0, WATER_FRONT, here.wet);
  skin.optics.rough = clamp(lose(here.rough * (1.0 - 0.7 * here.wet), here.lost), LEAST_ROUGH, 1.0);
  skin.optics.open = clamp(here.open, 0.0, 1.0);
  skin.lost = here.lost;
  return skin;
}
