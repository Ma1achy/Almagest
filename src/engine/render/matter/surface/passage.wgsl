var<private> throughAir: vec3f = vec3f(1.0);
var<private> fromAir: vec3f;
var<private> transmission: f32;
var<private> soilTone: f32 = 1.0;
// source: sunlight.ts soilLights, a byte for each soil
var<private> soilLights: vec2u;
// source: OURS, when the climate of a world comes after its first ground, what grows or lies there grows in over all of it at once, and until then the soil under it shows
fn groundUnder(all: Soils, page: u32) -> Soils {
  if (page == NO_ROW) { return all; }
  let told = soilRow(pages[page].body, 11u);
  let bare = f32(told >> 16u) / 255.0;
  let low = bare * vec4f((vec4u(told) >> vec4u(8u, 9u, 10u, 11u)) & vec4u(1u));
  let high = bare * vec4f((vec4u(told) >> vec4u(12u, 13u, 14u, 15u)) & vec4u(1u));
  let taken = dot(all.low, low) + dot(all.high, high);
  let under = vec4u(told & 7u);
  return Soils(all.low * (1.0 - low) + taken * select(vec4f(0.0), vec4f(1.0), under == vec4u(0u, 1u, 2u, 3u)), all.high * (1.0 - high) + taken * select(vec4f(0.0), vec4f(1.0), under == vec4u(4u, 5u, 6u, 7u)));
}
fn pageCover(rows: array<u32, 9>, p: SurfaceVertex) -> GroundCover {
  let pebbles = select(clamp(p.fields.z, 0.0, 1.0), 0.0, rows[8] == NO_ROW);
  var cover: GroundCover;
  cover.rows = rows;
  var soils = pageSoils(p);
// #place under-begin
  soils = groundUnder(soils, p.page);
// #place under-end
  let low = select(soils.low, vec4f(0), vec4u(rows[0], rows[1], rows[2], rows[3]) == vec4u(NO_ROW));
  let high = select(soils.high, vec4f(0), vec4u(rows[4], rows[5], rows[6], rows[7]) == vec4u(NO_ROW));
  let limit = soils_limit(low, high);
  let seen = Soils(soils_seen(low, limit), soils_seen(high, limit));
  let total = max(dot(seen.low, vec4f(1.0)) + dot(seen.high, vec4f(1.0)), 1e-6);
// #place told-begin
  soilTone = pageTone(p) * soils_light(low, high, unpack4x8unorm(soilLights.x), unpack4x8unorm(soilLights.y)) / soils_light(seen.low, seen.high, unpack4x8unorm(soilLights.x), unpack4x8unorm(soilLights.y));
// #place told-end
  let a = (1.0 - pebbles) * seen.low / total;
  let b = (1.0 - pebbles) * seen.high / total;
  cover.weights = array<f32, 9>(a.x, a.y, a.z, a.w, b.x, b.y, b.z, b.w, pebbles);
  cover.deposits = Deposits(p.bed, p.climate, p.flow, p.shoreM);
  let weather = select(p.fields.xy, p.climate.xy, p.fields.y <= 0.0 && p.climate.y > 0.0);
  surfaceWeather = vec2f(max(weather.x, max(p.climate.x, p.flow.w)), weather.y);
  return cover;
}
