// The moving surface of a river, a lake or a fall's pool: ripples that ride on the current in patches scattered through place and time, boils, lanes of wind, foam and the air beaten into the water.
// All of it is cloud/rivers-lakes (src/makers/ground/rivers/src/stretch.rs Skin::at, ripple.rs, makers/ground/rivers/src/water/foam.rs), number for number; tests/unit/river-skin.test.ts holds the two together. x: m on the place's own axes; fp: width of a pixel there, m.
// Its numbers stand in `tab` (src/kinds/planet/living/stream.ts, TAB): 0: side of the flow map, m, its points a side, its low corner; 1: roughness, wind, foam, usual depth; 2: usual speed, the wind's way (cosine, sine), paws;
// 3: sides of the four tiles of waves, m; 4: how long a patch of each lives, s; 5: gravity, seed of the tiles, seed of the skin, trim; 6: seconds, drops of a fall, side of the wide map, 0 the whole and 1 the usual care; 7: middle of the wide map, -, -;
// 8 to 23: light from water with air in it, by its share in sixteenths; 24 on: the drops, two rows each: lip x, y, half its width, its height; foot, speed at the lip, flow a metre, -.
const STREAM_DROPS = 24u;
// Its noise stands with the falling water's in ../mist.wgsl.
struct Skim { slope: vec2f, foam: f32, air: f32, spread: f32, lump: f32, rise: f32, high: f32 }   // high: height over the still level, m, ripples, boils and foam and all, from which the net of light is cast
struct Current { deep: f32, way: vec2f, rise: f32, foam: f32, air: f32, slack: f32, inside: f32, open: f32 }   // open: depth over the ground without its stones
struct Piece { w: f32, at: vec2f, turn: f32, own: u32 }
fn stream_bit(h: u32, k: u32) -> f32 { var q = stream_mul(h ^ stream_mul(k, 0x9e3779b9u), 0x85ebca6bu); q = stream_mul(q ^ (q >> 13u), 0xc2b2ae35u); return f32((q ^ (q >> 16u)) >> 8u) / 16777216.0; }
// The foam's own noise (foam.rs, noise.rs).
fn lace_hash(x: i32, y: i32, s: u32) -> u32 { let a = stream_mul(bitcast<u32>(y), 0x85EBCA77u); var h = stream_mul(bitcast<u32>(x), 0x9E3779B1u) ^ ((a << 13u) | (a >> 19u)) ^ stream_mul(s, 0x27D4EB2Fu); h = stream_mul(h ^ (h >> 15u), 0x2C1B3C6Du); h = stream_mul(h ^ (h >> 12u), 0x297A2D39u); return h ^ (h >> 15u); }
fn lace_lean(h: u32, p: vec2f) -> f32 { let a = f32(h >> 28u) * 0.39269908; return dot(vec2f(cos(a), sin(a)), p); }
fn lace_noise(p: vec2f, s: u32) -> f32 {
  let f = floor(p); let a = p - f; let c = vec2i(f); let u = stream_ease(a);
  let n0 = mix(lace_lean(lace_hash(c.x, c.y, s), a), lace_lean(lace_hash(c.x + 1, c.y, s), a - vec2f(1.0, 0.0)), u.x);
  let n1 = mix(lace_lean(lace_hash(c.x, c.y + 1, s), a - vec2f(0.0, 1.0)), lace_lean(lace_hash(c.x + 1, c.y + 1, s), a - vec2f(1.0, 1.0)), u.x);
  return 1.45 * mix(n0, n1, u.y);
}
fn stream_current(x: vec2f) -> Current {
  var o: Current;
  let u = (x - tab[0].zw) / tab[0].x;                // of the map's side
  let n = tab[0].y;
  let far = stream_wide((x - tab[7].xy) / tab[6].z + 0.5).xy;
  let k = min(min(u.x, u.y), (n - 1.0) / n - max(u.x, u.y));
  o.inside = smoothstep(0.01, 0.09, k);
  o.deep = tab[1].w; o.open = o.deep; o.way = far;
  if (k <= 0.0) { o.inside = 0.0; return o; }
  let a = stream_map(0u, u + 0.5 / n);
  let b = stream_map(1u, u + 0.5 / n);
  o.deep = mix(tab[1].w, a.x, o.inside); o.way = mix(far, a.yz, o.inside);
  o.rise = a.w * o.inside; o.foam = b.x * o.inside; o.air = b.y * o.inside; o.slack = b.z * o.inside; o.open = mix(tab[1].w, b.w, o.inside);
  return o;
}
// The four patches that hold a place now: corners of a simplex net in place and time (ripple.rs, patches). Each keeps one drift for its whole life.
fn stream_patches(x: vec2f, wide: f32, life: f32, seed: u32) -> array<Piece, 4> {
  var four: array<Piece, 4>;
  let a = vec3f(x / wide, tab[6].x / life);
  let s = (a.x + a.y + a.z) / 3.0;
  let c = floor(a + s);
  let q = a - c + (c.x + c.y + c.z) / 6.0;
  var o1 = vec3f(0.0); var o2 = vec3f(0.0);
  if (q.x >= q.y) { if (q.y >= q.z) { o1.x = 1.0; o2 = vec3f(1.0, 1.0, 0.0); } else if (q.x >= q.z) { o1.x = 1.0; o2 = vec3f(1.0, 0.0, 1.0); } else { o1.z = 1.0; o2 = vec3f(1.0, 0.0, 1.0); } }
  else if (q.y < q.z) { o1.z = 1.0; o2 = vec3f(0.0, 1.0, 1.0); } else if (q.x < q.z) { o1.y = 1.0; o2 = vec3f(0.0, 1.0, 1.0); } else { o1.y = 1.0; o2 = vec3f(1.0, 1.0, 0.0); }
  for (var n = 0u; n < 4u; n++) {
    var o = vec3f(0.0);
    if (n == 1u) { o = o1; } else if (n == 2u) { o = o2; } else if (n == 3u) { o = vec3f(1.0); }
    let d = q - o + f32(n) / 6.0;
    let w0 = max(0.5 - dot(d, d), 0.0);
    let w = w0 * w0 * w0 * 8.0 - tab[5].w;
    if (w0 <= 0.0 || w <= 0.0) { continue; }
    let i = vec3i(c + o);
    let h = stream_hash(i.x, i.y, i.z, seed);
    let v = stream_current(x - d.xy * wide).way;
    four[n] = Piece(w, d.xy * wide - v * (d.z * life), 6.2831853 * stream_bit(h, 1u), h);
  }
  return four;
}
// White share of a pixel for foam with `life` left, 0 to 1, and the lumps of its top (foam.rs, cover).
fn stream_lace(p: vec2f, life0: f32, fp: f32) -> vec2f {
  if (life0 <= 0.002) { return vec2f(0.0); }
  let x = p + 1.9 * vec2f(lace_noise(p / 13.0, 93u), lace_noise(p / 13.0, 94u));
  let a = stream_foam(x / 7.3, fp / 7.3);
  let near = clamp((0.22 - fp) * 6.0, 0.0, 1.0);
  var l = 31.0; var k = 0.75 * clamp((fp - 0.22) * 4.0, 0.0, 1.0); var cs = vec2f(0.6, 0.8);
  if (near > 0.0) { l = 0.83; k = 0.20 * near; cs = vec2f(0.8, 0.6); }
  var b = vec3f(0.5, 0.33, 0.0);
  if (k > 0.0) { b = stream_foam(vec2f(cs.x * x.x - cs.y * x.y, cs.y * x.x + cs.x * x.y) / l, fp / l); }
  let u = a.x + k * (b.x - 0.5);
  let spread = max(a.y - a.x * a.x, 0.0) + k * k * max(b.y - b.x * b.x, 0.0) + 2e-5;
  var life = life0;
  if (fp > 0.1) { life = clamp(life0 + 0.9 * life0 * (1.0 - life0) * (0.55 * lace_noise(x / 9.7, 91u) + 0.45 * lace_noise(x / 3.9, 92u)), 0.0, 1.0); }
  var e = life;
  if (k > 0.0 && life < 0.5 * k) { e = sqrt(2.0 * k * life) - 0.5 * k; } else if (k > 0.0 && life > 1.0 - 0.5 * k) { e = 1.0 + 0.5 * k - sqrt(2.0 * k * max(1.0 - life, 0.0)); }
  return vec2f(clamp((e - u) / sqrt(12.0 * spread) + 0.5, 0.0, 1.0), a.z + 0.6 * select(k, near, near > 0.0) * b.z);
}
// Foam and air beaten in where falling water lands (waters.rs, churn).
fn stream_churn(x: vec2f) -> vec2f {
  var o = vec2f(0.0);
  let n = u32(tab[6].y);
  if (n == 0u) { return o; }
  for (var i = 0u; i < n; i++) {
    let a = tab[STREAM_DROPS + 2u * i]; let b = tab[STREAM_DROPS + 2u * i + 1u];
    if (x.x < a.x - 0.2) { continue; }
    let f = a.w - b.x; let lx = a.x + b.y * sqrt(2.0 * f / tab[5].x); let dy = max(abs(x.y - a.y) - a.z, 0.0);
    let r = length(vec2f(x.x - lx, dy)); let s = 0.5 + 0.09 * f;
    o.x += 1.1 * exp(-r / (2.6 * s + 1.2)) + select(0.0, 0.5 * exp(-abs(x.x - lx) / (6.0 * s) - dy / s), x.x > lx);
    let q = r / (1.7 * s); o.y += exp(-q * q);
  }
  return min(o, vec2f(0.96, 1.0));
}
fn stream_look(x: vec2f, fp: f32) -> Skim {
  var o: Skim;
  let c = stream_current(x);
  let sp = length(c.way);
  o.rise = c.rise; o.high = c.rise;
  if (c.deep < 1e-3 && c.inside > 0.5) { return o; }
  if (c.inside > 0.0) {
    // The steady waves' own slope.
    let e = tab[0].x / tab[0].y;
    o.slope = vec2f(stream_current(x + vec2f(e, 0.0)).rise - stream_current(x - vec2f(e, 0.0)).rise, stream_current(x + vec2f(0.0, e)).rise - stream_current(x - vec2f(0.0, e)).rise) / (2.0 * e);
  }
  let beaten = stream_churn(x);
  let foam0 = min(c.foam * tab[1].z + beaten.x, 1.0);
  o.air = min(c.air * tab[1].z + beaten.y, 1.0);
  let seed = u32(tab[5].z);
  // Boils: water that has come up from the bed spreads and lies smooth, with a ruffled rim.
  var calm = 1.0;
  if (tab[1].w > 0.7 && sp > 0.25) {
    let sc = 1.1 * tab[1].w;
    var all = 1e-9; var sum = 0.0; var up = 0.0;
    let p = stream_patches(x, 1.9 * sc, clamp(2.2 * sc / max(sp, 0.3), 1.0, 9.0), seed + 700u);
    for (var n = 0u; n < 4u; n++) {
      if (p[n].w <= 0.0) { continue; }
      all += p[n].w;
      if (stream_bit(p[n].own, 8u) >= 0.7) { continue; }
      let r = length(p[n].at - sc * (vec2f(stream_bit(p[n].own, 6u), stream_bit(p[n].own, 7u)) - 0.5)) / (sc * (0.45 + 0.55 * stream_bit(p[n].own, 5u)));
      let q = (r - 1.0) / 0.22;
      sum += p[n].w * (1.1 * exp(-q * q) - 0.75 * (1.0 - smoothstep(0.6, 1.0, r)));
      up += p[n].w * (0.6 * (1.0 - smoothstep(0.0, 1.0, r)) - 0.5 * exp(-q * q));
    }
    calm = max(1.0 + sum / all * smoothstep(0.3, 0.9, sp), 0.12);
    o.high += up / all * 0.05 * sp * sp / tab[5].x;
  }
  let torn = smoothstep(0.10, 0.42, sp) * pow(max(sp, 1e-6), 0.85) * tab[1].x * (1.0 - 0.55 * c.slack) * calm + 1.6 * o.air;
  var gust = 0.0;
  if (tab[1].y > 0.0) {
    let p = x.x * tab[2].y + x.y * tab[2].z; let r = x.y * tab[2].y - x.x * tab[2].z;
    let g = clamp(0.5 + tab[2].w * (0.9 * stream_noise(vec2f(p / 60.0, r / 22.0), seed + 801u) + 0.5 * stream_noise(vec2f(p / 17.0, r / 8.0), seed + 802u) + 0.35 * stream_noise(vec2f(p / 190.0, r / 6.0), seed + 803u)), 0.0, 1.0);
    gust = tab[1].y * g * sqrt(g);
  }
  var by_stream = array<f32, 4>(0.050, 0.070, 0.045, 0.016); var by_wind = array<f32, 4>(0.004, 0.016, 0.034, 0.040);
  for (var b = 0u; b < 4u; b++) {
    let side = tab[3][b];
    let raw = length(vec2f(by_stream[b] * torn, by_wind[b] * gust)) * smoothstep(0.0, 0.10 * side, c.deep);
    let amp = 0.24 * tanh(raw / 0.24);
    if (amp < 1e-4) { continue; }
    if (tab[6].w > 0.0 && amp < 0.006) { o.spread += amp * amp; continue; }
    let f = smoothstep(1.6, 3.6, side / 11.0 / fp);
    if (f > 0.0) {
      let p = stream_patches(x, 0.62 * side, tab[4][b], u32(tab[5].y) + b * 131u);
      var r = vec3f(0.0); var s2 = 1e-12;
      for (var n = 0u; n < 4u; n++) {
        if (p[n].w <= 0.0) { continue; }
        let cs = vec2f(cos(p[n].turn), sin(p[n].turn)); let q = p[n].at;
        let v = stream_tile(b, (vec2f(dot(q, cs), q.y * cs.x - q.x * cs.y)) / side + vec2f(stream_bit(p[n].own, 2u), stream_bit(p[n].own, 3u)));
        r += p[n].w * vec3f(v.x, v.y * cs.x - v.z * cs.y, v.y * cs.y + v.z * cs.x);
        s2 += p[n].w * p[n].w;
      }
      r /= sqrt(s2);
      // Crests are sharper than troughs: the slope of the old height's second term.
      let crest = r.x / (side / 6.2831853 / 9.0);
      let more = select(0.0, 0.36 * crest * amp / 0.24, crest * crest < 4.0);
      o.slope += f * amp * (1.0 + more) * r.yz;
      o.high += f * amp * (r.x + 0.18 * side / 6.2831853 / 9.0 * clamp(crest * crest - 1.0, -1.0, 3.0) * amp / 0.24);
    }
    o.spread += (1.0 - f * f) * amp * amp;
  }
  if (foam0 > 0.004) {
    var white = vec2f(0.0); var all = 1e-9;
    let p = stream_patches(x, 2.4, clamp(2.6 / max(sp, 0.25), 0.8, 8.0), seed + 900u);
    for (var n = 0u; n < 4u; n++) {
      if (p[n].w <= 0.0) { continue; }
      let cs = vec2f(cos(p[n].turn), sin(p[n].turn)); let q = p[n].at; let w = p[n].w * p[n].w;
      white += w * stream_lace(vec2f(dot(q, cs) + 91.0 * stream_bit(p[n].own, 2u), q.y * cs.x - q.x * cs.y + 87.0 * stream_bit(p[n].own, 3u)), foam0, fp);
      all += w;
    }
    o.foam = white.x / all; o.lump = white.y / all;
    o.high += o.foam * smoothstep(0.35, 0.95, foam0) * (0.012 + 0.016 * o.lump) * (1.0 - smoothstep(0.01, 0.06, fp));
  }
  return o;
}
