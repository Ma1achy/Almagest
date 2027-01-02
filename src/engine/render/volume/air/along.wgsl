// #import ./tables.wgsl
// #import ./scattering.wgsl
// #import ./cloud.wgsl
// The light of the air along one ray, asked at few places; between two of them what each scatterer sends goes evenly

struct AirWay {
  base: u32,
  origin: vec3f,
  direction: vec3f,
  radiusKm: f32,
  endKm: f32,
  jitter: f32,
}

var<private> airAskedEnds: array<AirAsked, 2>;
var<private> airAskedAny: bool;

// source: Earth from two radii up (2 January 2027), 7,000 rays beside a march of four times the steps, each asked: half of the disc within 2.4 parts in 1000, all of it within 5, the limb within 2; the march that asked at 72 places was within 1.5, 2 and 3
const AIR_ASK_SCALES: f32 = 0.5;
const AIR_ASK_LIMB: f32 = 0.4;
const AIR_ASK_DUSK_RAD: f32 = 0.0125;
// source: Titan from two radii up, a quarter of a depth holds its disc within 6 parts in 1000, where a stretch of any depth was out by 49
const AIR_ASK_DEPTH: f32 = 0.25;

// source: OURS, air that is thinner by more than one and a half foldings than at the lowest place of the ray sends too little to be asked for so often
fn airAskSpare(way: AirWay, atKm: f32, heightKm: f32, up: f32, thick: f32) -> f32 {
  let far = way.radiusKm + heightKm;
  let down = clamp(-up * far, 0.0, max(way.endKm - atKm, 0.0));
  let lowestKm = max(sqrt(far * far + 2.0 * down * up * far + down * down) - way.radiusKm, 0.0);
  let folds = log(max(airBmax(airMixAt(way.base, lowestKm).ext), 1e-20) / max(thick, 1e-20));
  return 1.0 + 0.5 * max(folds - 1.5, 0.0);
}

fn airAskReach(way: AirWay, atKm: f32) -> f32 {
  let p = way.origin + way.direction * atKm;
  let heightKm = max(airAlt(p, way.radiusKm), 0.0);
  let up = dot(airUp(p, way.radiusKm), way.direction);
  let thick = airBmax(airMixAt(way.base, heightKm).ext);
  let around = airScaleKm(way.base, heightKm);
  let scaleKm = min(around, airScaleKm(way.base, max(heightKm - 0.5 * around * step(up, 0.0), 0.0)));
  var reach = min(AIR_ASK_SCALES * scaleKm / max(abs(up), 0.02), AIR_ASK_LIMB * sqrt(2.0 * way.radiusKm * scaleKm));
  let star = dot(airUp(p, way.radiusKm), airV3(way.base + airHeadU32(way.base, AIR_H_OFF_SUNS)));
  // Where the star stands low its light changes along the ground as fast as with the height
  let low = abs(star + 0.05);
  reach *= mix(0.4, airAskSpare(way, atKm, heightKm, up, thick), smoothstep(0.05, 0.45, low));
  if (low < 0.25) { reach = min(reach, AIR_ASK_DUSK_RAD * way.radiusKm); }
  reach = min(reach, AIR_ASK_DEPTH / max(thick, 1e-20));
  // The lowest place of a ray that passes over the ground is one of those asked
  let lowest = -up * (way.radiusKm + heightKm);
  if (lowest > 0.05 * reach && lowest < 1.4 * reach) { reach = lowest; }
  return max(reach, 1e-3);
}

// The far end of one stretch is the near end of the next, so a place is asked once; among coarse clouds each place is asked for itself. All is asked in one line of one loop, for a compiler lays the whole asking out wherever it is called
fn airAskOnward(way: AirWay, atKm: f32, level: f32) {
  let begins = !airAskedAny || atKm < airAskedEnds[0].atKm;
  var asks = 0u;
  if (level > 0.0) { asks = 1u; }
  else if (begins) { asks = 2u; }
  else if (atKm > airAskedEnds[1].atKm) { asks = 1u; }
  if (asks == 0u) { return; }
  var farKm = atKm;
  if (level <= 0.0) {
    let fromKm = select(airAskedEnds[1].atKm, atKm, begins);
    let reach = airAskReach(way, fromKm) * select(1.0, 1.0 - 0.6 * way.jitter, begins);
    farKm = max(atKm, min(fromKm + reach, way.endKm));
  }
  for (; asks > 0u; asks--) {
    let placeKm = select(farKm, atKm, asks == 2u);
    let p = way.origin + way.direction * placeKm;
    airAskedEnds[0] = airAskedEnds[1];
    airAskedEnds[1] = airAskedAt(way.base, placeKm, p, airArc(p, way.radiusKm), way.direction, level);
  }
  airAskedAny = level <= 0.0;
}

fn airAlong(way: AirWay, atKm: f32, shade: f32, coarseShare: f32) -> AirLocalSample {
  let p = way.origin + way.direction * atKm;
  let q = airArc(p, way.radiusKm);
  let level = coarseShare * airLevelInside(way.base, q);
  airAskOnward(way, atKm, level);
  let heightKm = max(q.z, 0.0);
  let scatCount = airHeadU32(way.base, AIR_H_SCAT_COUNT);
  let air = airMixAt(way.base, heightKm);
  // Up and down the star's light fades with how thick the air is, and along a level way with the distance
  let thick = vec3f(airAskedEnds[0].thick, airAskedEnds[1].thick, airBmax(air.ext));
  let gap = thick.y - thick.x;
  let byThick = clamp((thick.z - thick.x) / select(gap, 1e-20, abs(gap) < 1e-20), 0.0, 1.0);
  let climbs = smoothstep(0.05, 0.3, abs(gap) / max(max(thick.x, thick.y), 1e-20));
  let share = clamp((atKm - airAskedEnds[0].atKm) / max(airAskedEnds[1].atKm - airAskedEnds[0].atKm, 1e-9), 0.0, 1.0);
  var seen = airBetween(airAskedEnds, select(mix(share, byThick, climbs), 1.0, level > 0.0), air, scatCount, shade);
  if (level > 0.0) { seen.radiance = max(seen.radiance + coarseShare * airAmongClouds(way.base, q, way.direction, scatCount), vec4f(0.0)); }
  return seen;
}
