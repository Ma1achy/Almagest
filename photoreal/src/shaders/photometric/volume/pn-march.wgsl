// Planetary nebulae in the march (physics/planetary/, volume/pn-gpu.ts; CPU twin volume/pn-map.ts). A nebula is a
// prim on the octree's nodes (VT_PRIM_PN). It is far smaller than any structure of the disc's dust, so its light joins
// the ray at one depth and costs the main march no steps. Its rows sit in vt_tables:
//   0  light of the high ions, hydrogen, the low ions (l_nebula's units), its star (1e6 Lsun r)
//   1  first slice of its map in atlas layer 2 as texel x, y (y < 0: no map), directions n, slices m
//   2  grid radius (pc), rms radius (pc), outer radius of its plain shell (pc), slices side by side
// Also binds the atlas that the H II regions share (layers 0 and 1: hii-march.wgsl).
@group(1) @binding(24) var t_hii: texture_2d_array<f32>;
@group(1) @binding(25) var t_stir: texture_3d<f32>;
const VT_PRIM_PN: u32 = 6u;
const VT_GLOW_PN: u32 = 0xFFFFFFF0u;   // + 0 high ions, 1 hydrogen, 2 low ions
const PN_STEP: f32 = 0.03;
const PN_STEPS: f32 = 40.0;
// Inner over outer radius of the plain shell.
const PN_INNER: f32 = 0.62;

fn hii_oct(d: vec3f) -> vec2f {
  let q = d.xy / max(abs(d.x) + abs(d.y) + abs(d.z), 1e-30);
  let s = select(vec2f(-1.0), vec2f(1.0), q >= vec2f(0.0));
  return 0.5 * select((1.0 - abs(q.yx)) * s, q, d.z >= 0.0) + 0.5;
}

// Light per unit volume at p (grid radius 1).
fn pn_light(m: vec4f, cols: f32, p: vec3f) -> vec3f {
  let r = length(p);
  if (r >= 1.0) { return vec3f(0.0); }
  let q = clamp(pow(r, 1.0 / 1.3) * m.w - 0.5, 0.0, m.w - 1.0);
  let k = vec2f(floor(q), min(floor(q) + 1.0, m.w - 1.0));
  let uv = m.xy + 1.0 + hii_oct(p / max(r, 1e-9)) * m.z;
  let row = floor(k / cols);
  let size = vec2f(textureDimensions(t_hii));
  let a = textureSampleLevel(t_hii, s_vt, (uv + (m.z + 2.0) * vec2f(k.x - cols * row.x, row.x)) / size, 2, 0.0).xyz;
  let b = textureSampleLevel(t_hii, s_vt, (uv + (m.z + 2.0) * vec2f(k.y - cols * row.y, row.y)) / size, 2, 0.0).xyz;
  return mix(a, b, q - k.x);
}
// Eddies too fine for the map (texels of 3.5 / n), pushing the gas about without adding any.
fn pn_stir(row: u32, p: vec3f, n: f32, px: f32) -> vec3f {
  let size = 6.0 / n;
  let show = 1.0 - smoothstep(0.1, 0.4, px / size);
  if (show <= 0.0) { return p; }
  let u = p / (12.0 * size) + fract(f32(row) * vec3f(0.6180339, 0.7548777, 0.5698403));
  return p + (0.12 * size * show) * textureSampleLevel(t_stir, s_vt, (fract(u) * 64.0 + 0.5) / 65.0, 0.0).xyz;
}
// Length of ta..tb inside a ball met at b +- h.
fn pn_inside(b: f32, h2: f32, ta: f32, tb: f32) -> f32 {
  let h = sqrt(max(h2, 0.0));
  return max(min(tb, b + h) - max(ta, b - h), 0.0);
}

fn vt_pn_glow(hits: ptr<function, VtMarchHits>, s: VtSpan, q: VtPrim, oc: vec3f, dl: vec3f, ray: VtRay, lw: f32) {
  let row = u32(q.params.x);
  let pc = q.params.y;
  let vv = max(dot(dl, dl), 1e-30);
  let ts = -dot(oc, dl) / vv;
  let near = oc + ts * dl;
  let dd = dot(near, near);
  let fp = (ray.fp0 + ray.fp_rate * max(ts, 0.0)) * lw;
  if (dd > q.params.z * q.params.z + 7.5 * fp * fp) { return; }
  let light = vt_tables[row] * (lw * lw);
  let g = vt_tables[row + 2u];
  let soft = 0.25 * fp * fp;
  let speed = sqrt(vv);
  // The star is a point: a Gaussian as narrow as the pixel allows.
  vt_glow_add(hits, s, ts, dd, soft + 1e-20, speed, light.w, VT_GLOW_YOUNG);
  let show = smoothstep(3.0, 6.0, g.z / pc / max(fp, 1e-30));
  if (show < 1.0) {
    let rms = g.y / pc;
    for (var c = 0u; c < 3u; c++) { vt_glow_add(hits, s, ts, dd, rms * rms / 3.0 + soft, speed, (1.0 - show) * light[c], VT_GLOW_PN + c); }
  }
  let map = vt_tables[row + 1u];
  let R = select(g.z, g.x, map.y >= 0.0) / pc;
  if (show <= 0.0 || dd >= R * R) { return; }
  let h = sqrt((R * R - dd) / vv);
  let t0 = max(s.t0, ts - h);
  let t1 = min(s.t1, ts + h);
  if (t1 <= t0) { return; }
  var sum = vec3f(0.0);
  if (map.y >= 0.0) {
    let chord = (t1 - t0) * speed / R;
    let px = fp / R;
    // Never so long that a step passes over the part that holds the light (g.y: its rms radius).
    let n = clamp(ceil(chord / max(min(1.5 * px, 0.4 * g.y / g.x), PN_STEP)), 4.0, PN_STEPS);
    let dt = (t1 - t0) / n;
    for (var i = 0.0; i < n; i += 1.0) {
      let p = (oc + (t0 + (i + ray.jitter) * dt) * dl) / R;
      sum += pn_light(map, g.w, pn_stir(row, p, map.z, px));
    }
    sum *= dt * speed / (R * R * R);
  } else {
    // A thick even shell in closed form until its map arrives (or where there is no room for one).
    let ri = PN_INNER * R;
    let len = pn_inside(ts, (R * R - dd) / vv, t0, t1) - pn_inside(ts, (ri * ri - dd) / vv, t0, t1);
    sum = vec3f(len * speed / (4.18879 * (R * R * R - ri * ri * ri)));
  }
  let rate = 10.0 / (t1 - t0);
  for (var c = 0u; c < 3u; c++) { vt_glow_put(hits, s, 0.5 * (t0 + t1), rate, show * light[c] * sum[c], VT_GLOW_PN + c); }
}
