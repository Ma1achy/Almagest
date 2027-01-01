// The law of a place, asked at each pixel for ground as wide as that pixel: the page gives the shape and the place.
var<private> lawTexelM: f32;
var<private> lawHollowOf: vec2f;
fn lawHollow(reachM: f32) -> f32 {
  if (lawHollowOf.x == reachM) { return lawHollowOf.y; }
  // source: patterns/place.ts Broad, ground read through nodes a quarter to a half as far apart as it reaches, and none finer than the texel
  let wideM = max(lawTexelM, 0.35 * reachM);
  var round_ = 0.0;
  var here = 0.0;
  for (var i = 0u; i < LAW_WAYS; i++) {
    let at = lawAt.xy + reachM * lawWay(i);
    here = lawBase(at.x, at.y, wideM);
    if (i < 8u) { round_ += here; }
  }
  lawHollowOf = vec2f(reachM, (round_ / 8.0 - here) / reachM);
  return lawHollowOf.y;
}
fn lawRise(reachM: f32) -> f32 {
  let wideM = max(lawTexelM, 0.35 * reachM);
  var here = 0.0;
  var most = 0.0;
  for (var i = 0u; i < LAW_WAYS; i++) {
    let at = lawAt.xy + reachM * lawTurn(i);
    let high = lawBase(at.x, at.y, wideM);
    if (i == 0u) { here = high; } else { most = max(most, (high - here) / reachM); }
  }
  return most;
}
var<private> lawAt: vec3f;

// source: OURS, the middle of the place is taken off in whole cells first, for the ball is too wide for a grain in 32 bits
fn lawPlace(cell: vec3i, restM: vec3f, altitudeM: f32) -> vec2f {
  let from_ = vec3f(cell - LAW_CELL) * GROUND_CELL + (restM - LAW_REST);
  return vec2f(dot(from_, LAW_EAST), dot(from_, LAW_NORTH)) * (LAW_RADIUS_M / (LAW_RADIUS_M + altitudeM));
}

struct LawSeen { matter: LawMatter, normal: vec3f }
fn lawSeen(at: vec3f, texelM: f32, fp: f32) -> LawSeen {
  lawAt = at;
  lawTexelM = max(texelM, LAW_FINEST_M);
  lawHollowOf = vec2f(0.0);
  let e = lawTexelM;
  var sides: vec4f;
  for (var i = 0u; i < 4u; i++) {
    let place = at.xy + e * lawWay(i);
    sides[i] = lawBase(place.x, place.y, e);
  }
  let slope = (sides.xz - sides.yw) / (2.0 * e);
  // source: cloud/land-kinds render.ts, the small relief stands on the face and is felt over seven tenths of a pixel; on a wall it is felt in space
  let d = max(0.7 * fp, 2e-5);
  let k = sqrt(1.0 + dot(slope, slope));
  let isWall = dot(slope, slope) > 1.0;
  let follows = select(slope * d, vec2f(0.0), isWall);
  var here: LawMatter;
  var heights = vec3f(0.0);
  for (var i = 0u; i < 4u; i++) {
    if (i == 3u && !isWall) { break; }
    var away = vec3f(0.0);
    if (i > 0u) { away[i - 1u] = d; }
    if (i == 1u) { away.z = follows.x; }
    if (i == 2u) { away.z = follows.y; }
    let matter = lawMatter(at + away, slope, fp);
    if (i == 0u) { here = matter; } else { heights[i - 1u] = matter.heightM; }
  }
  let rise = heights.xy - here.heightM;
  if (!isWall) { return LawSeen(here, normalize(vec3f(-slope - rise * (k / d), 1.0))); }
  let grows = vec3f(rise, heights.z - here.heightM) / d;
  let face = vec3f(-slope, 1.0) / k;
  return LawSeen(here, normalize(face - grows + dot(grows, face) * face));
}

fn lawSkin(cover: GroundCover, face: Facet, restM: vec3f, up: vec3f, altitudeM: f32, eye: vec3f, texelM: f32, fp: f32) -> GroundSkin {
  let seen = lawSeen(vec3f(lawPlace(face.cell, restM, altitudeM), altitudeM - LAW_LIFT_M), texelM, fp);
  let here = seen.matter;
  let east = normalize(LAW_EAST - up * dot(LAW_EAST, up));
  var n = normalize(seen.normal.z * up + seen.normal.x * east + seen.normal.y * normalize(cross(up, east)));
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
  skin.optics.sent = lawChannels(here.sent);
  skin.optics.warm = vec3f(1.0) - skin.optics.sent;
  skin.optics.front = here.f0;
  skin.optics.rough = clamp(lose(here.rough, here.lost), LEAST_ROUGH, 1.0);
  skin.optics.open = clamp(here.open, 0.0, 1.0);
  skin.optics = filmOver(skin.optics, up, here.wet);
  skin.lost = here.lost;
  return skin;
}
