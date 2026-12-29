// The maps of the dark growth over a whole star, one for each key moment (star-life/mat.ts, KEY): six faces of a cube, steps of even angle, edges shared. A texel holds three places, each at four keys, ten bits a value: three in a number, its bits laid so
// that it is always an ordinary float. Rows as the shared tables have them, with room for a copy. `sieve` tries even places over the star and counts their field, from which the cut follows.
struct MatWork { star: MatStar, first: u32, side: u32, slot: u32, places: u32 }
@group(0) @binding(0) var<uniform> work: MatWork;
@group(0) @binding(1) var<storage, read> poles: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> map: array<vec4u>;
@group(0) @binding(3) var<storage, read_write> counted: array<atomic<u32>, 4096>;
var<private> mat_star: MatStar;
fn mat_pole(i: u32) -> vec4f { return poles[i]; }
fn mat_way(face: u32, a: f32, b: f32) -> vec3f { let s = select(1.0, -1.0, (face & 1u) == 1u); let k = vec2f(tan(a * 0.78539816), tan(b * 0.78539816)); if (face < 2u) { return normalize(vec3f(s, k)); } if (face < 4u) { return normalize(vec3f(k.x, s, k.y)); } return normalize(vec3f(k, s)); }
@compute @workgroup_size(16) fn bake(@builtin(global_invocation_id) id: vec3u) {
  mat_star = work.star; let n = work.side; let all = 6u * n * n; let t = work.first + id.x; if (3u * t >= all) { return; }
  let l = t % 2701u; let o = (t / 2701u * 37u + l / 73u) * 80u + l % 73u; var was = map[o];
  for (var c = 0u; c < 3u; c++) {
    let i = 3u * t + c; if (i >= all) { break; } let p = vec2f(f32(i % n), f32(i / n % n)) * 2.0 / f32(n - 1u) - 1.0; let f = mat_field(mat_way(i / (n * n), p.x, p.y), mat_star.days);
    let v = 4u * c + work.slot; let w = v / 3u; let at = 10u * (v % 3u); var bits = (was[w] & 0x1fffffffu) | ((was[w] >> 31u) << 29u);
    bits = (bits & ~(1023u << at)) | (u32(clamp((f + 2.5) / 5.0, 0.0, 1.0) * 1023.0 + 0.5) << at); was[w] = (bits & 0x1fffffffu) | 0x20000000u | ((bits >> 29u) << 31u);
  }
  map[o] = was;
}
@compute @workgroup_size(16) fn sieve(@builtin(global_invocation_id) id: vec3u) {
  mat_star = work.star; let i = work.first + id.x; if (i >= work.places) { return; } let z = 1.0 - 2.0 * (f32(i) + 0.5) / f32(work.places); let a = 6.2831853 * (f32(i * 2654435769u) / 4294967296.0 + 0.80901699); let s = sqrt(1.0 - z * z);
  atomicAdd(&counted[u32(clamp((mat_field(vec3f(s * cos(a), s * sin(a), z), mat_star.days) + 5.0) * 409.6, 0.0, 4095.0))], 1u);
}
