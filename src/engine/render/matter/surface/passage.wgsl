var<private> throughAir: vec3f = vec3f(1.0);
var<private> fromAir: vec3f;
var<private> transmission: f32;
fn pageCover(rows: array<u32, 9>, p: SurfaceVertex) -> GroundCover {
  let shares = soilWeights(SoilNode(p.low, p.high, p.fields));
  let pebbles = select(clamp(p.fields.z, 0.0, 1.0), 0.0, rows[8] == NO_ROW);
  var cover: GroundCover;
  cover.rows = rows;
  var total = 0.0;
  for (var i = 0u; i < 8u; i++) {
    if (cover.rows[i] != NO_ROW) { total += shares[i]; }
  }
  for (var i = 0u; i < 8u; i++) { cover.weights[i] = (1.0 - pebbles) * shares[i] / max(total, 1e-6); }
  cover.weights[8] = pebbles;
  surfaceWeather = p.fields.xy;
  cover.deposits = Deposits(p.bed, p.climate, p.flow, p.shoreM);
  if (p.fields.y <= 0.0 && p.climate.y > 0.0) { surfaceWeather = p.climate.xy; }
  surfaceWeather.x = max(surfaceWeather.x, max(p.climate.x, p.flow.w));
  return cover;
}
