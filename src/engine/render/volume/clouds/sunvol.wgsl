// #import ./config.wgsl
// #import ./pages.wgsl
// #import ./voxels.wgsl
// #import ./fog.wgsl
// source: cloud/planet-clouds-4 sunvol.rs, clouds.rs (Sky::cloud, Sky::ext), render.rs (depth, star, star_soft); km

fn cloud_only(base: u32, p: vec3f, foot: f32) -> VolumeSkySample {
  var res = page_cloud_at(base, p, foot);
  let nv = cl_counts(base).y;
  if (nv > 0u) {
    let z = cl_height(base, p);
    for (var i = 0u; i < nv; i++) {
      let ve = vox_ext_one(base, i, p, foot);
      if (ve.hit && ve.ext > 0.0) {
        let ice = cl_sm(8.0, 11.0, z);
        res.drops += ve.ext * (1.0 - ice);
        res.ice += ve.ext * ice;
        res.grown = true;
        break;
      }
    }
  }
  return res;
}

fn cloud_ext(base: u32, p: vec3f, foot: f32, includeFog: bool) -> VolumeSkySample {
  var res = cloud_only(base, p, foot);
  if (includeFog && cl_u4(base, 54u).w != 0u) {
    res.drops += fog_ext(base, p, foot);
  }
  return res;
}

fn vol_slot(base: u32, v: u32) -> u32 { return base + 112u + v * 5u; }

fn sun_depth_word(sunOff: u32, i: u32) -> f32 {
  return unpack2x16float(bitcast<u32>(cl_field(sunOff + (i >> 1u))))[i & 1u];
}

fn vol_level_z(base: u32, v: u32, k: u32) -> f32 {
  let vs = vol_slot(base, v);
  let nz = bitcast<vec4u>(cl_config(vs + 4u)).z;
  let x = f32(k) / f32(nz - 1u);
  return cl_config(vs + 3u).z * (0.55 * x + 0.45 * x * x);
}

fn vol_level_of(base: u32, v: u32, z: f32) -> u32 {
  let n = bitcast<vec4u>(cl_config(vol_slot(base, v) + 4u)).z;
  var k = 0u;
  while (k < n - 2u && vol_level_z(base, v, k + 1u) <= z) { k++; }
  return k;
}

fn vol_plane(base: u32, v: u32, k: u32, u: vec2f) -> f32 {
  let vat = bitcast<vec4u>(cl_config(vol_slot(base, v) + 4u));
  let sunOff = cl_counts(base).w;
  let n = vat.y;
  let i = vec2u(u);
  let f = u - vec2f(i);
  let a = vat.x + (k * n + i.y) * n + i.x;
  return mix(
    mix(sun_depth_word(sunOff, a), sun_depth_word(sunOff, a + 1u), f.x),
    mix(sun_depth_word(sunOff, a + n), sun_depth_word(sunOff, a + n + 1u), f.x),
    f.y,
  );
}

fn vol_read(base: u32, v: u32, p: vec3f) -> f32 {
  let vs = vol_slot(base, v);
  let vk = cl_config(vs + 3u);
  let z = cl_height(base, p);
  if (z >= vk.z) { return 0.0; }
  let ve = cl_config(vs);
  let vn = cl_config(vs + 1u);
  let vc = cl_config(vs + 2u);
  let q = vec3f(dot(ve.xyz, p) + ve.w, dot(vn.xyz, p) + vn.w, dot(vc.xyz, p) + vc.w);
  if (q.z <= 0.0) { return -1.0; }
  let r = cl_r(base);
  let l = length(q.xy);
  let h = vk.y;
  let k = select(atan2(l, q.z) / max(l, 1e-9), 1.0 / (r + z), l < 1e-5) * r / vk.x;
  let u = q.xy * k + h - 0.5;
  if (any(u < vec2f(0.0)) || any(u >= vec2f(2.0 * h - 1.001))) { return -1.0; }
  let i = vol_level_of(base, v, z);
  let f = clamp((z - vol_level_z(base, v, i)) / (vol_level_z(base, v, i + 1u) - vol_level_z(base, v, i)), 0.0, 1.0);
  return mix(vol_plane(base, v, i, u), vol_plane(base, v, i + 1u, u), f);
}

fn vol_step(base: u32, v: u32, z: f32) -> f32 {
  let i = vol_level_of(base, v, z);
  return vol_level_z(base, v, i + 1u) - vol_level_z(base, v, i);
}

fn vol_whole(base: u32, v: u32, p: vec3f, s: vec3f) -> f32 {
  if (dot(cl_up(base, p), s) <= 0.02) { return -1.0; }
  let t = cl_crosses(base, p, -s, 0.02, false);
  if (t < 0.0) { return -1.0; }
  return vol_read(base, v, p - s * t);
}

fn depth_along(base: u32, p: vec3f, to: vec3f, foot: f32, n: u32, first: f32, jit: f32) -> f32 {
  let top = cl_top(base);
  if (cl_height(base, p) > top) { return 0.0; }
  var l = max(cl_crosses(base, p, to, top, true), 0.0);
  let gnd = cl_crosses(base, p, to, 0.0, false);
  if (gnd > 0.0) { l = min(l, gnd); }
  l = min(l, 420.0 * top / 19.0);
  if (l < 1e-4) { return 0.0; }
  var g = 1.05;
  for (var i = 0; i < 14; i++) {
    let s = first * (pow(g, f32(n)) - 1.0) / (g - 1.0);
    g = max(g * pow(l / s, 1.0 / f32(n)), 1.0001);
  }
  var t = 0.0;
  var d = first;
  var s = 0.0;
  for (var i = 0u; i < n; i++) {
    let x = p + to * (t + d * fract(jit + f32(i) * 0.618));
    let a = cloud_only(base, x, max(foot, d * 0.5));
    var k = a.drops + a.ice;
    if (a.c[11] > 0.5) { k += page_rain_at(base, x, foot, a); }
    s += k * d;
    t += d;
    d *= g;
    if (t >= l || s > 90.0) { break; }
  }
  return s;
}

fn star_depth(base: u32, p: vec3f, sDir: vec3f, foot: f32, n: u32, first: f32, jit: f32, ns: u32) -> f32 {
  let z = cl_height(base, p);
  let m = max(dot(cl_up(base, p), sDir), 0.03);
  var w4 = array<f32, 4>(0.08, 0.17, 0.30, 0.45);
  var w2 = array<f32, 2>(0.32, 0.68);
  let nVols = cl_counts(base).z;
  let aligned = dot(sDir, cl_star(base)) > 0.999;
  if (aligned) {
    for (var v = 0u; v < nVols; v++) {
      let cell = cl_config(vol_slot(base, v) + 3u).x;
      let reach = min(max(1.3 * cell, vol_step(base, v, z) / m), 6.0 * cell);
      let rest = vol_read(base, v, p + sDir * reach);
      if (rest < 0.0) { continue; }
      if (rest > 40.0) { return rest; }
      var s = 0.0;
      var t = 0.0;
      for (var i = 0u; i < ns; i++) {
        let d = reach * select(w2[i & 1u], w4[i], ns == 4u);
        let a = cloud_only(base, p + sDir * (t + d * fract(jit + f32(i) * 0.618)), max(foot, d * 0.5));
        s += (a.drops + a.ice) * d;
        t += d;
      }
      return s + rest;
    }
  }
  return depth_along(base, p, sDir, foot, n, first, jit);
}

fn star_soft(base: u32, p: vec3f, sDir: vec3f, foot: f32, n: u32, first: f32, jit: f32) -> f32 {
  let nVols = cl_counts(base).z;
  if (dot(sDir, cl_star(base)) > 0.999) {
    for (var v = 0u; v < nVols; v++) {
      let t = vol_read(base, v, p);
      if (t >= 0.0) { return t; }
    }
  }
  return depth_along(base, p, sDir, foot, n, first, jit);
}
