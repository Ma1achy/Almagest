// #import ./surface/shade.wgsl
// #import ../../../core/random/lattice.wgsl
// #import ./surface/waves.wgsl
// #import ./surface/arc.wgsl
// #import ./surface/level-up.wgsl
// #import ./surface/tiles/rows.wgsl
struct WaterVertex {
  point: Point,
  table: f32, offAlongM: f32, offAcrossM: f32, depthM: f32,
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
  foamCover: vec4f,
  level: vec4f,
}
@group(0) @binding(4) var<storage, read> waters: array<WaterVertex>;
@group(0) @binding(5) var<uniform> waterExposure: vec4f;
@group(0) @binding(6) var<storage, read> seaModes: array<vec4f>;
@group(0) @binding(8) var<storage, read> seaTiles: array<vec4f>;
fn sea_row(row: u32) -> vec4f { return seaModes[row]; }
fn wave_row(row: u32) -> vec4f { return seaTiles[row]; }

struct WaterFragment {
  @builtin(position) pos: vec4f,
  @location(0) toEyeM: vec3f,
  @location(1) up: vec3f,
  @location(2) uv: vec2f,
  @location(3) sun: vec3f,
  @location(4) beam: vec4f,
  @location(5) sky: vec4f,
  @location(6) extinction: vec4f,
  @location(7) deep: vec4f,
  @location(8) more: vec2f,
  @location(9) @interpolate(flat) triangle: u32,
  @location(10) spread: vec4f,
  @location(11) returned: vec4f,
  @location(12) returnedSpread: vec4f,
}

@vertex fn waterVertex(@builtin(vertex_index) i: u32) -> WaterFragment {
  let w = waters[i];
  let v = views[w.point.frame];
  let toEyeM = (apart(v.origin, v.residual, w.point.high, w.point.low, v.spare) + v.shift * v.back) * v.metres;
  return WaterFragment(clip(w.point), toEyeM, water_level_up(w.level, w.point.high), vec2f(f32(i % 3u == 1u), f32(i % 3u == 2u)), w.sun, vec4f(w.beam, w.foam), vec4f(w.sky, w.fresh),
    vec4f(w.extinction, w.ior), vec4f(w.deep, w.ice), vec2f(w.depthM, w.spectrum.x), i / 3u, w.spread, w.returned, w.returnedSpread);
}

fn sidesM2(a: Point, b: Point, c: Point) -> vec3f {
  let v = views[a.frame];
  let ab = apart(a.high, a.low, b.high, b.low, v.spare);
  let bc = apart(b.high, b.low, c.high, c.low, v.spare);
  let ca = apart(c.high, c.low, a.high, a.low, v.spare);
  return vec3f(dot(ab, ab), dot(bc, bc), dot(ca, ca)) * v.metres * v.metres;
}

struct WaterPixel { @location(0) colour: vec4f, @builtin(frag_depth) depth: f32 }

@fragment fn waterPixel(f: WaterFragment) -> WaterPixel {
  let up = normalize(f.up);
  let wide = fwidth(f.toEyeM);
  let a = waters[3u * f.triangle];
  let b = waters[3u * f.triangle + 1u];
  let c = waters[3u * f.triangle + 2u];
  let weights = vec3f(1.0 - f.uv.x - f.uv.y, f.uv);
  sea_place(0u, vec3u(vec3f(a.table, b.table, c.table)), weights,
    vec2f(dot(weights, vec3f(a.offAlongM, b.offAlongM, c.offAlongM)), dot(weights, vec3f(a.offAcrossM, b.offAcrossM, c.offAcrossM))));
  let sea = sea_read(0u, vec2f(0.0), water_round_foot(max(wide.x, max(wide.y, wide.z))), WAVE_SLOPES | WAVE_FINE);
  let normal = normalize(up - seaPlaces[0].along * sea.slope.x - seaPlaces[0].across * sea.slope.y);
  let w = WaterAt(up, max(f.more.x, 0.0), normal, max(sea.spread, 0.0), normalize(f.sun), f.extinction.w,
    f.beam.rgb, f.beam.w, f.sky.rgb, f.sky.w, water_loss(f.extinction, f.spread, f.returned, f.returnedSpread), f.deep.w, f.deep.rgb, 0.0, 1.0, 1.0);
  let further = water_to_ball(-f.toEyeM, up * length(a.point.high) * views[a.point.frame].metres, water_under_ball(weights, sidesM2(a.point, b.point, c.point)));
  let eyeM = length(f.toEyeM) * further;
  let toEye = normalize(f.toEyeM);
  var seen: WaterSeen;
  if (dot(toEye, up) >= 0.0) { seen = water_above(w, toEye); } else { seen = water_under(w, toEye, eyeM); }
  return WaterPixel(vec4f(linear_to_srgb(seen.light * waterExposure.x), 1.0 - rec709_luma(seen.lets)), f.pos.z / further);
}

struct Crossing {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
  @location(1) @interpolate(flat) triangle: u32,
  @location(2) toEyeM: vec3f,
  @location(3) placeM: vec3f,
  @location(4) @interpolate(flat) sidesM2: vec3f,
}

// source: OURS, the corners of the light picture's own scene, which may be some frames older than the newest
@group(0) @binding(7) var<storage, read> litCorners: array<Point>;

@vertex fn crossingVertex(@builtin(vertex_index) i: u32) -> Crossing {
  let corner = i % 3u;
  let point = litCorners[i];
  let v = views[point.frame];
  let first = i - corner;
  let toEyeM = (apart(v.origin, v.residual, point.high, point.low, v.spare) + v.shift * v.back) * v.metres;
  let triangle = i / 3u;
  return Crossing(clip(point), vec2f(f32(corner == 1u), f32(corner == 2u)), triangle, toEyeM, point.high * v.metres, sidesM2(litCorners[first], litCorners[first + 1u], litCorners[first + 2u]));
}

struct CrossingHit { @location(0) shape: vec4u, @location(1) light: vec4u, @builtin(frag_depth) depth: f32 }

@fragment fn crossingHit(f: Crossing) -> CrossingHit {
  let further = water_to_ball(-f.toEyeM, f.placeM, water_under_ball(vec3f(1.0 - f.uv.x - f.uv.y, f.uv), f.sidesM2));
  return CrossingHit(bitcast<vec4u>(vec4f(f.uv, length(f.toEyeM) * further, -f32(f.triangle + 1u))), vec4u(0u), f.pos.z / further);
}
