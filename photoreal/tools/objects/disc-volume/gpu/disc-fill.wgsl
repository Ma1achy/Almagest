// Fills the pixels between sparse rays. The kernel is stretched along the local direction of the strands, found from the rays around
// (steering kernel, Takeda et al. 2007). Averages are taken on x/(1+x/knee), so one very bright ray does not bleed over dark gas.
struct Fill { size: vec4u, block: vec4u, k: vec4f };       // width, height | block x, y, place of the ray in it x, y | knee, longest, shortest, -
@group(0) @binding(0) var<uniform> P: Fill;
@group(0) @binding(1) var<storage, read> img: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> full: array<vec4f>;

fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= P.size.x || id.y >= P.size.y) { return; }
  let b = vec2i(P.block.xy); let ph = vec2i(P.block.zw); let p = vec2i(id.xy); let f = vec2f(p - ph) / vec2f(b); let c = vec2i(floor(f)); let o = id.y * P.size.x + id.x;
  if (all((p - ph) == c * b)) { full[o] = img[o]; return; }
  let hi = (vec2i(P.size.xy) - 1 - ph) / b; var v: array<vec3f, 16>; var L: array<f32, 16>;
  for (var j = 0; j < 4; j++) { for (var i = 0; i < 4; i++) {
    let q = clamp(c + vec2i(i - 1, j - 1), vec2i(0), hi) * b + ph; let x = img[u32(q.y) * P.size.x + u32(q.x)].xyz; let l = lum(x); v[j * 4 + i] = x / (1.0 + l / P.k.x); L[j * 4 + i] = l / (l + P.k.x);
  } }
  var xx = 0.0; var xy = 0.0; var yy = 0.0;
  for (var j = 0; j < 3; j++) { for (var i = 0; i < 3; i++) {
    let a = L[j * 4 + i]; let e = L[j * 4 + i + 1]; let g = L[j * 4 + i + 4]; let h = L[j * 4 + i + 5]; let d = vec2f(e + h - a - g, g + h - a - e) * 0.5 / vec2f(b); let w = select(1.0, 2.0, i == 1 && j == 1); xx += w * d.x * d.x; xy += w * d.x * d.y; yy += w * d.y * d.y;
  } }
  let t = sqrt((xx - yy) * (xx - yy) + 4.0 * xy * xy); let an = t / (xx + yy + 1e-5); let th = 0.5 * atan2(2.0 * xy, xx - yy); let n = vec2f(cos(th), sin(th));       // n: across the strand
  let s = sqrt(f32(b.x * b.y)); let wide = s * mix(0.62, P.k.y, an); let thin = s * mix(0.62, P.k.z, an); var sum = vec3f(0.0); var W = 0.0;
  for (var j = 0; j < 4; j++) { for (var i = 0; i < 4; i++) {
    let d = vec2f((c + vec2i(i - 1, j - 1)) * b + ph - p); let u = dot(d, n) / thin; let z = dot(d, vec2f(-n.y, n.x)) / wide; let w = exp(-0.5 * (u * u + z * z)) + 1e-6; sum += w * v[j * 4 + i]; W += w;
  } }
  let r = sum / W; full[o] = vec4f(r / max(1.0 - lum(r) / P.k.x, 1e-3), 0.0);
}
