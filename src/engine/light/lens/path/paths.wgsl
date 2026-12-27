// Bent paths round a hole without spin, from a table (src/engine/light/lens/path/paths.ts). One table a camera distance, one row a path; both halves of the rows crowd towards the
// path that winds for ever. Light round such a hole stays in a plane, so the table holds only radius, its slope and the delay.
const PATH_N = 256u; const PATH_HALF = 128u; const PATH_CROWD = 12.0;
@group(0) @binding(4) var<storage, read> path_table: array<vec4f>;      // [row][step]: b/r, d(b/r)/dphi, delay less the eye's distance, b^2 d(1/r)/db at the same angle
@group(0) @binding(5) var<storage, read> path_all: array<f32>;          // angle swept, one a row
struct Path { e1: vec3f, b: f32, e2: vec3f, spin: f32, energy: f32, row: f32, all: f32, falls: bool, r0: f32 }
fn path_edge(u: f32) -> f32 { return asin(min(5.196152 * u * sqrt(1.0 - 2.0 * u), 1.0)); }
fn ray_path(eye: vec3f, d: vec3f) -> Path {
  var o: Path; o.r0 = length(eye); o.e1 = eye / o.r0; let c = dot(d, o.e1); let t = d - c * o.e1; let s = max(length(t), 1e-7); o.e2 = t / s; let u0 = 1.0 / o.r0; o.energy = sqrt(1.0 - 2.0 * u0); o.b = o.r0 * s / o.energy; o.spin = o.b * cross(o.e1, o.e2).z;
  let turn = atan2(s, -c); let e = path_edge(u0); o.falls = turn < e; let off = select((turn - e) / (3.14159265 - e), 1.0 - turn / e, o.falls);
  let k = clamp(log(1.0 + off * (exp(PATH_CROWD) - 1.0)) / PATH_CROWD, 0.0, 1.0) * f32(PATH_HALF - 1u); o.row = min(k, f32(PATH_HALF) - 1.001) + select(f32(PATH_HALF), 0.0, o.falls); let i = u32(o.row); o.all = mix(path_all[i], path_all[i + 1u], fract(o.row)); return o;
}
// the place on the path after the angle phi
fn ray_at(w: Path, phi: f32) -> Way {
  let x = clamp(phi / w.all, 0.0, 1.0) * f32(PATH_N - 1u); let i = min(u32(x), PATH_N - 2u); let f = x - f32(i); let j = u32(w.row); let g = fract(w.row);
  let t = mix(mix(path_table[j * PATH_N + i], path_table[j * PATH_N + i + 1u], f), mix(path_table[(j + 1u) * PATH_N + i], path_table[(j + 1u) * PATH_N + i + 1u], f), g);
  let r = w.b / max(t.x, 1e-6); let n = w.e1 * cos(phi) + w.e2 * sin(phi); let m = w.e2 * cos(phi) - w.e1 * sin(phi); return Way(r * n, w.energy, -t.y * n + w.b / r * m, w.spin, t.z, r * r / w.b);      // dr/ds = -b du/dphi, r dphi/ds = b / r
}
// how far apart, there, two rays run that are one pixel apart here: towards a larger impact parameter, and round the line to the hole
fn ray_spread(w: Path, phi: f32, pixel: f32) -> vec2f {
  let x = clamp(phi / w.all, 0.0, 1.0) * f32(PATH_N - 1u); let i = min(u32(x), PATH_N - 2u); let f = x - f32(i); let j = u32(w.row); let g = fract(w.row);
  let t = mix(mix(path_table[j * PATH_N + i], path_table[j * PATH_N + i + 1u], f), mix(path_table[(j + 1u) * PATH_N + i], path_table[(j + 1u) * PATH_N + i + 1u], f), g);
  let u = max(t.x / w.b, 1e-6); let s = w.b * w.energy / w.r0; let db = pixel * w.r0 * sqrt(max(1.0 - s * s, 0.0)) / w.energy; return vec2f(abs(t.w) / (w.b * w.b * u * u) * db, pixel / s / u);
}
// place of a direction among the paths: below 0 falls in, above 0 passes, 0 winds for ever; even steps of it are even steps of landing radius, image after image
fn path_place(w: Path, angle: f32) -> f32 { let e = path_edge(1.0 / w.r0); let falls = angle < e; let off = select((angle - e) / (3.14159265 - e), 1.0 - angle / e, falls); return select(1.0, -1.0, falls) * log(1.0 + off * (exp(PATH_CROWD) - 1.0)); }
// back: angle from the hole, and how much of it a step covers
fn path_angle(w: Path, place: f32) -> vec2f { let e = path_edge(1.0 / w.r0); let k = (exp(abs(place)) - 1.0) / (exp(PATH_CROWD) - 1.0); let side = select(3.14159265 - e, e, place < 0.0); return vec2f(e + select(1.0, -1.0, place < 0.0) * k * side, exp(abs(place)) * side); }
