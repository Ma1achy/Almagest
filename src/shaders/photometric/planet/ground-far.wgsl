// Ground and sea from far away: colour from the maps and a little seeded noise. The same rules as planet-clouds/render.rs `ground`.
@group(1) @binding(6) var t_land: texture_2d_array<f32>;   // two layers a page: height km, relief, rain, temperature; slope east, north, wind, sand
struct Look { m0: vec4f, m1: vec4f, m2: vec4f, green: vec4f, fall: array<vec4f, 64> }  // spectrum at .4 .5 .6 .7 um to rgb; skyfall by star cosine
@group(1) @binding(7) var<uniform> K: Look;
fn rgb(s: vec4f) -> vec3f { return vec3f(dot(K.m0, s), dot(K.m1, s), dot(K.m2, s)); }
fn skyfall(mu: f32) -> vec3f { let x = clamp((mu * 0.5 + 0.5) * 63.0, 0.0, 62.999); let i = u32(x); return mix(K.fall[i].rgb, K.fall[i + 1u].rgb, x - f32(i)); }
fn fbm(first: u32, n: u32, long: f32, h: f32, body: vec3f, foot: f32) -> f32 {
  var s = 0.0; var tot = 0.0; var a = 1.0; let k = pow(2.03, -h); var l = long;
  for (var o = 0u; o < n; o++) { tot += a * a; let w = clamp((l / foot - 1.6) / 1.6, 0.0, 1.0); if (w > 0.0) { s += a * w * octave(first + o, body); } a *= k; l /= 2.03; } return s / sqrt(tot);
}
struct Land { a: vec4f, b: vec4f }
fn land_at(p: vec3f, z: f32) -> Land {
  var g = Land(vec4f(-4.0, 0.0, 0.5, 285.0), vec4f(0.0, 0.0, 6.0, 0.0)); var w = 0.0;
  for (var i = 0u; i < P.frame.w; i++) { let q = on_page(i, p, z); if (q.z <= 0.004) { continue; } let a = textureSampleLevel(t_land, s_lin, q.xy, 2u * i, 0.0); let b = textureSampleLevel(t_land, s_lin, q.xy, 2u * i + 1u, 0.0);
    if (w > 0.0) { return Land(mix(a, g.a, w), mix(b, g.b, w)); } g = Land(a, b); w = smoothstep(0.0, 0.12, q.z); if (q.z > 0.12) { break; } }
  return g;
}
fn ground_light(p: vec3f, d: vec3f, foot: f32) -> vec3f {
  let n0 = up_at(p); let mu0 = dot(n0, P.star.xyz); let body = to_body(p); let L = land_at(p, 0.0); let v = -d; let mv = max(dot(n0, v), 0.02); let ts = shade_at(p, 0.0).x;
  let sun = sun_at(0.02, mu0); let dif = skyfall(mu0); let mv0 = max(mu0, 0.0); let thru = 1.0 / (1.0 + 0.105 * ts * max(mu0, 0.1)); let beam = exp(-ts * 0.55); let lit_ = dif * (0.35 + 0.65 * thru);
  let n1 = fbm(0u, 11u, 60.0, 0.55, body, foot); let n2 = fbm(11u, 8u, 9.0, 0.4, body, foot); var h = L.a.x * 1000.0; if (abs(h) < 700.0) { h += 90.0 * n1 * (1.0 - abs(h) / 700.0); }
  if (h > 0.0) {
    let tl = L.a.w - 6.5e-3 * h; let rain = L.a.z * max(1.0 + 0.25 * n1, 0.2); let snow = smoothstep(272.5, 266.0, tl + 2.0 * n1); let green = smoothstep(0.30, 1.0, rain) * smoothstep(268.0, 280.0, tl); let trees = green * smoothstep(0.8, 2.0, rain + 0.3 * n2);
    let east = normalize(cross(P.axis[2].xyz, n0)); let north = cross(n0, east); let rough = min(L.a.y, 1.0) * 0.16; let nn = normalize(n0 + east * (rough * octave(19u, body) - 3.0 * L.b.x) + north * (rough * octave(20u, body) - 3.0 * L.b.y)); let m = max(dot(nn, P.star.xyz), 0.0) * smoothstep(-0.02, 0.06, mu0);
    let soil = rgb(vec4f(0.085, 0.165, 0.30, 0.36)) * (1.0 + 0.10 * n1 + 0.06 * n2); let grass = rgb(vec4f(0.030, 0.060, 0.065, 0.10)) * (1.0 + 0.15 * n2) + 0.035 * K.green.rgb; let tree = rgb(vec4f(0.018, 0.026, 0.026, 0.055)) + 0.018 * K.green.rgb;
    let al = mix(mix(mix(soil, grass, green), tree, trees), rgb(vec4f(0.80, 0.82, 0.80, 0.77)), snow); return al / PI * (sun * m * thru + lit_);
  }
  return sea_light(p, d, n0, L, h, n1, n2, sun, lit_, thru, beam, mu0, mv);
}
/// Sea seen from far enough that its waves are only a spread of slopes. h: metres, negative.
fn sea_light(p: vec3f, d: vec3f, n0: vec3f, L: Land, h: f32, n1: f32, n2: f32, sun: vec3f, lit_: vec3f, thru: f32, beam: f32, mu0: f32, mv: f32) -> vec3f {
  let v = -d; let mv0 = max(mu0, 0.0);
  let ice = smoothstep(263.0, 259.5, L.a.w + 1.2 * n1 + 0.8 * n2); let shallow = exp(h / 25.0); let w = clamp(L.b.z, 1.5, 16.0) * (1.0 + 0.12 * n1); let m2 = 0.003 + 0.00512 * w; let hv = normalize(v + P.star.xyz); let cb = max(dot(hv, n0), 1e-3); let ci = clamp(dot(hv, v), 0.0, 1.0);
  let pr = exp(-((1.0 - cb * cb) / (cb * cb)) / m2) / (PI * m2); let gl = select(0.0, (0.02 + 0.98 * pow(1.0 - ci, 5.0)) * pr / (4.0 * (mv + 0.03) * pow(cb, 4.0)), mu0 > 0.0); let foam = min(2.95e-6 * pow(w, 3.52), 0.05) * 0.5; let fs = 0.02 + 0.98 * pow(1.0 - mv, 5.0) / (1.0 + 22.0 * m2 * (1.0 - mv));
  let wat = mix(rgb(vec4f(0.050, 0.022, 0.0025, 0.0004)), rgb(vec4f(0.10, 0.20, 0.10, 0.03)), shallow * 0.7) + foam; let up = sun * mv0 * thru + lit_;
  let s = wat / PI * up + sun * beam * gl + fs * mean_at(0.02, mu0) * 1.4 * (0.3 + 0.7 * thru); return mix(s, rgb(vec4f(0.62, 0.66, 0.60, 0.50)) / PI * up, ice);
}
/// Ground from the solid passes under this sky: what they found, lit by star, sky and what cloud lets through.
fn solid_light(p: vec3f, d: vec3f, g: vec4f, c: vec4f, foot: f32) -> vec3f {
  let n0 = up_at(p); let mu0 = dot(n0, P.star.xyz); let z = max(height_of(p), 0.0); let ts = shade_at(p, z).x; let sun = sun_at(z, mu0); let thru = 1.0 / (1.0 + 0.105 * ts * max(mu0, 0.1)); let lit_ = skyfall(mu0) * (0.35 + 0.65 * thru);
  if (g.a < 0.75) { let body = to_body(p); return sea_light(p, d, n0, land_at(p, 0.0), -1000.0 * g.r, fbm(0u, 11u, 60.0, 0.55, body, foot), 0.0, sun, lit_, thru, exp(-ts * 0.55), mu0, max(dot(n0, -d), 0.02)); }
  let al = c.rgb * c.rgb; let bounce = (1.0 - c.a) * al * (max(mu0, 0.0) * sun * thru * 0.6 + lit_ * 0.5); return sun * thru * g.rgb + al / PI * (lit_ * c.a + bounce);
}
