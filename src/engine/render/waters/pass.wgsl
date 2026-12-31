// #import ./surface/shade.wgsl
// #import ./surface/waves.wgsl
struct WaterVertex {
  point: Point,
  table: f32, eastM: f32, northM: f32, depthM: f32,
  sun: vec3f, much: f32,
  beam: vec3f, foam: f32,
  sky: vec3f, fresh: f32,
  extinction: vec3f, ior: f32,
  deep: vec3f, ice: f32,
  boundary: vec4f,
  spectrum: vec4f,
  grains: vec4f,
  spread: vec4f,
  returned: vec4f,
  returnedSpread: vec4f,
}
@group(0) @binding(4) var<storage, read> waters: array<WaterVertex>;
@group(0) @binding(5) var<uniform> waterExposure: vec4f;
@group(0) @binding(6) var<storage, read> seaModes: array<vec4f>;
fn sea_row(row: u32) -> vec4f { return seaModes[row]; }

struct WaterFragment {
  @builtin(position) pos: vec4f,
  @location(0) toEyeM: vec3f,
  @location(1) up: vec3f,
  @location(2) atM: vec2f,
  @location(3) sun: vec3f,
  @location(4) beam: vec4f,
  @location(5) sky: vec4f,
  @location(6) extinction: vec4f,
  @location(7) deep: vec4f,
  @location(8) more: vec2f,
  @location(9) @interpolate(flat) table: u32,
  @location(10) spread: vec4f,
  @location(11) returned: vec4f,
  @location(12) returnedSpread: vec4f,
}

@vertex fn waterVertex(@builtin(vertex_index) i: u32) -> WaterFragment {
  let w = waters[i];
  let v = views[w.point.frame];
  let toEyeM = (apart(v.origin, v.residual, w.point.high, w.point.low, v.spare) + v.shift * v.back) * v.metres;
  return WaterFragment(clip(w.point), toEyeM, normalize(w.point.high), vec2f(w.eastM, w.northM), w.sun, vec4f(w.beam, w.foam), vec4f(w.sky, w.fresh),
    vec4f(w.extinction, w.ior), vec4f(w.deep, w.ice), vec2f(w.depthM, w.much), u32(w.table), w.spread, w.returned, w.returnedSpread);
}

@fragment fn waterPixel(f: WaterFragment) -> @location(0) vec4f {
  let up = normalize(f.up);
  let across = fwidth(f.atM);
  let sea = sea_tilt(f.table, f.atM, water_round_foot(max(across.x, across.y)), f.more.y);
  let normal = normalize(up - seaModes[f.table].xyz * sea.slope.x - seaModes[f.table + 1u].xyz * sea.slope.y);
  let w = WaterAt(up, max(f.more.x, 0.0), normal, max(sea.spread, 0.0), normalize(f.sun), f.extinction.w,
    f.beam.rgb, f.beam.w, f.sky.rgb, f.sky.w, water_loss(f.extinction, f.spread, f.returned, f.returnedSpread), f.deep.w, f.deep.rgb);
  let eyeM = length(f.toEyeM);
  let toEye = f.toEyeM / max(eyeM, 1e-6);
  var seen: WaterSeen;
  if (dot(toEye, up) >= 0.0) { seen = water_above(w, toEye); } else { seen = water_under(w, toEye, eyeM); }
  return vec4f(linear_to_srgb(seen.light * waterExposure.x), 1.0 - rec709_luma(seen.lets));
}

struct Crossing {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
  @location(1) @interpolate(flat) triangle: u32,
}

// source: OURS, the corners of the light picture's own scene, which may be some frames older than the newest
@group(0) @binding(7) var<storage, read> litCorners: array<Point>;

@vertex fn crossingVertex(@builtin(vertex_index) i: u32) -> Crossing {
  let corner = i % 3u;
  return Crossing(clip(litCorners[i]), vec2f(f32(corner == 1u), f32(corner == 2u)), i / 3u);
}

struct CrossingHit { @location(0) shape: vec4u, @location(1) light: vec4u }

@fragment fn crossingHit(f: Crossing) -> CrossingHit {
  return CrossingHit(bitcast<vec4u>(vec4f(f.uv, 0.0, -f32(f.triangle + 1u))), vec4u(0u));
}
