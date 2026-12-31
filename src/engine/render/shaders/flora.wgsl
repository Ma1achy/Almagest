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
