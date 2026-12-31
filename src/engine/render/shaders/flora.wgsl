struct Grown { p: vec3f, n: vec3f, four: vec4f, tone: f32, lit: f32, mid: vec3f, blade: vec2f }
fn flora_corner(o: u32) -> Grown {
  return Grown(
    vec3f(bitcast<f32>(pool[o]), bitcast<f32>(pool[o + 1u]), bitcast<f32>(pool[o + 2u])),
    unfolded(unpack2x16snorm(pool[o + 3u])),
    unpack4x8unorm(pool[o + 4u]),
    0.5,
    1.0,
    vec3f(0.0),
    unpack2x16snorm(pool[o + 5u]),
  );
}
fn flora_bunch(made: u32, bunch: u32, v: u32) -> Grown {
  let most = pool[made];
  let number = bunch * pool[made + 1u] + v / most;
  let put = made + pool[made + 4u] + min(number, pool[made + 5u] - 1u) * 6u;
  let last = pool[put + 5u];
  let size = f32(last & 0xffffu) / 65535.0 * 4.0;
  let corner = pool[made + pool[made + 2u] + ((last >> 16u) & 255u) * most + v % most];
  var g = flora_corner(made + pool[made + 3u] + corner * 6u);
  let z = unfolded(unpack2x16snorm(pool[put + 3u]));
  let x = unfolded(unpack2x16snorm(pool[put + 4u]));
  let y = cross(z, x);
  g.mid = vec3f(bitcast<f32>(pool[put]), bitcast<f32>(pool[put + 1u]), bitcast<f32>(pool[put + 2u]));
  g.p = g.mid + size * (x * g.p.x + y * g.p.y + z * g.p.z);
  g.n = normalize(x * g.n.x + y * g.n.y + z * g.n.z);
  g.tone = f32((last >> 24u) & 15u) / 15.0;
  g.lit = f32((last >> 28u) & 15u) / 15.0;
  return g;
}
fn far_stays(bladeIndex: f32, own: f32, keptShare: f32) -> f32 {
  let turn_ = fract(0.618034 * bladeIndex + 7.31 * own);
  return clamp((1.05 * keptShare - turn_) / 0.05, 0.0, 1.0);
}
// source: far-wood draw.wgsl, one spray of leaves as two triangles in three outlines
fn flora_spray(corner: u32, outline: f32) -> vec3f {
  let w = 0.62 + 0.12 * outline;
  let h = 1.0 / w;
  return array<vec3f, 6>(vec3f(0.0, 0.0, -0.5 * h), vec3f(0.12, w, -h * (0.12 - 0.08 * outline)), vec3f(0.0, 0.0, 0.5 * h), vec3f(0.0, 0.0, -0.5 * h), vec3f(0.0, 0.0, 0.5 * h), vec3f(0.12, -w, -h * (0.02 + 0.06 * outline)))[corner];
}
// source: OURS, a crown whose boughs are not grown yet, by its outline alone: a golden spiral over a ball that swells and sinks in lobes, a quarter of its sprays within
struct CrownSpray { at: vec3f, along: vec3f, up: vec3f, deep: f32, tone: f32, outline: f32 }
fn flora_crown(number: u32, count: u32, own: f32) -> CrownSpray {
  let k = f32(number);
  let z = 1.0 - 2.0 * (k + 0.5) / f32(count);
  let turn = 2.39996323 * k + 6.2831853 * own;
  let way = vec3f(sqrt(max(0.0, 1.0 - z * z)) * vec2f(cos(turn), sin(turn)), z);
  let lot = fract(vec3f(0.8191725, 0.6710436, 0.5497005) * (k + 1.0) + vec3f(own, 7.31 * own, 3.17 * own));
  let lobes = sin(4.1 * way.x + 17.0 * own) * sin(3.7 * way.y + 29.0 * own) + 0.6 * sin(6.3 * way.z + 5.2 * way.x + 41.0 * own);
  let far = clamp(0.82 + 0.13 * lobes, 0.6, 1.0) * select(1.0, 0.45 + 0.4 * lot.y, lot.x < 0.25);
  let tip = normalize(way + 1.1 * (2.0 * lot - 1.0) + vec3f(0.0, 0.0, 0.25));
  let along = normalize(cross(tip, 2.0 * lot.zxy - 1.0 + vec3f(0.01, 0.02, 0.03)));
  return CrownSpray(far * way, along, tip, clamp(0.2 + 0.7 * far * far + 0.15 * way.z, 0.0, 1.0), lot.z, floor(3.0 * lot.y));
}
