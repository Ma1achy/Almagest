// A neutron star on bent rays: its smooth crust with heated caps, and the plasma a magnetar's flare leaves on closed field lines. Line by line from cloud/compact-look-4 (compact-look/star3.cpp); src/photometric/body/neutron.ts gives the rows.
// Lengths in radii of the star, on its own turning axes, the axis it turns about last. Needs star-noise.wgsl.
// Exact: ways of light outside a mass that does not turn, the angle the light leaves at, redshift, Doppler shift and aberration of the turning crust, the lines of a dipole, where a photon's energy is that of an electron's turn.
// Not exact: the atmosphere's darkening to the edge (a power of mu a band), edges of caps, how much each line carries, one scattering in the halo.
const NS_LIGHT = 2701u;                                                     // the light of a black body, ln by ln T: a layer of its own behind the rows
const NS_CRUST = 5402u;                                                    // heat of a crust with buried poles, 512 rows of 1024, four to a texel
const NS_CAPS = 12u;
const NS_SKIN = 36u;
const NS_LEAST_PX = 3.0;                                                    // a star with a smaller radius, pixels, stays an even disc
struct Neutron {
  m: f32, turn: f32, caps: u32, grid: f32,                                  // GM/c^2; speed of the equator over light's; heated caps; light of a net drawn on it, 0: none
  axis: vec3f, pole4: f32, belt4: f32, smear: f32,                          // the field's; heat to the fourth power where the field stands upright and where it lies; share of a turn the picture lasts
  edge: vec3f, fire: f32,                                                   // darkening to the edge, a power a band; is there plasma
  size: f32, span: f32, core: f32, load: f32,                               // largest line; half width in longitude; heat in the middle, K; opacity
  soft: f32, halo: f32, wide: f32, thread: f32,                             // fall at the skin; depth of the halo, its width in ln r; unevenness from line to line
  ring: vec3f, back: f32,                                                   // where each band's light meets the electrons' turning; heat that falls on the crust
  reach: f32, field: f32, twist: f32, step: f32,                            // no plasma beyond; 1e12 G; of the lines; length of steps
  keV: vec3f, drift: f32, points: u32, rays: u32, crust: f32,
}
struct NsSeen { light: vec3f, through: f32, dist: f32 }
var<private> ns: Neutron;
fn ns_row(i: u32) -> vec4f { return table_texel(view.remnants & 255u, i); }
fn ns_here(b: Ball) -> bool { return ns_row(0u).w == f32(b.id) && b.radius * view.focal > NS_LEAST_PX * max(b.dist - b.radius, 1e-6); }
fn ns_own(v: vec3f) -> vec3f { return vec3f(dot(v, ns_row(0u).xyz), dot(v, ns_row(1u).xyz), dot(v, ns_row(2u).xyz)); }
fn ns_load() {
  ns.m = ns_row(1u).w; ns.turn = ns_row(2u).w;
  let a = ns_row(3u); ns.axis = a.xyz; ns.pole4 = a.w;
  let b = ns_row(4u); ns.belt4 = b.x; ns.smear = b.y; ns.caps = u32(b.z); ns.grid = b.w;
  let c = ns_row(5u); ns.edge = c.xyz; ns.fire = c.w;
  let d = ns_row(6u); ns.size = d.x; ns.span = d.y; ns.core = d.z; ns.load = d.w;
  let e = ns_row(7u); ns.soft = e.x; ns.halo = e.y; ns.wide = e.z; ns.thread = e.w;
  let f = ns_row(8u); ns.ring = f.xyz; ns.back = f.w;
  let g = ns_row(9u); ns.reach = g.x; ns.field = g.y; ns.twist = g.z; ns.step = g.w;
  let h = ns_row(10u); ns.keV = h.xyz; ns.drift = h.w;
  let i = ns_row(11u); ns.points = u32(i.x); ns.rays = u32(i.y); ns.crust = i.z;
}
// Light of a black body in the picture's bands.
fn ns_glow(kelvin: f32) -> vec3f {
  let x = clamp((log(max(kelvin, 1.0)) - 6.2146081) / 16.811243, 0.0, 1.0) * 2700.0;      // 500 K to 1e10 K
  let i = min(u32(x), 2699u);
  return exp(mix(ns_row(NS_LIGHT + i).rgb, ns_row(NS_LIGHT + i + 1u).rgb, x - f32(i)));
}
fn ns_rnd(p: vec2u, ray: u32, k: u32) -> f32 { return sn_01(sn_hash(i32(p.x), i32(p.y), i32(ray), k)); }
fn ns_four(x: f32) -> f32 { return x * x * x * x; }

fn ns_crust_at(row: i32, column: i32) -> f32 { let i = u32(clamp(row, 0, 511)) * 1024u + u32(column & 1023); return ns_row(NS_CRUST + i / 4u)[i & 3u]; }
fn ns_crust(n: vec3f) -> f32 {
  let v = acos(clamp(n.z, -1.0, 1.0)) * 162.97467 - 0.5; let u = atan2(n.y, n.x) * 162.97467 - 0.5; let j = i32(floor(v)); let i = i32(floor(u)); let x = u - floor(u);
  return mix(mix(ns_crust_at(j, i), ns_crust_at(j, i + 1), x), mix(ns_crust_at(j + 1, i), ns_crust_at(j + 1, i + 1), x), v - floor(v));
}
// Heat runs along the field: T^4 follows the square of its angle to the upright (Greenstein and Hartke's rule). A cap is a round spot; with a second circle cut out of it, a crescent.
fn ns_heat4(n: vec3f) -> f32 {
  let mu = dot(n, ns.axis); let c2 = 4.0 * mu * mu / (1.0 + 3.0 * mu * mu);
  var t4 = ns.pole4 * c2 + ns.belt4 * (1.0 - c2); var lie = 1.0;
  if (ns.crust > 0.0) { let own = ns_crust(n); t4 = ns.pole4 * own; lie = 0.45 + 0.55 * own; }      // a cap is brighter where the field stands upright
  for (var i = 0u; i < ns.caps; i++) {
    let at = ns_row(NS_CAPS + 3u * i); let cut = ns_row(NS_CAPS + 3u * i + 1u); let q = ns_row(NS_CAPS + 3u * i + 2u);      // q: heat^4, softness of the edge, how much brighter outward
    let a = acos(clamp(dot(n, at.xyz), -1.0, 1.0));
    var w = 1.0 / (1.0 + exp(min((a - at.w) / q.y, 80.0)));
    if (cut.w > 0.0) { w /= 1.0 + exp(min(-(acos(clamp(dot(n, cut.xyz), -1.0, 1.0)) - cut.w) / q.y, 80.0)); }
    t4 += w * q.x * lie * (1.0 + q.z * (sn_sq(a / at.w) - 0.5));
  }
  return t4;
}

// Plasma on closed lines rooted in one uneven patch. A line is named by its size L and longitude; s = 0 deep inside, 1 near the skin. perp: way across the lines for a step in L.
struct NsLine { s: f32, L: f32, ph: f32, mu: f32, w: f32, perp: f32, b: vec3f }
fn ns_patch(ph: f32) -> f32 {
  let q = sn_sq(ph / ns.span);
  let n = sn_noise(vec3f(ph * 1.9, 3.3, 7.0), 921u) * 0.30 + sn_noise(vec3f(ph * 4.6, 1.3, 9.0), 922u) * 0.20 + sn_noise(vec3f(ph * 11.0, 5.3, 2.0), 923u) * 0.09;
  return 1.0 + (ns.size - 1.0) * exp(-0.5 * q - 0.25 * q * q) * exp(1.1 * n);
}
fn ns_line(p: vec3f, r: f32) -> NsLine {
  let m = ns.axis; let e = normalize(vec3f(m.z * m.x, m.z * m.y, -(m.x * m.x + m.y * m.y)) + vec3f(1e-9, 0.0, 0.0)); let f = cross(m, e);
  let mu = dot(p, m) / r; let s2 = max(1.0 - mu * mu, 1e-5); let L = r / s2; let er = p / r;
  let ph = atan2(dot(p, f), dot(p, e)) + ns.twist * mu * sqrt(max(1.0 - 1.0 / L, 0.0));      // the flare has twisted the lines
  let w = ns_patch(ph) - 1.0;
  // Toward the sides of the patch the lines get short and the plasma runs out.
  return NsLine(select((L - 1.0) / max(w, 1e-6) + 1.2 * sn_smooth(0.45, 0.12, w), 9.0, w < 0.12), L, ph, mu, w, s2 * sqrt(s2) / sqrt(1.0 + 3.0 * mu * mu), normalize(er * (3.0 * mu) - m));
}
// keV of an electron's turn there; how strongly light of the weak mode is scattered: as (energy / that)^2, over a floor, since a little of it turns into the strong mode and back.
fn ns_turning(r: f32, mu: f32) -> f32 { return 5.8 * ns.field * sqrt(1.0 + 3.0 * mu * mu) / (r * r * r); }
fn ns_weak(E: f32, ec: f32) -> f32 { return 0.0004 + min(sn_sq(E / ec), 1.0); }
// Opacity and heat of the plasma. Heat crosses the field by weak light from a core of one heat: T^4 = T0^4 (tau + 2/3) / (tau of the core + 2/3).
fn ns_plasma(f: NsLine, r: f32) -> vec2f {
  let l = f.L - 1.0; let t = ns.drift;
  let q = vec3f(f.ph * 5.5, l * 6.5, f.mu * 0.55 + t);
  let a = sn_fbm(q + sn_noise3(q * 0.6, 901u) * 0.35, 902u, 6u, 0.68);
  let b = sn_fbm(vec3f(f.ph * 23.0, l * 19.0, f.mu * 0.9 + 2.0 * t), 903u, 4u, 0.66);
  let c = sn_fbm(vec3f(f.ph * 4.0, l * 5.0, f.mu * 3.2 - t), 904u, 4u, 0.6);
  let load = exp(ns.thread * (1.05 * a + 0.38 * b + 0.45 * c));
  let al = ns.load * exp(-max(f.s - 0.55, 0.0) / ns.soft) * load; let dl = ns.soft * f.w * f.perp; let k = ns_weak(22.0, ns_turning(r, f.mu));
  let tau = al * k * dl * (1.0 + max(0.55 - f.s, 0.0) / ns.soft); let core = ns.load * load * k * dl * (1.0 + 0.45 / ns.soft);
  return vec2f(al, ns.core * pow((tau + 0.667) / (max(core, tau) + 0.667), 0.25) * exp(ns.thread * (0.055 * a + 0.05 * b)));
}

fn ns_bend(x: vec3f, K: f32) -> vec3f { let r2 = dot(x, x); return x * (K / (r2 * r2 * sqrt(r2))); }
// off: from the star's middle to the ray at its nearest, were it straight; way: the ray; back: how far before that it starts; away: the eye's distance; pix: angle of a pixel.
fn ns_ray(off: vec3f, way: vec3f, back: f32, away: f32, pix: f32, id: vec2u, ray: u32) -> NsSeen {
  let far = length(off) / sqrt(max(1.0 - 2.0 * ns.m / away, 0.01));         // the ray's true offset, which gravity keeps
  if (far > select(1.02 / sqrt(1.0 - 2.0 * ns.m), ns.reach + 1.0, ns.fire > 0.0)) { return NsSeen(vec3f(0.0), 1.0, 0.0); }
  var p = off - way * back; var r = length(p); let er = p / r;
  let side = way - er * dot(er, way);
  var v = er * (sign(dot(er, way)) * sqrt(max(1.0 - far * far * (1.0 - 2.0 * ns.m / r) / (r * r), 0.0))) + side * (far / (r * max(length(side), 1e-9)));
  let Lm = cross(p, v); let K = -3.0 * ns.m * dot(Lm, Lm);
  var tO = vec3f(1.0); var tX = vec3f(1.0); var c = vec3f(0.0); var hit = false; var gone = 0.0; var seen_at = 0.0;
  for (var k = 0u; k < 700u; k++) {
    let rv = dot(p, v) / r;
    if (r > max(ns.reach, 14.0) && rv > 0.0) { break; }
    var h = select(0.06 + 0.10 * (r - 1.0), 0.12 * r, r > 1.6);
    if (ns.fire > 0.0) {
      if (r > ns.reach) { h = select(2.0 * h, max(min(2.0 * h, r - ns.reach * 0.995), 0.02), rv < 0.0); }
      else { let f = ns_line(p, r); h = min(h, ns.step * select(clamp(0.10 * (f.s - 1.8) + 0.02, 0.02, 0.07 * r), clamp(0.5 * ns.soft * f.w * f.perp, 0.010, 0.045), f.s < 2.1)); }
    }
    if (k == 0u) { h *= ns_rnd(id, ray, 3u) * 0.9 + 0.1; }
    let a1 = ns_bend(p, K); let a2 = ns_bend(p + v * (0.5 * h), K); let a3 = ns_bend(p + v * (0.5 * h) + a1 * (0.25 * h * h), K); let a4 = ns_bend(p + v * h + a2 * (0.5 * h * h), K);
    var n = p + v * h + (a1 + a2 + a3) * (h * h / 6.0); let u = v + (a1 + a2 * 2.0 + a3 * 2.0 + a4) * (h / 6.0); var rn = length(n); var part = 1.0;
    if (rn < 1.0) {
      var lo = 0.0; var hi = 1.0; var X = n;
      for (var i = 0; i < 18; i++) { let z = 0.5 * (lo + hi); let z2 = z * z; let z3 = z2 * z; let A = 2.0 * z3 - 3.0 * z2 + 1.0; X = p * A + v * ((z3 - 2.0 * z2 + z) * h) + n * (1.0 - A) + u * ((z3 - z2) * h); if (dot(X, X) < 1.0) { hi = z; } else { lo = z; } }
      part = hi; n = X; hit = true; rn = 1.0;
    }
    let sv = length(v);
    if (ns.fire > 0.0 && min(r, rn) < ns.reach) {
      let x = mix(p, n, ns_rnd(id, ray, 20u + k)); let rx = max(length(x), 1.0001); let kk = -v / sv; let ds = h * part * sv; let f = ns_line(x, rx); let gs = sqrt(max(1.0 - 2.0 * ns.m / rx, 0.01));
      var AO = vec3f(0.0); var AX = vec3f(0.0); var SO = vec3f(0.0); var SX = vec3f(0.0); let cb = sn_sq(dot(kk, f.b));
      if (f.s < 3.2 && rx < 2.2 * ns.size) {
        let P = ns_plasma(f, rx);
        // Two kinds of light: one is scattered as sin^2 of its angle to the field; the other weakly, the more the farther out, so it leaves from deep hot layers at the feet and from high up at the top.
        if (P.x > 1e-3) {
          let L = ns_glow(P.y * gs) * 0.5; let ec = ns_turning(rx, f.mu); let x3 = P.x * vec3f(ns_weak(ns.keV.x, ec), ns_weak(ns.keV.y, ec), ns_weak(ns.keV.z, ec)); let o3 = vec3f(P.x * (0.01 + 0.99 * (1.0 - cb))) + x3;
          AO = o3; SO = o3 * L; AX = x3; SX = x3 * L;
        }
      }
      if (ns.halo > 0.0 && rx > 1.3) {
        // Electrons on the wider lines scatter each photon where its energy is that of their turn: low energies far out, high ones close in. They sit on the lines the flare loaded, so the halo is made of loops too.
        let sh = pow(1.0 + 3.0 * f.mu * f.mu, 1.0 / 6.0); let open = sn_smooth(0.02, 0.30, 1.0 - f.mu * f.mu); let ph = f.ph - 6.2831853 * floor(f.ph / 6.2831853 + 0.5); let beside = 0.12 + 0.88 * exp(-0.5 * sn_sq(ph / (1.35 * ns.span)));
        var J0 = 0.0; var nn = 0.0;
        for (var i = 0u; i < ns.points; i += max(ns.points / 12u, 1u)) { let e = ns_row(NS_SKIN + i).xyz - x; J0 += 1.0 / (dot(e, e) + 0.25); nn += 1.0; }
        J0 /= max(nn, 1.0);
        let str = exp(sn_fbm(vec3f(f.ph * 5.0, log(f.L) * 7.0, f.mu * 0.8 + ns.drift), 911u, 6u, 0.66) - 0.35);
        let at = ns.ring * sh; let g = log(vec3f(rx) / at) / (ns.wide * select(vec3f(0.9), vec3f(1.5), vec3f(rx) < at));
        let al = ns.halo * exp(-0.5 * g * g) / (2.5 * ns.wide * at) * (open * str * beside); let j = al * (0.75 * (1.0 + cb)) * ns_glow(ns.core * 0.36 * gs) * (J0 * 0.30);
        AO += al; SO += 0.5 * j; AX += al; SX += 0.5 * j;
      }
      let eO = exp(-min(AO * ds, vec3f(60.0))); let eX = exp(-min(AX * ds, vec3f(60.0)));
      c += tO * SO * (1.0 - eO) / max(AO, vec3f(1e-20)) + tX * SX * (1.0 - eX) / max(AX, vec3f(1e-20)); tO *= eO; tX *= eX;
      if (seen_at == 0.0 && tO.y + tX.y < 1.96) { seen_at = gone; }
      let left = tO + tX; if (left.x + left.y + left.z < 0.008) { hit = false; break; }
    }
    gone += h * part * sv; p = n; v = u; r = rn;
    if (hit) { break; }
  }
  var tr = 0.5 * (tO + tX);
  if (hit && tr.x + tr.y + tr.z > 0.004) {
    if (seen_at == 0.0) { seen_at = gone; }
    let ca = clamp(-dot(p, v), 0.0, 1.0); let q1 = sqrt(1.0 - 2.0 * ns.m); let kk = p * ca + (-v - p * ca) * q1;
    let g = 1.0 / sqrt(1.0 - ns.turn * ns.turn * (p.x * p.x + p.y * p.y)); let D = 1.0 / (g * (1.0 - ns.turn * (-p.y * kk.x + p.x * kk.y))); let mu = clamp(ca * D, 0.0, 1.0);
    var L = vec3f(0.0);
    // A picture that lasts longer than a small part of a turn shows the caps drawn out along their way.
    let turns = select(1u, 16u, ns.smear > 0.004);
    for (var i = 0u; i < turns; i++) {
      var X = p;
      if (turns > 1u) { let a = -6.2831853 * min(ns.smear, 1.0) * (f32(i) + 0.5) / f32(turns); X = vec3f(cos(a) * p.x - sin(a) * p.y, sin(a) * p.x + cos(a) * p.y, p.z); }
      var t4 = ns_heat4(X);
      if (ns.fire > 0.0 && ns.back > 0.0) {
        var e = 0.0;
        for (var j = 0u; j < ns.points; j++) { let x = ns_row(NS_SKIN + j).xyz - p; let e2 = dot(x, x) + 0.045; e += max(dot(x, p) / sqrt(e2) + 0.03, 0.0) / e2; }
        t4 += ns_four(ns.core * 0.42) * ns.back * (e / max(f32(ns.points), 1.0) + 0.0035);      // the last: light the halo sends back to every side
      }
      L += ns_glow(pow(t4, 0.25) * D * q1);
    }
    // An atmosphere of hydrogen a centimetre deep: darker toward the edge, more so for hard light; each band keeps its flux.
    c += L / f32(turns) * pow(vec3f(0.03 + 0.97 * mu), ns.edge) * (1.0 + 0.5 * ns.edge) * tr;
    if (ns.grid > 0.0) {
      let la = asin(clamp(p.z, -1.0, 1.0)) * 3.8197186; let lo = atan2(p.y, p.x) * 3.8197186; let line = pix * away * 4.0;
      let g1 = abs(la - floor(la + 0.5)); let g2 = abs(lo - floor(lo + 0.5)) * sqrt(max(1.0 - p.z * p.z, 1e-4));
      c += vec3f(0.55, 0.75, 1.0) * (ns.grid * max(sn_smooth(1.6 * line, 0.5 * line, g1), select(0.0, sn_smooth(1.6 * line, 0.5 * line, g2), abs(la) < 5.5)));
    }
    tr = vec3f(0.0);
  }
  return NsSeen(c, clamp((tr.x + tr.y + tr.z) / 3.0, 0.0, 1.0), seen_at);
}
// The star in a pixel. p: the pixel's place on the picture's plane, where the ray meets it (ahead); else d alone.
fn ns_look(b: Ball, p: vec2f, d: vec3f, ahead: bool, id: vec2u) -> NsSeen {
  ns_load();
  let away = b.dist / b.radius; var all_of = NsSeen(vec3f(0.0), 0.0, 0.0); var met = 0.0; let side = ns.rays; let count = side * side;
  for (var i = 0u; i < count; i++) {
    let o = (vec2f(f32(i % side) + ns_rnd(id, i, 1u), f32(i / side) + ns_rnd(id, i, 2u)) / f32(side) - 0.5) / view.focal;
    var way = d; var m = cross(d, b.dir);
    if (ahead) {
      let at = p + o; let len = length(vec3f(at, -1.0)); way = vec3f(at, -1.0) / len; m = cross(way, b.dir);
      if (b.ahead > 0.5) { let k = vec3f(b.at, -1.0); let q = at - b.at; m = vec3f(-q.y, q.x, q.x * k.y - q.y * k.x) / (len * length(k)); }
    }
    let ct = dot(way, b.dir);
    let seen = ns_ray(ns_own(cross(b.dir, m) * ct - b.dir * dot(m, m)) * away, ns_own(way), min(away * ct, 40.0), away, 1.0 / view.focal, id, i);
    all_of.light += seen.light; all_of.through += seen.through;
    if (seen.dist > 0.0) { all_of.dist += (seen.dist + away * ct - min(away * ct, 40.0)) * b.radius; met += 1.0; }
  }
  return NsSeen(all_of.light / f32(count), all_of.through / f32(count), all_of.dist / max(met, 1.0));
}
