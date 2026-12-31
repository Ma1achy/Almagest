// #import ../../../engine/render/shaders/srgb.wgsl
// #import ../../../core/math/integration/ray-step.wgsl
// source: cloud/inner-zoom draw/crowd.cpp, distances in nm.

struct Crowd {
  eye: vec3f, px: f32,
  right: vec3f, focal: f32,
  down: vec3f, lens: f32,
  back: vec3f, sharp: f32,
  size: vec2u, pass_no: u32, block: u32,
  lo: vec3f, cell: f32,
  n: vec3u, first_row: u32,
  sun: vec3f, field: f32,
}
@group(0) @binding(0) var<uniform> crowd: Crowd;
@group(0) @binding(1) var<storage, read> people: array<vec4f>;
@group(0) @binding(2) var<storage, read> balls: array<vec4f>;
@group(0) @binding(3) var<storage, read> grid: array<u32>;
@group(0) @binding(4) var<storage, read_write> sum: array<vec4f>;
@group(0) @binding(5) var shown: texture_storage_2d<rgba8unorm, write>;

fn own(o: u32, p: vec3f) -> vec3f { let e = p - people[o].xyz; let a = people[o + 1u].xyz; let b = people[o + 2u].xyz; return vec3f(dot(a, e), dot(b, e), dot(cross(a, b), e)); }
fn on_surface(d: f32) -> bool { return d < 2.0; }
fn body(o: u32, kind: i32, id: i32, p: vec3f) -> f32 {
  let q = own(o, p);
  let first = u32(people[o + 1u].w);
  let count = u32(people[o + 2u].w);
  var d = 1e9;
  for (var i = 0u; i < count; i++) { let b = balls[first + i]; d = smin(d, length(q - b.xyz) - b.w, select(0.9, 1.6, kind == 0)); }
  var surface = d;
  if (on_surface(d)) {
    surface = d - people[o + 3u].w * (noise(q / select(1.05, 1.7, kind == 0), id) + 0.55 * noise(q / 0.55, id + 1));
  }
  let near = on_surface(d);
  return surface * select(0.62, 0.42, near);
}
fn strand(o: u32, kind: i32, p: vec3f) -> f32 {
  let from_ = people[o + 1u];
  let to = people[o + 2u];
  let d = to.xyz - from_.xyz;
  let t = clamp(dot(p - from_.xyz, d) / dot(d, d), 0.0, 1.0);
  let e = p - from_.xyz - d * t;
  let r = length(e);
  if (r > from_.w + 2.0) { return r - from_.w - 0.6; }
  if (kind == 7) { return (r - from_.w - 0.22 * noise(p / 0.7, 5)) * 0.7; }
  let L = length(d);
  let u = d / L;
  const N = vec3f(0.308997385, 0.518318194, 0.797412607);
  let a0 = normalize(cross(vec3f(0.0, 0.0, 1.0), N));
  let a = normalize(a0 - u * dot(a0, u));
  let f = atan2(dot(e, cross(u, a)), dot(e, a)) - (to.w + t * L) * 6.2831853 / 3.4;
  return (r - from_.w + 0.42 * (1.0 - max(cos(f), cos(f + 2.3))) - 0.10 * noise(p / 0.4, 3)) * 0.6;
}
fn far_of(who: u32, p: vec3f) -> f32 {
  let o = 5u * who;
  let k = bitcast<vec2i>(people[o + 4u].xy);
  if (k.x > 5) { return strand(o, k.x, p); }
  return body(o, k.x, k.y, p);
}
struct Met { t: f32, who: u32 }
const NOBODY = 0xffffffffu;
fn walk(o: vec3f, d0: vec3f, fp: f32, most: f32) -> Met {
  let d = select(d0, vec3f(1e-9), abs(d0) < vec3f(1e-9));
  let a = (crowd.lo - o) / d;
  let b = (crowd.lo + vec3f(crowd.n) * crowd.cell - o) / d;
  let t0 = max(max(max(min(a.x, b.x), min(a.y, b.y)), min(a.z, b.z)), 0.0);
  let t1 = min(min(min(max(a.x, b.x), max(a.y, b.y)), max(a.z, b.z)), most);
  if (t0 >= t1) { return Met(most, NOBODY); }
  var c = clamp(vec3i(floor((o + d * (t0 + 1e-4) - crowd.lo) / crowd.cell)), vec3i(0), vec3i(crowd.n) - 1);
  var tm = (crowd.lo + (vec3f(c) + select(vec3f(0.0), vec3f(1.0), d > vec3f(0.0))) * crowd.cell - o) / d;
  let td = crowd.cell / abs(d);
  let way = select(vec3i(-1), vec3i(1), d > vec3f(0.0));
  var best = Met(most, NOBODY);
  for (var step = 0u; step < 160u; step++) {
    let at = (u32(c.z) * crowd.n.y + u32(c.y)) * crowd.n.x + u32(c.x);
    for (var i = grid[at]; i < grid[at + 1u]; i++) {
      let who = grid[i];
      let ball = people[5u * who];
      let e = o - ball.xyz;
      let m = dot(e, d);
      let near = e - d * m;
      let q2 = ball.w * ball.w - dot(near, near);
      if (q2 < 0.0) { continue; }
      let q = sqrt(q2);
      let end = min(q - m, best.t);
      var t = max(-m - q, 0.0);
      for (var k = 0u; k < 90u && t < end; k++) {
        let f = far_of(who, o + d * t);
        if (f < fp * 0.3) { best = Met(t, who); break; }
        t += ray_step(t, f, fp * 0.3);
      }
    }
    let axis = select(select(2u, 1u, tm.y < tm.z), select(2u, 0u, tm.x < tm.z), tm.x < tm.y);
    if (best.who != NOBODY && best.t <= tm[axis]) { break; }
    c[axis] += way[axis];
    if (c[axis] < 0 || c[axis] >= i32(crowd.n[axis]) || tm[axis] > t1) { break; }
    tm[axis] += td[axis];
  }
  return best;
}
fn side(who: u32, p: vec3f, e: f32) -> vec3f {
  return normalize(vec3f(far_of(who, p + vec3f(e, 0.0, 0.0)) - far_of(who, p - vec3f(e, 0.0, 0.0)), far_of(who, p + vec3f(0.0, e, 0.0)) - far_of(who, p - vec3f(0.0, e, 0.0)), far_of(who, p + vec3f(0.0, 0.0, e)) - far_of(who, p - vec3f(0.0, 0.0, e))));
}
fn skin(who: u32, p: vec3f) -> vec3f {
  let o = 5u * who;
  let k = bitcast<vec2i>(people[o + 4u].xy);
  let col = people[o + 3u].xyz;
  if (k.x > 5) { return col; }
  let q = own(o, p);
  let c = col * (1.0 + 0.16 * noise(q / 1.3, k.y + 7));
  return select(c, c * vec3f(0.88, 0.93, 1.0), k.x == 0 && q.z < -1.6);
}
const DARK = vec3f(0.055, 0.062, 0.07);

fn path(at: vec2u) -> vec3f {
  seed = endh(mixh(mixh(mixh(mixh(0x9e3779b9u, at.x), at.y), crowd.pass_no), 9u));
  let px = crowd.px;
  let q2 = (vec2f(at) + vec2f(chance(), chance()) - 0.5 * vec2f(crowd.size)) / crowd.focal * crowd.sharp;
  let to = crowd.eye + crowd.right * q2.x + crowd.down * q2.y - crowd.back * crowd.sharp;
  let a = 6.2831853 * chance();
  let q = crowd.lens * sqrt(chance());
  var o = crowd.eye + crowd.right * (q * cos(a)) - crowd.down * (q * sin(a));
  var d = normalize(to - o);
  var T = vec3f(1.0);
  var L = vec3f(0.0);
  var first = -1.0;
  for (var b = 0u; b < 4u; b++) {
    let hit = walk(o, d, px * 0.6, 1e6);
    if (hit.who == NOBODY) {
      let z = clamp(0.5 + 0.5 * d.z, 0.0, 1.0);
      L += select(T * mix(vec3f(0.05, 0.055, 0.07), vec3f(0.62, 0.68, 0.78), z * z), DARK, b == 0u);
      break;
    }
    if (b == 0u) { first = hit.t; }
    let p = o + d * hit.t;
    var n = side(hit.who, p, max(px * 0.5, 2e-3));
    if (dot(n, d) > 0.0) { n = -n; }
    T *= skin(hit.who, p);
    let u1 = chance();
    let to_sun = normalize(crowd.sun + on_ball(u1, chance()) * 0.22);
    let up = dot(n, to_sun);
    if (up > 0.0 && walk(p + n * (px * 0.8), to_sun, px, 60.0).who == NOBODY) { L += T * vec3f(1.0, 0.93, 0.82) * (2.3 * up); }
    let ax = beside(n);
    let u = chance();
    let an = 6.2831853 * chance();
    o = p + n * (px * 0.8);
    d = normalize(sqrt(u) * (ax.t * cos(an) + ax.b * sin(an)) + n * sqrt(1.0 - u));
  }
  if (first < 0.0) { return L; }
  let fog = exp(-max(0.0, first - crowd.sharp + 4.0) / (crowd.field * 0.42));
  return L * fog + DARK * (1.0 - fog);
}
@compute @workgroup_size(8, 8) fn crowd_light(@builtin(global_invocation_id) id: vec3u) {
  let at = id.xy * crowd.block + vec2u(0u, crowd.first_row);
  if (any(at >= crowd.size)) { return; }
  let l = path(at);
  sum[at.y * crowd.size.x + at.x] += vec4f(min(l, vec3f(12.0)), 1.0);
}

// source: cloud/inner-zoom look.py (film)
const EXPOSURE = 0.6566;
@compute @workgroup_size(8, 8) fn crowd_show(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= crowd.size)) { return; }
  var s = sum[id.y * crowd.size.x + id.x];
  if (s.w == 0.0) { let c = id.xy / 4u * 4u; s = sum[c.y * crowd.size.x + c.x]; }
  var y = s.rgb / max(s.w, 1.0) * EXPOSURE;
  y = clamp(y * (2.51 * y + 0.03) / (y * (2.43 * y + 0.59) + 0.14), vec3f(0.0), vec3f(1.0));
  let q = (vec2f(id.xy) + 0.5 - 0.5 * vec2f(crowd.size)) / crowd.focal;
  let d = crowd.right * q.x + crowd.down * q.y - crowd.back;
  var rim = 1.0;
  if (crowd.eye.z > 30.0) {
    let at = abs((crowd.eye - d * ((crowd.eye.z + 8.0) / min(d.z, -1e-3))).xy);
    rim = smoothstep(0.0, 12.0, min(0.75 * crowd.field - at.x, 0.6 * crowd.field - at.y));
  }
  textureStore(shown, id.xy, vec4f(linear_to_srgb(y), rim));
}
