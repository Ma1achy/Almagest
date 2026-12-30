// #import ./config.wgsl
// #import ./pages.wgsl
// #import ./voxels.wgsl
// #import ./fog.wgsl
// #import ./sunvol.wgsl
// source: cloud/planet-clouds-4 sunvol.rs, wgsl/shadow.wgsl; stored optical depth toward the star; km

struct SunFill {
  c: vec4f,
  e: vec4f,
  n: vec4f,
  star: vec4f,
  k: vec4f,
  at: vec4u,
  fromRect: vec4u,
}

@group(0) @binding(14) var<uniform> sunFill: SunFill;
@group(0) @binding(15) var<storage, read_write> sunOut: array<u32>;

fn sun_fill_depth(i: u32) -> f32 {
  return unpack2x16float(sunOut[i >> 1u])[i & 1u];
}

fn sun_fill_z(k: u32) -> f32 {
  let x = f32(k) / f32(sunFill.at.z - 1u);
  return sunFill.k.z * (0.55 * x + 0.45 * x * x);
}

fn sun_fill_above(u: vec2f, k: u32) -> f32 {
  let n = sunFill.at.y;
  let i = vec2u(u);
  let f = u - vec2f(i);
  let a = sunFill.at.x + (k * n + i.y) * n + i.x;
  return mix(
    mix(sun_fill_depth(a), sun_fill_depth(a + 1u), f.x),
    mix(sun_fill_depth(a + n), sun_fill_depth(a + n + 1u), f.x),
    f.y,
  );
}

fn sun_fill_at(base: u32, id: vec2u, n: u32, k: u32) -> f32 {
  if (k + 1u >= sunFill.at.z) { return 0.0; }
  let r = cl_r(base);
  let cell = sunFill.k.x;
  let x = ((vec2f(id) + 0.5) * cell - sunFill.k.y) / r;
  let t = length(x);
  let q = select(sin(t) / max(t, 1e-9), 1.0, t < 1e-6);
  let d = normalize(sunFill.c.xyz * cos(t) + sunFill.e.xyz * (x.x * q) + sunFill.n.xyz * (x.y * q));
  let z = sun_fill_z(k);
  let rr = r + z;
  let p = d * rr - vec3f(0.0, 0.0, r);
  let s = sunFill.star.xyz;
  let m = dot(d, s);
  if (m < -0.05) { return 300.0; }
  let dz = sun_fill_z(k + 1u) - z;
  let w = 2.0 * rr * dz + dz * dz;
  let root = sqrt(rr * rr * m * m + w);
  let l = select(root - rr * m, w / (rr * m + root), m > 0.0);
  let endPos = vec3f(p.xy, p.z + r) + s * l;
  let v = vec3f(dot(endPos, sunFill.e.xyz), dot(endPos, sunFill.n.xyz), dot(endPos, sunFill.c.xyz)) / length(endPos);
  var far = 0.0;
  if (v.z > 0.0) {
    let o = length(v.xy);
    let u = v.xy * (select(atan2(o, v.z) / max(o, 1e-9), 1.0, o < 1e-9) * r / cell) + f32(n) * 0.5 - 0.5;
    if (all(u >= vec2f(0.0)) && all(u < vec2f(f32(n) - 1.001))) {
      far = sun_fill_above(u, k + 1u);
    }
  }
  if (far > 60.0) { return far; }
  var clearDist = page_clear_way(base, p, z, dz / l);
  let vw = vox_way(base, p);
  if (vw < 1e8) { clearDist = min(clearDist, vw); }
  if (clearDist > l) { return far; }
  let ns = u32(clamp(ceil(l / (1.4 * cell)), 1.0, 24.0));
  var sum = 0.0;
  for (var a = 0u; a < ns; a++) {
    let at = p + s * (l * (f32(a) + 0.5) / f32(ns));
    let c = cloud_only(base, at, cell * 0.6);
    sum += c.drops + c.ice;
    if (c.c[11] > 0.5) { sum += page_rain_at(base, at, cell * 0.6, c); }
  }
  return far + sum * l / f32(ns);
}

@compute @workgroup_size(4, 8)
fn fillSunVol(@builtin(global_invocation_id) g: vec3u) {
  let id = vec2u(2u * g.x, g.y) + sunFill.fromRect.xy;
  let n = sunFill.at.y;
  if (2u * g.x >= sunFill.fromRect.z || g.y >= sunFill.fromRect.z || id.x >= n || id.y >= n) { return; }
  let k = sunFill.at.w;
  let base = sunFill.fromRect.w;
  let me = sunFill.at.x + (k * n + id.y) * n + id.x;
  sunOut[me >> 1u] = pack2x16float(min(vec2f(sun_fill_at(base, id, n, k), sun_fill_at(base, id + vec2u(1u, 0u), n, k)), vec2f(6e4)));
}
