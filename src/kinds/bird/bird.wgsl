// A bird: one net for a loop of its motion. What a job made (src/fauna/birds.ts): head, feathers, two words a corner, the places of corners that keep still, then those of the
// others moment by moment. Patterns are laws on each feather's own face (birds/src/draw.rs, cloud/birds 8f97d1fe): no pictures.
const BIRD_HEAD = 8u;
const FEATHER = 11u;
const COATS = 11u;   // six feathers, five stacks: engine/matter/feather.ts
fn bird_at(o: u32, wide: f32) -> vec3f {
  let a = unpack2x16snorm(pool[o]);
  return wide * vec3f(a, unpack2x16snorm(pool[o + 1u]).x);
}
fn bird_way(o: u32) -> vec3f { return unfolded(unpack4x8snorm(pool[o + 1u]).zw); }
fn bird_pose(it: Head, piece: u32, v: u32) -> Vertex {
  let b = bird_read(it.row);
  let size = arrived(it, it.at, b.halves.x, b.seen, b.own);
  if (it.level == 0u) {
    // A body from its row, until a job has grown the rest.
    let d = ball_corner(v, 1u);
    return Vertex(size * (vec3f(0.0, 0.0, b.lift) + d * b.halves), d, vec2f(0.0), 0u, 0.0, b.own);
  }
  let m = it.made;
  let still = pool[m + 1u];
  let wide = bitcast<f32>(pool[m + 6u]);
  let c = m + pool[m + 3u] + 2u * v;
  let uv = 2.0 * unpack2x16snorm(pool[c]);
  var p: vec3f;
  var n: vec3f;
  if (v < still) {
    let o = m + pool[m + 4u] + 2u * v;
    p = bird_at(o, wide);
    n = bird_way(o);
  } else {
    let frames = pool[m];
    let moving = pool[m + 2u];
    let f = fract(b.now) * f32(frames);
    let k0 = min(u32(f), frames - 1u);
    let k1 = (k0 + 1u) % frames;
    let first = m + pool[m + 5u];
    let o0 = first + 2u * (k0 * moving + v - still);
    let o1 = first + 2u * (k1 * moving + v - still);
    let u = f - f32(k0);
    p = mix(bird_at(o0, wide), bird_at(o1, wide), u);
    n = normalize(mix(bird_way(o0), bird_way(o1), u) + vec3f(0.0, 0.0, 1e-6));
  }
  return Vertex(size * p, n, uv, pool[c + 1u], 0.0, b.own);
}

// Smooth noise along a line, 0 to 1; `s` a feather's own number.
fn plume_noise(x: f32, s: f32) -> f32 {
  let i = floor(x);
  let f = x - i;
  let k = u32(i32(s * 64.0)) & 0xffffu;
  return mix(mr(k, i32(i)), mr(k, i32(i) + 1), f * f * (3.0 - 2.0 * f));
}
// Shares of the eleven substances, in the order of COATS.
struct Coats { a: vec4f, b: vec4f, c: vec4f }
fn coats_with(was: Coats, i: u32, t: f32) -> Coats {
  let k = vec4u(i);
  return Coats(was.a + select(vec4f(0.0), vec4f(t), k == vec4u(0u, 1u, 2u, 3u)), was.b + select(vec4f(0.0), vec4f(t), k == vec4u(4u, 5u, 6u, 7u)), was.c + select(vec4f(0.0), vec4f(t), k == vec4u(8u, 9u, 10u, 11u)));
}
// Adds one coat, a word of the feather, by its share t. `slant`: cosine between the eye and the facets that shine: a layer seen aslant shines at shorter waves.
fn plume_coat(was: Coats, w: u32, t: f32, slant: f32) -> Coats {
  if (t <= 0.0) { return was; }
  if ((w >> 28u) == 1u) {
    let k = f32((w >> 12u) & 255u) / 255.0;
    let peak = 2.0 * f32(w & 4095u) * sqrt(1.0 - (1.0 - slant * slant) / 2.4336);
    let x = clamp((630.0 - peak) / 60.0, 0.0, 4.0);   // STACKS
    let low = min(floor(x), 3.0);
    let i = u32(low);
    return coats_with(coats_with(coats_with(was, 6u + i, t * k * (1.0 - x + low)), 7u + i, t * k * (x - low)), 1u, t * (1.0 - k));
  }
  let a = f32((w >> 12u) & 255u) / 255.0;
  let b = f32((w >> 20u) & 255u) / 255.0;
  return coats_with(coats_with(coats_with(was, w & 15u, t * a), (w >> 4u) & 15u, t * b), (w >> 8u) & 15u, t * max(1.0 - a - b, 0.0));
}
// How much of the second coat shows at a place of a feather: u across, -1 to 1, v along from its root, au = abs(u); `across`: half its width, m; `e`: a pixel in lengths of the
// feather. What is too fine to see is its mean.
fn plume_bars(q: vec3f, au: f32, v: f32, size: vec2f, own: f32, fp: f32) -> f32 {
  let x = (v - q.z * au * au * 0.5 * size.y / max(size.x, 1e-6)) * q.x + 0.3 * (plume_noise(6.0 * v, own) - 0.5) + own * 0.37;
  let w = 0.07 + 0.5 * fp / max(size.x, 1e-6) * q.x;
  return mix(q.y, smoothstep(-w, w, 0.5 * q.y - abs(fract(x) - 0.5)), shows(size.x / q.x, fp));
}
fn plume_fine(q: vec3f, u: f32, v: f32, size: vec2f, own: f32, fp: f32) -> f32 {
  let n = 1.6 * q.x;
  let x = (v - 0.2 * u * u * size.y / max(size.x, 1e-6)) * n + 1.6 * plume_noise(3.0 * u + 4.0 * v, own) + 0.8 * plume_noise(9.0 * u + own, own + 1.0);
  let gap = plume_noise(4.0 * u + 7.3 * floor(x), own + 3.0);
  return mix(0.85 * q.y, smoothstep(-0.12, 0.12, 0.5 * q.y - abs(fract(x) - 0.5)) * smoothstep(0.1, 0.35, gap), shows(size.x / n, fp));
}
fn plume_spots(q: vec3f, u: f32, v: f32, size: vec2f, fp: f32) -> f32 {
  let across = 0.5 * size.y;
  let c = (floor(v * q.x) + 0.62) / q.x;
  let side = select(u, abs(u) - 0.45, q.x > 1.0) * across;
  let r = 1.6 * q.y * across;
  let w = 0.12 * r + 0.5 * fp;
  return smoothstep(-w, w, r - length(vec2f((v - c) * size.x, side)));
}
// An eye on a train: the second coat in the middle, the third in the ring round it.
fn plume_eye(q: vec3f, u: f32, v: f32, size: vec2f) -> vec2f {
  let y = (v - 0.86) * size.x / max(0.5 * size.y, 1e-6);
  let near = select(0.0, 1.0, v >= 0.7);
  let b = near * (1.0 - smoothstep(0.9, 1.1, length(vec2f(u, 0.95 * y + 0.16)) / (1.35 * q.x)));
  let c = near * (1.0 - smoothstep(0.68, 0.78, length(vec2f(u, 0.8 * y)) / (3.0 * q.x)));
  return vec2f(b, c * (1.0 - b));
}
// The patch on a duck's wing: the shine on the side that shows, a dark bar and a white one at its end. And the row over it, which ends the same way.
fn plume_patch(u: f32, v: f32, e: f32) -> vec2f {
  let w = 0.012 + 0.5 * e;
  let c = smoothstep(-w, w, v - 0.93);
  return vec2f(max(smoothstep(-w, w, v - 0.86) - c, 0.75 * smoothstep(0.0, 0.05, -0.75 - u) * (1.0 - c)), c);
}
fn plume_ends(at: f32, au: f32, v: f32, e: f32) -> vec2f {
  let x = v - 0.08 * au * au;
  let w = 0.02 + 0.5 * e;
  let c = smoothstep(-w, w, x - at - 0.68 * (1.0 - at));
  return vec2f(smoothstep(-w, w, x - at) - c, c);
}
fn plume_edge(q: vec3f, au: f32, v: f32, size: vec2f, own: f32, fp: f32) -> f32 {
  let across = max(0.5 * size.y, 1e-6);
  let w = 0.35 * q.x + fp / across;
  return smoothstep(-w, w, q.x - min(1.0 - au, (1.0 - v) * size.x / across) - 0.1 * q.x * (plume_noise(18.0 * (v + 0.3 * au), own) - 0.5));
}
fn plume_pattern(kind: u32, q: vec3f, u: f32, v: f32, size: vec2f, own: f32, fp: f32) -> vec2f {
  let au = abs(u);
  let e = fp / max(size.x, 1e-6);
  let w = 0.5 * e;
  switch kind {
    case 1u: { return vec2f(plume_edge(q, au, v, size, own, fp), 0.0); }
    case 2u: { return vec2f(plume_bars(q, au, v, size, own, fp), 0.0); }
    case 3u: { return vec2f(plume_fine(q, u, v, size, own, fp), 0.0); }
    case 4u: { return vec2f(smoothstep(-0.2 * q.x - e, 0.2 * q.x + e, q.x - au * (1.0 + 0.4 * smoothstep(0.0, 0.6, 0.9 - v))) * smoothstep(0.0, 0.085, 0.985 - v), 0.0); }
    case 5u: { return vec2f(smoothstep(-0.2 * q.y - w, 0.2 * q.y + w, 0.8 * q.y - abs(v - 0.1 * au * au - q.x)), 0.0); }
    case 6u: { return vec2f(smoothstep(-0.03 - w, 0.03 + w, v - 0.1 * au * au + 0.05 * (plume_noise(12.0 * v, own) - 0.5) - q.x), 0.0); }
    case 7u: { return vec2f(plume_spots(q, u, v, size, fp), 0.0); }
    case 8u: { return plume_eye(q, u, v, size); }
    case 9u: { if (q.x <= 0.0) { return plume_patch(u, v, e); } return plume_ends(q.x, au, v, e); }
    case 10u: { return vec2f(smoothstep(-0.06, 0.06, 2.0 * q.x - 1.0 - select(u, -u, q.x < 0.5)), 0.0); }
    default: { return vec2f(0.0); }
  }
}
fn feather_coats(o: u32, what: u32, u: f32, v: f32, slant: f32, fp: f32) -> Coats {
  let size = unpack2x16float(pool[o + 1u]);
  let own = unpack2x16float(pool[o + 3u]).y;
  let q = unpack2x16float(pool[o + 5u]);
  let line = unpack2x16float(pool[o + 10u]);
  let p = plume_pattern((what >> 4u) & 15u, vec3f(unpack2x16float(pool[o + 4u]), q.x), u, v, size, own, fp);
  // A border between two coats runs through the feather where it lies on the body.
  let edge = 0.16 * (plume_noise((v * size.x - abs(u) * 0.25 * size.y) / max(0.012 * size.x, 2e-4), own + 2.0) - 0.5);
  let next = select(0.0, smoothstep(-0.1, 0.1, q.y + line.x * u + line.y * v + edge), (what & 256u) != 0u);
  let kept = 1.0 - next;
  let first = kept * max(1.0 - p.x - p.y, 0.0);
  let second = kept * p.x;
  let third = kept * p.y;
  var has = Coats(vec4f(0.0), vec4f(0.0), vec4f(0.0));
  has = plume_coat(has, pool[o + 6u], first, slant);
  has = plume_coat(has, pool[o + 7u], second, slant);
  has = plume_coat(has, pool[o + 8u], third, slant);
  return plume_coat(has, pool[o + 9u], next, slant);
}
// Barbs run out and forward from the shaft; between two of them it is darker.
fn feather_shade(o: u32, u: f32, v: f32, fp: f32) -> f32 {
  let size = unpack2x16float(pool[o + 1u]);
  let mark = unpack2x16float(pool[o + 3u]);
  let along = v * size.x - abs(u) * 0.375 * size.y;
  let pitch = max(3e-4, 0.004 * size.x);
  let tone = 1.0 + 0.1 * shows(3.1 * pitch, fp) * (2.0 * plume_noise(along / (3.1 * pitch), mark.y + 1.0) - 1.0);
  let gaps = 1.0 - 0.3 * shows(2.0 * pitch, fp) * (smoothstep(0.36, 0.5, abs(fract(along / pitch) - 0.5)) - 0.18);
  let shaft = max(mark.x * (1.0 - 0.8 * v), 1e-6);
  return tone * gaps * (1.0 + 0.35 * shows(mark.x * size.y, fp) * (1.0 - smoothstep(0.7 * shaft, shaft, abs(u))));
}
// Horn: root and tip, a stripe along the ridge, the nostril and the nail of a duck's bill. Over 5: all of one kind.
fn horn_coats(o: u32, u: f32, v: f32, slant: f32) -> Coats {
  let hem = unpack2x16float(pool[o + 2u]);
  let mark = unpack2x16float(pool[o + 3u]);
  var has = Coats(vec4f(0.0), vec4f(0.0), vec4f(0.0));
  if (mark.x > 5.0) { return plume_coat(has, pool[o + 6u], 1.0, slant); }
  let low = min(0.02 / max(hem.x, 1e-3), 1.0);
  let hole = length(vec2f((v - 0.09 - 0.14 * low) / (0.07 * low), (u - 0.52 - 0.2 * (1.0 - low)) / (0.16 * low)));
  let dark = max(1.0 - smoothstep(0.85, 1.1, hole), select(0.0, 0.85, hem.y > 0.0 && u > 1.0 - hem.y));
  let nail = select(0.0, 0.85, mark.y > 0.2) * smoothstep(0.92, 0.945, v) * smoothstep(0.58, 0.66, u);
  let k = max(smoothstep(mark.x - 0.1, mark.x + 0.06, v), nail);
  has = plume_coat(has, pool[o + 6u], (1.0 - dark) * (1.0 - k), slant);
  has = plume_coat(has, pool[o + 7u], (1.0 - dark) * k, slant);
  return coats_with(has, 1u, dark);
}
// Plates down the shank.
fn shank_shade(o: u32, u: f32, v: f32, fp: f32) -> f32 {
  let wide = unpack2x16float(pool[o + 1u]).x;
  let ring = smoothstep(0.42, 0.5, abs(fract(v / max(1.25 * wide, 1e-6)) - 0.5));
  return 1.0 - 0.4 * shows(1.25 * wide, fp) * max(ring, 0.7 * smoothstep(0.42, 0.5, abs(fract(7.0 * u) - 0.5)));
}
// The pupil, and round it the iris with its darker rim.
fn eye_coats(o: u32, r: f32, slant: f32) -> Coats {
  let hole = unpack2x16float(pool[o + 1u]).y;
  let dark = max(1.0 - smoothstep(hole - 0.03, hole + 0.03, r), 0.6 * smoothstep(0.84, 0.93, r));
  var has = Coats(vec4f(0.0), vec4f(0.0), vec4f(0.0));
  has = plume_coat(has, pool[o + 6u], 1.0 - dark, slant);
  return coats_with(has, 1u, dark);
}
fn bird_matter(it: Head, h: Hit, fp: f32) -> Matter {
  let b = bird_read(it.row);
  let n = normalize(h.n);
  let rows = array<u32, 11>(b.white, b.dark, b.rust, b.yellow, b.red, b.blue, b.gloss0, b.gloss1, b.gloss2, b.gloss3, b.gloss4);
  let cause = Cause(0.0, h.own, dot(n, it.up), 0.0);
  var has = Coats(vec4f(0.0), vec4f(0.0), vec4f(0.0));
  if (it.level == 0u) { return mat_mixed(vec4u(b.white, b.dark, b.rust, NO_ROW), vec4f(0.3, 0.5, 0.2, 0.0), h.p, n, fp, cause); }
  let o = it.made + BIRD_HEAD + FEATHER * h.part;
  let what = pool[o];
  let stuff = what & 15u;
  let u = h.uv.x;
  let v = h.uv.y;
  let eye = normalize(-vec3f(dot(it.at, it.x), dot(it.at, it.y), dot(it.at, it.z)) - h.p);
  // A layer shines at the wave that fits the angle on the facets that send light here: for the sun those half way between it and the eye; for the sky, on a rough coat, facets
  // turned towards the eye count for more than the face itself (their share, 0.35, is by eye).
  let half_way = normalize(eye + it.sun + 1e-6 * n);
  let sunny = select(0.0, pow(max(dot(n * sign(dot(n, eye) + 1e-9), half_way), 0.0), 2.0), dot(it.sun, it.up) > 0.0);
  let slant = mix(0.35 + 0.65 * abs(dot(n, eye)), abs(dot(eye, half_way)), sunny);
  var shade = 1.0;
  var rough = 0.5;
  switch stuff {
    case 0u: { has = feather_coats(o, what, u, v, slant, fp); shade = feather_shade(o, u, v, fp); rough = 0.45; }
    case 1u: { has = horn_coats(o, u, v, slant); rough = 0.36; }
    case 3u: { has = plume_coat(has, pool[o + 6u], 1.0, slant); shade = shank_shade(o, u, v, fp); rough = 0.42; }
    case 5u: { has = eye_coats(o, length(h.uv), slant); rough = 0.06; }
    default: { has = plume_coat(has, pool[o + 6u], 1.0, slant); }
  }
  // The four that have most of it.
  var all = array<f32, 11>(has.a.x, has.a.y, has.a.z, has.a.w, has.b.x, has.b.y, has.b.z, has.b.w, has.c.x, has.c.y, has.c.z);
  var few = vec4u(NO_ROW);
  var share = vec4f(0.0);
  var taken = 0u;
  for (var k = 0u; k < 4u; k++) {
    var best = COATS;
    var most = 0.004;
    for (var i = 0u; i < COATS; i++) { if (((taken >> i) & 1u) == 0u && all[i] > most) { best = i; most = all[i]; } }
    if (best == COATS) { break; }
    taken |= 1u << best;
    let place = vec4u(k) == vec4u(0u, 1u, 2u, 3u);
    few = select(few, vec4u(rows[best]), place);
    share = select(share, vec4f(most), place);
  }
  var m = mat_mixed(few, share, h.p, n, fp, cause);
  m.shade *= shade;
  m.rough = rough;
  return m;
}
