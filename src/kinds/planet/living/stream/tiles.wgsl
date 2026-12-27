// The four tiles of waves at one moment: each the sum of its own waves (src/makers/ground/rivers/src/ripple.rs), first along x for every count along y, then along y. Height, m, and the slopes of a stream of slope one.
struct Ask { band: u32, a: u32, b: u32, c: u32 }
@group(0) @binding(0) var<uniform> ask: Ask;
@group(0) @binding(1) var<storage, read> waves: array<vec2f>;              // band, turns along y, turns along x, each from -18 to 18: height by phase
@group(0) @binding(2) var<storage, read_write> rows: array<vec4f>;         // turns along y, place along x: the sum, and the sum of the slopes along x
@group(0) @binding(3) var tiles: texture_storage_2d_array<rgba16float, write>;
@group(0) @binding(4) var<uniform> sides: vec4f;
const TURNS = 37u;
const SIDE = 512u;
const FULL = 6.2831853;
fn turned(a: vec2f, by: f32) -> vec2f { let c = cos(by); let s = sin(by); return vec2f(a.x * c - a.y * s, a.x * s + a.y * c); }
@compute @workgroup_size(64) fn along_x(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= SIDE || id.y >= TURNS) { return; }
  var o = vec4f(0.0);
  for (var i = 0u; i < TURNS; i++) {
    let k = f32(i) - 18.0;
    let a = waves[(ask.band * TURNS + id.y) * TURNS + i];
    if (a.x == 0.0 && a.y == 0.0) { continue; }
    let v = turned(a, FULL * fract(k * f32(id.x) / f32(SIDE)));
    let slope = k * FULL / sides[ask.band];
    o += vec4f(v, vec2f(-v.y, v.x) * slope);
  }
  rows[id.y * SIDE + id.x] = o;
}
@compute @workgroup_size(8, 8) fn along_y(@builtin(global_invocation_id) id: vec3u) {
  var o = vec3f(0.0);
  for (var j = 0u; j < TURNS; j++) {
    let k = f32(j) - 18.0;
    let r = rows[j * SIDE + id.x];
    let by = FULL * fract(k * f32(id.y) / f32(SIDE));
    let h = turned(r.xy, by);
    o += vec3f(h.x, turned(r.zw, by).x, -h.y * k * FULL / sides[ask.band]);
  }
  textureStore(tiles, id.xy, 3u + ask.band, vec4f(o, 0.0));
}
