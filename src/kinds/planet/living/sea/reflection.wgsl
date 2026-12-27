// The mirror of the old sea (render.rs `water`, cloud/ocean-2): the sky's dome over slopes too fine to draw, and the star's glitter on them. For one unit of the first sun.
// The dome (src/kinds/weather/march/dome/index.wgsl) lies behind the wave tiles, as four squares side by side, each with its blur levels.
const DOME_SIDE = 256.0;
fn dome_texel(x: i32, y: i32, level: i32) -> vec4f {
  let side = 256 >> u32(level); let wide = 4 * side; let i = ((x % wide) + wide) % wide; return textureLoad(t_waves, vec2i(i % side, clamp(y, 0, side - 1)), 3 * i32(W.num.x) + i / side, level);
}
// d: unit, view axes; wide: rad of sky seen together. Light, and the share of the star that passes the cloud there.
fn dome_at(d: vec3f, wide: f32) -> vec4f {
  let q = vec3f(dot(d, living.over[0].xyz), dot(d, living.over[1].xyz), dot(d, living.over[2].xyz)); let flat_ = length(q.xy); let v = sqrt(atan2(max(q.z, 0.0), flat_) / (0.5 * PI_L)); let a = fract(atan2(q.y, q.x) / (2.0 * PI_L) + 1.0);
  let texel = max(2.0 * PI_L * flat_ / (4.0 * DOME_SIDE), PI_L * max(v, 0.05) / DOME_SIDE); let lod = min(log2(max(wide / texel, 1.0)), 4.999); let low = i32(lod); var o = vec4f(0.0);
  for (var z = 0; z < 2; z++) {
    let k = select(1.0 - fract(lod), fract(lod), z == 1); if (k <= 0.0) { continue; } let side = DOME_SIDE / f32(1u << u32(low + z)); let p = vec2f(a * 4.0 * side - 0.5, clamp(v * side - 0.5, 0.0, side - 1.001)); let i = vec2i(floor(p)); let f = p - floor(p);
    o += k * mix(mix(dome_texel(i.x, i.y, low + z), dome_texel(i.x + 1, i.y, low + z), f.x), mix(dome_texel(i.x, i.y + 1, low + z), dome_texel(i.x + 1, i.y + 1, low + z), f.x), f.y);
  }
  return o;
}
fn slope_shade(c: f32, s2: f32) -> f32 {   // Smith's shade of slopes by slopes (`lam`)
  let v = c / sqrt(2.0 * s2 * max(1.0 - c * c, 1e-9)); if (v > 2.5) { return 0.0; } if (v < 0.02) { return 14.1; }
  let t = 1.0 / (1.0 + 0.3275911 * v); let x = exp(-v * v); let er = ((((1.0614054 * t - 1.453152) * t + 1.4214138) * t - 0.28449674) * t + 0.2548296) * t * x; return 0.5 * (x / (v * 1.7724539) - er);
}
// up, n: the level and the drawn slope, unit; d: the way of the look; spread: variance of the finer slopes along the wave plane's two ways, and between them; sun: the first sun's light here past the
// cloud, disc: half its width, rad. Light sent to the eye by the mirror alone; w: share mirrored.
fn old_mirror(up: vec3f, n: vec3f, d: vec3f, spread: vec3f, ior: f32, star: vec3f, sun: vec3f, whole: vec3f, disc: f32) -> vec4f {
  let v = -d; let vz = max(dot(v, up), 1e-4); let e = normalize(d - up * dot(d, up) + 1e-6 * living.east.xyz); let l = cross(up, e); let nz = max(dot(n, up), 0.05); let s1 = -dot(n, e) / nz; let s2 = -dot(n, l) / nz;
  let ex = dot(e, living.east.xyz); let ey = dot(e, living.north.xyz); let v1 = spread.x * ex * ex + 2.0 * spread.z * ex * ey + spread.y * ey * ey + 1e-6; let v2 = spread.x * ey * ey - 2.0 * spread.z * ex * ey + spread.y * ex * ex + 1e-6; let v12 = (spread.y - spread.x) * ex * ey + spread.z * (ex * ex - ey * ey);
  let sd = sqrt(v1); let hv = -sqrt(max(1.0 - vz * vz, 0.0)); let wide = 2.0 * sqrt(v2) * (vz + 0.12); let one = sd < 0.004; var r = vec3f(0.0); var fr = 0.0; var sw = 0.0;
  for (var q = 0; q < 3; q++) {
    if (one && q != 1) { continue; } let m1 = s1 + 1.732 * f32(q - 1) * sd; let wq = select(select(1.0 / 6.0, 2.0 / 3.0, q == 1), 1.0, one); let il = 1.0 / sqrt(1.0 + m1 * m1 + s2 * s2); let ch = (vz - hv * m1) * il; if (ch <= 0.001) { continue; }
    let f = fresnel_(ch, ior); var b = 2.0 * ch * il * (up - m1 * e - s2 * l) - v; let bz = dot(b, up); let wt = wq * ch / il;
    // a mirrored ray that goes down meets another wave: it brings that wave's dark side and its own mirrored sky
    var dim = 1.0; if (bz < 0.03) { dim = 1.0 - 0.62 * (1.0 - smoothstep(-0.30, 0.03, bz)); b += up * (abs(bz - 0.03) * 1.3 + 0.03 - bz); }
    r += dome_at(normalize(b), wide + select(0.9 * sd, 0.0, one)).rgb * whole * wt * f * dim; fr += wt * f; sw += wt;
  }
  if (sw > 0.0) { r /= sw; fr /= sw; }
  let sz = dot(star, up); if (sz > -0.02 && any(sun > vec3f(0.0))) {
    let hh = star + v; let hz = dot(hh, up);
    if (hz > 1e-3) {
      let z1 = (-dot(hh, e)) / hz - s1; let z2 = (-dot(hh, l)) / hz - s2; let w = disc * disc / 14.0 + 1.5e-5 - 1e-6; let along = v1 + w;   // without the 1e-6 that the mirror's own spread has
      let cross_ = v2 + w; let both = along + cross_; let dt = max(along * cross_ - v12 * v12, 1e-12); let q = (cross_ * z1 * z1 - 2.0 * v12 * z1 * z2 + along * z2 * z2) / (2.0 * dt);
      if (q < 14.0) {
        let hl = length(hh); let c2 = max((hz / hl) * (hz / hl), 0.12); let mv = max(vz - hv * s1, 0.03);
        r += sun * fresnel_(dot(hh, v) / hl, ior) * exp(-q) / (2.0 * PI_L * sqrt(dt)) / (4.0 * mv * c2 * c2) / (1.0 + slope_shade(clamp(sz, 0.0, 1.0), both) + slope_shade(clamp(vz, 0.0, 1.0), both));
      }
    }
  }
  return vec4f(r, fr);
}
