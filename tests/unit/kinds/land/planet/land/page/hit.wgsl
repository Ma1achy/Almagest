const LAND_STEPS = 192u;  // source: measured max 170 steps over 1260 horizon rays
const LAND_EVEN = 32u;
const LAND_SECANT = 4u;

var<private> land_ray_steps: u32 = 0u;

struct LandHit { cover: f32, at: vec3f, h: f32, level: f32, off: vec3f, far: f32 }

struct Path { base: vec3f, far: f32, c: vec2f, first: f32, last: f32 }
fn path_height(q: Path, v: f32) -> f32 { let e = q.c.x + v * (q.c.y + v); return e / (sqrt(lands.bodies[ground].radius * lands.bodies[ground].radius + e) + lands.bodies[ground].radius); }
fn path_at(q: Path, h: f32, side: f32, none: f32) -> f32 {
  let rise = h * (2.0 * lands.bodies[ground].radius + h);
  let e = 0.25 * q.c.y * q.c.y - q.c.x + rise;
  if (e < 0.0) { return none; }
  let half = -0.5 * q.c.y;
  let root = sqrt(e);
  if (side * half < 0.0) { return (q.c.x - rise) / (half - side * root); }
  return half + side * root;
}
// The place at `v` of a ray whose height there is `a`, from `under`. `way`: the ray on the ground's axes; `base`: where v = 0, from the centre.
fn ray_off(near_by: bool, base: vec3f, way: vec3f, v: f32, a: f32) -> vec3f {
  let n = lands.bodies[ground].under;
  if (near_by) { return (n * (lands.bodies[ground].above - a) + way * v) / (lands.bodies[ground].radius + a); }
  return normalize(base + way * v) - n;
}
fn page_end(f: FaceSpot, s: PageSpot, r: f32, d: vec3f) -> f32 {
  let side = s.node / LAND_CELLS;
  let edge = f.uv + (vec2f(1.0) - side) * 64.0 / s.scale;
  let back = f.uv - side * 64.0 / s.scale;
  let ahead = vec2f(dot(d, f.u), dot(d, f.v)) - edge * dot(d, f.w);
  let behind = back * dot(d, f.w) - vec2f(dot(d, f.u), dot(d, f.v));
  let k = f.front * r * 64.0 / s.scale;
  let far = select(vec2f(1e30), (vec2f(1.0) - side) * k / max(ahead, vec2f(1e-12)), ahead > vec2f(1e-12));
  let near = select(vec2f(1e30), side * k / max(behind, vec2f(1e-12)), behind > vec2f(1e-12));
  return min(min(far.x, far.y), min(near.x, near.y));
}

fn land_hit_from(low: vec3f, d: vec3f, far: f32, power: f32, half2: f32, thin: f32, start_dist: f32) -> LandHit {
  let R = lands.bodies[ground].radius;
  let near_by = power < R * R;
  var q = Path(select(low, low - d * far, near_by), select(far, 0.0, near_by), select(vec2f(-half2, 0.0), vec2f(power, -2.0 * far), near_by), 0.0, 0.0);
  let begin = select(-far, 0.0, near_by);
  let top = max(lands.bodies[ground].top, max(far, 0.0) * lands.bodies[ground].pixel);
  let lowest = -0.5 * q.c.y;
  q.last = path_at(q, top, 1.0, -1e30);
  land_ray_steps = 0u;
  if (q.last <= begin) { return LandHit(); }
  let cone_v = select(start_dist - far, start_dist, near_by);
  q.first = max(max(path_at(q, top, -1.0, begin), begin), cone_v);
  if (q.first > q.last) { return LandHit(); }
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
    if (a > high + px) {
      let down = path_at(q, high + 0.99 * px, -1.0, 1e30);
      let there = down <= v && v < lowest;
      let on = max(select(select(end, min(end, down), down > v), v, there), v + 0.25 * longer * px);
      v = select(on, lowest, v < lowest && on > lowest);
      page_level = u32(max(i32(page_level) - 1, 0));
      continue;
    }
    if (page_level < min(u32(level) + 1u, lands.bodies[ground].levels)) { page_level++; continue; }
    let r = R + a;
    let h = height_on(f, level, s, page_level);
    let gap = a - h;
    if (!found && gap / px < close) { close = gap / px; hit = LandHit(0.0, q.base + d * v, h, level, off, q.far + v); }
    if (gap < 0.0) {
      if (!found) {
        found = true;
        var v_lo = before.x;
        var g_lo = before.y;
        var v_hi = v;
        var g_hi = gap;
        var y = v;
        var there = h;
        if (g_lo > 0.0) {
          for (var s_i = 0u; s_i < LAND_SECANT; s_i++) {
            let frac = clamp(g_lo / max(g_lo - g_hi, 1e-9), 0.1, 0.9);
            let vm = mix(v_lo, v_hi, frac);
            let am = path_height(q, vm);
            let hm = land_h(ray_off(near_by, base, way, vm, am), level);
            let gm = am - hm;
            y = vm;
            there = hm;
            if (gm > 0.0) { v_lo = vm; g_lo = gm; } else { v_hi = vm; g_hi = gm; }
            if (abs(gm) < 0.05 * px) { break; }
          }
        } else {
          there = land_h(ray_off(near_by, base, way, y, path_height(q, y)), level);
        }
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
  land_ray_steps = i;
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

fn land_hit(low: vec3f, d: vec3f, far: f32, power: f32, half2: f32, thin: f32) -> LandHit {
  return land_hit_from(low, d, far, power, half2, thin, -1e30);
}

const EDGE_GROWS = 1.15;
const EDGE_FAR = 96u;
fn edge_from(p: vec3f, off: vec3f, way: vec3f, h: f32, D: f32, level: f32) -> f32 {
  let a = D / lands.bodies[ground].radius;
  let c = 2.0 * sin(0.5 * a) * sin(0.5 * a);
  let q = land_h(off - p * c + way * sin(a), level);
  let rise = (q - h) - (lands.bodies[ground].radius + q) * c;
  return rise / length(vec2f(rise, (lands.bodies[ground].radius + q) * sin(a)));
}
fn land_edge(p: vec3f, off: vec3f, h: f32, sun: vec3f, slope: vec3f, level: f32) -> f32 {
  let up = dot(sun, p);
  if (up < -1.02 * sqrt(2.0 * lands.bodies[ground].top / lands.bodies[ground].radius)) { return 1.0; }
  if (up > 0.7) { return -1.0; }
  let way = normalize(sun - p * up);
  let g = dot(slope, way);
  var top = g / sqrt(1.0 + g * g);
  let R = lands.bodies[ground].radius;
  let front = face_spot(off).front;
  let texel = R * front * sqrt(front) / (32.0 * exp2(level));
  var best = 0.0;
  var D = texel;
  for (var i = 0u; i < EDGE_FAR && D < 0.3 * R; i++) {
    if (i > 0u) { D *= EDGE_GROWS; }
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
