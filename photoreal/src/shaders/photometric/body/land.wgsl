// The ground of a sphere: its height and substances from pages (src/photometric/body/land), the ray that meets it, and the
// light it sends back. Lengths in km. Needs light.wgsl and the trace's `view`.

struct Soil { sent: vec3f, inertia: f32, takes: array<vec4f, 2> }   // share sent back in the bands; J m-2 K-1 s-1/2; share of each source's heat it takes
struct LandData {
  axes: array<vec4f, 3>,       // the view's axes on the ground's
  pole: vec3f, radius: f32,
  noon: vec3f, top: f32,       // the first sun's meridian
  bottom: f32, pixel: f32, levels: u32, shade: f32,   // shade: s a shadow is taken to have lain
  watts: array<vec4f, 8>,      // W m-2 for each unit of a source's light in the green channel
  soils: array<Soil, 8>,
  glow: array<array<vec4f, 64>, 8>,        // of each soil, 20 K to 2500 K in even ratios: log of what it sends out in the bands; share of a black body's heat it sends out
  heat: array<array<vec4f, 2>, 2701>,      // K, of each soil on level ground: heat.ts
}
// `high` and `steep` hold for the page and all finer ones on it: its highest ground and steepest slope.
struct Head { mid: f32, names: u32, high: f32, steep: f32, rest: array<vec4f, 2>, slot: u32, fifth: u32, pad1: u32, pad2: u32 }
@group(0) @binding(8) var<storage, read> land: LandData;
@group(0) @binding(9) var<storage, read> heads: array<Head>;
@group(0) @binding(10) var land_smooth: sampler;
@group(0) @binding(11) var land_height: texture_2d_array<f32>;
@group(0) @binding(12) var land_share: texture_2d_array<f32>;
@group(0) @binding(13) var land_state: texture_2d_array<f32>;
@group(0) @binding(14) var land_cover: texture_2d_array<f32>;

const LAND_CELLS = 64.0;
const LAND_STEPS = 160u;
const LAND_EVEN = 64u;    // steps after which a ray that still grazes the ground takes longer ones: twice as long every 16
const LAND_TEXEL_PX = 0.8;

fn to_ground(v: vec3f) -> vec3f { return land.axes[0].xyz * v.x + land.axes[1].xyz * v.y + land.axes[2].xyz * v.z; }
fn to_view(v: vec3f) -> vec3f { return vec3f(dot(land.axes[0].xyz, v), dot(land.axes[1].xyz, v), dot(land.axes[2].xyz, v)); }

struct FaceSpot { face: u32, uv: vec2f, front: f32, u: vec3f, v: vec3f, w: vec3f }
fn face_spot(p: vec3f) -> FaceSpot {
  let m = abs(p);
  if (m.x >= m.y && m.x >= m.z) { return FaceSpot(select(0u, 1u, p.x < 0.0), p.yz / m.x, m.x, vec3f(0.0, 1.0, 0.0), vec3f(0.0, 0.0, 1.0), vec3f(sign(p.x), 0.0, 0.0)); }
  if (m.y >= m.z) { return FaceSpot(select(2u, 3u, p.y < 0.0), p.zx / m.y, m.y, vec3f(0.0, 0.0, 1.0), vec3f(1.0, 0.0, 0.0), vec3f(0.0, sign(p.y), 0.0)); }
  return FaceSpot(select(4u, 5u, p.z < 0.0), p.xy / m.z, m.z, vec3f(1.0, 0.0, 0.0), vec3f(0.0, 1.0, 0.0), vec3f(0.0, 0.0, sign(p.z)));
}
// A place in a page: the page, the node counted from its first, and the layer and corner of its texels.
struct PageSpot { page: u32, node: vec2f, corner: vec2f, layer: i32, scale: f32, level: u32 }
fn page_spot(f: FaceSpot, wanted: u32) -> PageSpot {
  // Never past the finest: a number that is not one turns into the largest there is, and this would count down from it.
  var level = min(wanted, land.levels);
  loop {
    let across = f32(1u << level);
    let g = (f.uv + 1.0) * 0.5 * across;
    let ij = clamp(floor(g), vec2f(0.0), vec2f(across - 1.0));
    let page = 2u * ((1u << (2u * level)) - 1u) + (f.face << (2u * level)) + (u32(ij.y) << level) + u32(ij.x);
    if (level == 0u || heads[page].names != 0u) {
      let slot = heads[page].slot;
      return PageSpot(page, (g - ij) * LAND_CELLS, vec2f(f32(slot % 30u), f32(slot / 30u % 30u)) * 68.0 + 1.5, i32(slot / 900u), 32.0 * across, level);
    }
    level--;
  }
}
fn read_page(t: texture_2d_array<f32>, s: PageSpot, node: vec2f) -> vec4f {
  return textureSampleLevel(t, land_smooth, (s.corner + node) / 2040.0, s.layer, 0.0);
}
// The level whose texel is as wide as this.
fn land_level(width: f32) -> f32 { return clamp(log2(land.radius / (32.0 * max(width, 1e-9))), 0.0, f32(land.levels)); }
fn height_on(f: FaceSpot, level: u32) -> f32 { let s = page_spot(f, level); return heads[s.page].mid + 1e-3 * read_page(land_height, s, s.node).x; }
fn land_h(p: vec3f, level: f32) -> f32 {
  let f = face_spot(p);
  let l = u32(level);
  let h = height_on(f, l);
  let t = level - f32(l);
  if (t < 0.02) { return h; }
  return mix(h, height_on(f, l + 1u), t);
}

struct LandHit { cover: f32, at: vec3f, h: f32, level: f32 }   // cover: of the pixel; at: unit vector from the centre, view axes

// A ray about a sphere: places `base + d v`; the square of their distance from the centre is R^2 + c.x + c.y v + v^2; `far` from the eye to v = 0.
// Counted from the eye when that is near the ground, else from the ray's lowest point: either way small numbers are not lost in large ones.
struct Path { base: vec3f, far: f32, d: vec3f, c: vec2f, first: f32, last: f32 }
fn path_height(q: Path, v: f32) -> f32 { let e = q.c.x + v * (q.c.y + v); return e / (sqrt(land.radius * land.radius + e) + land.radius); }
// Where the ray goes down through (side -1) or up through (1) this height; `none` if it does not.
fn path_at(q: Path, h: f32, side: f32, none: f32) -> f32 {
  let e = 0.25 * q.c.y * q.c.y - q.c.x + h * (2.0 * land.radius + h);
  if (e < 0.0) { return none; }
  // Without taking two like numbers from each other.
  let half = -0.5 * q.c.y;
  let root = sqrt(e);
  if (side * half < 0.0) { return (q.c.x - h * (2.0 * land.radius + h)) / (half - side * root); }
  return half + side * root;
}
// Where the ray leaves the page it is on.
fn page_end(f: FaceSpot, s: PageSpot, base: vec3f, d: vec3f) -> f32 {
  let across = f32(1u << s.level);
  let lo = floor(clamp((f.uv + 1.0) * 0.5 * across, vec2f(0.0), vec2f(across - 1.0))) / across * 2.0 - 1.0;
  var end = 1e30;
  for (var k = 0u; k < 4u; k++) {
    // Outward normal of the plane through the centre and this side of the page.
    let side = select(1.0, -1.0, k < 2u);
    let n = side * (select(f.v, f.u, (k & 1u) == 0u) - (lo[k & 1u] + select(2.0 / across, 0.0, k < 2u)) * f.w);
    let slope = dot(n, d);
    if (slope > 1e-12) { end = min(end, -dot(n, base) / slope); }
  }
  return end;
}

// Where a ray meets the ground. `low`: from the centre of the sphere to the ray's lowest point; `far`: from the eye to that;
// `power`: square of the eye's distance from the centre less the radius squared; half2: the radius squared less the square of |low|; `thin`: taken off the cover at the edge.
fn land_hit(low: vec3f, d: vec3f, far: f32, power: f32, half2: f32, thin: f32) -> LandHit {
  let R = land.radius;
  let near_by = power < R * R;
  var q = Path(select(low, low - d * far, near_by), select(far, 0.0, near_by), d, select(vec2f(-half2, 0.0), vec2f(power, -2.0 * far), near_by), 0.0, 0.0);
  let begin = select(-far, 0.0, near_by);
  // Half a pixel and more above the highest ground, for the edge.
  let top = max(land.top, max(far, 0.0) * land.pixel);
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
    let place = base + way * v;
    let f = face_spot(place);
    let px = max((q.far + v) * land.pixel, 1e-7);
    let level = land_level(LAND_TEXEL_PX * px);
    let s = page_spot(f, page_level);
    let head = heads[s.page];
    let end = page_end(f, s, base, way) + 0.25 * px;
    // Above all of this page: on to its end, or to where the ray comes down to its highest ground. A pixel to spare, for the edge.
    if (a > head.high + px) {
      let down = path_at(q, head.high + 0.99 * px, -1.0, 1e30);
      let on = max(select(end, min(end, down), down > v), v + 0.25 * longer * px);
      v = select(on, lowest, v < lowest && on > lowest);
      page_level = u32(max(i32(page_level) - 1, 0));
      continue;
    }
    if (page_level < min(u32(level) + 1u, land.levels)) { page_level++; continue; }
    let r = R + a;
    let at = place / r;
    let h = land_h(at, level);
    let gap = a - h;
    if (!found && gap / px < close) { close = gap / px; hit = LandHit(0.0, q.base + d * v, h, level); }
    if (gap < 0.0) {
      if (!found) {
        found = true;
        var y = select(v, mix(before.x, v, before.y / (before.y - gap)), before.y > 0.0);
        // Once more from there, with the height it has.
        let there = land_h(normalize(base + way * y), level);
        let down = path_at(q, there, -1.0, 1e30);
        if (down > before.x && down < v) { y = down; }
        hit = LandHit(0.0, q.base + d * y, there, level);
      }
      deep = max(deep, -gap / px);
      if (deep >= 0.5 + thin) { break; }
    }
    before = vec2f(v, gap);
    let falls = max(-(v + 0.5 * q.c.y) / r, 0.0);
    let on = min(v + max(abs(gap) / (head.steep + falls + 1e-6), select(0.5, 1.0, found) * longer * px), max(end, v + 0.25 * longer * px));
    v = select(on, lowest, v < lowest && on > lowest);
  }
  // Steps ran out over the ground: the ray ends on level ground as high as here, or passes it where it is lowest.
  if (!found && i >= LAND_STEPS && v <= q.last) {
    let px = max((q.far + v) * land.pixel, 1e-7);
    let level = land_level(LAND_TEXEL_PX * px);
    let h = land_h(normalize(base + way * v), level);
    let down = path_at(q, h, -1.0, 1e30);
    if (down < 1e30) { found = true; deep = 0.5 + thin; hit = LandHit(0.0, q.base + d * max(down, v), h, level); }
    else { let gap = max(path_height(q, max(lowest, v)) - h, 0.0) / px; if (gap < close) { close = gap; hit = LandHit(0.0, q.base + d * max(lowest, v), h, level); } }
  }
  hit.at = normalize(hit.at);
  hit.cover = clamp(select(0.5 - close, 0.5 + deep, found) - thin, 0.0, 1.0);
  return hit;
}

struct Lie { slope: vec3f, spread: f32, sent: vec3f, strewn: vec4f, soils: array<f32, 8> }
// What lies at a place: gradient of the height (ground axes), and its substances mixed by the area they cover, which is right in every band.
fn land_lie(p: vec3f, level: f32) -> Lie {
  let f = face_spot(p);
  var o = Lie();
  let l = u32(level);
  let t = level - f32(l);
  for (var n = 0u; n < 2u; n++) {
    let w = select(1.0 - t, t, n == 1u);
    if (w < 0.02) { continue; }
    let s = page_spot(f, min(l + n, land.levels));
    let head = heads[s.page];
    let here = read_page(land_height, s, s.node);
    let du = read_page(land_height, s, s.node + vec2f(0.5, 0.0)).x - read_page(land_height, s, s.node - vec2f(0.5, 0.0)).x;
    let dv = read_page(land_height, s, s.node + vec2f(0.0, 0.5)).x - read_page(land_height, s, s.node - vec2f(0.0, 0.5)).x;
    o.slope += w * 1e-3 * s.scale / (f.front * land.radius) * (du * (f.u - f.uv.x * f.w) + dv * (f.v - f.uv.y * f.w));
    o.spread += w * here.y;
    let share = read_page(land_share, s, s.node);
    let fifth = read_page(land_state, s, s.node).w;
    let rest = max(1.0 - fifth - dot(share, vec4f(1.0)), 0.0);
    for (var k = 0u; k < 13u; k++) {
      var soil = k;
      var part = 0.0;
      if (k < 4u) { soil = ((head.names >> (8u * k)) & 255u) - 1u; part = share[k]; }
      else if (k == 4u) { soil = head.fifth; part = fifth; }
      else { soil = k - 5u; part = rest * head.rest[soil / 4u][soil % 4u]; }
      if (part <= 0.0) { continue; }
      let q = land.soils[soil];
      part *= w;
      o.sent += part * q.sent;
      o.soils[min(soil, 7u)] += part;
    }
    let c = read_page(land_cover, s, s.node);
    o.strewn += w * c * c;
  }
  return o;
}

const EDGE_GROWS = 1.15;
const EDGE_FAR = 96u;   // steps from the finest texel to 0.3 of the radius: 76
// Sine of the height at which the ground at distance D along `way` stands, seen from height h at p.
fn edge_from(p: vec3f, way: vec3f, h: f32, D: f32, level: f32) -> f32 {
  let a = D / land.radius;
  let c = 2.0 * sin(0.5 * a) * sin(0.5 * a);
  let q = land_h(normalize(p * (1.0 - c) + way * sin(a)), level);
  let rise = (q - h) - (land.radius + q) * c;
  return rise / length(vec2f(rise, (land.radius + q) * sin(a)));
}
// How high the ground stands towards a sun, as the sine of its angle above the level: marched, so a ridge can cut a sun's disc.
fn land_edge(p: vec3f, h: f32, sun: vec3f, slope: vec3f, level: f32) -> f32 {
  let up = dot(sun, p);
  // Below what the highest ground of this world can see past the round of it, a sun is gone.
  if (up < -1.02 * sqrt(2.0 * land.top / land.radius)) { return 1.0; }
  if (up > 0.7) { return -1.0; }
  let way = normalize(sun - p * up);
  let g = dot(slope, way);
  var top = g / sqrt(1.0 + g * g);
  let R = land.radius;
  let texel = R / (32.0 * exp2(level));
  // First by steps that grow with the distance, on ground averaged as widely; then closely about the highest found.
  var best = 0.0;
  var D = texel;
  for (var i = 0u; i < EDGE_FAR && D < 0.3 * R; i++) {
    if (i > 0u) { D *= EDGE_GROWS; }
    // As far as the highest ground could still stand above what is found.
    let a = D / R;
    if ((land.top - h) - (R + land.top) * 2.0 * sin(0.5 * a) * sin(0.5 * a) < top * D) { break; }
    let e = edge_from(p, way, h, D, min(level, land_level(0.5 * (EDGE_GROWS - 1.0) * D)));
    if (e > top) { top = e; best = D; }
  }
  if (best > 0.0) {
    var wide = best * (EDGE_GROWS - 1.0);
    for (var i = 0u; i < 4u; i++) {
      wide *= 0.5;
      let here = best;
      for (var k = -1.0; k < 2.0; k += 2.0) {
        let e = edge_from(p, way, h, here + k * wide, level);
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

// Light that reaches the ground from the ground about it. Not worked out yet, and so dark: no even light stands in for it.
fn land_around() -> vec3f { return vec3f(0.0); }

// What a soil sends out by its heat: radiance in the bands, and its share of a black body's whole heat.
fn glow_at(soil: u32, kelvin: f32) -> vec4f {
  let x = clamp(log(max(kelvin, 20.0) / 20.0) / log(125.0) * 63.0, 0.0, 62.999);
  let g = mix(land.glow[soil][u32(x)], land.glow[soil][u32(x) + 1u], fract(x));
  return vec4f(exp(g.rgb), g.a);
}
struct Places { row: u32, f: vec2f }
fn heat_place(p: vec3f) -> Places {
  let y = clamp((asin(clamp(dot(p, land.pole), -1.0, 1.0)) / 3.14159265 + 0.5) * 36.0, 0.0, 35.999);
  let x = clamp(fract(atan2(dot(p, cross(land.pole, land.noon)), dot(p, land.noon)) / 6.2831853) * 72.0, 0.0, 71.999);
  let o = u32(y) * 73u + u32(x);
  let f = vec2f(fract(x), fract(y));
  return Places(o, f);
}
fn level_heat(at: Places, soil: u32) -> f32 {
  let v = soil / 4u;
  let c = soil % 4u;
  let o = at.row;
  return mix(mix(land.heat[o][v][c], land.heat[o + 1u][v][c], at.f.x), mix(land.heat[o + 73u][v][c], land.heat[o + 74u][v][c], at.f.x), at.f.y);
}

// Radiance the ground sends to the eye.
fn land_light(hit: LandHit, body: u32, d: vec3f) -> vec3f {
  let p = to_ground(hit.at);
  let lie = land_lie(p, hit.level);
  let n = normalize(p - lie.slope);
  let n_view = to_view(n);
  // Loose pieces too small to draw stand up as well: they roughen the ground they lie on.
  let spread = min(0.5 * lie.spread + 0.5 * dot(lie.strewn, vec4f(1.0)), 0.6);
  var lit = vec3f(0.0);
  var watts: array<vec2f, 8>;   // of each source: what falls here, and what would with nothing in the way
  for (var k = 0u; k < min(view.sources, 8u); k++) {
    let sun = to_ground(sun_way(BodyPoint(body, hit.at, 0.0, hit.h), k));
    let edge = land_edge(p, hit.h, sun, lie.slope, hit.level);
    let l = light_at(BodyPoint(body, hit.at, edge, hit.h), k);
    var beam = vec3f(1.0);
    if (has_air(body)) {
      beam = air_beam(hit.h, dot(hit.at, l.dir), land.radius);
      // The sky: the part of it that a slope faces, dimmer under a moon's shadow but not under a hill's.
      lit += light_at(BodyPoint(body, hit.at, -1.0, hit.h), k).light * air_sky(hit.h, dot(p, sun)) * 0.5 * (1.0 + dot(n, p));
    }
    lit += l.light * beam * land_law(n_view, l.dir, -d, spread);
    let whole = l.whole.y * land.watts[k].x;
    watts[k] = whole * vec2f(max(dot(n_view, l.dir), 0.0) * l.share.y, max(dot(n, sun), 0.0));
  }
  let sent = lie.sent * (lit / 3.14159265 + land_around());
  // Every soil glows at its own heat. A slope has the days of the level ground that faces the same way, and so its heat, kept through
  // the night too. A shadow cools it as a sudden loss of light does after `shade` seconds (a steady loss of heat into deep ground: Carslaw and Jaeger 1959, 2.9).
  let place = heat_place(n);
  var glow = vec3f(0.0);
  for (var i = 0u; i < 8u; i++) {
    if (lie.soils[i] <= 0.0) { continue; }
    let flat_heat = level_heat(place, i);
    var lost = 0.0;
    for (var k = 0u; k < min(view.sources, 8u); k++) { lost += land.soils[i].takes[k / 4u][k % 4u] * max(watts[k].y - watts[k].x, 0.0); }
    let gives = glow_at(i, flat_heat).a * 5.670374e-8;
    let lead = 0.886227 * land.soils[i].inertia / sqrt(land.shade);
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
