// Inside a gas giant: one march through layered gas, haze, three cloud decks, storms and what falls. render.rs and the Scene of lib.rs of cloud/giant-descent, line by line, but for three things: places are told
// from the ground under the eye, for 32 bits do not hold a planet; of the fine cells only the blocks that a ray asks for are here (deep/store.ts), the others are read twice as wide; and light in the
// clouds comes from small blocks at the old spacing, solved where rays ask for them (light.rs, `soft_block`): from the wide cells the lit domes and rims would be lost. Lengths km, eight colours.
struct Deck { n: f32, cell: f32, nz: f32, dz: f32,              // cells a side, their width; layers, from one to the next
  ln: f32, lcell: f32, lnz: f32, lfirst: f32,                   // of its light: cells a side, their width, layers, its first in the stack
  first: u32, wide_first: u32, ltable: u32, step: u32,          // its first words in `blocks`, of the fine and of the wide ones; its table of layers in `gas`; how much wider the wide cells are
  page: f32, sn: f32, snz: f32, scell: f32,                     // cells a side of its page; of the star's light: places a side, layers, from one to the next
  sfirst: u32, stable: u32, pad0: u32, pad1: u32 }              // its first word in `blocks`; its table of layers in `gas`
struct Deep {
  right: vec4f, up: vec4f, ahead: vec4f,                        // axes of the camera; tan of half its width, height over width, angle of a pixel
  eye: vec4f, sun: vec4f,                                       // from the ground of the place, km; how fine steps are; toward the star; number of the picture
  size: vec2u, row: u32, rows: u32, u: f32, rp: f32, rz0: f32, rdz: f32,
  ctop: f32, cbot: f32, top: f32, haze_g: f32, save: f32, done: f32, flash: f32, pad: f32,
  e: array<vec4f, 2>, sun_wide: vec4f,                          // the star over the gas; its angular radius
  sca: array<vec4f, 8>, abs_: array<vec4f, 8>, gr: vec4f, whole: vec4f,     // of the four substances
  beam_of: array<vec4f, 8>, beam_and: array<vec4f, 2>, soft_of: array<vec4f, 8>, soft_and: array<vec4f, 2>,     // logs of eight colours from the four that are kept
  see: array<vec4f, 6>,                                         // the eye's three bands from eight colours of light, and of what passes
  decks: array<Deck, 4>,
}
@group(0) @binding(0) var<uniform> deep: Deep;
@group(0) @binding(1) var cells: texture_3d<f32>;
@group(0) @binding(2) var<storage, read> blocks: array<u32>;     // for each block of 8 cells: 0 not known, 1 empty, else its place in `cells` and two, and how far it has come in, 255 whole, over it
@group(0) @binding(3) var<storage, read_write> asked: array<atomic<u32>>;
@group(0) @binding(4) var deep_pages: texture_2d_array<f32>;
@group(0) @binding(5) var beams: texture_3d<f32>;
@group(0) @binding(6) var softs: texture_3d<f32>;
@group(0) @binding(7) var flows: texture_3d<f32>;
@group(0) @binding(8) var<storage, read> gas: array<vec4f>;      // rows of 13; then a table of 4096 for each deck's light
@group(0) @binding(9) var lumps: texture_3d<f32>;
@group(0) @binding(10) var around: sampler;
@group(0) @binding(11) var even: sampler;
@group(0) @binding(12) var out_light: texture_storage_2d<rgba16float, write>;
@group(0) @binding(13) var out_through: texture_storage_2d<rgba16float, write>;
@group(0) @binding(14) var suns: texture_3d<f32>;                // in blocks of 4 places: star light, later light and the way that streams
@group(0) @binding(15) var near_softs: texture_3d<f32>;
@group(0) @binding(16) var near_flows: texture_3d<f32>;

const PI4 = 12.566371;
struct Eight { a: vec4f, b: vec4f }
fn hash(k: u32) -> f32 { var a = k; a ^= a >> 16u; a *= 0x7feb352du; a ^= a >> 15u; a *= 0x846ca68bu; a ^= a >> 16u; return f32(a) / 4294967296.0; }
fn hg(c: f32, g: f32) -> f32 { let d = 1.0 + g * g - 2.0 * g * c; return (1.0 - g * g) / (d * sqrt(d)) / PI4; }
fn st(a: f32, b: f32, x: f32) -> f32 { let t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }

// Places. p: from the ground of the place, z toward its zenith. The way along the ground and the height over it.
fn deep_high(p: vec3f) -> f32 { let s = vec3f(p.xy, deep.rp + p.z); return (2.0 * deep.rp * p.z + dot(p, p)) / (length(s) + deep.rp); }
fn local(p: vec3f) -> vec3f {
  let r = length(vec3f(p.xy, deep.rp + p.z));
  let e = p.xy / r;
  let q2 = dot(e, e);
  var k = 1.0 + q2 / 6.0 + 0.075 * q2 * q2;
  if (p.z + deep.rp <= 0.97 * r) { let q = sqrt(q2); k = atan2(q, (deep.rp + p.z) / r) / q; }
  return vec3f(deep.rp * k * e, deep_high(p));
}
struct Turned { e: vec3f, n: vec3f, u: vec3f }
fn axes(p: vec3f) -> Turned { let u = normalize(vec3f(p.xy, deep.rp + p.z)); let e = normalize(vec3f(1.0, 0.0, 0.0) - u.x * u); return Turned(e, cross(u, e), u); }
fn deep_turn(t: Turned, d: vec3f) -> vec3f { return vec3f(dot(d, t.e), dot(d, t.n), dot(d, t.u)); }

struct Row { sca: Eight, abs_: Eight, pl: Eight, hs: Eight, ha: Eight, dye: Eight, dnu: f32 }
fn gas_row(z: f32) -> Row {
  let t = clamp((z - deep.rz0) / deep.rdz, 0.0, f32(deep.rows) - 1.001);
  let i = 13u * u32(t);
  let f = fract(t);
  var v: array<vec4f, 13>;
  for (var k = 0u; k < 13u; k++) { v[k] = mix(gas[i + k], gas[i + 13u + k], f); }
  return Row(Eight(v[0], v[1]), Eight(v[2], v[3]), Eight(v[4], v[5]), Eight(v[6], v[7]), Eight(v[8], v[9]), Eight(v[10], v[11]), v[12].x);
}
// Dye and haze over a place.
fn page(l: u32, p: vec2f) -> vec2f { let L = deep.decks[l]; let g = clamp(p / (L.n * L.cell) + 0.5, vec2f(0.5 / L.page), vec2f(1.0 - 0.5 / L.page)); return textureSampleLevel(deep_pages, even, g * L.page / vec2f(textureDimensions(deep_pages).xy), l, 0.0).xy; }

// Cells. Cube root of the density of the four kinds.
const NONE = 0xffffffffu;
fn block(first: u32, n: u32, nz: u32, c: vec3u) -> u32 { let b = (n + 7u) / 8u; let h = c / 8u; return first + (h.y * b + h.x) * ((nz + 7u) / 8u) + h.z; }
fn cell_at(word: u32, c: vec3u) -> vec4f {
  let k = (word & 0xffffffu) - 2u;
  let d = textureDimensions(cells) / 8u;
  return textureLoad(cells, 8u * vec3u(k % d.x, (k / d.x) % d.y, k / (d.x * d.y)) + c % 8u, 0);
}
struct Read { v: vec4f, known: f32 }
// Eight cells round a place, by their shares. known: 0 where a block is not here, else how far the last of them has come in.
fn eight(first: u32, n: u32, nz: u32, g: vec3f) -> Read {
  let i = vec3u(g);
  let f = g - vec3f(i);
  var o = vec4f(0.0);
  var known = 1.0;
  let same = all(i % 8u < vec3u(7u));
  var word = blocks[block(first, n, nz, i)];
  for (var q = 0u; q < 8u; q++) {
    let d = vec3u(q & 1u, (q >> 1u) & 1u, q >> 2u);
    let c = i + d;
    if (!same && q > 0u) { word = blocks[block(first, n, nz, c)]; }
    if (word == 0u) { return Read(vec4f(0.0), 0.0); }
    if (word == 1u) { if (same) { return Read(vec4f(0.0), 1.0); } continue; }
    known = min(known, f32(word >> 24u) / 255.0);
    let w = mix(1.0 - f, f, vec3f(d));
    o += w.x * w.y * w.z * cell_at(word, c);
  }
  return Read(o, known);
}
fn code(l: u32, p: vec3f) -> vec4f {
  let L = deep.decks[l];
  if (p.z <= deep.cbot || p.z >= deep.ctop) { return vec4f(0.0); }
  let z = (p.z - deep.cbot) / (deep.ctop - deep.cbot);
  var fine = Read(vec4f(0.0), 0.0);
  if (L.step > 1u) {
    fine = eight(L.first, u32(L.n), u32(L.nz), clamp(vec3f(p.xy / L.cell + 0.5 * L.n - 0.5, z * (L.nz - 1.0)), vec3f(0.0), vec3f(vec2f(L.n), L.nz) - 1.001));
    if (fine.known >= 1.0) { return fine.v; }
  }
  let s = f32(L.step);
  let n = L.n / s;
  let nz = L.nz / s;
  let wide = eight(L.wide_first, u32(n), u32(nz), clamp(vec3f(p.xy / (L.cell * s) + 0.5 * n - 0.5, z * (nz - 1.0)), vec3f(0.0), vec3f(vec2f(n), nz) - 1.001)).v;
  return mix(wide, fine.v, fine.known);
}
fn voxel(l: u32, p: vec3f) -> vec4f { let c = code(l, p); return c * c * c; }
struct Pick { l: u32, part: f32 }
// Finest cells that cover a place and are not much finer than what one pixel sees, and the share the next wider ones have in it.
fn pick(p: vec2f, foot: f32, first: u32) -> Pick {
  let d = max(abs(p.x), abs(p.y));
  for (var l = first; l < 3u; l++) {
    let L = deep.decks[l];
    let a = select(vec2f(0.36, 0.12), vec2f(0.24), L.cell > 4.0 * deep.u);
    let f = max((d / (L.n * L.cell) - a.x) / a.y, (foot / L.cell - 0.9) / 0.9);
    if (f < 1.0) { return Pick(l, max(f, 0.0)); }
  }
  return Pick(3u, 0.0);
}
// Whether the block at a place holds nothing: 0 it may hold something, else how many cells of this level it is wide. A ray that comes by asks for its fine cells.
fn empty(l: u32, p: vec3f, ask: bool) -> f32 {
  let L = deep.decks[l];
  let z = clamp((p.z - deep.cbot) / (deep.ctop - deep.cbot), 0.0, 1.0);
  let s = f32(L.step);
  let wide = vec3u(clamp(vec3f(p.xy / (L.cell * s) + 0.5 * L.n / s, z * (L.nz / s - 1.0)), vec3f(0.0), vec3f(vec2f(L.n), L.nz) / s - 1.0));
  if (blocks[block(L.wide_first, u32(L.n / s), u32(L.nz / s), wide)] == 1u) { return 8.0 * s; }
  if (L.step == 1u) { return 0.0; }
  let at = block(L.first, u32(L.n), u32(L.nz), vec3u(clamp(vec3f(p.xy / L.cell + 0.5 * L.n, z * (L.nz - 1.0)), vec3f(0.0), vec3f(vec2f(L.n), L.nz) - 1.0)));
  if (blocks[at] == 1u) { return 8.0; }
  if (ask && (atomicLoad(&asked[at / 32u]) & (1u << (at % 32u))) == 0u) { atomicOr(&asked[at / 32u], 1u << (at % 32u)); }
  return 0.0;
}
// Way along d to the end of the empty block a place lies in.
fn leave(l: u32, p: vec3f, d: vec3f, wide: f32) -> f32 {
  let L = deep.decks[l];
  let size = vec3f(vec2f(L.cell), L.dz) * wide;
  let s = wide / 8.0;
  let g = vec3f(p.xy + 0.5 * L.n * L.cell, (p.z - deep.cbot) * select(1.0, (L.nz / s - 1.0) * s / (L.nz - 1.0), s > 1.0)) / size;
  let i = floor(g);
  var o = 1e30;
  for (var a = 0u; a < 3u; a++) { if (d[a] > 1e-5) { o = min(o, (i[a] + 1.0 - g[a]) * size[a] / d[a]); } else if (d[a] < -1e-5) { o = min(o, (g[a] - i[a]) * size[a] / -d[a]); } }
  return max(o, 0.0);
}
struct Lump { p: f32, a: f32, lo: f32 }
// Fine lumps below the width of a cell, cut into the edge of every cloud; the mean density is kept to second order.
fn cloud(l: u32, part: f32, p: vec3f, foot: f32) -> vec4f {
  var c = vec4f(0.0);
  if (part < 1.0) { c = code(l, p); }
  if (part > 0.0) { c = mix(c, code(l + 1u, p), part); }
  let m = max(max(c.x, c.y), max(c.z, c.w));
  if (m < 0.012) { return vec4f(0.0); }
  let u = deep.u;
  let cell = deep.decks[l].cell;
  if (foot >= 12.0 * u || cell >= 45.0 * u || m >= 0.995) { return c * c * c; }
  var n = 0.0;
  var spread = 0.0;
  let steps = array<Lump, 5>(Lump(150.0, 0.10 * st(12.0 * u, 30.0 * u, cell), 12.0), Lump(34.0, 0.16 * st(2.0 * u, 6.0 * u, cell), 6.0), Lump(8.3, 0.135, 1.7), Lump(1.31, 0.085, 0.13), Lump(0.23, 0.055, 0.022));
  for (var i = 0u; i < 5u; i++) {
    let s = steps[i];
    let k = (1.0 - st(0.35 * s.lo * u, s.lo * u, foot)) * s.a;
    if (k > 0.001) { n += k * textureSampleLevel(lumps, around, p / (s.p * u * vec3f(1.0, 1.0, 0.86)) + 0.5 / 128.0, 0.0).x; spread += k * k; }
  }
  for (var q = 0u; q < 4u; q++) {
    let v = c[q];
    if (v > 0.012) { let e = select(1.0, 0.4, q == 3u) * max(3.2 * v * (1.12 - v), 0.0); let t = max(v + e * n, 0.0); c[q] = t * t * t * v * v / (v * v + 3.0 * e * e * spread); } else { c[q] = 0.0; }
  }
  return c;
}

// Light in its coarse cells: later light, the way it streams, and the star's for clear gas.
struct Corners { i: vec3u, w: vec3f }
fn around_(p: vec3f, cell: f32, n: f32, nz: f32, table: u32) -> Corners {
  let g = clamp(p.xy / cell + 0.5 * n - 0.5, vec2f(0.0), vec2f(n - 1.001));
  let t = clamp((p.z - gas[table].x) * gas[table].y, 0.0, 4094.99);
  let k = u32(t);
  let at = table + 1u;
  let gz = clamp(mix(gas[at + k / 4u][k % 4u], gas[at + (k + 1u) / 4u][(k + 1u) % 4u], fract(t)), 0.0, nz - 1.001);
  let f = fract(g);
  return Corners(vec3u(vec2u(g), u32(gz)), vec3f(0.35 * f + 0.65 * f * f * (3.0 - 2.0 * f), fract(gz)));
}
fn corners(l: u32, p: vec3f) -> Corners { let L = deep.decks[l]; return around_(p, L.lcell, L.ln, L.lnz, L.ltable); }
fn held(t: texture_3d<f32>, l: u32, c: Corners) -> vec4f { return textureSampleLevel(t, even, (vec3f(c.i) + c.w + vec3f(0.5, 0.5, 0.5 + deep.decks[l].lfirst)) / vec3f(textureDimensions(t)), 0.0); }
// Eight colours from four, by a law between their logs.
fn told(kept: vec4f, soft: bool) -> Eight {
  var o = Eight();
  let v = log(max(kept, vec4f(1e-7)));
  if (soft) { for (var b = 0u; b < 4u; b++) { o.a[b] = dot(deep.soft_of[b], v) + deep.soft_and[0][b]; o.b[b] = dot(deep.soft_of[b + 4u], v) + deep.soft_and[1][b]; } }
  else { for (var b = 0u; b < 4u; b++) { o.a[b] = dot(deep.beam_of[b], v) + deep.beam_and[0][b]; o.b[b] = dot(deep.beam_of[b + 4u], v) + deep.beam_and[1][b]; } }
  return Eight(exp(o.a), exp(o.b));
}
fn weigh(c: vec4f, scatter: bool) -> Eight {
  if (scatter) { return Eight(c.x * deep.sca[0] + c.y * deep.sca[2] + c.z * deep.sca[4] + c.w * deep.sca[6], c.x * deep.sca[1] + c.y * deep.sca[3] + c.z * deep.sca[5] + c.w * deep.sca[7]); }
  return Eight(c.x * deep.abs_[0] + c.y * deep.abs_[2] + c.z * deep.abs_[4] + c.w * deep.abs_[6], c.x * deep.abs_[1] + c.y * deep.abs_[3] + c.z * deep.abs_[5] + c.w * deep.abs_[7]);
}
// Light at a place: from the eight places round it at the old spacing; where a block is not here yet, or outside the clouds, from the wide cells.
struct Lit { sun: Eight, soft: Eight, flow: vec3f }
fn lit(l: u32, p: vec3f, whole: bool) -> Lit {
  let wide = corners(l, p);
  var a = vec4f(0.0);
  var b = vec4f(0.0);
  var f = vec4f(0.0);
  var known = 0.0;
  if (p.z < deep.ctop && p.z > deep.cbot) {
    let L = deep.decks[l];
    let c = around_(p, L.scell, L.sn, L.snz, L.stable);
    let n = u32(L.sn) / 4u;
    let nz = (u32(L.snz) + 3u) / 4u;
    let d = textureDimensions(suns) / 4u;
    var was = NONE;
    var word = 0u;
    known = 1.0;
    for (var q = 0u; q < 8u; q++) {
      let e = vec3u(q & 1u, (q >> 1u) & 1u, q >> 2u);
      let i = c.i + e;
      let at = L.sfirst + ((i.y / 4u) * n + i.x / 4u) * nz + i.z / 4u;
      if (at != was) {
        was = at;
        word = blocks[at];
        if ((atomicLoad(&asked[at / 32u]) & (1u << (at % 32u))) == 0u) { atomicOr(&asked[at / 32u], 1u << (at % 32u)); }
      }
      if (word == 0u) { known = 0.0; continue; }
      known = min(known, f32(word >> 24u) / 255.0);
      let k = (word & 0xffffffu) - 2u;
      let w = mix(1.0 - c.w, c.w, vec3f(e));
      let g = w.x * w.y * w.z;
      let t = 4u * vec3u(k % d.x, (k / d.x) % d.y, k / (d.x * d.y)) + i % 4u;
      a += g * textureLoad(suns, t, 0);
      if (whole) { b += g * textureLoad(near_softs, t, 0); f += g * textureLoad(near_flows, t, 0); }
    }
  }
  if (known < 1.0) {
    a = mix(held(beams, l, wide), a, known);
    if (whole) { b = mix(held(softs, l, wide), b, known); f = mix(held(flows, l, wide), f, known); }
  }
  return Lit(told(a, false), told(b, true), f.xyz / 3.0);
}
fn lift(t: f32) -> f32 { return 1.0 + 2.4 * pow(max(t, 1e-9), 0.30); }
fn largest(v: Eight) -> f32 { let m = max(v.a, v.b); return max(max(m.x, m.y), max(m.z, m.w)); }

@compute @workgroup_size(8, 8)
fn deep_march(@builtin(global_invocation_id) place: vec3u) {
  let id = place.xy + vec2u(0u, deep.row);
  if (any(id >= deep.size)) { return; }
  let u = deep.u;
  let q = deep.eye.w;
  let tn = deep.right.w;
  let px = deep.ahead.w;
  let seed = (id.x * 73856093u) ^ (id.y * 19349663u) ^ (u32(deep.sun.w) * 83492791u);
  let r0 = hash(seed);
  let a = ((f32(id.x) + hash(seed ^ 0x1234567u)) / f32(deep.size.x) * 2.0 - 1.0) * tn;
  let b = (deep.up.w - (f32(id.y) + hash(seed ^ 0x7654321u)) / f32(deep.size.x) * 2.0) * tn;
  var d = normalize(deep.ahead.xyz + a * deep.right.xyz + b * deep.up.xyz);
  var p = deep.eye.xyz;
  var tr = Eight(vec4f(1.0), vec4f(1.0));
  var li = Eight();
  var true_depth = 0.0;
  var way = vec2f(0.0);
  var t0 = 0.0;
  let from_ = vec3f(p.xy, deep.rp + p.z);
  let zq = deep_high(p);
  let cq = (zq - deep.top) * (2.0 * deep.rp + zq + deep.top);
  var dist = 0.0;
  if (cq > 0.0) {
    let bq = dot(from_, d);
    let m = cross(from_, d);
    // Half the way inside, from how near the ray passes the middle: exact from far off too.
    let rt = deep.rp + deep.top;
    let di = rt * rt - dot(m, m);
    if (di <= 0.0 || bq > 0.0) { textureStore(out_light, id, vec4f(0.0)); textureStore(out_through, id, vec4f(1.0, 1.0, 1.0, 0.0)); return; }
    t0 = cq / (-bq + sqrt(di));
    p += t0 * d;
  }
  dist = t0;
  var ds = min(max(0.05 * u, px * t0), 6.0 * u) * (0.3 + r0);
  var gone = false;
  var sig = 0.0;
  var again = 0;
  var wait = 1.0;
  var keep = Eight(vec4f(1.0), vec4f(1.0));
  var kf = 1.0;
  let mu = dot(d, deep.sun.xyz);
  for (var n = 1u; n <= 2200u; n++) {
    p += 0.5 * ds * d;
    let x = local(p);
    let foot = px * (dist + 0.5 * ds);
    let k = pick(x.xy, foot, 0u);
    let L = deep.decks[k.l];
    let ax = axes(p);
    let dl = deep_turn(ax, d);
    let cosu = dl.z;
    let inc = x.z < deep.ctop && x.z > deep.cbot;
    var clear = !inc;
    if (inc && empty(k.l, x, true) > 0.0 && (k.part <= 0.0 || empty(k.l + 1u, x, true) > 0.0)) { clear = true; }
    var c = vec4f(0.0);
    if (!clear) { c = cloud(k.l, k.part, x, foot); }
    let g = gas_row(x.z);
    let pg = page(k.l, x.xy);
    let mu = dot(d, deep.sun.xyz);
    let here = lit(k.l, x, true);
    var bm = here.sun;
    var ph = here.soft;
    let f3 = here.flow;
    let sc = weigh(c, true);
    let ab = weigh(c, false);
    if (c.x + c.y + c.z + c.w > 1e-4) {
      wait += max(tr.b.x, tr.b.z) * (1.0 - exp(-(sc.b.x + ab.b.x) * ds));
      if (wait >= deep.save) {
        wait = 0.0;
        // Close by with the finest lumps, then on through the cells.
        let s = deep_turn(ax, deep.sun.xyz);
        let len = min(2.0 * L.scell, 20.0 * u);
        var tau = Eight();
        var a0 = 0.0;
        let ends = vec4f(0.12, 0.34, 0.65, 1.0) * len;
        for (var m = 0u; m < 4u; m++) {
          let e = 0.5 * (a0 + ends[m]);
          let w = cloud(k.l, k.part, x + s * e, max(foot, 0.12 * e));
          let h = ends[m] - a0;
          let ws = weigh(w, true);
          let wa = weigh(w, false);
          tau.a += h * (ws.a + wa.a);
          tau.b += h * (ws.b + wa.b);
          a0 = ends[m];
        }
        let far = lit(k.l, x + s * len, false).sun;
        let now = Eight(far.a * exp(-tau.a), far.b * exp(-tau.b));
        keep = Eight(min(now.a / max(bm.a, vec4f(1e-9)), vec4f(20.0)), min(now.b / max(bm.b, vec4f(1e-9)), vec4f(20.0)));
        // Later light has detail below its cells too: where the star finds more or less cover than they did, the first few scatterings follow it.
        kf = lift(now.b.x) / lift(bm.b.x);
      }
      bm = Eight(min(bm.a * keep.a, vec4f(1.0)), min(bm.b * keep.b, vec4f(1.0)));
      ph = Eight(ph.a * kf, ph.b * kf);
    }
    // What this step sends.
    let ray = 0.75 * (1.0 + mu * mu) / PI4;
    let hh = hg(mu, deep.haze_g / (1.0 + deep.haze_g));
    let cl = 0.63 * hg(mu, 0.80) + 0.37 * hg(mu, -0.12);
    let asym = 1.0 - 3.0 * 0.46 * dot(f3, dl);
    let hs = Eight(g.hs.a * pg.y, g.hs.b * pg.y);
    let al = Eight(g.abs_.a + g.ha.a * pg.y + g.dye.a * pg.x + ab.a, g.abs_.b + g.ha.b * pg.y + g.dye.b * pg.x + ab.b);
    let ex = Eight(g.sca.a + hs.a + al.a + sc.a, g.sca.b + hs.b + al.b + sc.b);
    if (ex.b.x * ds > 0.7 && again < 3 && ds > 0.06 * u) { p -= 0.5 * ds * d; ds *= 0.33; again += 1; continue; }
    again = 0;
    let ea = deep.e[0] * bm.a;
    let eb = deep.e[1] * bm.b;
    let fa = ph.a / PI4;
    let fb = ph.b / PI4;
    let so = Eight((g.sca.a * (ray * ea + fa) + hs.a * (hh * ea + fa) + sc.a * (cl * ea + fa * asym) + al.a * g.pl.a) / max(ex.a, vec4f(1e-12)), (g.sca.b * (ray * eb + fb) + hs.b * (hh * eb + fb) + sc.b * (cl * eb + fb * asym) + al.b * g.pl.b) / max(ex.b, vec4f(1e-12)));
    let e = Eight(exp(-ex.a * ds), exp(-ex.b * ds));
    li.a += tr.a * (1.0 - e.a) * so.a;
    li.b += tr.b * (1.0 - e.b) * so.b;
    way += tr.b.x * (1.0 - e.b.x) * vec2f(dist, 1.0);
    tr = Eight(tr.a * e.a, tr.b * e.b);
    let depths = vec4f(deep.sca[1].x + deep.abs_[1].x, deep.sca[3].x + deep.abs_[3].x, deep.sca[5].x + deep.abs_[5].x, deep.sca[7].x + deep.abs_[7].x);
    true_depth += dot(c * depths, deep.whole) * ds;
    // Bent toward denser gas.
    let bend = g.dnu * ds;
    if (abs(bend) > 1e-9) { d = normalize(d + bend * (ax.u - cosu * d)); }
    p += 0.5 * ds * d;
    dist += ds;
    if (largest(tr) < deep.done) { break; }
    let zn = deep_high(p);
    if (zn > deep.top && dot(vec3f(p.xy, deep.rp + p.z), d) > 0.0) { gone = true; break; }
    if (zn < deep.rz0 + 1.0) { break; }
    // Next step: cells where there is cloud, whole blocks where there is none, never far past one mean free path.
    let ac = max(abs(cosu), 0.02);
    let sn = sqrt(max(1.0 - cosu * cosu, 1e-4));
    let still = zn < deep.ctop && zn > deep.cbot;
    clear = clear || !still;
    let dv = select(3.0 * u, (deep.ctop - deep.cbot) / L.nz, still);
    sig = 0.5 * sig + 0.5 * ex.b.x;
    let near = 0.05 * u + 0.10 * dist * q;
    let base = q * 0.75 * min(dv / ac, max(L.cell / sn, 1.2 * foot));
    var next = 0.0;
    if (clear) {
      var hop = 1e30;
      if (still) {
        let y = local(p);
        hop = base;
        let one = empty(k.l, y, false);
        var two = 1.0;
        if (k.part > 0.0) { two = empty(k.l + 1u, y, false); }
        if (one > 0.0 && two > 0.0) { hop = leave(k.l, y, dl, one); if (k.part > 0.0) { hop = min(hop, leave(k.l + 1u, y, dl, two)); } hop += 0.12 * min(L.cell, dv); }
      }
      next = min(hop, max(q, 0.7) * min(0.16 / max(ex.a.y, 1e-9), max(7.0 * u, 0.05 * dist) * select(4.0, 1.0, still)));
    } else { next = min(min(base, near), max(0.9 * q / max(sig, 1e-6), 0.12 * base)); }
    if (!still) {
      var edge = 1e30;
      if (zn > deep.ctop && cosu < 0.0) { edge = (zn - deep.ctop) / ac + 0.02 * u; } else if (zn < deep.cbot && cosu > 0.0) { edge = (deep.cbot - zn) / ac + 0.02 * u; }
      var haze = 1e30;
      if (zn > deep.ctop) { haze = min(0.25 * u * 27.0 / ac, 0.12 * (dist - t0) + 6.0 * u); }
      next = max(min(next, min(edge, haze)), 0.3 * u);
    }
    ds = max(next, 0.02 * u) * select(0.8, 1.0, clear) * (select(0.85, 0.96, clear) + select(0.3, 0.04, clear) * hash(seed ^ (n * 2654435761u)));
  }
  if (!gone) { tr = Eight(); }
  // The star's disc spread by thin cloud before it (scene.py, `light`); the disc itself is the trace's.
  let wide = 0.0698132 * sqrt(1.0 + min(true_depth, 30.0) * 0.35);
  let off = acos(clamp(dot(d, deep.sun.xyz), -1.0, 1.0)) / wide;
  let glow = (1.0 - exp(-true_depth)) * exp(-0.5 * off * off) / (6.2831853 * wide * wide);
  li.a += tr.a * deep.e[0] * glow;
  li.b += tr.b * deep.e[1] * glow;
  let light = vec3f(dot(deep.see[0], li.a) + dot(deep.see[1], li.b), dot(deep.see[2], li.a) + dot(deep.see[3], li.b), dot(deep.see[4], li.a) + dot(deep.see[5], li.b));
  let part = vec3f(dot(deep.see[0], tr.a * deep.e[0]) + dot(deep.see[1], tr.b * deep.e[1]), dot(deep.see[2], tr.a * deep.e[0]) + dot(deep.see[3], tr.b * deep.e[1]), dot(deep.see[4], tr.a * deep.e[0]) + dot(deep.see[5], tr.b * deep.e[1]));
  let all_ = vec3f(dot(deep.see[0], deep.e[0]) + dot(deep.see[1], deep.e[1]), dot(deep.see[2], deep.e[0]) + dot(deep.see[3], deep.e[1]), dot(deep.see[4], deep.e[0]) + dot(deep.see[5], deep.e[1]));
  textureStore(out_light, id, vec4f(light, way.x / max(way.y, 1e-9)));
  textureStore(out_through, id, vec4f(part / all_, exp(-true_depth)));
}
