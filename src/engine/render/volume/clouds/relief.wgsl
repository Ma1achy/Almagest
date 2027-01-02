// #import ./config.wgsl
// source: cloud/planet-clouds-4 relief.rs (Relief::uv, at, edge, rough, ground, hit, lit); km

fn rel_uv_up(base: u32, up: vec3f) -> vec2f {
  let rat = cl_u4(base, 90u);
  if (rat.y == 0u) { return vec2f(-1.0); }
  let rc = cl_v4(base, 84u);
  let re = cl_v4(base, 85u);
  let rn = cl_v4(base, 86u);
  let rk = cl_v4(base, 89u);
  let q = vec3f(dot(re.xyz, up), dot(rn.xyz, up), dot(rc.xyz, up));
  if (q.z < 0.9) { return vec2f(-1.0); }
  let s = length(q.xy);
  let k = select(atan2(s, q.z) / max(s, 1e-12), 1.0, s < 1e-9) * cl_r(base) / rk.x;
  let h = f32(rat.x) * 0.5;
  let u = q.xy * k + h - 0.5;
  if (any(u < vec2f(2.0)) || any(u >= vec2f(2.0 * h - 3.0))) { return vec2f(-1.0); }
  return u;
}

fn rel_uv(base: u32, p: vec3f) -> vec2f {
  if (cl_u4(base, 90u).y == 0u) { return vec2f(-1.0); }
  return rel_uv_up(base, cl_up(base, p));
}

fn rel_at(base: u32, uv: vec2f) -> vec3f {
  let nx = cl_u4(base, 90u).x;
  let hOff = cl_u4(base, 91u).x;
  let cell = cl_v4(base, 89u).x;
  let ij = floor(uv + 0.5);
  let xy = uv - ij;
  let wx = vec3f(0.5 * (0.5 - xy.x) * (0.5 - xy.x), 0.75 - xy.x * xy.x, 0.5 * (0.5 + xy.x) * (0.5 + xy.x));
  let wy = vec3f(0.5 * (0.5 - xy.y) * (0.5 - xy.y), 0.75 - xy.y * xy.y, 0.5 * (0.5 + xy.y) * (0.5 + xy.y));
  let gx = vec3f(xy.x - 0.5, -2.0 * xy.x, xy.x + 0.5);
  let gy = vec3f(xy.y - 0.5, -2.0 * xy.y, xy.y + 0.5);
  let ci = u32(ij.x);
  let cj = u32(ij.y);
  var z = 0.0;
  var a = 0.0;
  var b = 0.0;
  for (var q = 0u; q < 3u; q++) {
    let o = hOff + (cj + q - 1u) * nx + ci - 1u;
    let r0 = cl_field(o);
    let r1 = cl_field(o + 1u);
    let r2 = cl_field(o + 2u);
    let s = r0 * wx.x + r1 * wx.y + r2 * wx.z;
    z += wy[q] * s;
    b += gy[q] * s;
    a += wy[q] * (r0 * gx.x + r1 * gx.y + r2 * gx.z);
  }
  return vec3f(z, a / cell, b / cell);
}

fn rel_edge(base: u32, uv: vec2f) -> f32 {
  let h = f32(cl_u4(base, 90u).x) * 0.5;
  let e = 1.0 - max(abs(uv.x - h), abs(uv.y - h)) / h;
  return cl_sm(0.0, 0.22, e);
}

fn rel_rough(base: u32, dp: vec3f, slope: f32, foot: f32) -> f32 {
  let cell = cl_v4(base, 89u).x;
  let amp = (0.10 + 0.9 * cl_sm(0.10, 0.6, slope)) * cell * 0.16;
  var sc = cell * 2.2;
  var am = 1.0;
  var sum = 0.0;
  var tot = 0.0;
  for (var i = 0u; i < 8u; i++) {
    if (sc < 0.002) { break; }
    let fade = clamp((sc / foot - 1.6) / 1.6, 0.0, 1.0);
    tot += am * am;
    if (fade > 0.0) {
      let q = cl_v4(base, 104u + i).xyz + dp / sc;
      let fq = floor(q);
      sum += am * fade * cl_noise_at(cl_i4(base, 96u + i).xyz + vec3i(fq), q - fq, 991u + i * 131u);
    }
    sc /= 2.03;
    am *= pow(2.03, -0.85);
  }
  return amp * sum / sqrt(max(tot, 1e-9));
}

fn rel_dp_from_up(base: u32, up: vec3f) -> vec3f {
  let r = cl_r(base);
  let dz = -dot(up.xy, up.xy) / (1.0 + max(up.z, 0.0));
  return cl_on_body(base, vec3f(up.xy * r, dz * r));
}

fn rel_top_off(base: u32, lv: u32) -> u32 {
  return select(cl_u4(base, 93u)[lv - 4u], cl_u4(base, 92u)[lv], lv < 4u);
}

fn rel_top_w(base: u32, lv: u32) -> u32 {
  return select(cl_u4(base, 95u)[lv - 4u], cl_u4(base, 94u)[lv], lv < 4u);
}

fn rel_hit(base: u32, o: vec3f, d: vec3f, t0: f32, t1: f32, px: f32) -> f32 {
  let rat = cl_u4(base, 90u);
  if (rat.y == 0u) { return -1.0; }
  let rk = cl_v4(base, 89u);
  let topOff = cl_u4(base, 91u).z;
  let levels = rat.w;
  var t = t0;
  var last = t0;
  for (var step = 0u; step < 900u; step++) {
    if (t >= t1) { return -1.0; }
    let p = o + d * t;
    let z = cl_height(base, p);
    if (z < -0.05) { return -1.0; }
    let up = cl_up(base, p);
    let am = -dot(up, d);
    if (z > rk.z) {
      if (am <= 0.0) { return -1.0; }
      t += ray_step(t, min((z - rk.z) / max(am, 0.02), 5.0), 0.02);
      last = t;
      continue;
    }
    let uv = rel_uv_up(base, up);
    if (uv.x < 0.0) {
      t += ray_step(t, 0.01 * t, 0.4);
      last = t;
      continue;
    }
    let fine = max(px * t, 0.004);
    var go = 0.0;
    for (var l = 0u; l < levels; l++) {
      let q = 2u << l;
      let w = rel_top_w(base, l);
      let h = cl_field(topOff + rel_top_off(base, l) + (u32(uv.y) / q) * w + (u32(uv.x) / q));
      if (z > h + 0.03) {
        let cap = select(1e9, max((z - h) / am, 0.0), am > 0.0);
        go = max(go, min(rk.x * f32(q), cap));
      } else {
        break;
      }
    }
    if (go > 0.0) {
      t += ray_step(t, go, fine);
      last = t;
      continue;
    }
    let ha = rel_at(base, uv);
    let k = rel_edge(base, uv);
    let h = select(0.0, ha.x * k, ha.x > 0.0);
    var rgh = 0.0;
    if (h > 0.0 && fine < rk.x) {
      rgh = rel_rough(base, rel_dp_from_up(base, up), length(ha.yz), fine * 2.0) * k;
    }
    let gap = z - h - rgh;
    if (gap <= 0.0) {
      var x = last;
      var y = t;
      for (var bi = 0u; bi < 9u; bi++) {
        let m = 0.5 * (x + y);
        let pm = o + d * m;
        let zm = cl_height(base, pm);
        let upm = cl_up(base, pm);
        let uvm = rel_uv_up(base, upm);
        var gm = 0.0;
        if (uvm.x >= 0.0) {
          let hm = rel_at(base, uvm);
          if (hm.x > 0.0) {
            let km = rel_edge(base, uvm);
            var rm = 0.0;
            if (fine < rk.x) {
              rm = rel_rough(base, rel_dp_from_up(base, upm), length(hm.yz), fine * 2.0) * km;
            }
            gm = hm.x * km + rm;
          }
        }
        if (zm <= gm) { y = m; } else { x = m; }
      }
      return y;
    }
    last = t;
    t += ray_step(t, min(0.45 * gap, rk.x * 1.5), fine * 0.7);
  }
  return -1.0;
}

fn rel_lit(base: u32, p: vec3f) -> f32 {
  let rat = cl_u4(base, 90u);
  if (rat.z == 0u) { return 1.0; }
  let z = cl_height(base, p);
  let uv = rel_uv(base, p);
  if (uv.x < 0.0) { return 1.0; }
  let nx = rat.x;
  let i = u32(uv.x);
  let j = u32(uv.y);
  let fx = uv.x - f32(i);
  let fy = uv.y - f32(j);
  let o = cl_u4(base, 91u).w + j * nx + i;
  let h = mix(
    mix(cl_field(o), cl_field(o + 1u), fx),
    mix(cl_field(o + nx), cl_field(o + nx + 1u), fx),
    fy,
  );
  return cl_sm(-0.012, 0.030, z - h);
}

struct RelGround {
  z: f32,
  n: vec3f,
  slope: f32,
  mat: vec3f,
  hit: bool,
}

fn rel_ground(base: u32, up: vec3f, foot: f32) -> RelGround {
  let uv = rel_uv_up(base, up);
  if (uv.x < 0.0) { return RelGround(0.0, up, 0.0, vec3f(0.0), false); }
  let nx = cl_u4(base, 90u).x;
  let matOff = cl_u4(base, 91u).y;
  let k = rel_edge(base, uv);
  let ha = rel_at(base, uv);
  let s = length(ha.yz);
  let dp = rel_dp_from_up(base, up);
  let h = max(foot, 0.001) * 1.5;
  let r0 = rel_rough(base, dp, s, foot);
  let ra = rel_rough(base, dp + cl_v4(base, 87u).xyz * h, s, foot);
  let rb = rel_rough(base, dp + cl_v4(base, 88u).xyz * h, s, foot);
  let nn = normalize(up - cl_v4(base, 85u).xyz * (ha.y * k + (ra - r0) / h) - cl_v4(base, 86u).xyz * (ha.z * k + (rb - r0) / h));
  let mo = matOff + (u32(uv.y) * nx + u32(uv.x)) * 3u;
  let mat = vec3f(cl_field(mo), cl_field(mo + 1u), cl_field(mo + 2u));
  return RelGround((ha.x + r0) * k, nn, s, mat, true);
}
