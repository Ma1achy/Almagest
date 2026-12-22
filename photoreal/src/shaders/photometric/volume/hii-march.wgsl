// Ionised regions round young clusters as the march reads them (DESIGN in
// physics/nebular/front.ts; CPU twin volume/hii-map.ts). A region is a prim on
// the octree's nodes (VT_PRIM_HII); its rows sit in vt_tables:
//   0  mean front radius (pc), ionising light used by hydrogen (1e49/s, all directions),
//      mean share of it absorbed, largest front radius (pc)
//   1  atlas cell x, y, map size n (0: no map), share of the map shown
//   2  birth cloud centre from the star (pc), its sigma (pc)
//   3  birth cloud peak (V optical depth per pc, before the field), V optical depth per pc per H/cm^3,
//      line light per 1e49 photons/s (1e6 Lsun r), starlight (1e6 Lsun r)
//   4  giant cloud centre from the star (pc), its sigma (pc)
//   5  giant cloud peak (V optical depth per pc, before the field), radius (pc) where it ends and share of the
//      disc's gas gone into it (all 0 but for one region of each complex), radius (pc) the region stays within
// Frame rows 8..11: band light of the three line groups and of the young stars, per 1e6 Lsun r.
@group(1) @binding(24) var t_hii: texture_2d_array<f32>;

const HII_ROWS: u32 = 6u;
const HII_COLOUR: u32 = 8u;
const HII_MAX: u32 = 6u;
// alphaB x (cm per pc)^3 / 1e49.
const HII_RECOMB: f32 = 7.61e-7;
// Below this radius in pixels a region is a Gaussian of the same light; the map is full at twice it.
const HII_MIN_PX: f32 = 7.0;

// Every region's line light together, per 1e6 Lsun r: the far Gaussians share one colour.
fn hii_far_colour() -> vec3f { return vt_tables[HII_COLOUR].xyz + vt_tables[HII_COLOUR + 1u].xyz + vt_tables[HII_COLOUR + 2u].xyz; }

struct HiiKnot { r: f32, front: f32, k: f32, w: f32, used: f32, soft: f32, swept: f32, wall: f32, closed: f32 }
struct HiiActive { row: u32, own: f32, t0: f32, t1: f32, scale: f32, oc: vec3f, dl: vec3f, show: f32, held: bool, knot: HiiKnot }
struct HiiLight { add: vec3f, dust: f32, keep: f32, sca: vec3f }

var<private> hii_n: u32 = 0u;
var<private> hii_at: array<HiiActive, 6>;

fn hii_oct(d: vec3f) -> vec2f {
  let q = d.xy / max(abs(d.x) + abs(d.y) + abs(d.z), 1e-30);
  let s = select(vec2f(-1.0), vec2f(1.0), q >= vec2f(0.0));
  return 0.5 * select((1.0 - abs(q.yx)) * s, q, d.z >= 0.0) + 0.5;
}
struct HiiTexel { a: vec4f, b: vec4f }
fn hii_level(cell: vec4f, uv: vec2f, l: u32) -> HiiTexel {
  let n0 = u32(cell.z);
  let n = n0 >> l;
  // Levels from 1 stack beside level 0, each with a one-texel border.
  var o = cell.xy;
  if (l > 0u) {
    o.x += f32(n0 + 2u);
    for (var i = 1u; i < l; i++) { o.y += f32((n0 >> i) + 2u); }
  }
  let p = (o + 1.0 + uv * f32(n)) / vec2f(textureDimensions(t_hii));
  return HiiTexel(textureSampleLevel(t_hii, s_vt, p, 0, 0.0), textureSampleLevel(t_hii, s_vt, p, 1, 0.0));
}
fn hii_knot(row: u32, p: vec3f, px: f32) -> HiiKnot {
  let g = vt_tables[row];
  let cell = vt_tables[row + 1u];
  let r = max(length(p), 1e-6);
  let uv = hii_oct(p / r);
  let top = log2(cell.z / 8.0);
  let lod = clamp(log2(max(px / r * cell.z / 3.5449077, 1e-6)), 0.0, top);
  let l = u32(lod);
  var m = hii_level(cell, uv, l);
  let f = lod - f32(l);
  if (f > 0.01) {
    let c = hii_level(cell, uv, l + 1u);
    m.a = mix(m.a, c.a, f);
    m.b = mix(m.b, c.b, f);
  }
  let front = g.x * exp(m.a.x);
  let soft = max(sqrt(0.5 * (m.a.y * front * front + px * px / 12.0)), 1e-3 * front);
  return HiiKnot(r, front, m.a.z, m.b.x, m.a.w, soft, exp(m.b.y), max(m.b.z * front, soft), m.b.w);
}

// Closed forms of hii-map.ts (edgeIntegral, edgeValue, shellVolume, shellDepth, usedBefore).
fn hii_q(k: f32, a: f32) -> f32 {
  let q = max(a * k, -0.9);
  return select(q, 0.99, abs(q - 1.0) < 0.01);
}
fn hii_edge_int(d: f32, k0: f32, a: f32) -> f32 {
  let q = hii_q(k0, a);
  let k = q / a;
  let base = a / (2.0 * (1.0 + q));
  if (d <= 0.0) { return base * exp(max(d / a, -80.0)); }
  let x = k * d;
  let ramp = select((1.0 - exp(-clamp(x, -60.0, 80.0))) / select(k, 1e-9, k == 0.0), d * (1.0 - 0.5 * x), abs(x) < 1e-3);
  return base + ramp / (1.0 - q * q) - a * (1.0 - exp(-min(d / a, 80.0))) / (2.0 * (1.0 - q));
}
fn hii_edge(d: f32, k0: f32, a: f32) -> f32 {
  let q = hii_q(k0, a);
  if (d <= 0.0) { return exp(max(d / a, -80.0)) / (2.0 * (1.0 + q)); }
  return exp(-clamp(q / a * d, -60.0, 80.0)) / (1.0 - q * q) - exp(-min(d / a, 80.0)) / (2.0 * (1.0 - q));
}
fn hii_volume(k: f32, w: f32) -> f32 {
  if (abs(k) < 0.5) {
    let x = vec2f(1.0, w);
    let x3 = x * x * x;
    let p = x3 / 3.0 - k * (x3 / 3.0 - x3 * x / 4.0) + 0.5 * k * k * (x3 / 3.0 - x3 * x / 2.0 + x3 * x * x / 5.0)
      - k * k * k / 6.0 * (x3 / 3.0 - 0.75 * x3 * x + 0.6 * x3 * x * x - x3 * x3 / 6.0);
    return p.x - p.y;
  }
  let i = 1.0 / k;
  return i - 2.0 * i * i + 2.0 * i * i * i - exp(-k * (1.0 - w)) * (w * w * i - 2.0 * w * i * i + 2.0 * i * i * i);
}
fn hii_depth(k: f32, w: f32) -> f32 {
  return select((1.0 - exp(-k * (1.0 - w))) / select(k, 1.0, k == 0.0), 1.0 - w, abs(k) < 1e-3);
}
fn hii_left(k: f32, w: f32, x0: f32, v: f32) -> f32 {
  let x = clamp(x0, w, 1.0);
  if (x <= w) { return 1.0; }
  return 1.0 - clamp(exp(-k * (1.0 - x)) * x * x * x * hii_volume(k * x, w / x) / v, 0.0, 1.0);
}
// Which lines shine at a share s of photons left. Each group's mean over s is 1,
// so a direction gives its full Byler+17 total whatever the layering.
fn hii_layers(s: f32) -> vec3f {
  let hi = 1.0 / (1.0 + exp((0.35 - s) / 0.08));
  let lo = exp(-s / 0.18);
  return vec3f(hi / 0.6490, 1.0, lo / 0.1793);
}

// Radius (pc) that holds a mapped region's front and birth cloud; its light fades out over the last quarter.
fn hii_own(row: u32) -> f32 {
  return min(vt_tables[row + 5u].w, max(3.0 * vt_tables[row].x, 4.5 * vt_tables[row + 2u].w));
}
// ... and with its complex's giant cloud, if it carries that.
fn hii_reach(row: u32) -> f32 {
  let wide = vt_tables[row + 5u].y;
  return max(hii_own(row), select(0.0, length(vt_tables[row + 4u].xyz) + wide, wide > 0.0));
}

// Regions this span meets, clipped to it.
fn hii_begin(s: VtSpan, ray: VtRay) -> u32 {
  hii_n = 0u;
  for (var k = 0u; k < s.n; k++) {
    let pr = vt_prim_range(s.node[k]);
    if (pr.y == 0u) { continue; }
    let sys = s.sys[k];
    let ol = vt_to_local(sys, ray.o);
    let dl = vt_dir_to_local(sys, ray.d);
    let lw = vt_local_per_world(sys);
    for (var i = 0u; i < pr.y && hii_n < HII_MAX; i++) {
      let q = vt_prims_buf[pr.x + i];
      if ((q.kind_flags & 0xFFu) != VT_PRIM_HII) { continue; }
      let row = u32(q.params.x);
      let cell = vt_tables[row + 1u];
      if (cell.z <= 0.0) { continue; }
      let g = vt_tables[row];
      let pc = q.params.y;
      let oc = (ol - q.centre) * pc;
      let d = dl * pc;
      let a = max(dot(d, d), 1e-30);
      let b = dot(oc, d) / a;
      let near = oc - b * d;
      let reach = hii_reach(row);
      let disc = (reach * reach - dot(near, near)) / a;
      if (disc <= 0.0) { continue; }
      let h = sqrt(disc);
      let t0 = max(s.t0, -b - h);
      let t1 = min(s.t1, -b + h);
      if (t1 <= t0) { continue; }
      let px = (ray.fp0 + ray.fp_rate * max(-b, 0.0)) * lw * pc;
      let show = cell.w * smoothstep(HII_MIN_PX, 2.0 * HII_MIN_PX, g.x / max(px, 1e-9));
      if (show <= 0.0) { continue; }
      hii_at[hii_n] = HiiActive(row, hii_own(row), t0, t1, sqrt(a), oc, d, show, false, HiiKnot(0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0));
      hii_n += 1u;
    }
  }
  return hii_n;
}

// Light and dust of every region on this span over [ta, tb]. dust: V optical
// depth added; keep: share of the disc's own dust left (its gas is swept out).
fn hii_step(ray: VtRay, ta: f32, tb: f32, kd: f32) -> HiiLight {
  var o = HiiLight(vec3f(0.0), 0.0, 1.0, vec3f(0.0));
  // Gas is shared: a cloud is cut by every front, so clouds, walls and cavities are summed first.
  var clouds = 0.0;
  var dense = 0.0;
  var open = 1.0;
  var flux = vec3f(0.0);
  let k3 = vt_tables[0].xyz;
  let gg = vt_tables[2].xyz;
  for (var i = 0u; i < hii_n; i++) {
    let h = &hii_at[i];
    let t0 = max(ta, (*h).t0);
    let t1 = min(tb, (*h).t1);
    if (t1 <= t0) { continue; }
    let row = (*h).row;
    let g = vt_tables[row];
    let cloud = vt_tables[row + 2u];
    let lum = vt_tables[row + 3u];
    let p1 = (*h).oc + t1 * (*h).dl;
    let star = 0.5 * ((*h).oc + t0 * (*h).dl + p1);
    let ds = (t1 - t0) * (*h).scale;             // pc
    let part = (*h).show * ds;
    let more = vt_tables[row + 5u];
    if (more.y > 0.0) {
      let pg = star - vt_tables[row + 4u].xyz;
      let gg2 = dot(pg, pg);
      let rest = max(1.0 - gg2 / (more.y * more.y), 0.0);
      clouds += part * vt_phi * more.x * max(exp(-4.5 * gg2 / (more.y * more.y)) - 0.011109, 0.0) / 0.988891;
      o.keep *= 1.0 - (*h).show * more.z * rest * rest;
    }
    let rs = length(star);
    if (rs > (*h).own) { (*h).held = false; continue; }
    let window = 1.0 - smoothstep(0.75 * (*h).own, (*h).own, rs);
    let foot = (ray.fp0 + ray.fp_rate * max(t1, 0.0)) * (*h).scale / length(ray.d);
    if (!(*h).held) { (*h).knot = hii_knot(row, (*h).oc + t0 * (*h).dl, foot); }
    let A = (*h).knot;
    let B = hii_knot(row, p1, foot);
    (*h).knot = B;
    (*h).held = true;
    let R = sqrt(A.front * B.front);
    let K = 0.5 * (A.k + B.k);
    let w = 0.5 * (A.w + B.w);
    let a = 0.5 * (A.soft + B.soft);
    let k = K / R;
    let D = R * (1.0 - w);
    let d0 = A.front - A.r;
    let d1 = B.front - B.r;
    let dd = d1 - d0;
    let dm = 0.5 * (d0 + d1);
    let V = max(hii_volume(K, w), 1e-5);
    let cut = exp(-clamp(k * D, -60.0, 60.0));
    // Emission per volume that uses this direction's photons, 1e49/s per pc^3.
    let J = 0.5 * (A.used + B.used) * g.y / (12.566371 * (R * R * R * V + 2.0 * a * a * R * hii_depth(K, w)));
    var glow = 0.0;
    if (abs(dd) < 0.02 * a) {
      glow = hii_edge(dm, k, a) - cut * hii_edge(dm - D, k, a);
    } else {
      glow = (hii_edge_int(d1, k, a) - hii_edge_int(d0, k, a) - cut * (hii_edge_int(d1 - D, k, a) - hii_edge_int(d0 - D, k, a))) / dd;
    }
    glow = window * max(glow, 0.0) * J;
    let per_world = (*h).scale / length(ray.d);
    if (glow > 0.0) {
      let s = 0.5 * (hii_left(K, w, 1.0 - d0 / R, V) + hii_left(K, w, 1.0 - d1 / R, V));
      let L = hii_layers(s);
      let c = L.x * vt_tables[HII_COLOUR].xyz + L.y * vt_tables[HII_COLOUR + 1u].xyz + L.z * vt_tables[HII_COLOUR + 2u].xyz;
      o.add += (*h).show * lum.z * glow * ds * per_world * per_world * c;
    }
    // Share of the step inside the front, softened like the glow.
    let inside = window * select(1.0 - 0.5 * exp(-min(dm / a, 80.0)), 0.5 * exp(max(dm / a, -80.0)), dm < 0.0);
    let pm = star - cloud.xyz;
    clouds += part * vt_phi * lum.x * exp(-0.5 * min(dot(pm, pm) / (cloud.w * cloud.w), 80.0));
    // Swept wall: falls as e^(d / W) outside the front and holds swept R^2 per solid angle.
    let W = max(0.5 * (A.wall + B.wall), a);
    let e = W / R;
    let nw = 0.5 * (A.closed + B.closed) * 0.5 * (A.swept + B.swept) / (W * (1.0 + 2.0 * e + 2.0 * e * e));
    let x0 = exp(min(d0, 0.0) / W);
    let x1 = exp(min(d1, 0.0) / W);
    var wall = 0.0;
    if (abs(dd) < 0.02 * W) { wall = select(0.0, exp(dm / W), dm < 0.0); }
    else { wall = (W * (x1 - x0)) / dd; }
    wall *= window * nw * lum.y;
    // Ionised gas keeps its grains, at its own density.
    let ion = sqrt(glow / HII_RECOMB) * lum.y;
    dense += part * (wall + ion);
    open *= 1.0 - (*h).show * inside;
    // Starlight here, dimmed by the wall it has come through.
    let rm = max(0.5 * (A.r + B.r), 0.02 * R);
    let through = nw * lum.y * W * (1.0 - exp(min(dm, 0.0) / W));
    let mu = dot(star / max(rs, 1e-6), -normalize((*h).dl));
    let hg = (1.0 - gg * gg) / pow(max(1.0 + gg * gg - 2.0 * gg * mu, vec3f(1e-3)), vec3f(1.5));
    flux += (*h).show * hg * exp(-k3 * through) * lum.w * per_world * per_world / (12.566371 * rm * rm);
  }
  o.keep *= open;
  o.dust = clouds * open + dense;
  o.sca = flux * (o.dust + kd * o.keep * (tb - ta) * length(ray.d)) * vt_tables[1].xyz * k3 * vt_tables[HII_COLOUR + 3u].xyz;
  return o;
}
