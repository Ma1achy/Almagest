// #import ./dust-volume-frames.wgsl

// Half-resolution planes from fewer rays than texels. Every ray is a point
// sample of the picture at a known sub-texel position. A texel's value is
// the kernel-weighted mean of the samples that fell near it: this frame's,
// and those of the last few frames, each found once by reprojection into
// the frame that traced it. Nothing is resampled twice, so a moving
// picture keeps its detail (a recursive mean loses a texel-scale filament
// to 20 interpolations). A held camera adds to a running mean instead,
// which is exact there. The weight N counts samples (1 = one ray through
// this texel); the wide kernel only fills texels that few samples reached.

@group(0) @binding(1) var ray_a: texture_2d<f32>;
@group(0) @binding(2) var ray_b: texture_2d<f32>;
@group(0) @binding(3) var ray_t: texture_2d_array<f32>;
@group(0) @binding(4) var ray_d: texture_2d<f32>;
@group(0) @binding(13) var ray_p: texture_2d_array<u32>;
@group(0) @binding(14) var ray_n: texture_2d_array<f32>;
// Both parts of a ray.
fn whole(s: vec2i, slot: i32) -> vec4f {
  let far = ray_light(textureLoad(ray_t, s, slot, 0) );
  if (u.ext.w <= 0.0) { return far; }
  return far + ray_light(textureLoad(ray_n, s, slot, 0));
}
@group(0) @binding(5) var old_a: texture_2d<f32>;
@group(0) @binding(6) var old_b: texture_2d<f32>;
@group(0) @binding(7) var old_t: texture_2d<f32>;
@group(0) @binding(8) var old_m: texture_2d<f32>;
@group(0) @binding(9) var out_a: texture_storage_2d<rgba32float, write>;
@group(0) @binding(10) var out_b: texture_storage_2d<rgba32float, write>;
@group(0) @binding(11) var out_t: texture_storage_2d<rgba32float, write>;
@group(0) @binding(12) var out_m: texture_storage_2d<rgba32float, write>; // x = N, y = depth, z = its relative spread (parted: both spreads), w = near depth

@compute @workgroup_size(8, 8, 1)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let dims = vec2i(textureDimensions(out_t));
  let c = vec2i(gid.xy);
  if (c.x >= dims.x || c.y >= dims.y) { return; }
  let p = vec2f(gid.xy) + 0.5;
  let grid = vec2i(textureDimensions(ray_t));
  let code = u32(u.frame[0].info.x);
  let slot = i32(u.frame[0].info.y);
  let cell = dv_ray_cell(code);
  let home = vec2i(floor(p / cell));

  var near_w = 0.0;
  var near_t = vec4f(0.0);
  var wide_w = 0.0;
  var wide_t = vec4f(0.0);
  var mass = 0.0;
  var ka = vec4f(0.0);
  var kb = vec4f(0.0);
  var z = vec4f(0.0);
  var near_z = vec3f(0.0);
  var far_z = vec3f(0.0);
  var tap: array<vec4f, 9>;
  let inv_s = 0.5 / (u.kern.y * u.kern.y);
  for (var j = -1; j <= 1; j++) {
    for (var i = -1; i <= 1; i++) {
      let s = clamp(home + vec2i(i, j), vec2i(0), grid - 1);
      let d = textureLoad(ray_d, s, 0);
      let r = ray_at(s, code, textureLoad(ray_p, s, slot, 0).x) - p;
      let x = whole(s, slot) * vec4f(1.0, vec3f(u.frame[0].info.z));
      tap[(j + 1) * 3 + i + 1] = x;
      let tent = max(vec2f(0.0), 1.0 - abs(r) / u.kern.x);
      let wn = tent.x * tent.y;
      let ww = exp(-dot(r, r) * inv_s);
      near_w += wn;
      near_t += wn * x;
      wide_w += ww;
      wide_t += ww * x;
      mass += ww * x.x;
      ka += ww * x.x * textureLoad(ray_a, s, 0);
      kb += ww * x.x * textureLoad(ray_b, s, 0);
      if (u.ext.w > 0.0) {
        // Means of 1 / distance, which is what parallax is proportional to.
        let near = log12(d.z % 4096.0, -26.0);
        let far = log12(floor(d.w / 4096.0), -26.0);
        if (near > 0.0 && far > 0.0) {
          let w = ww * min(d.x, 1.0) + 1e-6;
          let e = d.w % 4096.0;
          near_z += w * vec3f(1.0, 1.0 / near, floor(e / 64.0) / 63.0);
          far_z += ww * vec3f(1.0, 1.0 / far, (e % 64.0) / 63.0);
        }
      } else { z += ww * d.z * vec4f(1.0, d.x, d.y, 0.0); }
    }
  }
  wide_t /= max(wide_w, 1e-20);
  let inv = 1.0 / max(mass, 1e-30);
  ka *= inv;
  kb *= inv;
  let has_z = z.x > 0.0;
  var depth = select(0.0, z.y / max(z.x, 1e-30), has_z);
  // Spread as a fraction of the distance.
  var spread = select(0.0, z.z / max(z.x, 1e-30), has_z) / max(u.cam.w + depth, 1e-20);
  var near_depth = 0.0;
  var near_spread = 0.0;
  if (u.ext.w > 0.0) {
    depth = select(0.0, far_z.x / max(far_z.y, 1e-30) - u.cam.w, far_z.x > 0.0);
    spread = far_z.z / max(far_z.x, 1e-30);
    near_depth = select(depth, near_z.x / max(near_z.y, 1e-30) - u.cam.w, near_z.x > 0.0);
    near_spread = near_z.z / max(near_z.x, 1e-30);
  } else if (u.fill.y > 0.0 && mass > 0.0) {
    // Starlight is smooth; the shapes in it are the dust in front of it. Each
    // seventh of the column counts by the light that still passes through it.
    // Means are of 1 / distance, which is what parallax is proportional to.
    let far = u.cam.w + depth + select(0.0, z.z / max(z.x, 1e-30), has_z);
    let knot = array<f32, 8>(ka.x, ka.y, ka.z, ka.w, kb.x, kb.y, kb.z, kb.w);
    var m = vec3f(0.0);
    for (var k = 0; k < 7; k++) {
      let a = max(u.cam.w + 0.5 * (knot[k] + knot[k + 1]), 1e-9);
      let w = exp(-wide_t.x * (f32(k) + 0.5) / 7.0) * select(1.0, 0.02, a > far);
      m += w * vec3f(1.0, 1.0 / a, 1.0 / (a * a));
    }
    let i = m.y / m.x;
    depth = 1.0 / i - u.cam.w;
    spread = sqrt(max(m.z / m.x - i * i, 0.0)) / i;
  }

  // The last frames' own samples, each reprojected once.
  for (var k = 1u; k < u32(select(u.hist.x, u.fill.x, u.fill.x > 0.0)); k++) {
    let q = previous(k, p, depth);
    if (q.x < 0.0 || q.y < 0.0 || q.x > f32(dims.x) || q.y > f32(dims.y)) { continue; }
    // Light spread along the ray sat spread out in that frame: its rays say less about this texel.
    let old = trust(k, p, depth, spread);
    let g = u.frame[k].info;
    let kc = u32(g.x);
    let part = dv_ray_part(kc);
    let lo = vec2i(floor((q.xy - u.kern.x) / cell));
    let hi = min(vec2i(floor((q.xy + u.kern.x) / cell)), grid - 1);
    for (var y = max(lo.y, 0); y <= hi.y; y++) {
      for (var x = max(lo.x, 0); x <= hi.x; x++) {
        let s = vec2i(x, y);
        let at = dv_ray_texel(vec2<u32>(s), kc);
        // The ray is somewhere in [at, at + part): skip the load when no place in it reaches.
        if (any(at >= q.xy + u.kern.x) || any(at + part <= q.xy - u.kern.x)) { continue; }
        let r = at + part * place_of(textureLoad(ray_p, s, i32(g.y), 0).x) - q.xy;
        let tent = max(vec2f(0.0), 1.0 - abs(r) / u.kern.x);
        let w = old * tent.x * tent.y;
        if (w <= 0.0) { continue; }
        near_w += w;
        near_t += w * whole(s, i32(g.y)) * vec4f(1.0, vec3f(g.z));
      }
    }
  }

  let was = 1u; // the frame the running mean and the depths were made in: the last one
  var n = 0.0;
  var na = 0.0;
  var h = vec4f(0.0);
  var ha = vec4f(0.0);
  var hb = vec4f(0.0);
  if (u.hist.w > 0.0) {
    let q = previous(was, p, depth);
    if (q.x >= 0.0 && q.y >= 0.0 && q.x <= f32(dims.x) && q.y <= f32(dims.y)) {
      let at = clamp(vec2i(floor(q.xy)), vec2i(0), dims - 1);
      // Depths follow the texel's mean point from one axial origin to the other.
      ha = textureLoad(old_a, at, 0) + depth - q.z;
      hb = textureLoad(old_b, at, 0) + depth - q.z;
      na = min(textureLoad(old_m, at, 0).x, max(u.hist.y, 4.0));
      if (u.hist.y > 0.0) {
      let g = q.xy - 0.5;
      let b = floor(g);
      let f = g - b;
      let wx = catmull(f.x);
      let wy = catmull(f.y);
      for (var j = 0; j < 4; j++) {
        for (var i = 0; i < 4; i++) {
          h += wx[i] * wy[j] * textureLoad(old_t, clamp(vec2i(b) + vec2i(i, j) - 1, vec2i(0), dims - 1), 0);
        }
      }
      h = max(h, vec4f(0.0));
      n = min(textureLoad(old_m, at, 0).x, u.hist.y);
      // Light spread along the ray lands spread out in the last frame: it is worth fewer frames.
      n = min(n, u.hist.y * trust(was, p, depth, spread));
      h = vec4f(h.x, h.yzw * u.frame[was].cam2.x);
      if (u.hist.z > 0.0) {
        // Logarithms: the samples are skewed, and a linear clip pulls the mean down.
        let floor_t = max(1e-3 * wide_t, vec4f(1e-3, 1e-30, 1e-30, 1e-30));
        var m1 = vec4f(0.0);
        var m2 = vec4f(0.0);
        for (var k = 0; k < 9; k++) {
          let x = log(tap[k] + floor_t);
          m1 += x;
          m2 += x * x;
        }
        m1 /= 9.0;
        let sd = sqrt(max(m2 / 9.0 - m1 * m1, vec4f(0.0))) + 0.02;
        h = max(exp(clamp(log(h + floor_t), m1 - u.hist.z * sd, m1 + u.hist.z * sd)) - floor_t, vec4f(0.0));
      }
      }
    }
  }
  let have = n + near_w;
  let fill = max(0.0, u.kern.z - have) * step(have, u.kern.z);
  let sum = max(have + fill, 1e-20);
  let t = (n * h + near_t + fill * wide_t) / sum;
  // Depths: smooth, so the wide mean of this frame against their own history.
  let wh = na / (na + 0.25);
  if (na > 0.0) {
    ka = select(ha, mix(ka, ha, wh), mass > 0.0);
    kb = select(hb, mix(kb, hb, wh), mass > 0.0);
  }
  textureStore(out_a, c, ka);
  textureStore(out_b, c, kb);
  textureStore(out_t, c, t);
  textureStore(out_m, c, vec4f(have + 0.25 * fill, depth, select(spread, 1024.0 * floor(1023.0 * near_spread) + floor(1023.0 * spread), u.ext.w > 0.0), near_depth));
}
