// #import ./arc.wgsl
// #import ./level-up.wgsl
fn waterCornerRow(first: u32, weights: vec3f, row: u32) -> vec4f {
  let offset = first + row;
  return weights.x * volume_store[offset] + weights.y * volume_store[offset + WATER_ROWS]
    + weights.z * volume_store[offset + 2u * WATER_ROWS];
}

fn waterUp(first: u32, weights: vec3f) -> vec3f {
  return water_level_up(waterCornerRow(first, weights, WATER_LEVEL), waterCornerRow(first, weights, WATER_HIGH).xyz);
}

fn waterRelative(first: u32, view: PictureView) -> vec3f {
  let high = volume_store[first + WATER_HIGH].xyz;
  let low = volume_store[first + WATER_LOW].xyz;
  return (apart(high, low, view.origin, view.residual, view.spare) - view.shift * view.back) * view.metres;
}

struct WaterSpot { first: u32, weights: vec3f, relative: vec3f }
fn waterSpot(corners: u32, tag: f32, uv: vec2f, view: PictureView) -> WaterSpot {
  let first = corners + (u32(tag) - 1u) * 3u * WATER_ROWS;
  let weights = vec3f(1.0 - uv.x - uv.y, uv);
  return WaterSpot(first, weights, weights.x * waterRelative(first, view) + weights.y * waterRelative(first + WATER_ROWS, view)
    + weights.z * waterRelative(first + 2u * WATER_ROWS, view));
}

fn waterMet(corners: u32, tag: f32, uv: vec2f, view: PictureView) -> WaterSpot {
  var spot = waterSpot(corners, tag, uv, view);
  let a = waterRelative(spot.first, view);
  let b = waterRelative(spot.first + WATER_ROWS, view);
  let c = waterRelative(spot.first + 2u * WATER_ROWS, view);
  let sides2 = vec3f(dot(a - b, a - b), dot(b - c, b - c), dot(c - a, c - a));
  spot.relative *= water_to_ball(spot.relative, waterCornerRow(spot.first, spot.weights, WATER_HIGH).xyz * view.metres, water_under_ball(spot.weights, sides2));
  return spot;
}

fn waterPlace(slot: u32, tables: u32, first: u32, weights: vec3f) {
  let a = volume_store[first + WATER_LOCATION];
  let b = volume_store[first + WATER_ROWS + WATER_LOCATION];
  let c = volume_store[first + 2u * WATER_ROWS + WATER_LOCATION];
  sea_place(slot, vec3u(tables) + vec3u(vec3f(a.x, b.x, c.x)), weights, weights.x * a.yz + weights.y * b.yz + weights.z * c.yz);
}
