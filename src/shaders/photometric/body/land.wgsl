// The ground of a sphere: its height and substances from pages (src/photometric/body/land), the ray that meets it, and the
// light it sends back. Lengths in km. Needs light.wgsl and the trace's `view`.

struct Soil { sent: vec3f, inertia: f32, takes: array<vec4f, 2> }   // share sent back in the bands; J m-2 K-1 s-1/2; share of each source's heat it takes
struct LandBody {
  axes: array<vec4f, 3>,       // the view's axes on the ground's
  pole: vec3f, radius: f32,
  noon: vec3f, top: f32,       // the first sun's meridian
  bottom: f32, pixel: f32, levels: u32, shade: f32,   // shade: s a shadow is taken to have lain
  under: vec3f, above: f32,    // the place under the eye (unit vector) and the eye's height over the sphere
  texel: f32, surge: f32, width: f32, hot: f32,       // the coarser of the two levels read has texels this many pixels wide, or up to twice that; of a made world (land/made.ts): its light law, and K where its first sun stands overhead, 0 without melt
  watts: array<vec4f, 8>,      // W m-2 for each unit of a source's light in the green channel
  // Where `under` lies: on the faces along each axis (its two coordinates, its part along the axis, that part's sign; 0: too far to the
  // side to be of use), and on every level's pages for each axis (two page numbers as i32, two rests as f32).
  on: array<vec4f, 3>, cells: array<vec4u, 78>,
  soils: array<Soil, 8>,
  heat: array<array<vec4f, 2>, 2701>,      // K, of each soil on level ground: heat.ts
  glow: array<array<vec4f, 64>, 8>,        // of each soil, 20 K to 4000 K in even ratios: log of what it sends out in the bands; share of a black body's heat it sends out
}
struct Lands {
  now: f32, mask: u32, pad0: f32, pad1: f32,   // the store's clock, s; entries of the table less one
  paint: array<vec4f, 3>,                  // of pages that hold colours and no soils (land/placed.ts): what each of the three gives to the bands
  bodies: array<LandBody>,
}
// `high` and `steep` hold for the page and all finer ones on it: its highest ground and steepest slope. name: ball 8 bits, face 3, level 5, fifth
// substance 8. since: when it began to come (above 0) or to go (below), on the clock.
struct Head { mid: f32, names: u32, high: f32, steep: f32, rest: array<vec4f, 2>, name: u32, i: u32, j: u32, since: f32 }
struct Pages { table: array<u32, LAND_TABLE>, heads: array<Head> }   // the table: slot + 1 in 16 bits, 16 of the name's hash (land/table.ts)
@group(0) @binding(8) var<storage, read> lands: Lands;
@group(0) @binding(9) var<storage, read> pages: Pages;
@group(0) @binding(10) var land_smooth: sampler;
@group(0) @binding(11) var land_height: texture_2d_array<f32>;
@group(0) @binding(12) var land_share: texture_2d_array<f32>;
@group(0) @binding(13) var land_state: texture_2d_array<f32>;
@group(0) @binding(14) var land_cover: texture_2d_array<f32>;

const LAND_TABLE = 16384u;
const LAND_PROBES = 16u;
const LAND_FADE = 0.4;    // s
const LAND_PAINTED = 255u;   // land/placed.ts PAINTED, and one
const LAND_CELLS = 64.0;
var<private> ground: u32;   // the row of the ground the ray is at
const LAND_STEPS = 192u;  // the longest of 1260 rays about the skyline, seen from 2 m, took 170
const LAND_EVEN = 32u;    // steps after which a ray that still grazes the ground takes longer ones: twice as long every 16

fn to_ground(v: vec3f) -> vec3f { return lands.bodies[ground].axes[0].xyz * v.x + lands.bodies[ground].axes[1].xyz * v.y + lands.bodies[ground].axes[2].xyz * v.z; }
fn to_view(v: vec3f) -> vec3f { return vec3f(dot(lands.bodies[ground].axes[0].xyz, v), dot(lands.bodies[ground].axes[1].xyz, v), dot(lands.bodies[ground].axes[2].xyz, v)); }

// Places on the ground are given as `off`, the way from `under` to the place's unit vector: near the eye it is small and so exact.
// front: the place's part along the face's axis; du: its face coordinates less those of `under`, where `near`.
struct FaceSpot { face: u32, uv: vec2f, front: f32, u: vec3f, v: vec3f, w: vec3f, du: vec2f, near: bool }
fn face_spot(off: vec3f) -> FaceSpot {
  let p = lands.bodies[ground].under + off;
  let m = abs(p);
  var a = 2u;
  if (m.x >= m.y && m.x >= m.z) { a = 0u; } else if (m.y >= m.z) { a = 1u; }
  let b = (a + 1u) % 3u;
  let c = (a + 2u) % 3u;
  var u = vec3f(0.0); u[b] = 1.0;
  var v = vec3f(0.0); v[c] = 1.0;
  let way = select(1.0, -1.0, p[a] < 0.0);
  var w = vec3f(0.0); w[a] = way;
  let o = lands.bodies[ground].on[a];
  let du = (vec2f(off[b], off[c]) - o.xy * way * off[a]) / m[a];
  return FaceSpot(2u * a + select(0u, 1u, p[a] < 0.0), vec2f(p[b], p[c]) / m[a], m[a], u, v, w, du, o.w == way);
}
// A place in a page: the page's slot, the node counted from its first, and the layer and corner of its texels.
struct PageSpot { page: u32, node: vec2f, corner: vec2f, layer: i32, scale: f32, level: u32 }
// The slot of a page, or none: as PageTable.find.
fn find_page(name: u32, ij: vec2u) -> u32 {
  var h = (name * 0x9e3779b1u) ^ (ij.x * 0x85ebca6bu) ^ (ij.y * 0xc2b2ae35u);
  h = (h ^ (h >> 15u)) * 0x2c1b3c6du;
  h = (h ^ (h >> 12u)) * 0x297a2d39u;
  h ^= h >> 15u;
  for (var k = 0u; k < LAND_PROBES; k++) {
    let e = pages.table[(h + k) & lands.mask];
    if (e == 0u) { break; }
    if ((e >> 16u) != (h >> 16u)) { continue; }
    let slot = (e & 0xffffu) - 1u;
    if ((pages.heads[slot].name & 0xffffu) == name && pages.heads[slot].i == ij.x && pages.heads[slot].j == ij.y) { return slot; }
  }
  return 0xffffffffu;
}
fn page_spot(f: FaceSpot, wanted: u32) -> PageSpot {
  // Never past the finest: a number that is not one turns into the largest there is, and this would count down from it.
  var level = min(wanted, lands.bodies[ground].levels);
  loop {
    let across = f32(1u << level);
    var ij = vec2i(0);
    var inside = vec2f(0.0);
    if (f.near) {
      let cell = lands.bodies[ground].cells[3u * level + (f.face >> 1u)];
      let g = bitcast<vec2f>(cell.zw) + f.du * (0.5 * across);
      let k = floor(g);
      ij = bitcast<vec2i>(cell.xy) + vec2i(k);
      inside = g - k;
    } else {
      let g = (f.uv + 1.0) * 0.5 * across;
      ij = vec2i(floor(g));
      inside = g - floor(g);
    }
    // On the last page's far edge, and never off the face.
    let kept = clamp(ij, vec2i(0), vec2i((1 << level) - 1));
    inside = clamp(inside + vec2f(ij - kept), vec2f(0.0), vec2f(1.0));
    let slot = find_page(ground | (f.face << 8u) | (level << 11u), vec2u(kept));
    if (level == 0u || slot != 0xffffffffu) {
      let s = min(slot, arrayLength(&pages.heads) - 1u);
      return PageSpot(s, inside * LAND_CELLS, vec2f(f32(s % 30u), f32(s / 30u % 30u)) * 68.0 + 1.5, i32(s / 900u), 32.0 * across, level);
    }
    level--;
  }
}
// The share of a page that shows over its coarser one: a page that comes late, or leaves, does so over a while.
fn page_shown(s: PageSpot) -> f32 {
  let since = pages.heads[s.page].since;
  let t = clamp((lands.now - abs(since)) / LAND_FADE, 0.0, 1.0);
  return select(select(t, 1.0 - t, since < 0.0), 1.0, s.level == 0u);
}
fn read_page(t: texture_2d_array<f32>, s: PageSpot, node: vec2f) -> vec4f {
  return textureSampleLevel(t, land_smooth, (s.corner + node) / 2040.0, s.layer, 0.0);
}
// The level whose texel is as wide as this where a face's front is `front`: away from its middle texels grow smaller.
fn land_level(width: f32, front: f32) -> f32 { return clamp(log2(lands.bodies[ground].radius * front * sqrt(front) / (32.0 * max(width, 1e-9))), 0.0, f32(lands.bodies[ground].levels)); }
const LAND_UNDER = 6u;   // coarser pages looked through under one that is not all there: they may be new themselves
// 2, but no compiler can know it: a loop with a number it knows is laid out again as so many copies of what is in it.
fn twice() -> u32 { return select(2u, 1u, lands.now < -1e30); }
// One search of the page table for both levels and for all that lies under a page: a compiler makes that search anew at each place that calls it.
fn land_h(off: vec3f, level: f32) -> f32 {
  let f = face_spot(off);
  let l = u32(level);
  let t = level - f32(l);
  var both = vec2f(0.0);
  for (var q = 0u; q < twice(); q++) {
    if (q == 1u && t < 0.02) { return both.x; }
    var h = 0.0;
    var left = 1.0;
    var wanted = l + q;
    for (var k = 0u; k < LAND_UNDER; k++) {
      let s = page_spot(f, wanted);
      let part = left * select(page_shown(s), 1.0, k == LAND_UNDER - 1u);
      if (part > 0.0) { h += part * (pages.heads[s.page].mid + 1e-3 * read_page(land_height, s, s.node).x); }
      left -= part;
      if (left <= 0.0) { break; }
      wanted = s.level - 1u;
    }
    both[q] = h;
  }
  return mix(both.x, both.y, t);
}

// cover: of the pixel; at: unit vector from the centre, view axes; off: the same place on the ground's axes, from `under`; far: from the eye
struct LandHit { cover: f32, at: vec3f, h: f32, level: f32, off: vec3f, far: f32 }

// A ray about a sphere: places `base + d v`; the square of their distance from the centre is R^2 + c.x + c.y v + v^2; `far` from the eye to v = 0.
// Counted from the eye when that is near the ground, else from the ray's lowest point: either way small numbers are not lost in large ones.
struct Path { base: vec3f, far: f32, d: vec3f, c: vec2f, first: f32, last: f32 }
fn path_height(q: Path, v: f32) -> f32 { let e = q.c.x + v * (q.c.y + v); return e / (sqrt(lands.bodies[ground].radius * lands.bodies[ground].radius + e) + lands.bodies[ground].radius); }
// Where the ray goes down through (side -1) or up through (1) this height; `none` if it does not.
fn path_at(q: Path, h: f32, side: f32, none: f32) -> f32 {
  let e = 0.25 * q.c.y * q.c.y - q.c.x + h * (2.0 * lands.bodies[ground].radius + h);
  if (e < 0.0) { return none; }
  // Without taking two like numbers from each other.
  let half = -0.5 * q.c.y;
  let root = sqrt(e);
  if (side * half < 0.0) { return (q.c.x - h * (2.0 * lands.bodies[ground].radius + h)) / (half - side * root); }
  return half + side * root;
}
// The place at `v` of a ray whose height there is `a`, from `under`. `way`: the ray on the ground's axes; `base`: where v = 0, from the centre.
fn ray_off(near_by: bool, base: vec3f, way: vec3f, v: f32, a: f32) -> vec3f {
  let n = lands.bodies[ground].under;
  // From the eye, without taking two like numbers from each other.
  if (near_by) { return (n * (lands.bodies[ground].above - a) + way * v) / (lands.bodies[ground].radius + a); }
  return normalize(base + way * v) - n;
}
// How far from here (r from the centre) the ray leaves the page it is on.
fn page_end(f: FaceSpot, s: PageSpot, r: f32, d: vec3f) -> f32 {
  let side = s.node / LAND_CELLS;
  let edge = f.uv + (vec2f(1.0) - side) * 64.0 / s.scale;
  let back = f.uv - side * 64.0 / s.scale;
  // Outward speeds over the planes through the centre and the page's four sides, and the ways to them.
  let ahead = vec2f(dot(d, f.u), dot(d, f.v)) - edge * dot(d, f.w);
  let behind = back * dot(d, f.w) - vec2f(dot(d, f.u), dot(d, f.v));
  let k = f.front * r * 64.0 / s.scale;
  let far = select(vec2f(1e30), (vec2f(1.0) - side) * k / max(ahead, vec2f(1e-12)), ahead > vec2f(1e-12));
  let near = select(vec2f(1e30), side * k / max(behind, vec2f(1e-12)), behind > vec2f(1e-12));
  return min(min(far.x, far.y), min(near.x, near.y));
}

// Where a ray meets the ground. `low`: from the centre of the sphere to the ray's lowest point; `far`: from the eye to that;
// `power`: square of the eye's distance from the centre less the radius squared; half2: the radius squared less the square of |low|; `thin`: taken off the cover at the edge.
fn land_hit(low: vec3f, d: vec3f, far: f32, power: f32, half2: f32, thin: f32) -> LandHit {
  let R = lands.bodies[ground].radius;
  let near_by = power < R * R;
  var q = Path(select(low, low - d * far, near_by), select(far, 0.0, near_by), d, select(vec2f(-half2, 0.0), vec2f(power, -2.0 * far), near_by), 0.0, 0.0);
  let begin = select(-far, 0.0, near_by);
  // Half a pixel and more above the highest ground, for the edge.
  let top = max(lands.bodies[ground].top, max(far, 0.0) * lands.bodies[ground].pixel);
  let lowest = -0.5 * q.c.y;
  q.last = path_at(q, top, 1.0, -1e30);
  if (q.last <= begin) { return LandHit(); }
  q.first = max(path_at(q, top, -1.0, begin), begin);
  // The lowest point is never stepped over: there the edge of a round body is.
  let base = to_ground(q.base);
  let way = to_ground(d);
  var v = q.first;
  var page_level = 0u;
  var before = vec2f(v, 0.0);
  var found = false;
  var hit = LandHit();
  var close = 1e9;
  var deep = 0.0;
  var i = 0u;
  for (; i < LAND_STEPS && v <= q.last; i++) {
    let longer = exp2(f32(max(i, LAND_EVEN) - LAND_EVEN) / 16.0);
    let a = path_height(q, v);
    let off = ray_off(near_by, base, way, v, a);
    let f = face_spot(off);
    let px = max((q.far + v) * lands.bodies[ground].pixel, 1e-7);
    let level = land_level(lands.bodies[ground].texel * px, f.front);
    let s = page_spot(f, page_level);
    let high = pages.heads[s.page].high;
    let end = v + page_end(f, s, lands.bodies[ground].radius + a, way) + 0.25 * px;
    // Above all of this page: on to its end, or to where the ray comes down to its highest ground. A pixel to spare, for the edge.
    if (a > high + px) {
      let down = path_at(q, high + 0.99 * px, -1.0, 1e30);
      // Already there: 32 bits may hold the place it lands on a hair too high. It creeps on; to the page's end would be through the ground.
      let there = down <= v && v < lowest;
      let on = max(select(select(end, min(end, down), down > v), v, there), v + 0.25 * longer * px);
      v = select(on, lowest, v < lowest && on > lowest);
      page_level = u32(max(i32(page_level) - 1, 0));
      continue;
    }
    if (page_level < min(u32(level) + 1u, lands.bodies[ground].levels)) { page_level++; continue; }
    let r = R + a;
    let h = land_h(off, level);
    let gap = a - h;
    if (!found && gap / px < close) { close = gap / px; hit = LandHit(0.0, q.base + d * v, h, level, off, q.far + v); }
    if (gap < 0.0) {
      if (!found) {
        found = true;
        var y = select(v, mix(before.x, v, before.y / (before.y - gap)), before.y > 0.0);
        // Once more from there, with the height it has.
        let there = land_h(ray_off(near_by, base, way, y, path_height(q, y)), level);
        let down = path_at(q, there, -1.0, 1e30);
        if (down > before.x && down < v) { y = down; }
        hit = LandHit(0.0, q.base + d * y, there, level, ray_off(near_by, base, way, y, there), q.far + y);
      }
      deep = max(deep, -gap / px);
      if (deep >= 0.5 + thin) { break; }
    }
    before = vec2f(v, gap);
    let falls = max(-(v + 0.5 * q.c.y) / r, 0.0);
    let on = min(v + max(abs(gap) / (pages.heads[s.page].steep + falls + 1e-6), select(0.5, 1.0, found) * longer * px), max(end, v + 0.25 * longer * px));
    v = select(on, lowest, v < lowest && on > lowest);
  }
  // Steps ran out over the ground: the ray ends on level ground as high as here, or where it is lowest. On the ground in any case: the sky must not show through.
  if (!found && i >= LAND_STEPS && v <= q.last) {
    let px = max((q.far + v) * lands.bodies[ground].pixel, 1e-7);
    let off = ray_off(near_by, base, way, v, path_height(q, v));
    let level = land_level(lands.bodies[ground].texel * px, face_spot(off).front);
    let h = land_h(off, level);
    let down = path_at(q, h, -1.0, 1e30);
    let y = max(select(lowest, down, down < 1e30), v);
    found = true;
    deep = 0.5 + thin;
    hit = LandHit(0.0, q.base + d * y, h, level, ray_off(near_by, base, way, y, h), q.far + y);
  }
  hit.at = normalize(hit.at);
  hit.cover = clamp(select(0.5 - close, 0.5 + deep, found) - thin, 0.0, 1.0);
  return hit;
}

// `slope`, `soils`: as the pages have them, for the shape of the ground and its heat. `high`: its height, km. What only the eye sees close by, where the part `close` is on (ground-matter.wgsl):
// `grain`, to be added to the slope for the light alone; `sand`, by how much the second soil's own pattern changes its colour; `sent` and `spread` have it in them.
struct Lie { slope: vec3f, spread: f32, sent: vec3f, high: f32, strewn: vec4f, soils: array<f32, 8>, grain: vec3f, sand: vec3f,
  lamp: vec2f, gloss: vec2f, closed: f32, melt: vec2f }   // of a made world: how much of the sky over the slope ground hides; warmth of its crust, K, and share where the melt lies open; `lamp`: light of other melt that
// falls here, of 30 parts of a logarithm from e^-26 steradians of a black body, and the step of its heat; `gloss`: share of a mirror's, and whether walls stand round it (land-makers/lava-places/heat.ts)
// Of a painted page, by what its maker says lies on a texel (placed.ts `way`; flora/sites/grown.ts, LIES): the row of the soil that is most like it. Read from one texel, never between two: the numbers
// are names. 2 snow, 5 bare soil, 6 leaf litter, 7 low green, 10 moss, 11 sand, 12 rock; the others are grounds of the old makers, which said no more. Sand is the dark one's row: that of the second soil brings a
// colour of its own.
fn painted_soil(way: u32) -> u32 {
  var soil = 3u;
  switch way {
    case 2u: { soil = 7u; }
    case 6u, 7u, 10u: { soil = 6u; }
    case 11u: { soil = 4u; }
    case 12u: { soil = 0u; }
    default: {}
  }
  // A dry world's list has neither leaves nor snow.
  return select(3u, soil, any(lands.bodies[ground].soils[soil].sent > vec3f(0.0)));
}
fn lie_on(o: ptr<function, Lie>, f: FaceSpot, s: PageSpot, w: f32) {
  let here = read_page(land_height, s, s.node);
  let du = read_page(land_height, s, s.node + vec2f(0.5, 0.0)).x - read_page(land_height, s, s.node - vec2f(0.5, 0.0)).x;
  let dv = read_page(land_height, s, s.node + vec2f(0.0, 0.5)).x - read_page(land_height, s, s.node - vec2f(0.0, 0.5)).x;
  (*o).slope += w * 1e-3 * s.scale / (f.front * lands.bodies[ground].radius) * (du * (f.u - f.uv.x * f.w) + dv * (f.v - f.uv.y * f.w));
  if (lands.bodies[ground].hot != 0.0) {
    let open = read_page(land_state, s, s.node).z;
    let rough = read_page(land_cover, s, s.node).x;
    (*o).melt += w * vec2f(here.y, open * open);
    (*o).spread += w * rough * rough;
  } else { (*o).spread += w * here.y; }
  (*o).high += w * (pages.heads[s.page].mid + 1e-3 * here.x);
  let share = read_page(land_share, s, s.node);
  let state = read_page(land_state, s, s.node);
  let fifth = state.w;
  let rest = max(1.0 - fifth - dot(share, vec4f(1.0)), 0.0);
  let names = pages.heads[s.page].names;
  // On a painted page of any other land: the share that trees hide.
  if (lands.bodies[ground].width != 0.0) { (*o).closed += w * select(state.y, state.w, (names & 255u) == LAND_PAINTED); } else if ((names & 255u) == LAND_PAINTED) { (*o).closed += w * state.w; }
  if ((names & 255u) == LAND_PAINTED) {
    let c = share.rgb * share.rgb;
    (*o).sent += w * (c.r * lands.paint[0].rgb + c.g * lands.paint[1].rgb + c.b * lands.paint[2].rgb);
    // What lies there gives its grain and its heat; where nobody says, it is loose soil.
    (*o).soils[painted_soil(u32(textureLoad(land_share, vec2i(s.corner + s.node), s.layer, 0).w * 255.0 + 0.5) >> 4u)] += w;
    let strewn = read_page(land_cover, s, s.node);
    (*o).strewn += w * strewn * strewn;
    if (lands.bodies[ground].hot < 0.0) { (*o).lamp += w * vec2f(state.y + (share.w - 0.50196) / 255.0 * step(0.002, state.y), strewn.w); (*o).gloss += w * strewn.zy; }
    return;
  }
  for (var k = 0u; k < 13u; k++) {
    var soil = k;
    var part = 0.0;
    if (k < 4u) { soil = ((names >> (8u * k)) & 255u) - 1u; part = share[k]; }
    else if (k == 4u) { soil = (pages.heads[s.page].name >> 16u) & 255u; part = fifth; }
    else { soil = k - 5u; part = rest * pages.heads[s.page].rest[soil / 4u][soil % 4u]; }
    if (part <= 0.0) { continue; }
    part *= w;
    (*o).sent += part * lands.bodies[ground].soils[soil].sent;
    (*o).soils[min(soil, 7u)] += part;
  }
  if (lands.bodies[ground].width != 0.0) { return; }
  let c = read_page(land_cover, s, s.node);
  (*o).strewn += w * c * c;
}
// What lies at a place: gradient of the height (ground axes), and its substances mixed by the area they cover, which is right in every band.
fn land_lie(off: vec3f, level: f32) -> Lie {
  let f = face_spot(off);
  var o = Lie();
  let l = u32(level);
  let t = level - f32(l);
  for (var n = 0u; n < 2u; n++) {
    var left = select(1.0 - t, t, n == 1u);
    if (left < 0.02) { continue; }
    var s = page_spot(f, l + n);
    for (var k = 0u; k < LAND_UNDER; k++) {
      let w = left * select(page_shown(s), 1.0, k == LAND_UNDER - 1u);
      if (w > 0.0) { lie_on(&o, f, s, w); }
      left -= w;
      if (left <= 0.0) { break; }
      s = page_spot(f, s.level - 1u);
    }
  }
  o.sand = vec3f(1.0);
  // #place lie
  return o;
}

const EDGE_GROWS = 1.15;
const EDGE_FAR = 96u;   // steps from the finest texel to 0.3 of the radius: 76
// Sine of the height at which the ground at distance D along `way` stands, seen from height h at p.
fn edge_from(p: vec3f, off: vec3f, way: vec3f, h: f32, D: f32, level: f32) -> f32 {
  let a = D / lands.bodies[ground].radius;
  let c = 2.0 * sin(0.5 * a) * sin(0.5 * a);
  let q = land_h(off - p * c + way * sin(a), level);
  let rise = (q - h) - (lands.bodies[ground].radius + q) * c;
  return rise / length(vec2f(rise, (lands.bodies[ground].radius + q) * sin(a)));
}
// How high the ground stands towards a sun, as the sine of its angle above the level: marched, so a ridge can cut a sun's disc.
fn land_edge(p: vec3f, off: vec3f, h: f32, sun: vec3f, slope: vec3f, level: f32) -> f32 {
  let up = dot(sun, p);
  // Below what the highest ground of this world can see past the round of it, a sun is gone.
  if (up < -1.02 * sqrt(2.0 * lands.bodies[ground].top / lands.bodies[ground].radius)) { return 1.0; }
  if (up > 0.7) { return -1.0; }
  let way = normalize(sun - p * up);
  let g = dot(slope, way);
  var top = g / sqrt(1.0 + g * g);
  let R = lands.bodies[ground].radius;
  let front = face_spot(off).front;
  let texel = R * front * sqrt(front) / (32.0 * exp2(level));
  // First by steps that grow with the distance, on ground averaged as widely; then closely about the highest found.
  var best = 0.0;
  var D = texel;
  for (var i = 0u; i < EDGE_FAR && D < 0.3 * R; i++) {
    if (i > 0u) { D *= EDGE_GROWS; }
    // As far as the highest ground could still stand above what is found.
    let a = D / R;
    if ((lands.bodies[ground].top - h) - (R + lands.bodies[ground].top) * 2.0 * sin(0.5 * a) * sin(0.5 * a) < top * D) { break; }
    let e = edge_from(p, off, way, h, D, min(level, land_level(0.5 * (EDGE_GROWS - 1.0) * D, front)));
    if (e > top) { top = e; best = D; }
  }
  if (best > 0.0) {
    var wide = best * (EDGE_GROWS - 1.0);
    for (var i = 0u; i < 4u; i++) {
      wide *= 0.5;
      let here = best;
      for (var k = -1.0; k < 2.0; k += 2.0) {
        let e = edge_from(p, off, way, h, here + k * wide, level);
        if (e > top) { top = e; best = here + k * wide; }
      }
    }
  }
  return top;
}

// Rough matte ground (Oren and Nayar 1994): facets of this spread of slopes, each matte, some hidden and some in shadow. For even ground
// it is the plain cosine. The one light law of the ground: cloud/rock-look's replaces it.
fn land_law(n: vec3f, l: vec3f, v: vec3f, spread: f32) -> f32 {
  let nl = dot(n, l);
  let nv = max(dot(n, v), 1e-3);
  if (nl <= 0.0) { return 0.0; }
  let s = dot(l, v) - nl * nv;
  return nl * (1.0 - 0.5 * spread / (spread + 0.33)) + 0.45 * spread / (spread + 0.09) * select(s * nl, s * nl / max(nl, nv), s > 0.0);
}

// The light laws of the old worlds (cloud/planet-land-2, planet-surfaces/materials.ts), line by line. Hapke's for soil: `w` single scattering, backward lobe, surge and
// its width; `P`: the part that hangs on the phase angle alone. Radiance over what falls on a face turned to the light, times pi.
fn hapke_part(w: vec3f, mu0: f32, mu: f32, P: f32) -> vec3f {
  let g = sqrt(vec3f(1.0) - w);
  let h0 = (1.0 + 2.0 * mu0) / (vec3f(1.0) + 2.0 * mu0 * g);
  let h1 = (1.0 + 2.0 * mu) / (vec3f(1.0) + 2.0 * mu * g);
  return w / 4.0 * (mu0 / (mu0 + mu + 1e-6)) * (vec3f(P) + h0 * h1 - vec3f(1.0));
}
fn hapke_phase(g: f32, surge: f32, width: f32) -> f32 {
  let b = 0.24;
  let c = 0.45;
  let cg = cos(g);
  let P = (1.0 + c) / 2.0 * (1.0 - b * b) / pow(1.0 - 2.0 * b * cg + b * b, 1.5) + (1.0 - c) / 2.0 * (1.0 - b * b) / pow(1.0 + 2.0 * b * cg + b * b, 1.5);
  return (1.0 + surge / (1.0 + tan(min(g, 3.1) / 2.0) / width)) * P;
}
// The single scattering that sends back `r` seen straight on under a light 30 degrees off, by halving.
fn hapke_w(r: vec3f) -> vec3f {
  let P = hapke_phase(0.5236, 1.6, 0.06);
  var a = vec3f(0.0);
  var b = vec3f(0.9999);
  for (var i = 0u; i < 16u; i++) {
    let m = (a + b) / 2.0;
    let less = hapke_part(m, 0.866, 1.0, P) / 0.866 < r;
    a = select(a, m, less);
    b = select(m, b, less);
  }
  return (a + b) / 2.0;
}
// Airless soil underfoot as the old ground has it (cloud/ground-real, draw.rs, way 1): shadows hide behind their own grains when the star is at one's back. Radiance over what falls on a face turned to the light, times pi.
fn land_airless(n: vec3f, l: vec3f, v: vec3f, sent: vec3f) -> vec3f {
  let nl = dot(n, l);
  if (nl <= 0.0) { return vec3f(0.0); }
  let nv = max(dot(n, v), 0.03);
  let cg = clamp(dot(v, l), -1.0, 1.0);
  let b = 1.0 + 1.0 / (1.0 + tan(min(acos(cg), 3.1) * 0.5) / 0.06);
  let ph = 1.0 + 0.30 * cg * 0.8 + 0.25 * (1.5 * cg * cg - 0.5);
  let dark = max(vec3f(1.0) - sent * 1.6, vec3f(0.0));
  let w = vec3f(1.0) - dark * dark * 0.85;
  let y = sqrt(max(vec3f(1.0) - w, vec3f(0.0)));
  let hl = (1.0 + 2.0 * nl) / (vec3f(1.0) + 2.0 * nl * y);
  let hv = (1.0 + 2.0 * nv) / (vec3f(1.0) + 2.0 * nv * y);
  return w / 4.0 / (nl + nv) * (vec3f(b * ph) + hl * hv - vec3f(1.0)) * nl * 1.15;
}
fn slopes_hide(mu: f32, sigma: f32) -> f32 {
  if (mu >= 0.9999 || sigma < 1e-4) { return 0.0; }
  let a = max(mu, 1e-4) / (sigma * 1.41421356 * sqrt(1.0 - min(mu * mu, 0.99999)));
  return select((1.0 - 1.259 * a + 0.396 * a * a) / (3.535 * a + 2.181 * a * a), 0.0, a > 1.6);
}
// Mean over slopes too small to draw, nine of them, each by the area it shows. `w`: hapke_w of the soil; a width below 0 is plain matte, and then what it sends back.
fn made_law(n: vec3f, l: vec3f, v: vec3f, sigma2: f32, w: vec3f, surge: f32, width: f32) -> vec3f {
  if (width < -1.5) { return w * land_law(n, l, v, surge); }
  let ml = dot(n, l);
  let mv = max(dot(n, v), 0.02);
  let soil = width > 0.0;
  var P = 0.0;
  if (soil) { P = hapke_phase(acos(clamp(dot(l, v), -1.0, 1.0)), surge, width); }
  if (sigma2 < 4e-4) {
    if (ml <= 0.0) { return vec3f(0.0); }
    if (soil) { return hapke_part(w, ml, mv, P); }
    return w * ml;
  }
  let s = sqrt(min(sigma2, 0.6));
  let side = select(-1.0, 1.0, n.z >= 0.0);
  let a = -1.0 / (side + n.z);
  let k = n.x * n.y * a;
  let t = vec3f(1.0 + side * n.x * n.x * a, side * k, -side * n.x);
  let b = vec3f(k, side + n.y * n.y * a, -n.y);
  let lt = dot(t, l);
  let lb = dot(b, l);
  let vt = dot(t, v);
  let vb = dot(b, v);
  var sum = vec3f(0.0);
  var seen = 0.0;
  for (var i = 0; i < 3; i++) { for (var j = 0; j < 3; j++) {
    let x = f32(i - 1) * 1.7320508 * s;
    let y = f32(j - 1) * 1.7320508 * s;
    let c = 1.0 / sqrt(1.0 + x * x + y * y);
    let fl = (ml - x * lt - y * lb) * c;
    let fv = (mv - x * vt - y * vb) * c;
    if (fv <= 0.0) { continue; }
    let area = select(1.0 / 6.0, 2.0 / 3.0, i == 1) * select(1.0 / 6.0, 2.0 / 3.0, j == 1) * fv / c;
    seen += area;
    if (fl <= 0.0) { continue; }
    if (soil) { sum += area * hapke_part(w, fl, fv, P); } else { sum += area * w * fl; }
  } }
  if (seen <= 0.0) { return vec3f(0.0); }
  return sum / seen / (1.0 + slopes_hide(max(ml, 0.01), s));
}

// Broad-band emissivity of basalt, 0.95 crusted to 0.80 molten (planet-lava/thermal.ts).
fn melt_shines(kelvin: f32) -> f32 { return 0.95 - 0.15 * clamp((kelvin - 1000.0) / 443.0, 0.0, 1.0); }
// What a soil sends out by its heat: radiance in the bands, and its share of a black body's whole heat.
fn glow_at(soil: u32, kelvin: f32) -> vec4f {
  let x = clamp(log(max(kelvin, 20.0) / 20.0) / log(200.0) * 63.0, 0.0, 62.999);
  let g = mix(lands.bodies[ground].glow[soil][u32(x)], lands.bodies[ground].glow[soil][u32(x) + 1u], fract(x));
  return vec4f(exp(g.rgb), g.a);
}
struct Places { row: u32, f: vec2f }
fn heat_place(p: vec3f) -> Places {
  let y = clamp((asin(clamp(dot(p, lands.bodies[ground].pole), -1.0, 1.0)) / 3.14159265 + 0.5) * 36.0, 0.0, 35.999);
  let x = clamp(fract(atan2(dot(p, cross(lands.bodies[ground].pole, lands.bodies[ground].noon)), dot(p, lands.bodies[ground].noon)) / 6.2831853) * 72.0, 0.0, 71.999);
  let o = u32(y) * 73u + u32(x);
  let f = vec2f(fract(x), fract(y));
  return Places(o, f);
}
fn level_heat(at: Places, soil: u32) -> f32 {
  let v = soil / 4u;
  let c = soil % 4u;
  let o = at.row;
  return mix(mix(lands.bodies[ground].heat[o][v][c], lands.bodies[ground].heat[o + 1u][v][c], at.f.x), mix(lands.bodies[ground].heat[o + 73u][v][c], lands.bodies[ground].heat[o + 74u][v][c], at.f.x), at.f.y);
}

// Fresh lava glass sends the sky on: the way to it (view axes) and the share. The trace takes the sky there.
var<private> land_gloss: vec4f;

fn land_level_rgb(level: u32) -> vec3f {
  let l = min(level, 25u);
  let a = 6.2831853 * (0.62 - 0.88 * (f32(l) / 25.0));
  let base = clamp(vec3f(0.54) + 0.42 * vec3f(cos(a), cos(a - 2.0943951), cos(a + 2.0943951)), vec3f(0.08), vec3f(1.0));
  return min(vec3f(1.0), base * select(0.86, 1.04, (l & 1u) == 1u));
}
fn land_patch_debug(hit: LandHit, d: vec3f) -> vec3f {
  let f = face_spot(hit.off);
  let px = max(hit.far * lands.bodies[ground].pixel, 1e-7);
  var s = page_spot(f, u32(ceil(hit.level)));
  for (var k = 0u; k <= lands.bodies[ground].levels; k++) {
    let flag = pages.heads[s.page].name >> 24u;
    if (flag == 1u) { break; }
    if (flag == 2u) { s = page_spot(f, s.level + 1u); }
    else if (s.level > 0u) { s = page_spot(f, s.level - 1u); }
    else { break; }
  }
  let mu = clamp(-dot(d, hit.at), 0.15, 1.0);
  let texel = lands.bodies[ground].radius * f.front * sqrt(f.front) / s.scale;
  let line = clamp(1.35 * px / max(texel * mu, 1e-12), 0.45, 5.0);
  let edge = min(min(s.node.x, LAND_CELLS - s.node.x), min(s.node.y, LAND_CELLS - s.node.y));
  if (edge < line) { return mix(vec3f(0.04, 0.05, 0.07), vec3f(0.96, 0.98, 1.0), step(0.5 * line, edge)); }
  return land_level_rgb(s.level);
}

// Radiance the ground sends to the eye.
fn land_light(hit: LandHit, body: u32, d: vec3f) -> vec3f {
  let p = to_ground(hit.at);
  let lie = land_lie(hit.off, hit.level);
  let n = normalize(p - lie.slope);
  let n_view = to_view(n);
  let n_seen = to_view(normalize(p - lie.slope - lie.grain));
  // Loose pieces too small to draw stand up as well: they roughen the ground they lie on.
  let spread = min(0.5 * lie.spread + 0.5 * dot(lie.strewn, vec4f(1.0)), 0.6);
  // A made world has its own law, and light from the ground round it (planet-surfaces/render.ts, shade).
  let own = lands.bodies[ground].width != 0.0;
  let near = select(vec2f(0.6, 0.5), vec2f(0.55, 1.0), lands.bodies[ground].width < -1.5);
  var soil = lie.sent;
  if (lands.bodies[ground].width > 0.0) { soil = hapke_w(clamp(lie.sent, vec3f(0.0), vec3f(0.999))); }
  var made = vec3f(0.0);
  var shine = vec3f(0.0);    // of each sun in fresh lava glass
  var even = vec3f(0.0);     // what falls on level ground with nothing in the way
  var glint = vec3f(0.0);    // of the star in still melt
  var lit = vec3f(0.0);
  var watts: array<vec2f, 8>;   // of each source: what falls here, and what would with nothing in the way
  // What the land about it hides of the sky and gives on (land-about.wgsl); a made world has its own.
  var about = About();
  var free: array<vec3f, ABOUT_SUNS>;   // of each sun over the land, on a face turned to it
  var above = vec3f(0.0);               // of the whole sky on level ground
  if (!own) {
    var ways: array<vec3f, ABOUT_SUNS>;
    for (var k = 0u; k < min(view.sources, ABOUT_SUNS); k++) { ways[k] = to_ground(sun_way(BodyPoint(body, hit.at, 0.0, hit.h), k)); }
    about = land_about(body, p, hit.off, hit.h, n, ways, land_texel(hit));
  }
  for (var k = 0u; k < min(view.sources, 8u); k++) {
    let sun = to_ground(sun_way(BodyPoint(body, hit.at, 0.0, hit.h), k));
    let edge = land_edge(p, hit.off, hit.h, sun, lie.slope, hit.level);
    // Its light here, and then as it is over the land, with nothing of the ground in its way: open_.
    var l: Lit;
    var open_ = vec3f(0.0);
    for (var q = 0u; q < twice(); q++) {
      if (q == 1u && !has_air(body) && !own && (k >= ABOUT_SUNS || about.near <= 0.0)) { break; }
      let one = light_at(BodyPoint(body, hit.at, select(edge, -1.0, q == 1u), hit.h), k);
      if (q == 0u) { l = one; } else { open_ = one.light; }
    }
    var beam = vec3f(1.0);
    if (has_air(body)) {
      beam = air_beam(hit.h, dot(hit.at, l.dir), lands.bodies[ground].radius);
      // The sky: the part of it that a slope faces, dimmer under a moon's shadow but not under a hill's.
      let sky = open_ * air_sky(hit.h, dot(p, sun));
      if (own) { lit += sky * (1.0 - lie.closed) + lie.closed * lie.sent * (max(dot(p, sun), 0.0) * near.x * beam * open_ + near.y * sky); }
      else { above += sky; }
    }
    if (k < ABOUT_SUNS && about.near > 0.0) { free[k] = beam * open_; }
    // #place beam
    if (own && !has_air(body)) { lit += lie.closed * lie.sent * max(dot(p, sun), 0.0) * near.x * open_; }
    // #place sun_next
    if (own) {
      even += l.whole * beam * max(dot(hit.at, l.dir), 0.0);
      if (lands.bodies[ground].hot < -2.0 && lie.melt.x > 1350.0) {
        let wide = select(0.21, 0.05, lands.bodies[ground].hot < -2.8);
        let off = acos(clamp(dot(hit.at, normalize(l.dir - d)), -1.0, 1.0)) / wide;
        glint += 0.05 * exp(-off * off) / (12.5663706 * wide * wide) * l.light * beam;
      }
      if (lie.gloss.x > 0.02) {
        let nh = dot(n_view, normalize(l.dir - d));
        let c = nh * nh * (0.09 - 1.0) + 1.0;
        shine += 0.05 * 0.09 / (3.14159265 * c * c) / (4.0 * max(-dot(n_view, d), 1e-3) + 0.2) * l.light * beam * step(0.0, dot(n_view, l.dir));
      }
      made += l.light * beam * made_law(n_seen, l.dir, -d, min(lie.spread, 0.5), soil, lands.bodies[ground].surge, lands.bodies[ground].width);
    } else if (lands.bodies[ground].surge < 0.0) {
      made += l.light * beam * land_airless(n_seen, l.dir, -d, lie.sent);
    } else {
      lit += l.light * beam * land_law(n_seen, l.dir, -d, spread);
    }
    // #place sun_done
    let whole = l.whole.y * lands.bodies[ground].watts[k].x;
    watts[k] = whole * vec2f(max(dot(n_view, l.dir), 0.0) * l.share.y, max(dot(n, sun), 0.0));
  }
  if (!own) { lit += above * about.sky + about_light(about, free[0], free[1], above); }
  // Lamps of things and of the camera (mist.wgsl), in the air of this ball or where there is none.
  if (air.mist.z > 0.0 && hit.far < 2.0 && (air.top <= 0.0 || air.body == body)) { lit += lamps_on(d * hit.far * 1000.0, n_view); }
  // #place ground_more
  var sent = lie.sent * (lit / 3.14159265) + made / 3.14159265;
  if (lie.lamp.x > 0.0) { sent += lie.sent / 3.14159265 * exp(30.0 * lie.lamp.x - 26.0) * glow_at(7u, 600.0 * pow(6.5, lie.lamp.y)).rgb; }
  land_gloss = vec4f(0.0);
  if (lie.gloss.x > 0.02) {
    let m = max(-dot(n_view, d), 1e-3);
    let r = d + 2.0 * m * n_view;
    land_gloss = vec4f(r, min(mix(0.5, 0.6, lie.gloss.y), 0.045 + 0.955 * pow(1.0 - min(m, 1.0), 5.0)) * lie.gloss.x * (1.0 - lie.closed) * smoothstep(mix(-0.1, 0.15, lie.gloss.y), mix(0.3, 0.6, lie.gloss.y), dot(r, hit.at)));
    sent += lie.gloss.x * shine;
  }
  // A world whose rock runs glows by what its own maker says of each place: crust, and melt just laid open (planet-lava, crustT at two seconds) over ground its sun warms.
  // Worlds of melt and sulphur (planet-lava/scene-globe.ts, strip): rock that shines less the more it melts, and over it clouds of rock, lit by the star and warm themselves.
  if (lands.bodies[ground].hot <= -2.0) {
    let cool = -2.0 - lands.bodies[ground].hot;
    let mv = max(dot(hit.at, -d), 0.12);
    let cover = select(0.0, 1.0 - exp(-2.5 * lie.melt.y / mv), cool > 0.0);
    let own = lie.melt.x;
    let top = max(400.0, own * cool);
    let cloud = select(vec3f(0.50, 0.46, 0.40), vec3f(0.45, 0.42, 0.38), cool > 0.8);
    let shown = cloud.r * lands.paint[0].rgb + cloud.g * lands.paint[1].rgb + cloud.b * lands.paint[2].rgb;
    return (1.0 - cover) * (sent + glint + melt_shines(own) * glow_at(7u, own).rgb) + cover * (shown * even / 3.14159265 + melt_shines(top) * glow_at(7u, top).rgb);
  }
  // On a world of planet-geology a skin of a tenth of the open melt's strength (view.rs, lit).
  if (lands.bodies[ground].hot < 0.0) { return sent + select(0.0, 0.12 + 0.88 * lie.melt.y, lie.melt.x > 700.0) * glow_at(7u, lie.melt.x).rgb; }
  if (lands.bodies[ground].hot > 0.0) {
    let up = select(0.0, dot(p, to_ground(sun_way(BodyPoint(body, hit.at, 0.0, hit.h), 0u))), view.sources > 0u);
    let base = max(lands.bodies[ground].hot * pow(max(up + 0.03, 0.0), 0.25), 45.0);
    let melt = pow(pow(1420.0 * pow(1.0 + 0.50118723 * 3.6 / 1.2, -0.105), 4.0) + pow(base, 4.0), 0.25);
    return sent + 0.93 * (lie.melt.y * glow_at(7u, melt).rgb + (1.0 - lie.melt.y) * glow_at(7u, lie.melt.x).rgb);
  }
  // Every soil glows at its own heat. A slope has the days of the level ground that faces the same way, and so its heat, kept through
  // the night too. A shadow cools it as a sudden loss of light does after `shade` seconds (a steady loss of heat into deep ground: Carslaw and Jaeger 1959, 2.9).
  let place = heat_place(n);
  var glow = vec3f(0.0);
  for (var i = 0u; i < 8u; i++) {
    if (lie.soils[i] <= 0.0) { continue; }
    let flat_heat = level_heat(place, i);
    var lost = 0.0;
    for (var k = 0u; k < min(view.sources, 8u); k++) { lost += lands.bodies[ground].soils[i].takes[k / 4u][k % 4u] * max(watts[k].y - watts[k].x, 0.0); }
    let gives = glow_at(i, flat_heat).a * 5.670374e-8;
    let lead = 0.886227 * lands.bodies[ground].soils[i].inertia / sqrt(lands.bodies[ground].shade);
    // What it gives off and what comes up from below, together less by the light lost: by Newton's steps, which close in from above.
    var warm = flat_heat;
    let whole = gives * warm * warm * warm * warm + lead * warm - lost;
    for (var step = 0u; step < 4u && lost > 0.0; step++) {
      let cube = gives * warm * warm * warm;
      warm = max((3.0 * cube * warm + whole) / (4.0 * cube + lead), 20.0);
    }
    glow += lie.soils[i] * glow_at(i, warm).rgb;
  }
  return sent + glow;
}
