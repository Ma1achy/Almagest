// Saturn's rings at middle distance: structure.py of cloud/rings-ice-2, line by line. Wakes of the moons and their wavy gap edges, a bending wave, propellers, tall clumps, straw,
// spokes. Lengths in km. Every feature follows from a place, a size and a seed; nothing is stored. A place is told in two parts, a base and what is added to it (km out, km
// along), for steps of a hundred metres at 136,000 km are lost in one number.
struct RingAt { r: f32, dr: f32, phi: f32, dl: f32 }
// Added to the radius that is read; added to the log of the depth; height of the sheet; depth of floating dust.
struct RingForm { shift: f32, deep: f32, high: f32, dust: f32 }

const RING_KM = 60268.0;       // Saturn's equator
const RING_B = 117500.0;       // outer edge of the B ring in the maker of the rows (117,570 is the mean of the two-lobed edge)
const RING_TURN = 6.2831853;

fn form_wrap(a: f32) -> f32 { return a - RING_TURN * floor((a + 3.14159265) / RING_TURN); }
// ring_noise at x + dx, y + dy.
fn form_noise(x: f32, dx: f32, y: f32, dy: f32, s: i32) -> f32 {
  var f = x - floor(x) + dx;
  var g = y - floor(y) + dy;
  let i = i32(floor(x)) + i32(floor(f));
  let j = i32(floor(y)) + i32(floor(g));
  f -= floor(f);
  g -= floor(g);
  f = f * f * f * (f * (6.0 * f - 15.0) + 10.0);
  g = g * g * g * (g * (6.0 * g - 15.0) + 10.0);
  return mix(mix(ring_hash(i, j, s), ring_hash(i + 1, j, s), f), mix(ring_hash(i, j + 1, s), ring_hash(i + 1, j + 1, s), f), g) * 2.0 - 1.0;
}
fn form_soft(x: f32) -> f32 { let t = clamp(x, 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }

// Log of the depth and height round a buried moonlet: x outward, y along the orbit. The inner arm runs ahead, the outer one trails. The arms differ in length, depth and reach, the
// body is off centre between them (Seiler and others 2018), and the passing moonlet leaves ripples 3 pi x distance long.
fn form_propeller(x: f32, y: f32, h: f32, k: i32) -> vec2f {
  let s = select(-1.0, 1.0, x > 0.0);
  let X = abs(x);
  let m = select(41, 21, s > 0.0);
  let u = ring_hash(k, m, 811);
  let v = ring_hash(k, m, 812);
  let w = ring_hash(k, m, 813);
  var q = 0.0;
  let e = form_soft((2.6 * h - y * s) / (4.5 * h));
  if (e > 0.0) {
    let Y = max(-y * s, 0.0) + 0.5 * h;
    let n = 1.0 + 0.16 * ring_noise(Y / (9.0 * h), 0.5, 821 + k, 0) + 0.10 * ring_noise(Y / (2.6 * h), 0.5, 822 + k, 0);
    let c = (1.7 + 0.5 * u) * h * n;
    let W = (0.70 + 0.45 * v) * h * (0.45 + 0.55 * min(Y / (8.0 * h), 1.0)) * n;
    let L = (130.0 + 190.0 * w) * h;
    q -= e * (2.1 + u) * exp(-Y / L) * exp(-sq((X - c) / W));
    q += e * (0.75 + 0.4 * v) * exp(-Y / (1.7 * L)) * exp(-sq((X - 3.7 * h * n) / (0.75 * h))) + e * 0.5 * exp(-Y / (0.6 * L)) * exp(-sq((X - 0.35 * h) / (0.5 * h)));
    let D = max(X, 1.6 * h);
    q += e * 0.55 * exp(-Y / (60.0 * h)) * sin(2.0 * Y / (3.0 * D) * 2.2 + 6.0 * u) * exp(-sq((X - 4.2 * h) / (2.2 * h)));
  }
  let f = 1.0 + 0.5 * ring_noise(x / h * 1.3, y / h * 0.8, 823 + k, 0);
  let b = exp(-(x * x + sq(y / (1.8 + 1.4 * u))) / (h * h) * f);
  return vec2f(q + 1.3 * b, 0.7 * h * exp(-(x * x + sq(y / 6.0)) / sq(1.3 * h)));
}

// What lifts the sheet: moons, wave, propellers, the edge of the B ring. Heights alone are asked for along the way to the sun.
fn form_high(at: RingAt, w: f32) -> RingForm {
  let r = at.r + at.dr;
  let turn = at.dl / at.r;
  var o = RingForm(0.0, 0.0, 0.0, 0.0);
  // A passing moon lifts the orbits: streamlines swing 3 pi x distance long, bunching as they shear. Orbit, half width of the lane, mass over the planet's, longitude: Pan, Daphnis.
  for (var m = 0; m < 2; m++) {
    let moon = array<vec4f, 2>(vec4f(133584.0, 161.0, 8.7e-12, 1.02), vec4f(136505.0, 17.5, 1.36e-13, 0.90))[m];
    let x = at.r - moon.x + at.dr;
    let D = abs(x);
    let way = select(1.0, -1.0, x > 0.0);
    if (D > 14.0 * moon.y + 30.0 || D < 0.5 * moon.y) { continue; }
    // km since the meeting; the inside runs ahead.
    let y = (form_wrap(at.phi - moon.w) + turn) * moon.x * way;
    if (y <= 0.0) { continue; }
    let D1 = max(D, moon.y * 0.93);
    let ps = 2.0 * y / (3.0 * D1);
    let cy = ps / RING_TURN;
    if (cy > 12.0 || (cy > 2.0 && 3.0 * 3.14159265 * D1 / max(ps, 1.0) < 1.2 * w)) { continue; }
    let A = 2.24 * moon.z * sq(moon.x / D1) * moon.x * select(1.0, 2.2, m == 1);
    let f = exp(-sq(cy / 5.0)) * min(cy * 6.0, 1.0);
    let g = -f * A / D1 * (2.0 * sin(ps) + ps * cos(ps));
    o.shift += A * f * sin(ps) * way;
    o.deep -= log(max(1.0 + clamp(g, -0.8, 3.0), 0.2)) * min(1.0, 2.5 * moon.y / D1 + 0.3);
    if (m == 1) { o.high += exp(-max(D - moon.y, 0.0) / 7.0) * sq(max(sin(ps + 0.9), 0.0)) * f; }
  }
  // The bending wave of Mimas, four arms: runs inward, its length 1500 over the distance.
  let b = 131900.0 - at.r - at.dr;
  if (b > 0.0 && b < 520.0 && 1500.0 / max(b, 20.0) > 1.5 * w) { o.high += 0.45 * exp(-sq(b / 130.0)) * min(b / 22.0, 1.0) * sin(3.14159265 * b * b / 1500.0 + 4.0 * at.phi + 4.0 * turn); }
  // The large propellers of the outer A ring: orbit, longitude, Hill radius of the body (Bleriot .615, Earhart .37: Tiscareno 2010).
  if (r > 132500.0 && r < 136450.0) {
    for (var m = 0; m < 5; m++) {
      let p = array<vec3f, 5>(vec3f(134912.0, 0.93, 0.615), vec3f(133797.0, 0.985, 0.37), vec3f(134340.0, 0.87, 0.30), vec3f(135660.0, 0.96, 0.33), vec3f(134050.0, 0.915, 0.25))[m];
      let x = at.r - p.x + at.dr;
      if (abs(x) > 9.0 * p.z || w > 6.0 * p.z) { continue; }
      let y = (form_wrap(at.phi - p.y) + turn) * p.x;
      if (abs(y) > 2200.0 * p.z) { continue; }
      let a = form_propeller(x, y, p.z, m);
      o.deep += a.x * min(1.0, 1.2 * p.z / w);
      o.high += a.y;
    }
  }
  // Belts of small ones: one seat every 3 x 60 km, body 30 to 120 m.
  if (w < 0.35 && r > 126750.0 && r < 132000.0) {
    let R = at.r / 3.0;
    let P = at.phi * 2150.0;
    let fr = R - floor(R) + at.dr / 3.0;
    let fp = P - floor(P) + turn * 2150.0;
    let i = i32(floor(R)) + i32(floor(fr));
    let j = i32(floor(P)) + i32(floor(fp));
    for (var k = -1; k < 2; k++) {
      if (ring_hash(i, j + k, 501) > 0.4) { continue; }
      let c = ring_hash(i, j + k, 502);
      let a = form_propeller((fr - floor(fr) - 0.25 - 0.5 * ring_hash(i, j + k, 503)) * 3.0, (fp - floor(fp) - f32(k) - ring_hash(i, j + k, 504)) * 60.0, 0.03 + 0.09 * c * c * c, (i * 31 + j + k) & 1023);
      o.deep += a.x;
      o.high += a.y;
    }
  }
  // Outer edge of the B ring: two broad lobes, and tall heaps along part of it.
  let x = RING_B - at.r - at.dr;
  if (x > -400.0 && x < 1200.0) {
    let lobes = (38.0 * cos(2.0 * (at.phi + turn - 0.55)) + 9.0 * ring_noise((at.phi + turn) * 40.0, 1.5, 611, 0)) * exp(-max(x, 0.0) / 500.0);
    o.shift -= lobes;
    let e = x + lobes;
    if (e > -4.0 && e < 60.0 && w < 40.0) {
      let L = at.phi * RING_B;
      let l = turn * RING_B;
      let g = form_noise(L / 260.0, l / 260.0, 0.5, 0.0, 616);
      let v = max(form_noise(L / 34.0, l / 34.0, e / 40.0, 0.0, 613) * 0.65 + form_noise(L / 12.0, l / 12.0, e / 14.0, 0.0, 614) * 0.55 + 0.12 + 0.35 * g, 0.0);
      let on = clamp(1.5 * form_noise(L / 9000.0, l / 9000.0, 0.5, 0.0, 612) + 0.75, 0.0, 1.0) * form_soft((e + 1.5) / 4.0);
      o.high += 3.1 * on * pow(v, 1.25) * (1.0 + 0.3 * form_noise(L / 5.0, l / 5.0, e / 6.0, 0.0, 615)) * exp(-max(e, 0.0) / (8.0 + 4.0 * g));
      o.deep += on * (0.9 * v - 0.1) * exp(-max(e, 0.0) / 14.0);
    }
  }
  return o;
}
fn ring_form(at: RingAt, w: f32) -> RingForm {
  var o = form_high(at, w);
  let r = at.r + at.dr;
  let phi = at.phi + at.dl / at.r;
  // Straw: loose bunches, km wide, drawn out and leaning; strong in the troughs of the great waves.
  if (w < 6.0 && r > 122100.0 && r < 136700.0) {
    var s = 0.22;
    for (var m = 0; m < 3; m++) {
      let c = array<vec2f, 3>(vec2f(125270.0, 190.0), vec2f(132300.0, 260.0), vec2f(134260.0, 170.0))[m];
      let u = r - c.x;
      if (u > -25.0) { s += 1.3 * exp(-sq(u / c.y)) * min((u + 25.0) / 50.0, 1.0); }
    }
    let L = phi * r;
    let a = r * 0.94 + L * 0.34;
    let b = L * 0.94 - r * 0.34;
    var v = 0.0;
    for (var m = 0; m < 4; m++) {
      let c = array<vec3f, 4>(vec3f(3.1, 9.0, 0.8), vec3f(1.35, 8.0, 0.75), vec3f(0.62, 7.0, 0.55), vec3f(0.29, 6.0, 0.4))[m];
      let f = clamp(c.x / (1.4 * w) - 0.5, 0.0, 1.0);
      if (f > 0.0) { v += f * ring_noise(a / c.x, b / (c.x * c.y), 620 + m, 0) * c.z; }
    }
    o.deep += min(s, 1.3) * v * 0.55 - 0.02;
  }
  // Spokes: fine dust lifted off the B ring; radial at birth, then sheared.
  if (r > 99000.0 && r < 113500.0) {
    let u = phi / RING_TURN * 46.0;
    let j = i32(floor(u));
    let om = RING_TURN / 10.66 * (pow(112300.0 / r, 1.5) - 1.0);
    for (var b = -1; b < 2; b++) {
      let k = (((j + b) % 46) + 46) % 46;
      if (ring_hash(k, 3, 701) > 0.6 || ring_noise(f32(k) * 0.19, 0.5, 702, 0) < -0.15) { continue; }
      let age = 2.6 * ring_hash(k, 4, 701);
      let lo = 100500.0 + 5000.0 * ring_hash(k, 5, 701);
      let hi = 107500.0 + 5500.0 * ring_hash(k, 6, 701);
      let c = (f32(j + b) + 0.5 + 0.4 * (ring_hash(k, 7, 701) - 0.5)) / 46.0 * RING_TURN - age * om * 0.55;
      let d = form_wrap(phi - c) * r;
      let W = (800.0 + 1300.0 * ring_hash(k, 8, 701)) * (0.5 + max((hi - r) / (hi - lo), 0.0) * 0.9);
      let e = (r - lo) / (hi - lo);
      let g = exp(-sq(d / W) * (1.0 + 0.5 * ring_noise(r / 900.0, d / 700.0 + 9.0 * f32(k), 703, 0))) * clamp(e * 5.0, 0.0, 1.0) * clamp((1.0 - e) * 3.0, 0.0, 1.0);
      o.dust += 0.055 * sqrt(ring_hash(k, 9, 701)) * g * (1.0 + 0.45 * ring_noise(d / 240.0, r / 3300.0, 704, 0) + 0.3 * ring_noise(d / 90.0, r / 1700.0, 705, 0));
    }
    o.dust = max(o.dust, 0.0);
  }
  return o;
}
// Where the sheet has heights worth a shadow search.
fn form_tall(r: f32) -> bool { return (r > RING_B - 1500.0 && r < RING_B + 700.0) || (r > 136300.0 && r < 136700.0) || (r > 131400.0 && r < 132100.0) || (r > 133300.0 && r < 136000.0); }
// Slope light and cast shadow of the lifted sheet: factor on sunlight for a sheet of middling depth. s: to the sun, on the ring's axes; z0: height here.
fn ring_relief(r: f32, phi: f32, w: f32, s: vec3f, z0: f32) -> f32 {
  let e = max(0.5 * w, 0.15);
  let c = cos(phi);
  let q = sin(phi);
  let sr = s.x * c + s.y * q;
  let sp = s.y * c - s.x * q;
  let up = select(-1.0, 1.0, s.z > 0.0);
  let zr = (form_high(RingAt(r, e, phi, 0.0), w).high - form_high(RingAt(r, -e, phi, 0.0), w).high) / (2.0 * e);
  let zp = (form_high(RingAt(r, 0.0, phi, e), w).high - form_high(RingAt(r, 0.0, phi, -e), w).high) / (2.0 * e);
  let m = (abs(s.z) - (zr * sr + zp * sp) * up) / max(abs(s.z), 1e-3);
  let k = 1.0 + 0.55 * (clamp(m, 0.0, 3.0) - 1.0);
  let hs = length(vec2f(sr, sp));
  let ta = abs(s.z) / max(hs, 1e-6);
  var S = 1.0;
  if (ta < 0.35) {
    // Walk toward the sun; the highest crest is 4 km.
    let lim = 4.0 / ta;
    let ur = sr / hs;
    let ul = sp / hs;
    var d = max(0.5 * w, 0.3);
    for (var i = 0; i < 48 && d <= lim; i++) {
      let z = form_high(RingAt(r, d * ur, phi, d * ul), w).high;
      let b = ((z - z0) * up - d * ta) / max(0.06 + 0.15 * d * ta, 0.02);
      if (b > 0.0) { S = min(S, 1.0 - 0.93 * min(b, 1.0)); }
      d = 1.13 * d + 0.25 * w;
    }
    // Narrow crests at known edges would slip between steps: look at each edge itself.
    for (var n = 0; n < 3; n++) {
      let rb = array<f32, 3>(RING_B + 38.0 * cos(2.0 * (phi - 0.55)), 136487.5, 136522.5)[n];
      if (abs(rb - r) > lim + 30.0) { continue; }
      for (var i = 0; i < select(14, 22, n == 0); i++) {
        // The two places on the way that lie `x` farther out than here.
        let x = rb - r + select((f32(i) - 6.5) * 1.1, 13.0 - 1.6 * f32(i), n == 0);
        let D = r * r * ur * ur + x * (2.0 * r + x);
        if (D < 0.0) { continue; }
        let far = -r * ur - sqrt(D) * select(-1.0, 1.0, ur > 0.0);
        let near = -x * (2.0 * r + x) / far;
        for (var g = 0; g < 2; g++) {
          let t = select(far, near, g == 0);
          if (!(t >= 0.2 && t <= lim)) { continue; }
          let z = form_high(RingAt(r, x, phi, r * atan2(t * ul, r + t * ur)), max(w * 0.3, 0.3)).high * up;
          let b = (z - z0 * up - t * ta) / (0.05 + 0.05 * t * ta);
          if (b > 0.0) { S = min(S, 1.0 - 0.93 * min(b, 1.0)); }
        }
      }
    }
  }
  return k * S;
}
