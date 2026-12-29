// A square of the dark growth's field round where one looks, with the small eddies a far view does not need: the same flow idea, carried down to a few hundred km (star-life/life.cpp, `mat_patch`; near.h, `small_flow`). A number a place: three keys, ten bits each.
struct MatNearWork { star: MatStar, c: vec4f, e: vec4f, f: vec4f, first: u32, side: u32, slot: u32, swirl: f32 }   // middle of the square, w: half its width; its two sides, w: radius in Mm; time of the eddies
@group(0) @binding(0) var<uniform> work: MatNearWork;
@group(0) @binding(1) var<storage, read> poles: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> map: array<u32>;
var<private> mat_star: MatStar;
fn mat_pole(i: u32) -> vec4f { return poles[i]; }
fn mat_eddy(n: vec3f, s: u32, k: f32) -> f32 { let p = n * k + vec3f(0.3, -0.2, 0.5) * work.swirl; return 0.55 * sn_noise(p, s) + 0.105 * sn_noise(p * 2.7, s + 1u) + 0.018 * sn_noise(p * 7.1, s + 2u) + 0.0030 * sn_noise(p * 17.0, s + 3u); }
fn mat_small_flow(n: vec3f, s: u32, k: f32) -> vec3f {
  let a = normalize(cross(select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 0.0, 1.0), abs(n.z) < 0.9), n)); let b = cross(n, a); let e = 0.012 / k; let c = mat_eddy(n, s, k);
  return a * ((mat_eddy(normalize(n + b * e), s, k) - c) / (e * k)) - b * ((mat_eddy(normalize(n + a * e), s, k) - c) / (e * k));
}
@compute @workgroup_size(16) fn bake_near(@builtin(global_invocation_id) id: vec3u) {
  mat_star = work.star; let i = work.first + id.x; let N = work.side; if (i >= N * N) { return; } let q = (vec2f(f32(i % N), f32(i / N)) + 0.5) * 2.0 / f32(N) - 1.0;
  let n = normalize(work.c.xyz + (work.e.xyz * q.x + work.f.xyz * q.y) * work.c.w); let k = 1.0 / (1.6 * mat_star.super_); let own = u32(mat_star.own); let mm = work.e.w; var p = n;
  for (var a = 0; a < 24; a++) { p = normalize(p - mat_small_flow(p, own + 40u, k) * (0.62 / k / 24.0)); }
  let f = mat_field(p, mat_star.days) + 0.20 * sn_fbm(p * (mm * 0.30), own + 60u, 4u, 0.68) + 0.05 * sn_fbm(n * (mm * 1.7), own + 65u, 3u, 0.7);
  let at = 10u * work.slot; map[i] = (map[i] & ~(1023u << at)) | (u32(clamp((f + 2.5) / 5.0, 0.0, 1.0) * 1023.0 + 0.5) << at);
}
