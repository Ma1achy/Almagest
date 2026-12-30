var<private> throughAir: vec3f = vec3f(1.0);
var<private> fromAir: vec3f;
var<private> transmission: f32;
fn pageCover(rows: array<u32, 9>, p: SurfaceVertex) -> GroundCover {
  let pebbles = select(clamp(p.fields.z, 0.0, 1.0), 0.0, rows[8] == NO_ROW);
  var cover: GroundCover;
  cover.rows = rows;
  let low = select(p.low, vec4f(0), vec4u(rows[0], rows[1], rows[2], rows[3]) == vec4u(NO_ROW));
  let high = select(p.high, vec4f(0), vec4u(rows[4], rows[5], rows[6], rows[7]) == vec4u(NO_ROW));
  let total = max(low.x + low.y + low.z + low.w + high.x + high.y + high.z + high.w, 1e-6);
  let a = (1.0 - pebbles) * low / total;
  let b = (1.0 - pebbles) * high / total;
  cover.weights = array<f32, 9>(a.x, a.y, a.z, a.w, b.x, b.y, b.z, b.w, pebbles);
  surfaceWeather = p.fields.xy;
  cover.deposits = Deposits(p.bed, p.climate, p.flow, p.shoreM);
  if (p.fields.y <= 0.0 && p.climate.y > 0.0) { surfaceWeather = p.climate.xy; }
  surfaceWeather.x = max(surfaceWeather.x, max(p.climate.x, p.flow.w));
  return cover;
}
