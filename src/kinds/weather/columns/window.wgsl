// What the page pass reads of each texel, made on the chip: `Fine::read` of weather.rs (cubic B-spline) and `Land::read` of clouds.rs (straight between places), as
// door.rs `inputs` hands them over. A tile gets only its own window of both maps, so that neither has to lie there whole.
struct Page { c: vec3f, texel: f32, e: vec3f, r: f32, n: vec3f, size: u32, ga: vec4f, gai: vec4i, gb: vec4f, clock: vec4f, clock2: vec4f, sun: vec4f, top: f32, nz: u32, cell: f32, half: f32 };
struct Window { from_: vec2i, wide: u32, pad: u32, fine_at: vec2i, fine_size: vec2u, land_at: vec2i, land_size: vec2u, whole: vec4f }   // the tile's first texel (it may lie before the page) and its width; each window's first place and size; whole: places round the fine map, round the land map
const PI = 3.14159265;
const C = 37u;
@group(0) @binding(0) var<uniform> P: Page;
@group(0) @binding(1) var<uniform> win: Window;
@group(0) @binding(2) var<storage, read> fine_map: array<f32>;
@group(0) @binding(3) var<storage, read> land_map: array<vec2f>;      // height m, relief
@group(0) @binding(4) var<storage, read_write> fine_out: array<f32>;
@group(0) @binding(5) var<storage, read_write> land_out: array<vec2f>;
var<private> f: array<f32, 37>;
fn at_(i: f32, j: f32) -> vec3f { let h = f32(P.size) * 0.5; let x = vec2f(i + 0.5 - h, j + 0.5 - h) * P.texel / P.r; let t = length(x); let k = select(sin(t) / max(t, 1e-9), 1.0, t < 1e-6); return normalize(P.c * cos(t) + P.e * (x.x * k) + P.n * (x.y * k)); }
// Longitude and latitude as places on a map so many wide, north row first.
fn place(d: vec3f, wide: f32) -> vec2f { return vec2f((atan2(d.y, d.x) / (2.0 * PI) + 0.5) * wide - 0.5, (0.5 - asin(clamp(d.z, -1.0, 1.0)) / PI) * wide * 0.5 - 0.5); }
fn round_(x: i32, first: i32, wide: f32) -> i32 { let n = i32(wide); return (((x - first) % n) + n) % n; }
fn bs(t: f32) -> vec4f { let u = 1.0 - t; return vec4f(u * u * u, 4.0 - 6.0 * t * t + 3.0 * t * t * t, 4.0 - 6.0 * u * u + 3.0 * u * u * u, t * t * t) / 6.0; }
fn fine_read(d: vec3f) {
  let q = place(d, win.whole.x); let i = vec2i(floor(q)); let wx = bs(q.x - f32(i.x)); let wy = bs(q.y - f32(i.y)); let rows = i32(win.whole.x) / 2;
  for (var k = 0u; k < C; k++) { f[k] = 0.0; }
  for (var b = 0; b < 4; b++) {
    let y = u32(clamp(clamp(i.y + b - 1, 0, rows - 1) - win.fine_at.y, 0, i32(win.fine_size.y) - 1));
    for (var a = 0; a < 4; a++) { let x = u32(min(round_(i.x + a - 1, win.fine_at.x, win.whole.x), i32(win.fine_size.x) - 1)); let w = wx[a] * wy[b]; let o = (y * win.fine_size.x + x) * C; for (var k = 0u; k < C; k++) { f[k] += w * fine_map[o + k]; } }
  }
}
fn land_one(x: i32, y: i32) -> vec2f { let rows = i32(win.whole.y) / 2; let v = u32(clamp(clamp(y, 0, rows - 1) - win.land_at.y, 0, i32(win.land_size.y) - 1)); let u = u32(min(round_(x, win.land_at.x, win.whole.y), i32(win.land_size.x) - 1)); return land_map[v * win.land_size.x + u]; }
fn land_read(d: vec3f) -> vec2f { let q = place(d, win.whole.y); let i = vec2i(floor(q)); let t = q - floor(q); return mix(mix(land_one(i.x, i.y), land_one(i.x + 1, i.y), t.x), mix(land_one(i.x, i.y + 1), land_one(i.x + 1, i.y + 1), t.x), t.y); }
@compute @workgroup_size(8, 8) fn inputs(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= win.wide || g.y >= win.wide) { return; }
  let at = g.y * win.wide + g.x; let d = at_(f32(i32(g.x) + win.from_.x), f32(i32(g.y) + win.from_.y)); fine_read(d);
  for (var k = 0u; k < C; k++) { fine_out[at * C + k] = f[k]; }
  let r = max(length(d.xy), 1e-9); let e = vec3f(-d.y / r, d.x / r, 0.0); let s = length(vec2f(f[11], f[12])); let wind = select((e * f[11] + cross(d, e) * f[12]) / max(s, 1e-3), e, s < 1e-3);
  let here = land_read(d); let up = land_read(normalize(d - wind * (45.0 / P.r)));
  land_out[2u * at] = vec2f(here.x * 1e-3, here.y); land_out[2u * at + 1u] = vec2f(up.x * 1e-3, up.y);
}
