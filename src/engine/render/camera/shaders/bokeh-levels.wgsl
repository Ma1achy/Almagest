const BOKEH_LEVELS = 6u;
// source: ESTIMATE, depths whose discs differ by less than a tenth are one
const SAME_DISC = 0.1;
fn discs_apart(a: f32, b: f32) -> bool {
  let focus = sensor[SENSOR_DEPTH].y;
  return abs(a - b) > SAME_DISC * min(abs(a - focus), abs(b - focus));
}

fn bin_at(p: vec2u) -> vec4u {
  let grid = vec4u(sensor[SENSOR_GRID]);
  let tile = vec2u(p.x / grid.z, p.y / grid.z);
  let first = u32(bins[tile.y * grid.w + tile.x].x);
  if (first == 0u) { return vec4u(0u); }
  let cell = p - tile * grid.z;
  return vec4u(bins[first + cell.y * grid.z + cell.x]);
}

fn vergence(distance_m: f32) -> f32 {
  if (distance_m > 0.0) { return 1.0 / distance_m; }
  return 0.0;
}

fn level_size(level: u32) -> vec2u {
  let picture = vec4u(sensor[SENSOR_PICTURE]);
  let side = 1u << level;
  return (vec2u(picture.z, picture.y) + vec2u(side - 1u)) >> vec2u(level);
}

fn level_first(level: u32) -> u32 {
  var first = 0u;
  for (var i = 0u; i < level; i++) { let size = level_size(i); first += size.x * size.y; }
  return first;
}
