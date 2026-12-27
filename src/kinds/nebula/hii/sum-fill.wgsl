// Makes the stored sum of all regions (docs/objects/nebulae.md section 10) for a batch of tree nodes: 16^3 cells and one
// apron cell each way of what changes at the fronts, 8^3 and apron of the rest, four slabs in z; all rgba16float.
// Everything here is what hii_step works out for one region at one point, summed over the regions that reach the node.
// The reader is hii-sum.wgsl; the owner kinds/nebula/hii-sum.ts.
//   fine  S: pc to the nearest front, positive inside (the largest of the regions' own); ln of the hydrogen light per pc^3
//      (1e6 Lsun r), its outer edge taken out; ln of the swept gas's optical depth per pc at the front; ln of the birth
//      clouds' optical depth per pc before the field
//   1  high- and low-ion light over the hydrogen light, ln of the swept gas's thickness (pc), ln of the edge's softness (pc)
//   2  mean direction of the starlight arriving (length: how one-sided), ln of that light (1e6 Lsun r per pc^2)
//   3  V optical depth on its way, optical depth of the ionised gas's own grains over the root of the hydrogen light,
//      ln of the optical depth per pc that this much light keeps ionised, ln of the front's radius (pc)
//   4  share of the region not yet handed to the disc's thin gas, line light over starlight, -, -
struct SumJob { node: u32, slot: u32, first: u32, count: u32 }
@group(0) @binding(0) var<storage, read> hs_jobs: array<SumJob>;
@group(0) @binding(1) var<storage, read> hs_list: array<u32>;
@group(0) @binding(2) var<storage, read_write> hs_out: array<vec2u>;

const HS_MAX: u32 = 40u;                       // regions a node; hii-sum.ts keeps the brightest
const HS_FINE: u32 = 32u * 18u * 18u;          // texels, rows padded to 256 B
const HS_BRICK: u32 = HS_FINE + 32u * 10u * 40u;
struct SumPart { d: f32, a: f32, core: f32, edge: f32, nw: f32, wall: f32, win: f32, front: f32, hi: f32, lo: f32 }
var<private> hs_part: array<SumPart, 40>;

fn hs_put(at: u32, v: vec4f) {
  let c = clamp(v, vec4f(-60000.0), vec4f(60000.0));
  hs_out[at] = vec2u(pack2x16float(c.xy), pack2x16float(c.zw));
}
// Outer edge of a front at depth d, softness a: 1/2 at the front.
fn hs_edge(d: f32, a: f32) -> f32 { return select(1.0 - 0.5 * exp(-min(d / a, 80.0)), 0.5 * exp(max(d / a, -80.0)), d < 0.0); }

fn hs_cell(job: SumJob, pl: vec3f, cell_local: f32, base: u32, k: vec3u, fine: bool) {
  let n = min(job.count, HS_MAX);
  var S = -1e4;
  var tint = vec2f(0.0);
  var clouds = 0.0;
  var warm2 = 0.0;
  var grain = 0.0;
  // Pass 1: each region's own state here.
  for (var i = 0u; i < n; i++) {
    let row = hs_list[job.first + i];
    let g = vt_tables[row];
    let lum = vt_tables[row + HII_LIGHT];
    let craft = vt_tables[row + HII_CRAFT];
    let pc = vt_tables[row + HII_OWN].x;
    let star = (pl - vt_tables[row + HII_PLACE].xyz) * pc;
    let rs = max(length(star), 1e-4);
    let more = vt_tables[row + HII_GIANT_GAS];
    if (more.x > 0.0) {
      let o = star - vt_tables[row + HII_GIANT].xyz;
      clouds += more.x * max(exp(-4.5 * dot(o, o) / (more.y * more.y)) - 0.011109, 0.0) / 0.988891;
    }
    let cloud = vt_tables[row + HII_CLOUD];
    let pm = star - cloud.xyz;
    clouds += lum.x * exp(-0.5 * min(dot(pm, pm) / (cloud.w * cloud.w), 80.0));
    let A = hii_knot(row, star, cell_local * pc);
    let lit = hii_lit(row);
    let bound = 1.0 - smoothstep(0.85 * lit, lit, rs);
    let win = bound * (1.0 - (1.0 - A.closed) * smoothstep(HII_FADE, 1.0, 1.3 * rs / lit));
    let R = A.front;
    let d = R - A.r;
    let a = A.soft;
    let kk = A.k / R;
    let depth = R * (1.0 - A.w);
    let V = max(hii_volume(A.k, A.w), 1e-5);
    let J = A.used * g.y * craft.z / (12.566371 * (R * R * R * V + 2.0 * a * a * R * hii_depth(A.k, A.w)));
    let edge = hs_edge(d, a);
    // Light per volume with the outer edge taken out (exact on both sides of it).
    let glow = win * J * select(max(hii_edge(d, kk, a) - exp(-clamp(kk * depth, -60.0, 60.0)) * hii_edge(d - depth - 0.3 * A.w * R * A.eddy, kk, a), 0.0) / edge,
      1.0 / (1.0 + hii_q(kk, a)), d < 0.0);
    let s = 1.0 - A.used * (1.0 - hii_left(A.k, A.w, 1.0 - d / R, V));
    let own = vt_tables[row + HII_LINES];
    let L = hii_layers(row, s, rs / R, 1.0);
    grain = max(grain, lum.y / sqrt(HII_RECOMB * max(lum.z, 1e-20)));
    let warm = sqrt(3.0 * g.y / (12.566371 * HII_RECOMB * max(rs * rs * rs, 1e-6))) * lum.y;
    warm2 += warm * warm;
    let W = max(A.wall, a);
    let e = W / R;
    let nw = win * craft.y * A.closed * A.swept / (W * (1.0 + 2.0 * e + 2.0 * e * e)) * lum.y;
    hs_part[i] = SumPart(d, a, lum.z * glow * L.y, edge, nw, W, win, R, L.x * own.x / L.y, L.z * own.y / L.y);
    S = max(S, d);
  }
  // Pass 2: walls by their depth against the nearest front, so that N e^(S / W) is their sum; the same for the edge.
  var wide = vec4f(0.0);
  var close = 0.0;
  for (var i = 0u; i < n; i++) {
    let q = hs_part[i];
    let w = exp(max((q.d - S) / q.wall, -60.0)) * (q.nw + 1e-9);
    wide.x += w * q.wall;
    wide.y += w;
    let v = exp(max((q.d - S) / (0.25 * q.front), -60.0));
    wide.z += v * q.a;
    wide.w += v;
    close += v * q.front;
  }
  let W = wide.x / max(wide.y, 1e-30);
  let soft = wide.z / max(wide.w, 1e-30);
  let front = close / max(wide.w, 1e-30);
  var N = 0.0;
  var G = 0.0;
  var win = 0.0;
  let ES = hs_edge(S, soft);
  for (var i = 0u; i < n; i++) {
    let q = hs_part[i];
    N += q.nw * exp(clamp(min(q.d, 0.0) / q.wall - min(S, 0.0) / W, -60.0, 10.0));
    // Its own edge over the nearest front's; outside both, a ratio of exponents.
    let part = q.core * select(q.edge / ES, exp(clamp(q.d / q.a - S / soft, -60.0, 0.0)), S < 0.0);
    G += part;
    tint += part * vec2f(q.hi, q.lo);
    win = max(win, q.win * select(1.0, exp(max((q.d - S) / (0.25 * q.front), -60.0)), q.d < S));
  }
  if (fine) {
    hs_put(base + k.x + 32u * (k.y + 18u * k.z), vec4f(S, log(G + 1e-14), log(N + 1e-9), log(clouds + 1e-9)));
    return;
  }
  // Starlight, dimmed by the walls and the clouds it has come through. Wide of the front the disc's own dust is added live.
  var dir = vec3f(0.0);
  var stars = 0.0;
  var lines = 0.0;
  var through = 0.0;
  let k_v = 1.0;
  for (var i = 0u; i < n; i++) {
    let row = hs_list[job.first + i];
    let g = vt_tables[row];
    let lum = vt_tables[row + HII_LIGHT];
    let craft = vt_tables[row + HII_CRAFT];
    let star = (pl - vt_tables[row + HII_PLACE].xyz) * vt_tables[row + HII_OWN].x;
    let rs = max(length(star), 1e-4);
    let q = hs_part[i];
    let bound = 1.0 - smoothstep(0.85 * hii_lit(row), hii_lit(row), rs);
    if (bound <= 0.0) { continue; }
    let ionised = grain * sqrt(q.core) * clamp(q.front - max(q.d, 0.0), 0.0, q.front);
    let tau = ionised + q.nw * q.wall * (1.0 - exp(min(q.d, 0.0) / q.wall)) + max(-q.d, 0.0) * clouds;
    let rm = max(rs, 0.02 * q.front);
    let f = craft.w * bound / (rm * rm);
    let l = lum.z * g.y * g.z * bound / (rs * rs + 0.5 * q.front * q.front);
    let seen = (f + l) * exp(-min(k_v * tau, 40.0));
    stars += f * exp(-min(k_v * tau, 40.0));
    lines += l * exp(-min(k_v * tau, 40.0));
    through += seen * tau;
    dir += seen * star / rs;
  }
  let seen = max(stars + lines, 1e-30);
  let at = base + HS_FINE + k.x + 32u * (k.y + 10u * k.z);
  hs_put(at, vec4f(tint / max(G, 1e-30), log(max(W, 1e-4)), log(max(soft, 1e-4))));
  hs_put(at + 3200u, vec4f(dir / seen, log(stars + 1e-14)));
  hs_put(at + 6400u, vec4f(through / seen, grain, 0.5 * log(warm2 + 1e-20), log(max(front, 1e-3))));
  hs_put(at + 9600u, vec4f(win, lines / max(stars, 1e-30), 0.0, 0.0));
}

@compute @workgroup_size(64)
fn hs_fill(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) li: u32) {
  let job = hs_jobs[wg.x];
  let node = vt_nodes[job.node];
  let e = vt_edge(vt_node_level(node));
  let lo = vec3f(node.cell.xyz) * e;
  let cell = e / VT_INTERIOR;
  for (var t = li; t < 5832u; t += 64u) {
    let k = vec3u(t % 18u, (t / 18u) % 18u, t / 324u);
    hs_cell(job, lo + (vec3f(k) - 0.5) * cell, cell, wg.x * HS_BRICK, k, true);
  }
  for (var t = li; t < 1000u; t += 64u) {
    let k = vec3u(t % 10u, (t / 10u) % 10u, t / 100u);
    hs_cell(job, lo + (vec3f(k) - 0.5) * 2.0 * cell, 2.0 * cell, wg.x * HS_BRICK, k, false);
  }
}
