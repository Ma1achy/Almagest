var<private> throughAir: vec3f = vec3f(1.0);
var<private> fromAir: vec3f;
var<private> transmission: f32;
// source: OURS, a pixel shows the four soils with the most ground in it and none below one part in thirty, whatever its page lists
const MOST_SOILS_SEEN = 4.0;
const LEAST_SOIL_SEEN = 1.0 / 30.0;
fn greaterThan(some: vec4f, shares: vec4f) -> vec4f {
  return 4.0 - step(some.xxxx, shares) - step(some.yyyy, shares) - step(some.zzzz, shares) - step(some.wwww, shares);
}
fn seenSoils(all: Soils) -> Soils {
  let least = vec4f(LEAST_SOIL_SEEN * (dot(all.low, vec4f(1.0)) + dot(all.high, vec4f(1.0))));
  let above = Soils(greaterThan(all.low, all.low) + greaterThan(all.high, all.low), greaterThan(all.low, all.high) + greaterThan(all.high, all.high));
  return Soils(all.low * step(least, all.low) * (1.0 - step(vec4f(MOST_SOILS_SEEN), above.low)),
    all.high * step(least, all.high) * (1.0 - step(vec4f(MOST_SOILS_SEEN), above.high)));
}
var<private> soilTone: f32 = 1.0;
fn pageCover(rows: array<u32, 9>, p: SurfaceVertex) -> GroundCover {
  let pebbles = select(clamp(p.fields.z, 0.0, 1.0), 0.0, rows[8] == NO_ROW);
  var cover: GroundCover;
  cover.rows = rows;
  let soils = pageSoils(p);
// #place told-begin
  soilTone = pageTone(p);
// #place told-end
  let seen = seenSoils(Soils(select(soils.low, vec4f(0), vec4u(rows[0], rows[1], rows[2], rows[3]) == vec4u(NO_ROW)),
    select(soils.high, vec4f(0), vec4u(rows[4], rows[5], rows[6], rows[7]) == vec4u(NO_ROW))));
  let total = max(dot(seen.low, vec4f(1.0)) + dot(seen.high, vec4f(1.0)), 1e-6);
  let a = (1.0 - pebbles) * seen.low / total;
  let b = (1.0 - pebbles) * seen.high / total;
  cover.weights = array<f32, 9>(a.x, a.y, a.z, a.w, b.x, b.y, b.z, b.w, pebbles);
  surfaceWeather = p.fields.xy;
  cover.deposits = Deposits(p.bed, p.climate, p.flow, p.shoreM);
  if (p.fields.y <= 0.0 && p.climate.y > 0.0) { surfaceWeather = p.climate.xy; }
  surfaceWeather.x = max(surfaceWeather.x, max(p.climate.x, p.flow.w));
  return cover;
}
