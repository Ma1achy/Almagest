// #import ../../../core/math/integration/erf.wgsl
// #import ../../../core/physics/light/fresnel.wgsl
// source: cloud/ocean-2 render.rs (water)
fn slope_shade(c: f32, s2: f32) -> f32 {
  let v = c / sqrt(2.0 * s2 * max(1.0 - c * c, 1e-9)); if (v > 2.5) { return 0.0; } if (v < 0.02) { return 14.1; }
  let x = exp(-v * v); let er = erfc(v); return 0.5 * (x / (v * 1.7724539) - er);
}
fn water_mirror(up: vec3f, n: vec3f, d: vec3f, spread: vec3f, ior: f32, star: vec3f, sun: vec3f, whole: vec3f, disc: f32, east: vec3f, north: vec3f) -> vec4f {
  let v = -d; let vz = max(dot(v, up), 1e-4); let e = normalize(d - up * dot(d, up) + 1e-6 * east); let l = cross(up, e); let nz = max(dot(n, up), 0.05); let s1 = -dot(n, e) / nz; let s2 = -dot(n, l) / nz;
  let ex = dot(e, east); let ey = dot(e, north); let v1 = spread.x * ex * ex + 2.0 * spread.z * ex * ey + spread.y * ey * ey + 1e-6; let v2 = spread.x * ey * ey - 2.0 * spread.z * ex * ey + spread.y * ex * ex + 1e-6; let v12 = (spread.y - spread.x) * ex * ey + spread.z * (ex * ex - ey * ey);
  let sd = sqrt(v1); let hv = -sqrt(max(1.0 - vz * vz, 0.0)); let wide = 2.0 * sqrt(v2) * (vz + 0.12); let one = sd < 0.004; var r = vec3f(0.0); var fr = 0.0; var sw = 0.0;
  for (var q = 0; q < 3; q++) {
    if (one && q != 1) { continue; } let m1 = s1 + 1.732 * f32(q - 1) * sd; let wq = select(select(1.0 / 6.0, 2.0 / 3.0, q == 1), 1.0, one); let il = 1.0 / sqrt(1.0 + m1 * m1 + s2 * s2); let ch = (vz - hv * m1) * il; if (ch <= 0.001) { continue; }
    let f = fresnel(ch, ior); var b = 2.0 * ch * il * (up - m1 * e - s2 * l) - v; let bz = dot(b, up); let wt = wq * ch / il;
    var dim = 1.0; if (bz < 0.03) { dim = 1.0 - 0.62 * (1.0 - smoothstep(-0.30, 0.03, bz)); b += up * (abs(bz - 0.03) * 1.3 + 0.03 - bz); }
    r += sky_toward(normalize(b), wide + select(0.9 * sd, 0.0, one)) * whole * wt * f * dim; fr += wt * f; sw += wt;
  }
  if (sw > 0.0) { r /= sw; fr /= sw; }
  let sz = dot(star, up); if (sz > -0.02 && any(sun > vec3f(0.0))) {
    let hh = star + v; let hz = dot(hh, up);
    if (hz > 1e-3) {
      let z1 = (-dot(hh, e)) / hz - s1; let z2 = (-dot(hh, l)) / hz - s2; let w = disc * disc / 14.0 + 1.5e-5 - 1e-6; let along = v1 + w;
      let cross_ = v2 + w; let both = along + cross_; let dt = max(along * cross_ - v12 * v12, 1e-12); let q = (cross_ * z1 * z1 - 2.0 * v12 * z1 * z2 + along * z2 * z2) / (2.0 * dt);
      if (q < 14.0) {
        let hl = length(hh); let c2 = max((hz / hl) * (hz / hl), 0.12); let mv = max(vz - hv * s1, 0.03);
        r += sun * fresnel(dot(hh, v) / hl, ior) * exp(-q) / (2.0 * PI_L * sqrt(dt)) / (4.0 * mv * c2 * c2) / (1.0 + slope_shade(clamp(sz, 0.0, 1.0), both) + slope_shade(clamp(vz, 0.0, 1.0), both));
      }
    }
  }
  return vec4f(r, fr);
}
