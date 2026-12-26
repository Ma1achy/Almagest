// The seven numbers per direction of net.py maps(): skin, wall, tip, big | swall, tip2, small, on an octahedral map with a one-texel border.
// seeds: big cells (direction, height), small cells (direction, owner), then the bend's waves (k, phase).
struct NetJob { n: u32, big: u32, small: u32, first: u32, a: f32, b: f32, full: f32, amp: f32, rows: u32, stride: u32 }
@group(0) @binding(0) var<uniform> job: NetJob;
@group(0) @binding(1) var<storage, read> seeds: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> cells: array<u32>;
fn nb_dir(i: i32, j: i32) -> vec3f {
  // net.py dirgrid; past an edge the map goes on at the mirrored place on the same edge.
  let n = i32(job.n);
  var a = i;
  var b = j;
  if (a < 0 || a >= n) { a = clamp(a, 0, n - 1); b = n - 1 - b; }
  if (b < 0 || b >= n) { b = clamp(b, 0, n - 1); a = n - 1 - a; }
  let f = (vec2f(f32(a), f32(b)) + 0.5) / f32(n) * 2.0 - 1.0;
  let z = 1.0 - abs(f.x) - abs(f.y);
  let s = select(vec2f(1.0), vec2f(-1.0), f < vec2f(0.0));
  return normalize(vec3f(select(f, (1.0 - abs(f.yx)) * s, z < 0.0), z));
}
fn nb_wall(f: vec3f, own: vec3f, rival: vec3f) -> f32 { let g = rival - own; return -dot(g, f) / max(length(g), 1e-9); }
// Keeps the four nearest: index and squared distance.
fn nb_near(at: ptr<function, array<u32, 4>>, far: ptr<function, array<f32, 4>>, i: u32, d2: f32) {
  if (d2 >= (*far)[3]) { return; }
  var k = 3u;
  loop { if (k == 0u || (*far)[k - 1u] <= d2) { break; } (*far)[k] = (*far)[k - 1u]; (*at)[k] = (*at)[k - 1u]; k--; }
  (*far)[k] = d2;
  (*at)[k] = i;
}
@compute @workgroup_size(8, 8) fn maps(@builtin(global_invocation_id) id: vec3u) {
  let side = job.n + 2u;
  if (id.x >= side || id.y >= job.rows) { return; }
  let d = nb_dir(i32(id.x) - 1, i32(job.first + id.y) - 1);
  // bend()
  let waves = job.big + job.small;
  var o = d;
  for (var m = 0u; m < 6u; m++) {
    var w: vec3f;
    for (var c = 0u; c < 3u; c++) { let k = seeds[waves + 3u * m + c]; w[c] = sin(dot(d, k.xyz) + k.w); }
    o += job.amp / (1.0 + 0.5 * f32(m)) * w;
  }
  let f = normalize(o);
  // cells()
  var at = array<u32, 4>(0u, 0u, 0u, 0u);
  var far = array<f32, 4>(1e9, 1e9, 1e9, 1e9);
  for (var i = 0u; i < job.big; i++) { let e = seeds[i].xyz - f; nb_near(&at, &far, i, dot(e, e)); }
  let own = seeds[at[0]].xyz;
  var w = vec3f(nb_wall(f, own, seeds[at[1]].xyz), nb_wall(f, own, seeds[at[2]].xyz), nb_wall(f, own, seeds[at[3]].xyz));
  let wall = min(w.x, min(w.y, w.z));
  let second = max(min(w.x, w.y), min(max(w.x, w.y), w.z));
  let joint = length(vec2f(wall, second));
  var sat = array<u32, 4>(0u, 0u, 0u, 0u);
  var sfar = array<f32, 4>(1e9, 1e9, 1e9, 1e9);
  for (var i = job.big; i < waves; i++) { if (u32(seeds[i].w) == at[0]) { let e = seeds[i].xyz - f; nb_near(&sat, &sfar, i, dot(e, e)); } }
  var v = vec3f(9.0);
  for (var i = 0u; i < 3u; i++) { if (sfar[i + 1u] < 1e8) { v[i] = nb_wall(f, seeds[sat[0]].xyz, seeds[sat[i + 1u]].xyz); } }
  let v0 = min(v.x, min(v.y, v.z));
  let v1 = max(min(v.x, v.y), min(max(v.x, v.y), v.z));
  let sw = select(9.0, v0, sfar[0] < 1e8);
  let sj = min(length(vec2f(sw, v1)), length(vec2f(sw, wall)));
  // net()
  let hh = seeds[at[0]].w;
  let skin = 1.0 + 0.40 * job.full * (1.0 - 2.0 * exp(-wall / (0.16 * job.a))) * (1.0 + 0.5 * hh) + 0.10 * job.full * (1.0 - 2.0 * exp(-min(sw, 1.0) / (0.16 * job.b)));
  let big = exp(-pow(joint / (0.13 * job.a), 1.3));
  let small = exp(-pow(sj / (0.14 * job.b), 1.3));
  let tip = skin - job.full * (0.45 + 0.45 * big);
  let tip2 = skin - job.full * (0.22 + 0.28 * small);
  let to = 2u * (id.y * job.stride + id.x);
  cells[to] = pack2x16float(vec2f(skin, wall));
  cells[to + 1u] = pack2x16float(vec2f(tip, big));
  let far2 = 2u * job.rows * job.stride;
  cells[far2 + to] = pack2x16float(vec2f(min(sw, 9.0), tip2));
  cells[far2 + to + 1u] = pack2x16float(vec2f(small, 0.0));
}
