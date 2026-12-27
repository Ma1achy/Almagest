// Gas of a planetary nebula: tools/planetary/pn.cpp gas(), wind(), shine(), line by line, in single precision.
// Own rows (engine/study/planetary/map.ts nebulaRows): 0 warp, clump, threads, stretch; 1 freq, fold, lump, ismPush; 2 ism; 3 lop; 4 rays, edge, slope, halo;
// 5 ringAmp, ringStep, ringPhase, haloR; 6 torus, torusR, torusW, shells; 7 torus axis; 8 q, uLow, nitrogen, dust; 9 hot, rOut, qHe, qHe1;
// 10 jet, jetBend; 11 jetLight, its ends (- and +), knots; 12 star, skin; 16 on: shells, PN_SHELL_ROWS each.
const PNS_SHELLS: u32 = 16u;
const PNS_SHELL_ROWS: u32 = 20u;
const PNS_POW: f32 = 1.3;
fn pns_mix(a: u32) -> u32 {
  var h = a ^ (a >> 16u); h *= 0x7feb352du; h ^= h >> 15u; h *= 0x846ca68bu;
  return h ^ (h >> 16u);
}
fn pns_corner(h: u32, x: f32, y: f32, z: f32) -> f32 {
  // The sixteen edges of pn.cpp's GX, GY, GZ.
  switch h & 15u {
    case 0u: { return x + y; } case 1u: { return -x + y; } case 2u: { return x - y; } case 3u: { return -x - y; }
    case 4u: { return x + z; } case 5u: { return -x + z; } case 6u: { return x - z; } case 7u: { return -x - z; }
    case 8u: { return y + z; } case 9u: { return -y + z; } case 10u: { return y - z; } case 11u: { return -y - z; }
    case 12u: { return x + y; } case 13u: { return -y + z; } case 14u: { return -x + y; } default: { return -y - z; }
  }
}
fn pns_noise(p: vec3f, s: u32) -> f32 {
  let f = floor(p);
  let x = p - f;
  let i = vec3i(f);
  let w = x * x * x * (x * (x * 6.0 - 15.0) + 10.0);
  let sh = s * 0x9e3779b9u;
  var t = 0.0;
  for (var c = 0u; c < 8u; c++) {
    let o = vec3u(c & 1u, (c >> 1u) & 1u, c >> 2u);
    let q = bitcast<vec3u>(i + vec3i(o));
    let h = pns_mix((q.x * 0x8da6b343u) ^ (q.y * 0xd8163841u) ^ (q.z * 0xcb1ab31fu) ^ sh);
    let d = x - vec3f(o);
    let u = select(1.0 - w, w, o == vec3u(1u));
    t += u.x * u.y * u.z * pns_corner(h, d.x, d.y, d.z);
  }
  return t;
}
fn pns_fbm(p0: vec3f, s: u32, oct: u32, gain: f32) -> f32 {
  var p = p0;
  var a = 1.0;
  var t = 0.0;
  for (var o = 0u; o < oct; o++) { t += a * pns_noise(p, s + 101u * o); p = p * 2.03 + vec3f(17.1, 9.2, 5.7); a *= gain; }
  return t;
}
// Folded noise: a net of thin threads, 0..1.
fn pns_net(p0: vec3f, s: u32, oct: u32) -> f32 {
  var p = p0;
  var a = 1.0;
  var t = 0.0;
  var n = 0.0;
  for (var o = 0u; o < oct; o++) { let r = 1.0 - min(1.0, 2.2 * abs(pns_noise(p, s + 131u * o))); t += a * r * r * r; n += a; p = p * 2.1 + vec3f(3.3, 7.9, 1.3); a *= 0.55; }
  return t / n;
}
fn pns_p8(x: f32) -> f32 { let a = x * x; let b = a * a; return b * b; }
fn pns_unit(a: vec3f) -> vec3f { return a / max(length(a), 1e-30); }
fn pns_turn(p: vec3f, k: vec3f, t: f32) -> vec3f { let c = cos(t); return p * c + cross(k, p) * sin(t) + k * (dot(k, p) * (1.0 - c)); }
// A shell's rows: scale, a, b, twist; core, rim, rimH, body; thick, lean, fill, lobes; axis; then a lobe: axis, len; wide.
fn pns_law(s: u32, c: f32) -> f32 { let r = st_own(s); return 1.0 - r.y * (1.0 - exp(-2.0 * r.z * c * c)) / (1.0 - exp(-2.0 * r.z)); }
fn pns_surface(s: u32, n: vec3f) -> f32 {
  let scale = st_own(s).x;
  let r = st_own(s + 1u).x * pow(pns_law(s, dot(n, st_own(s + 3u).xyz)), -0.2);
  let lobes = u32(st_own(s + 2u).w);
  if (lobes == 0u) { return scale * r; }
  var sum = pns_p8(r);
  for (var i = 0u; i < lobes; i++) {
    let l = st_own(s + 4u + 2u * i);
    let wide = st_own(s + 5u + 2u * i).x;
    let cl = dot(n, l.xyz);
    if (cl <= 0.0) { continue; }
    let h = 0.5 * l.w;
    sum += pns_p8((2.0 * cl / h) / (cl * cl / (h * h) + (1.0 - cl * cl) / (wide * wide)));
  }
  return scale * pow(sum, 0.125);
}
fn pns_shell(s: u32, x0: f32, soft: f32, uneven: f32, ragged: f32, slope: f32) -> f32 {
  let b = st_own(s + 1u);
  let c = st_own(s + 2u);
  var x = x0;
  if (x > 1.0) { x = 1.0 + (x - 1.0) * ragged; }
  let end = 0.03 + 0.10 * slope + soft;
  let inner = smoothstep(1.0 - soft, 1.0 + soft, x);
  let outer = 1.0 - smoothstep(c.x * (1.0 - 1.6 * end), c.x * (1.0 + end), x);
  let t = clamp((x - 1.0) / max(c.x - 1.0, 1e-6), 0.0, 1.0);
  return inner * outer * (b.y * uneven * exp(-max(x - 1.0, 0.0) / b.z) + b.w * ((1.0 - slope) * (0.75 + 0.5 * t * t) + slope * 1.5 * pow(1.0 - 0.85 * t, 1.5))) + c.z * (1.0 - inner);
}
fn pns_last() -> u32 { return PNS_SHELLS + PNS_SHELL_ROWS * (u32(st_own(6u).w) - 1u); }
// The slow wind beyond the shells, with its rings; densest round the waist. wig: how far a ring wanders, eddy: its clumps.
fn pns_wind(d: vec3f, rr: f32, outer: f32, wig: f32, eddy: f32) -> f32 {
  let s = pns_last();
  let eq = pns_law(s, dot(d, st_own(s + 3u).xyz));
  let g = st_own(5u);
  let scale = st_own(s).x;
  var c = 0.5 + 0.5 * cos(6.283185307 * (rr / g.y + g.z + wig));
  c *= c;
  return st_own(4u).w * (0.25 + 0.75 * eq) * scale * scale / (rr * rr) * (1.0 + g.x * c * c) * smoothstep(0.95 * outer, 1.05 * outer, rr) * (1.0 - smoothstep(0.85 * g.w, g.w, rr)) * eddy;
}
fn pns_gas(n: vec3f, r: f32) -> f32 {
  let g0 = st_own(0u);
  let g1 = st_own(1u);
  let g4 = st_own(4u);
  let seed = st_seed();
  let q = n * r;
  let w = vec3f(pns_fbm(q * g1.x + vec3f(1.7, 0.0, 0.0), seed ^ 11u, 4u, 0.5), pns_fbm(q * g1.x + vec3f(0.0, 5.1, 0.0), seed ^ 12u, 4u, 0.5), pns_fbm(q * g1.x + vec3f(0.0, 0.0, 8.3), seed ^ 13u, 4u, 0.5));
  let p = q + w * (g0.x * min(1.0, r * 2.5));
  let d = pns_unit(p);
  let m = dot(d, st_own(2u).xyz);
  let side = dot(d, st_own(3u).xyz);
  let rr = length(p) * (1.0 + g1.w * m * abs(m) * 0.5) * exp(0.35 * side);
  let uneven = exp(min(0.7, 2.6 * pns_fbm(d * 1.9, seed ^ 17u, 2u, 0.5)));
  let ragged = exp(g4.y * 1.5 * pns_fbm(d * 3.1, seed ^ 18u, 4u, 0.6));
  var rho = 0.0;
  var outer = 0.0;
  let shells = u32(st_own(6u).w);
  for (var i = 0u; i < shells; i++) {
    let s = PNS_SHELLS + PNS_SHELL_ROWS * i;
    let a = st_own(s);
    var e = d;
    if (a.w != 0.0) { e = pns_turn(d, pns_unit(cross(st_own(s + 3u).xyz, vec3f(0.36, 0.48, 0.8))), -a.w * (rr / a.x - 1.0)); }
    let R = pns_surface(s, e);
    rho += pow(a.x / R, st_own(s + 2u).y) * pns_shell(s, rr / R, 0.012 + 0.12 * st_own(s + 1u).z, uneven, ragged, g4.z);
    outer = max(outer, R * st_own(s + 2u).x);
  }
  let t6 = st_own(6u);
  if (t6.x > 0.0) {
    let c = dot(d, st_own(7u).xyz) / t6.z;
    let x = (rr / t6.y - 1.0) / 0.17;
    rho += t6.x * exp(-c * c) * select(pow(rr / t6.y, -2.5) * (1.0 - smoothstep(1.4, 2.4, rr / t6.y)), exp(-x * x), x < 0.0);
  }
  rho *= exp(side);
  // Gas behind the rim keeps the rim's lumps as rays: it streamed out, or was lit, along straight lines from the star.
  if (g4.x > 0.0) {
    let y = smoothstep(1.0, 1.35, rr / max(outer / st_own(pns_last() + 2u).x, 1e-6));
    if (y > 0.0) { rho *= exp(g4.x * y * (2.4 * pns_fbm(d * 13.0, seed ^ 19u, 4u, 0.75) - 0.1)); }
  }
  if (rho < 1e-5 && rr > outer) { return pns_wind(d, rr, outer, 0.25 * w.x, exp(1.2 * g0.y * w.y)); }
  // Clumps and threads, drawn out along the radius by the wind that made them.
  let k = (d + w * (0.35 * g1.y)) * (g1.x * 1.6 * pow(rr, g0.w));
  let c = pns_fbm(k, seed ^ 21u, 7u, 0.62);
  var t = 0.0;
  if (g0.z > 0.0) { t = pns_net(k * 1.3 + 4.0, seed ^ 31u, 3u); }
  let big = pns_noise(d * 1.1 + vec3f(rr * 0.5, 0.0, 0.0), seed ^ 41u);
  let f = exp(g0.y * 2.2 * c - 0.36 * g0.y * g0.y + g1.z * 2.0 * big) * (1.0 + g0.z * (3.2 * t - 0.7));
  rho *= max(f, 0.05) * (1.0 + 1.6 * g1.w * max(m, 0.0));
  if (rr > 0.6 * outer) { rho += pns_wind(d, rr, outer, 0.25 * w.x, exp(0.5 * c * g0.y)); }
  return rho;
}
struct PnsLines { he: f32, o3: f32, hb: f32, n2: f32, s2: f32, dust: f32 }
// Light of gas of density rho at r, with shares s, she, she1 of the star's photons left.
fn pns_shine(rho: f32, r: f32, s: f32, she: f32, she1: f32) -> PnsLines {
  let g = st_own(8u);
  let hot = st_own(9u).x;
  let U = s * g.x / (max(rho, 1e-6) * r * r);
  let ion = U / (U + 0.012 * g.y);
  let helium = she1 / (she1 + 0.05);
  let low = 1.0 - helium / (1.0 + pow(max(U / (0.25 * g.y), 1e-12), -1.8));
  let he = she / (she + 0.05);
  let em = rho * rho * ion;
  return PnsLines(em * he * 1.1, em * 13.0 * hot * (1.0 - low) * (1.0 - 0.92 * he), em, em * 5.5 * pow(hot, 0.75) * g.z * low * ion, em * 1.6 * low * low * ion, g.w * rho * (0.06 + 0.94 * (1.0 - ion)));
}
fn pns_oct(u: f32, v: f32) -> vec3f {
  let f = vec2f(2.0 * u - 1.0, 2.0 * v - 1.0);
  let z = 1.0 - abs(f.x) - abs(f.y);
  let s = select(vec2f(-1.0), vec2f(1.0), f >= vec2f(0.0));
  return normalize(vec3f(select((1.0 - abs(f.yx)) * s, f, z >= 0.0), z));
}
