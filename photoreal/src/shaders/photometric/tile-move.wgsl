// Moves the tiles of a stored picture over to a new eye. A store keeps, for one eye, light and dust along its rays in layers, and how far off
// what each texel shows lies. When the eye has gone on, a new copy is made for a new eye: tiles whose error is still small are read from
// the old copy where their content stood in it, and only the others are marched. Marched tiles reach MV_EDGE texels past their sides
// where the tile beside them is moved, and fade out there.
//
// Shared by every store. Its user brings, for the layer in hand:
//   mv_stat: array<MvStat>, a storage buffer
//   fn mv_ray(q: vec2f) -> MvRay                     a texel's ray in the new copy, and the stretch of it that the layer covers
//   fn mv_at(p: vec3f) -> vec2f                      a point's texel in the old copy (integers at centres)
//   fn mv_word(q: vec2i) -> u32                      what the old copy stores of a texel's distances
//   fn mv_along(q: vec2i, w: u32, r: MvRay) -> f32   the place along r of what that texel shows; MV_NONE: it shows nothing
//   fn mv_span(q: vec2i) -> vec2u                    the nearest and farthest of those words in the tile that holds q (MvStat of the old copy), nothing in both where it is empty
//   fn mv_rank(w: u32) -> u32                        a word's distance as 16 bits, farther is more, or 0xffff for nothing
//   fn mv_light(h: vec2f) -> vec4f                   light and dust of the old copy, filtered
//   fn mv_four(h: vec2f, k: u32) -> vec4f            channel k of the four texels about h (textureGather)
//   fn mv_inside(h: vec2f) -> bool                   the old copy holds that texel, with a margin of 2
//   fn mv_fresh(q: vec2i) -> MvTexel                 the texel as it was marched for the new eye, in a marched tile or its strip
//   fn mv_put(q: vec2i, light: vec4f, w: u32, s: f32, moved: bool) -> u32    writes the new copy and returns the word; `moved`: w is the old copy's word, s the place now
struct MvRay { o: vec3f, d: vec3f, lo: f32, hi: f32 }
struct MvTexel { light: vec4f, word: u32 }
struct MvTile { at: vec2u, flags: u32, slot: u32 }
const MV_NONE: f32 = 1e30;
const MV_TILE: u32 = 32u;
override MV_EDGE: f32 = 8.0;
override MV_COUNT: bool = false; // count the reads
const MV_SAME: f32 = 0.75;   // texels between where a content was looked for and where it was found
const MV_SEEK: f32 = 24.0;
const MV_MARCHED: u32 = 1u;  // the tile itself; bits 1 to 8: its neighbours, row by row from the corner above left
const MV_PLAIN: u32 = 512u;  // so little fine detail that the filter's own straight line will do
// What the CPU decides by: texels that found nothing in the old copy, and the light's fine detail, 0 to 1 of the light, times 256, summed over the texels with light.
// `near` and `far` bound the distances of its content (mv_rank), near as 0xffff less it; both 0: it is empty.
struct MvStat { lost: atomic<u32>, fine: atomic<u32>, lit: atomic<u32>, reads: atomic<u32>, near: atomic<u32>, far: atomic<u32>, pad: vec2u }

// Places at the corners of four cells of 4 x 4 texels: xy in the old copy, z along the ray, w 1 found, 0 nothing there, -1 lost.
var<workgroup> mv_corner: array<vec4f, 9>;
var<workgroup> mv_first: array<vec2f, 9>;  // and there: the near end of all content on the ray, texels from it to the far end
var<private> mv_reads: u32 = 0u;
var<private> mv_kept: vec3i = vec3i(-1000000); // the word read last: its texel, and the word
fn mv_load(q: vec2i) -> u32 {
  if (any(q != mv_kept.xy)) { mv_kept = vec3i(q, bitcast<i32>(mv_word(q))); mv_reads += 1u; }
  return bitcast<u32>(mv_kept.z);
}

fn mv_try(r: MvRay, s0: f32, tries: i32) -> vec4f {
  var s = clamp(s0, r.lo, r.hi); var h = mv_at(r.o + r.d * s); var empty = true;
  for (var i = 0; i < tries; i++) {
    if (!mv_inside(h)) { return vec4f(h, s, -1.0); }
    let q = vec2i(round(h));
    let to = mv_along(q, mv_load(q), r);
    if (to >= MV_NONE) { break; }
    empty = false; s = clamp(to, r.lo, r.hi);
    let g = mv_at(r.o + r.d * s);
    if (distance(g, h) <= MV_SAME) { return vec4f(g, s, 1.0); }
    h = g;
  }
  return vec4f(h, s, select(-1.0, 0.0, empty));
}
// The stretch of a ray that holds content, from the old copy's tiles on its track: the layer itself may be far thicker.
fn mv_narrow(r: MvRay) -> MvRay {
  var got_all = r; got_all.lo = r.hi; got_all.hi = r.lo;
  let a = mv_at(r.o + r.d * r.lo); let b = mv_at(r.o + r.d * r.hi); let n = min(ceil(distance(a, b) / f32(MV_TILE)), 8.0);
  for (var i = 0.0; i <= n; i += 1.0) {
    let q = vec2i(round(mix(a, b, i / max(n, 1.0)))); let w = mv_span(q); mv_reads += 1u;
    let x = mv_along(q, w.x, r); let y = mv_along(q, w.y, r);
    if (x < MV_NONE) { got_all.lo = min(got_all.lo, x); got_all.hi = max(got_all.hi, y); }
  }
  let pad = 0.02 * max(got_all.hi - got_all.lo, 0.0) + 1e-3 * abs(got_all.hi);
  if (got_all.lo > got_all.hi) { return MvRay(r.o, r.d, r.hi, r.lo); } // nothing
  got_all.lo = clamp(got_all.lo - pad, r.lo, r.hi); got_all.hi = clamp(got_all.hi + pad, r.lo, r.hi);
  return got_all;
}
// From the near end of the content to the far one, along the ray's track through the old copy: the nearest content wins.
fn mv_seek(r: MvRay) -> vec4f {
  let a = mv_at(r.o + r.d * r.lo); let b = mv_at(r.o + r.d * r.hi); let n = min(ceil(distance(a, b)), MV_SEEK);
  var empty = true; var back = vec4f(b, r.hi, -1.0);
  for (var i = 0.0; i <= n; i += 1.0) {
    let h = mix(a, b, i / max(n, 1.0));
    if (!mv_inside(h)) { continue; }
    let q = vec2i(round(h));
    let s = mv_along(q, mv_load(q), r);
    if (s >= MV_NONE) { continue; }
    empty = false; let g = mv_at(r.o + r.d * clamp(s, r.lo, r.hi));
    if (distance(g, h) <= MV_SAME) { return vec4f(g, s, 1.0); }
    back = vec4f(g, s, -1.0);
  }
  return select(back, vec4f(0.5 * (a + b), 0.5 * (r.lo + r.hi), 0.0), empty);
}
// Where the content of a texel stood: `f` of the way through a cell of the block.
fn mv_place(r: MvRay, cell: vec2u, f: vec2f) -> vec4f {
  let i = cell.y * 3u + cell.x;
  let a = mv_corner[i]; let b = mv_corner[i + 1u]; let c = mv_corner[i + 3u]; let d = mv_corner[i + 4u];
  let first = mv_first[i]; let last_first = mv_first[i + 4u]; let near = min(first.x, last_first.x); let track = max(first.y, last_first.y);
  if (a.w == b.w && c.w == d.w && a.w == c.w && a.w >= 0.0) {
    let m = mix(mix(a, b, f.x), mix(c, d, f.x), f.y); let bend = a.xy + d.xy - b.xy - c.xy;
    if (dot(bend, bend) < 1.0 && mv_inside(m.xy)) {
      let q = vec2i(round(m.xy));
      let s = mv_along(q, mv_load(q), r);
      let g = mv_at(r.o + r.d * clamp(s, r.lo, r.hi)); let off = distance(g, m.xy); let own = s < MV_NONE && off <= MV_SAME;
      if (own || (s >= MV_NONE && a.w == 0.0)) {
        // Something small may stand before it, between the corners.
        if (track > 1.5) { let t = mv_try(r, near, 1); if (t.w > 0.0) { return t; } }
        // The smooth place, unless the corners stand on different things.
        return select(m, vec4f(select(m.xy, g, off > 0.25), s, 1.0), own);
      }
    }
  }
  // An edge in depth: the corners' own distances, nearest first, then the whole track.
  var s = vec4f(a.z, b.z, c.z, d.z);
  s = vec4f(min(s.xy, s.zw), max(s.xy, s.zw)); s = vec4f(min(s.x, s.y), max(s.x, s.y), min(s.z, s.w), max(s.z, s.w)); s = vec4f(s.x, min(s.y, s.z), max(s.y, s.z), s.w);
  var last = -MV_NONE;
  if (track > 1.5) { let t = mv_try(r, near, 1); if (t.w > 0.0) { return t; } }
  for (var k = 0; k < 4; k++) {
    if (s[k] - last <= 1e-4 * abs(s[k])) { continue; }
    last = s[k]; let t = mv_try(r, s[k], 1);
    if (t.w > 0.0) { return t; }
  }
  return mv_seek(mv_narrow(r));
}
// Cubic convolution in five filtered reads, the corners left out. Its parameter is -0.6: with -0.5 (Catmull-Rom) repeated moves blur more.
// It would ring by a fifth of a step in light, more with each move: where there is a step, it is held within the four nearest texels.
override MV_STEP: f32 = 0.03; // of the light
var<private> mv_fine: f32;
override MV_A: f32 = -0.6;
fn mv_cubic(h: vec2f) -> vec4f {
  let c = floor(h); let f = h - c; let g = 1.0 - f;
  let a = MV_A * f * g * g; let z = MV_A * g * f * f;
  let y = f * f * ((MV_A + 2.0) * f - (MV_A + 3.0)) + 1.0; let m = 1.0 - a - z;
  let x = c + (m - y) / m;
  let w = array<f32, 5>(m.x * m.y, a.x * m.y, z.x * m.y, m.x * a.y, m.x * z.y);
  let t0 = mv_light(x); let t1 = mv_light(vec2f(c.x - 1.0, x.y)); let t2 = mv_light(vec2f(c.x + 2.0, x.y)); let t3 = mv_light(vec2f(x.x, c.y - 1.0)); let t4 = mv_light(vec2f(x.x, c.y + 2.0));
  mv_reads += 5u;
  let off = abs(t0.xyz - 0.25 * (t1.xyz + t2.xyz + t3.xyz + t4.xyz)); mv_fine = max(off.x, max(off.y, off.z));
  let v = max((w[0] * t0 + w[1] * t1 + w[2] * t2 + w[3] * t3 + w[4] * t4) / (w[0] + w[1] + w[2] + w[3] + w[4]), vec4f(0.0));
  let lo = min(t0, min(min(t1, t2), min(t3, t4))); let hi = max(t0, max(max(t1, t2), max(t3, t4)));
  if (all(hi - lo <= MV_STEP * hi)) { return v; }
  // The brightest colour decides for all three.
  let k = select(select(2u, 1u, t0.y >= t0.z), 0u, t0.x >= max(t0.y, t0.z)); let n4 = mv_four(h, k); let d4 = mv_four(h, 3u); mv_reads += 2u;
  let held = clamp(v[k], min(min(n4.x, n4.y), min(n4.z, n4.w)), max(max(n4.x, n4.y), max(n4.z, n4.w)));
  let hue = select(v.xyz, t0.xyz, v[k] < held); // a dip may have taken all light, and its colour
  return vec4f(hue * held / max(hue[k], 1e-30), clamp(v.w, min(min(d4.x, d4.y), min(d4.z, d4.w)), max(max(d4.x, d4.y), max(d4.z, d4.w))));
}
// Share of a texel that is marched, by how far it lies past the nearest marched tile. e: the texel in its tile.
fn mv_share(flags: u32, e: vec2f) -> f32 {
  if ((flags & MV_MARCHED) != 0u) { return 1.0; }
  if ((flags & 510u) == 0u) { return 0.0; }
  var near = 1e9;
  for (var i = 0u; i < 9u; i++) {
    if (i == 4u || (flags & (1u << select(i + 1u, i, i > 4u))) == 0u) { continue; }
    let to = vec2f(f32(i % 3u), f32(i / 3u)) - 1.0;
    near = min(near, length(select(select(vec2f(0.0), e + 1.0, to < vec2f(0.0)), f32(MV_TILE) - e, to > vec2f(0.0))));
  }
  return clamp(1.0 - near / (MV_EDGE + 1.0), 0.0, 1.0);
}
// One texel of a block of 8 x 8. `size`: texels of the copy.
fn mv_block(t: MvTile, part: vec2u, li: u32, size: vec2u) {
  let base = t.at + 8u * part; let e = 8u * part + vec2u(li % 8u, li / 8u); let q = t.at + e;
  if ((t.flags & MV_MARCHED) == 0u && li < 9u) {
    let r = mv_ray(vec2f(base) - 0.5 + 4.0 * vec2f(f32(li % 3u), f32(li / 3u)));
    let c = mv_narrow(r); let mid = 0.5 * (c.lo + c.hi);
    if (c.lo > c.hi) { mv_corner[li] = vec4f(mv_at(r.o + r.d * mid), mid, 0.0); mv_first[li] = vec2f(mid, 0.0); }
    else {
      let track = distance(mv_at(r.o + r.d * c.lo), mv_at(r.o + r.d * c.hi));
      var p = vec4f(-1.0); if (track <= 1.5) { p = mv_try(c, mid, 1); }
      if (p.w <= 0.0) { p = mv_seek(c); }
      mv_corner[li] = p; mv_first[li] = vec2f(c.lo, track);
    }
  }
  workgroupBarrier();
  var rank = 0xffffu; var lost = false; mv_fine = 0.0; var light = vec4f(0.0);
  if (all(q < size)) {
    let g = mv_share(t.flags, vec2f(e)); var word = 0u; var s = 0.0; var moved = false;
    if (g < 1.0) {
      let u = vec2u(li % 8u, li / 8u);
      let p = mv_place(mv_ray(vec2f(q)), u / 4u, (vec2f(u % 4u) + 0.5) / 4.0);
      lost = p.w < 0.0;
      if ((t.flags & MV_PLAIN) != 0u) { light = mv_light(p.xy); mv_reads += 1u; } else { light = mv_cubic(p.xy); }
      word = mv_load(vec2i(round(p.xy))); s = p.z; moved = true;
    }
    if (g > 0.0) {
      let x = mv_fresh(vec2i(q)); mv_reads += 2u;
      light = mix(light, x.light, g);
      if (g >= 0.5) { word = x.word; moved = false; }
    }
    rank = mv_rank(mv_put(vec2i(q), light, word, s, moved));
  }
  let most = max(light.x, max(light.y, light.z));
  if (lost) { atomicAdd(&mv_stat[t.slot].lost, 1u); }
  if (most > 0.0) { atomicAdd(&mv_stat[t.slot].fine, u32(256.0 * min(mv_fine / most, 1.0))); atomicAdd(&mv_stat[t.slot].lit, 1u); }
  if (rank < 0xffffu) { atomicMax(&mv_stat[t.slot].near, 0xffffu - rank); atomicMax(&mv_stat[t.slot].far, rank); }
  if (MV_COUNT) { atomicAdd(&mv_stat[t.slot].reads, mv_reads); }
}
