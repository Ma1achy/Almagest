// #import common.wgsl
@group(0) @binding(0) var<uniform> d: Drawn;
@group(0) @binding(1) var picture: texture_2d<f32>;
@group(0) @binding(2) var<storage, read> anchors: array<Anchor>;
@group(0) @binding(3) var<storage, read_write> want: array<f32>;
@group(0) @binding(4) var<storage, read_write> have: array<atomic<u32>>;
@group(0) @binding(5) var<storage, read_write> cut: array<f32>;
const FIX: f32 = 64.0;

// Light on the page round each cell's middle, as the area of ink to put down.
@compute @workgroup_size(8, 8)
fn wanted(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= d.grid.xy)) { return; }
  let c = d.page.z; let mid = vec2f(id.xy) * c; let n = i32(c); var sum = 0.0;
  for (var j = -n; j < n; j++) { for (var i = -n; i < n; i++) {
    let p = vec2i(mid) + vec2i(i, j); if (any(p < vec2i(0)) || any(p >= vec2i(d.page.xy))) { continue; }
    let k = 1.0 - abs(vec2f(p) + 0.5 - mid) / c; if (any(k <= vec2f(0.0))) { continue; }
    let light = clamp(dot(textureLoad(picture, p, 0).rgb, vec3f(0.2126, 0.7152, 0.0722)), 0.0, 1.0);
    sum += k.x * k.y * -log(1.0 - min(0.92 * pow(light, 0.8), 0.985));
  } }
  let o = id.y * d.grid.x + id.x; want[o] = sum; atomicStore(&have[o], 0u);
}
fn give(o: u32, v: f32) { atomicAdd(&have[o], u32(v * FIX + 0.5)); }
@compute @workgroup_size(64)
fn offered(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= d.grid.z) { return; }
  let a = anchors[id.x]; let s = see(d, a.at); if (!s.ok || any(s.xy < vec2f(-20.0)) || any(s.xy > d.page.xy + 20.0)) { return; }
  let g = s.xy / d.page.z; let c = vec2i(floor(g)); if (any(c < vec2i(0)) || any(c + 1 >= vec2i(d.grid.xy))) { return; }
  let f = g - vec2f(c); let m = mark_of(d, a.id, (a.bits & 16u) != 0u, s.depth, a.at.xy); let o = u32(c.y) * d.grid.x + u32(c.x);
  give(o, m.ink * (1.0 - f.x) * (1.0 - f.y)); give(o + 1u, m.ink * f.x * (1.0 - f.y)); give(o + d.grid.x, m.ink * (1.0 - f.x) * f.y); give(o + d.grid.x + 1u, m.ink * f.x * f.y);
}
// Both sides softened alike before they are divided, so that the cutoff does not follow the chance of a few anchors.
@compute @workgroup_size(8, 8)
fn cutoff(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= d.grid.xy)) { return; }
  var w = 0.0; var h = 0.0;
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
    let p = vec2i(id.xy) + vec2i(i, j); if (any(p < vec2i(0)) || any(p >= vec2i(d.grid.xy))) { continue; }
    let o = u32(p.y) * d.grid.x + u32(p.x); let k = f32((2 - abs(i)) * (2 - abs(j))); w += k * want[o]; h += k * f32(atomicLoad(&have[o])) / FIX;
  } }
  cut[id.y * d.grid.x + id.x] = w / max(h, 1e-6 * d.page.z * d.page.z);
}
