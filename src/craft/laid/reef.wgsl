// Living and dead surfaces under water: living-ground/draw/src/sea.rs `dress` of cloud/reef-life, line by line, three of its sixteen bands. A base that reflects, two pigments that take light out by their amounts, and a glow:
// the share of blue light that it gives back as green or red is counted as in white light. Words after the kind: base 3, pigments 3 and 3, glow 3, thin, mirror, rough, f0, bump, fine, skin (src/reef/reef.ts).
struct ReefCells { a: f32, b: f32, w: vec3f, id: f32 }
fn reef_hash(q: vec3f, s: u32) -> f32 {
  var h = (bitcast<u32>(i32(q.x)) * 0x8da6b343u) ^ (bitcast<u32>(i32(q.y)) * 0xd8163841u) ^ (bitcast<u32>(i32(q.z)) * 0xcb1ab31fu) ^ (s * 0x9E3779B1u);
  h = (h ^ (h >> 15u)) * 0x2c1b3c6du;
  h = (h ^ (h >> 12u)) * 0x297a2d39u;
  return f32((h ^ (h >> 15u)) >> 8u) / 16777216.0;
}
fn reef_cells(p: vec3f) -> ReefCells {
  let c = floor(p);
  var o = ReefCells(9.0, 9.0, vec3f(0.0), 0.0);
  for (var k = 0; k < 27; k++) {
    let q = c + vec3f(f32(k % 3 - 1), f32((k / 3) % 3 - 1), f32(k / 9 - 1));
    let d = q + 0.12 + 0.76 * vec3f(reef_hash(q, 1u), reef_hash(q, 2u), reef_hash(q, 3u)) - p;
    let l = dot(d, d);
    if (l < o.a) { o.b = o.a; o.a = l; o.w = d; o.id = reef_hash(q, 4u); } else if (l < o.b) { o.b = l; }
  }
  o.a = sqrt(o.a);
  o.b = sqrt(o.b);
  return o;
}
fn reef_three(p: vec3f) -> vec3f { return vec3f(old_noise(p), old_noise(p + vec3f(31.3, 7.7, 3.1)), old_noise(p + vec3f(2.9, 18.1, 45.7))); }
// much: amounts of its two pigments and of its glow. p: where on the place's axes, m.
fn reef_matter(o: u32, much: vec3f, uv: vec2f, p: vec3f, n0: vec3f, fp: f32) -> Matter {
  let fine = old_f(o + 18u);
  let bump = old_f(o + 17u);
  let skin = u32(old_f(o + 19u));
  let half = old_f(o + 13u);
  let q = p * fine;
  let see = old_smooth(1.6, 0.35, fp * fine);
  var d1 = much.x;
  var d2 = much.y;
  var n = n0;
  var base = 1.0;
  var rough = old_f(o + 15u);
  switch skin {
    // Turf and fuzz: no clean surface at all.
    case 2u: {
      let g = old_fbm(q, 3);
      n = normalize(n + (reef_three(q * 2.3) * 0.8 + reef_three(q) * 0.7) * (bump * see));
      let k = old_fbm(p * (fine * 0.11), 4);
      d2 *= max(1.0 + 0.9 * k + 0.6 * g * see, 0.05);
      d1 *= max(1.0 - 0.5 * k, 0.1);
      base *= 1.0 + 0.25 * g * see;
    }
    // Ribs along a blade.
    case 3u: {
      let f = abs(fract(uv.x * fine) - 0.5) * 2.0;
      d1 *= 1.0 + 0.25 * old_smooth(0.6, 1.0, f) + 0.25 * old_noise(vec3f(uv.x * 5.0, uv.y * 9.0, 1.0));
      n = normalize(n + old_basis(n).a * (bump * (f - 0.5)));
    }
    // Cups too small to be drawn as shapes: pits with a raised rim, dark inside.
    case 4u: {
      let c = reef_cells(q);
      let e = c.w - n * dot(c.w, n);
      let pit = old_smooth(0.42, 0.18, c.a);
      let rim = old_smooth(0.18, 0.36, c.a) * old_smooth(0.62, 0.46, c.a);
      n = normalize(n + e * (bump * see * (rim * 1.4 - pit * 1.2) / max(length(e), 1e-4)));
      d1 *= 1.0 + see * (0.75 * pit - 0.45 * rim) + 0.15 * (c.id - 0.5) * see;
      base *= 1.0 - 0.30 * pit * see;
      d1 *= 1.0 + 0.22 * old_fbm(p * 13.0, 3);
    }
    // Sand: grains of quartz, shell and coral, some dark.
    case 5u: {
      let g = old_noise(q) * see;
      let k = reef_hash(floor(q * 1.7), 3u);
      base *= 1.0 + 0.16 * g + 0.30 * (k - 0.5) * see;
      d2 *= 1.0 + 0.9 * old_fbm(p * 3.1, 4) + select(0.0, 5.0 * see, k > 0.93);
      n = normalize(n + reef_three(q) * (bump * see));
    }
    // Cover seen from far: shares of two kinds over a base, mixed as areas.
    case 6u: {
      let g = old_fbm(q, 4);
      d1 = min(d1 * (1.0 + 0.5 * g * see), 1.0);
      let all = min(d1 + d2, 1.0);
      base *= 1.0 + 0.20 * g * see * all;
      n = normalize(n + reef_three(q) * (bump * see * all));
    }
    default: {
      let g = old_fbm(q, 4);
      n = normalize(n + reef_three(q) * (bump * see) + reef_three(q * 2.7) * (bump * 0.6 * old_smooth(1.6, 0.35, fp * fine * 2.7)));
      d1 *= 1.0 + 0.30 * g * see + 0.20 * old_fbm(p * (fine * 0.09), 3);
      base *= 1.0 + 0.10 * g * see;
    }
  }
  if (dot(n, n0) < 0.05) { n = normalize(n + n0 * (0.05 - dot(n, n0))); }
  d1 = max(d1, 0.0);
  d2 = max(d2, 0.0);
  let taken = d1 * old_v(o + 4u) + d2 * old_v(o + 7u);
  var refl = min(old_v(o + 1u) * base, vec3f(0.92)) * exp(-taken);
  if (skin == 6u) {
    let a = min(d1, 1.0);
    let b = min(d2, 1.0 - a);
    refl = old_v(o + 1u) * base * (vec3f(1.0 - a - b) + a * exp(-old_v(o + 4u)) + b * exp(-old_v(o + 7u)));
  }
  let mir = old_f(o + 14u);
  let cream = mir * (0.35 + 0.65 * exp(-(d1 * 0.5 * old_v(o + 4u) + d2 * old_v(o + 7u)))) * exp(-(d2 * 0.6 * old_v(o + 7u)));
  refl = refl * (1.0 - half * 0.75) * (1.0 - min(mir, 0.95)) + cream + much.z * old_v(o + 10u);
  let through = half * exp(-0.75 * taken);
  let f0 = old_f(o + 16u);
  let m = OldMat(4u, 0u, 0u, refl, through, rough, f0, 0.0, 0.0, 0.0, 0.0, 0.0, vec3f(0.0));
  return old_matter(m, Dressed(refl, through, n, rough), vec3f(0.0));
}
