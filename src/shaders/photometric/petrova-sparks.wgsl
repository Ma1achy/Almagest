// Single cells of the crowd round the eye (star-life/spark.ts): which are seen, where, how large out of focus and how bright now; then each as a point or as the lens shows it.
struct SparkView { right: vec4f, up: vec4f, ahead: vec4f, flow: vec4f, eye: vec4f, look: vec4f, count: vec4f, boxes: array<vec4f, 8> }
@group(0) @binding(0) var<uniform> v: SparkView;
@group(0) @binding(1) var<storage, read_write> seen: array<vec4f>;            // two a spark: x, y, radius (pixels), light; seed
@group(0) @binding(2) var<storage, read_write> ask: array<atomic<u32>, 4>;    // of an indirect draw: corners, sparks, 0, 0
const TAU = 6.2831853;
fn sp_hash(a: u32) -> u32 { let s = a * 747796405u + 2891336453u; let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
fn sp_01(h: u32) -> f32 { return f32(h >> 8u) * (1.0 / 16777216.0); }
fn sp_three(h: u32) -> vec3f { let a = sp_hash(h); let b = sp_hash(a); let c = sp_hash(b); return vec3f(sp_01(a), sp_01(b), sp_01(c)); }
fn sp_bell(h: u32) -> f32 { let a = sp_hash(h); return sqrt(-2.0 * log(1.0 - sp_01(a))) * cos(TAU * sp_01(sp_hash(a))); }
fn sp_way(h: u32) -> vec3f { let q = sp_three(h); let z = 2.0 * q.x - 1.0; let r = sqrt(max(1.0 - z * z, 0.0)); return vec3f(r * cos(TAU * q.y), r * sin(TAU * q.y), z); }
// The trails: winding lines along which two slow fields are both nought. A field is four waves, whole over a tile of eight boxes and longer along the stream; value and slope, lengths in tiles.
const TRAIL_A = array<vec3f, 4>(vec3f(7.0, -9.0, 4.0), vec3f(-5.0, 6.0, 11.0), vec3f(12.0, 3.0, -7.0), vec3f(3.0, -14.0, 9.0));
const TRAIL_B = array<vec3f, 4>(vec3f(-8.0, 5.0, 9.0), vec3f(10.0, 7.0, -3.0), vec3f(2.0, -11.0, -8.0), vec3f(-13.0, 4.0, -10.0));
fn sp_field(q: vec3f, second: bool, k: u32) -> vec4f {
  let much = array<f32, 4>(1.0, 1.0, 0.7, 0.5); var o = vec4f(0.0); let f = v.flow.xyz;
  for (var i = 0u; i < 4u; i++) { let w = select(TRAIL_A[i], TRAIL_B[i], second); let n = round(w - 0.55 * dot(w, f) * f); let a = TAU * (fract(dot(n, q)) + sp_01(sp_hash(900u + 16u * k + i + select(0u, 8u, second)))); o += much[i] * vec4f(TAU * n * cos(a), sin(a)); }
  return o;
}
fn sp_drawn(from_: vec3f, k: u32) -> vec3f {
  var q = from_; for (var i = 0; i < 3; i++) {
    let a = sp_field(q, false, k); let b = sp_field(q, true, k); let aa = dot(a.xyz, a.xyz); let bb = dot(b.xyz, b.xyz); let ab = dot(a.xyz, b.xyz); let det = max(aa * bb - ab * ab, 0.08 * aa * bb + 1e-9);
    let step = -((a.w * bb - b.w * ab) / det * a.xyz + (b.w * aa - a.w * ab) / det * b.xyz); q += step * min(1.0, 0.030 / max(length(step), 1e-9));
  } return q - from_;
}
@compute @workgroup_size(64) fn find_sparks(@builtin(global_invocation_id) id: vec3u) {
  let each = u32(v.count.y); let k = id.x / each; if (k >= u32(v.count.x)) { return; } let h = sp_hash(id.x * 32u + 5u); let box = v.boxes[k]; let side = box.w;
  // Drift: a whole number of boxes an hour.
  let drift = round(51.0 * vec3f(sp_bell(h + 1u), sp_bell(h + 2u), sp_bell(h + 3u))); let p = sp_three(h + 4u) + fract(drift * v.flow.w); var x = (fract(p - box.xyz / side + 0.5) - 0.5) * side; let s = 2.0 * length(x) / side; let show = clamp((1.0 - s) / 0.22, 0.0, 1.0) * select(clamp((s - 0.36) / 0.2, 0.0, 1.0), 1.0, k == 0u); if (show <= 0.0 || dot(x, v.ahead.xyz) < -0.45 * side) { return; }
  // Most are drawn into the trails, some closer than others; how a cell fades follows from where it began, so none jumps.
  let go = clamp((v.count.z - sp_01(sp_hash(h + 12u))) / 0.10, 0.0, 1.0); if (go > 0.0) { x += go * side * (8.0 * sp_drawn((x + box.xyz) / (8.0 * side), k) + v.eye.x * exp(0.9 * sp_bell(h + 13u)) * vec3f(sp_bell(h + 14u), sp_bell(h + 15u), sp_bell(h + 16u))); }
  let d = length(x); let z = dot(x, v.ahead.xyz); if (z < 0.35) { return; }
  let size = v.right.w; let at = 0.5 * vec2f(v.up.w, v.ahead.w) + size / z * vec2f(dot(x, v.right.xyz), -dot(x, v.up.xyz)); let out_of = min(v.look.z * abs(1.0 / z - 1.0 / v.look.w) * 0.5 * size * (1.0 + 4.5 * exp(-(z / 1.3) * (z / 1.3))), 0.07 * v.up.w);
  if (any(at < vec2f(-out_of - 3.0)) || any(at > vec2f(v.up.w, v.ahead.w) + out_of + 3.0)) { return; }
  // Three faces that turn; a flash where one looks this way.
  let turns = round(3600.0 / exp(mix(0.47, 2.398, sp_01(sp_hash(h + 5u))))); let an = TAU * (fract(turns * v.flow.w) + sp_01(sp_hash(h + 6u))); let ax = sp_way(h + 7u); let to = -x / max(d, 1e-6); var flash = 0.0;
  for (var i = 0u; i < 3u; i++) { let n = sp_way(h + 8u + i); let m = max(dot(n * cos(an) + cross(ax, n) * sin(an) + ax * dot(n, ax) * (1.0 - cos(an)), to), 0.0); let m8 = m * m * m * m * m * m * m * m; flash += mix(0.077, 5.5 * pow(max(m, 1e-3), 70.0), v.count.w) + mix(0.028, 0.5 * m8, v.count.w); }
  // Of the middle-sized discs one in two is left out; each fades as its size comes and goes, so none jumps.
  let r = out_of * 950.0 / size; let dull = 0.5 * smoothstep(1.2, 1.8, r) * (1.0 - smoothstep(6.0, 9.0, r)); let kept = select(1.0, smoothstep(-0.06, 0.06, sp_01(sp_hash(h + 17u)) - dull), dull > 0.0);
  let own = exp(1.7 * sp_bell(h + 11u) - 1.15); let light = v.look.x * v.eye.w * own * (0.22 + flash) * show * (size / 950.0) * (size / 950.0) * pow(max(d, 0.8), -v.look.y) * pow(side, v.look.y - 0.88);
  if (light * kept < 0.004 * (1.0 + 3.0 * out_of * out_of)) { return; }
  let i = atomicAdd(&ask[1], 1u); if (2u * i + 1u >= arrayLength(&seen)) { atomicSub(&ask[1], 1u); return; } seen[2u * i] = vec4f(at, out_of, light * kept); seen[2u * i + 1u] = vec4f(f32(h & 0xffffffu), 0.0, 0.0, 0.0);
}
