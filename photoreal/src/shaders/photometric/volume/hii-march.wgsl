// Ionised regions round young clusters as the march reads them (DESIGN in
// physics/nebular/front.ts; CPU twin volume/hii-map.ts). A region is a prim on
// the octree's nodes (VT_PRIM_HII); its rows sit in vt_tables:
//   0  mean front radius (pc), ionising light used by hydrogen (1e49/s, all directions),
//      mean share of it absorbed, largest front radius (pc)
//   1  atlas cell x, y, map size n (0: no map), share of the starlight in no single star
//   2  birth cloud centre from the star (pc), its sigma (pc)
//   3  birth cloud peak (V optical depth per pc, before the field), V optical depth per pc per H/cm^3,
//      line light per 1e49 photons/s (1e6 Lsun r), starlight (1e6 Lsun r)
//   4  giant cloud centre from the star (pc), its sigma (pc)
//   5  giant cloud peak (V optical depth per pc, before the field), radius (pc) where it ends and, for the view
//      from afar, V optical depth through its middle, before the field (all 0 but for one region of each complex),
//      radius (pc) the region stays within
//   6  crafted gas (crafted-march.wgsl): first row of its block (0: none), share of the swept gas left in the walls,
//      share of the region's light left for the map, starlight on its dust (1e6 Lsun r; with the association's other stars)
//   7  its high- and low-ion lines against the reference region of frame rows 8 and 10, share of photons left where
//      O++ gives way to O+ in even gas, mean share of its gas in O++ (hii-clusters.ts, lineMix)
//   8  star (system's local units), radius (pc) at which its light outside itself has gone
//   9  pc per local unit, system, leaked photons the thin gas takes over the layer's own, times r^2 (pc^2),
//      V optical depth of its wall before it has a map
// Frame rows 8..11: band light of the three line groups and of the young stars, per 1e6 Lsun r.
@group(1) @binding(24) var t_hii: texture_2d_array<f32>;

const HII_ROWS: u32 = 10u;
const HII_COLOUR: u32 = 8u;
const HII_MAX: u32 = 12u;
// alphaB x (cm per pc)^3 / 1e49.
const HII_RECOMB: f32 = 7.61e-7;
// Share of the largest front radius from which light in open directions thins out (its light is in hii-clusters.ts, escaping).
const HII_FADE: f32 = 0.35;
// Below this radius in pixels a region is a Gaussian of the same light; the map is full at twice it.
const HII_MIN_PX: f32 = 3.0;

struct HiiKnot { r: f32, front: f32, k: f32, w: f32, used: f32, soft: f32, swept: f32, wall: f32, closed: f32, eddy: f32, lean: f32 }
struct HiiActive { row: u32, own: f32, lit: f32, pc: f32, t0: f32, t1: f32, scale: f32, oc: vec3f, dl: vec3f, show: f32, held: bool, knot: HiiKnot }
struct HiiLight { add: Light, dust: f32, keep: f32, sca: Light }

var<private> hii_n: u32 = 0u;
var<private> hii_at: array<HiiActive, 12>;

fn hii_oct(d: vec3f) -> vec2f {
  let q = d.xy / max(abs(d.x) + abs(d.y) + abs(d.z), 1e-30);
  let s = select(vec2f(-1.0), vec2f(1.0), q >= vec2f(0.0));
  return 0.5 * select((1.0 - abs(q.yx)) * s, q, d.z >= 0.0) + 0.5;
}
struct HiiTexel { a: vec4f, b: vec4f }
// lean: change of ln radius per radian across the sky of the region.
struct HiiSmooth { m: HiiTexel, lean: f32 }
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
// A level between its texels by the cubic B-spline (four bilinear reads): straight lines between texels would show as
// ribs on a wall seen from inside. Reads stay on the one-texel border.
fn hii_smooth(cell: vec4f, uv: vec2f, l: u32) -> HiiSmooth {
  let n0 = u32(cell.z);
  let n = f32(n0 >> l);
  var org = cell.xy;
  if (l > 0u) {
    org.x += f32(n0 + 2u);
    for (var i = 1u; i < l; i++) { org.y += f32((n0 >> i) + 2u); }
  }
  let x = uv * n - 0.5;
  let i = floor(x);
  let f = x - i;
  let f2 = f * f;
  let f3 = f2 * f;
  let w3 = f3 / 6.0;
  let w0 = (1.0 - 3.0 * f + 3.0 * f2 - f3) / 6.0;
  let w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0;
  let g0 = w0 + w1;
  let g1 = 1.0 - g0;
  let lo = max(i - 1.0 + w1 / g0, vec2f(-1.0));
  let hi = min(i + 1.0 + w3 / g1, vec2f(n));
  var o = HiiTexel(vec4f(0.0), vec4f(0.0));
  var rise = vec2f(0.0);
  for (var k = 0u; k < 4u; k++) {
    let pick = vec2<bool>((k & 1u) == 1u, k > 1u);
    let g = select(g0, g1, pick);
    let p = (org + 1.5 + select(lo, hi, pick)) / vec2f(textureDimensions(t_hii));
    let a = textureSampleLevel(t_hii, s_vt, p, 0, 0.0);
    o.a += g.x * g.y * a;
    rise += select(vec2f(-1.0), vec2f(1.0), pick) * g.yx * a.x;
    o.b += g.x * g.y * textureSampleLevel(t_hii, s_vt, p, 1, 0.0);
  }
  return HiiSmooth(o, length(rise / (hi - lo)) * n / 3.5449077);
}
// Turbulence displaces the ionised gas (physics/nebular/stir.ts): eddies up to L = 0.4 of the mean radius push it by
// Larson's speed for one sound crossing, 0.0877 L^1.5 pc, up to the strain where the push would fold back on itself
// (STIR_MAX, 0.08 of an eddy's size; the same for the eight times finer reading). p: from the star, pc; px: pixel, pc.
@group(1) @binding(25) var t_stir: texture_3d<f32>;
fn hii_stir(row: u32, p: vec3f, px: f32) -> vec4f { // w: the eddies' own x, unit rms
  let R = vt_tables[row].x;
  let L = 0.4 * R;
  let u = p / (3.0 * L) + fract(f32(row) * vec3f(0.6180339, 0.7548777, 0.5698403));
  let fine = 1.0 - smoothstep(0.02, 0.08, px / (3.0 * L));
  var s = textureSampleLevel(t_stir, s_vt, (fract(u) * 64.0 + 0.5) / 65.0, 0.0).xyz;
  let larson = 0.0877 * sqrt(L);
  let push = min(larson, 0.08) * L;
  if (fine > 0.0) { s += min(0.044194 * larson, 0.01) * L / push * fine * textureSampleLevel(t_stir, s_vt, (fract(8.0 * u + vec3f(0.2, 0.6, 0.4)) * 64.0 + 0.5) / 65.0, 0.0).xyz; }
  let r = length(p);
  return vec4f(s * (push * r / (r + 0.15 * R)), s.x);
}
// A map holds one radius a direction, so its own fine detail can only be bumps on a ball or rays from the star; read much
// coarser than this it loses the torn sheets that shadows make. The march reads it at this angle (radians, to the nearest level) and takes what is finer from the gas itself, where it is: hii_shift.
const HII_ANGLE: f32 = 0.028;
fn hii_texel(row: u32) -> f32 { return 3.5449077 / vt_tables[row + 1u].z; }
fn hii_base(row: u32) -> f32 { return round(max(log2(HII_ANGLE / hii_texel(row)), 0.0)); }
fn hii_patch(row: u32) -> f32 { return hii_texel(row) * exp2(hii_base(row)); }
// The gas field at the last sample over its mean on that patch, and vt_lag there.
var<private> hii_x: f32 = 1.0;
var<private> hii_lag: f32 = 0.0;
// The dust pattern's mean over the step, for the region's own clouds.
var<private> hii_dust: f32 = 1.0;
// How far dense gas holds the front back and thin gas lets it on, pc: a clump x times as dense takes sqrt(x) ~ 1 + ln(x) / 2
// times as long to cross as its surroundings, so the front there lags by that share of the clump's own size. lag: vt_lag, pc.
fn hii_shift(k: HiiKnot, lag: f32) -> f32 {
  return k.front * (exp(clamp(-0.5 * lag / k.front, -0.7, 0.35)) - 1.0);
}

fn hii_knot(row: u32, p0: vec3f, px: f32) -> HiiKnot {
  let stir = hii_stir(row, p0, px);
  let p = p0 + stir.xyz;
  let g = vt_tables[row];
  let cell = vt_tables[row + 1u];
  let r = max(length(p), 1e-6);
  let uv = hii_oct(p / r);
  let lod = clamp(max(log2(px / r / hii_texel(row)), hii_base(row)), 0.0, log2(cell.z / 8.0));
  let l = u32(lod);
  let near = hii_smooth(cell, uv, l);
  var m = near.m;
  let f = lod - f32(l);
  if (f > 0.01) {
    let c = hii_level(cell, uv, l + 1u);
    m.a = mix(m.a, c.a, f);
    m.b = mix(m.b, c.b, f);
  }
  let front = g.x * exp(m.a.x);
  // Where no wall stops it, light runs out in thin gas over a long way.
  let open = 0.2 * (1.0 - m.b.w) * front;
  let soft = max(sqrt(0.5 * (0.06 * m.a.y * front * front + px * px / 12.0) + open * open), 5e-3 * front);
  return HiiKnot(r, front, m.a.z, m.b.x, m.a.w, soft, exp(m.b.y), max(m.b.z * front, soft), m.b.w, stir.w, near.lean);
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
// Mean of hii_edge over a step from depth d0 to d1.
fn hii_edge_mean(d0: f32, d1: f32, k: f32, a: f32) -> f32 {
  if (abs(d1 - d0) < 0.02 * a) { return hii_edge(0.5 * (d0 + d1), k, a); }
  return (hii_edge_int(d1, k, a) - hii_edge_int(d0, k, a)) / (d1 - d0);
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
// Line light per 1e6 Lsun r of hydrogen light for a mix of the three groups.
fn hii_lines(row: u32, mix: vec3f) -> Light {
  let own = vt_tables[row + 7u];
  return l_nebula(0u) * (mix.x * own.x) + l_nebula(1u) * mix.y + l_nebula(2u) * (mix.z * own.y);
}
// Which lines shine at a share s of the photons left, at rho of the front's radius, in gas x times as dense as around it.
// High-ion ones need photons above 35 eV, many for each atom: thin gas near the star. Low-ion ones take the rest, and a
// thin rim at the front. Each group's mean over a region's photons is 1 (hii-clusters.ts, highShare, meanHigh, RIM), so
// the region keeps its own totals.
fn hii_layers(row: u32, s: f32, rho: f32, x: f32) -> vec3f {
  let own = vt_tables[row + 7u];
  let r = pow(1.0 - own.z, 0.3333333) / max(rho, 0.05);
  let u = s / own.z * r * r / max(x, 0.02);
  let hi = u * u / (1.0 + u * u);
  return vec3f(hi / own.w, 1.0, (1.0 - hi + 0.35 * exp(-s / 0.08)) / (1.028 - own.w));
}

// No front of a mapped region goes beyond this radius (pc; hii-build's cap with room for the stirring).
fn hii_lit(row: u32) -> f32 { return 1.3 * min(2.6 * vt_tables[row].x, vt_tables[row].w); }
// ... nor any of its birth cloud beyond this.
fn hii_own(row: u32) -> f32 { return max(hii_lit(row), 5.0 * vt_tables[row + 2u].w); }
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
    for (var i = 0u; i < pr.y; i++) {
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
      let show = smoothstep(HII_MIN_PX, 2.0 * HII_MIN_PX, g.x / max(px, 1e-9));
      if (show <= 0.0) { continue; }
      // Past the list's length the faintest here gives way.
      var at = hii_n;
      if (hii_n >= HII_MAX) {
        var least = vt_tables[row + 5u].y + g.y * show;
        for (var j = 0u; j < HII_MAX; j++) {
          let v = vt_tables[hii_at[j].row + 5u].y + vt_tables[hii_at[j].row].y * hii_at[j].show;
          if (v < least) { least = v; at = j; }
        }
        if (at >= HII_MAX) { continue; }
      } else { hii_n += 1u; }
      hii_at[at] = HiiActive(row, hii_own(row), hii_lit(row), pc, t0, t1, sqrt(a), oc, d, show, false, HiiKnot(0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0));
      crf_begin(at, row, oc, d, px, t0 * sqrt(a), t1 * sqrt(a));
    }
  }
  return hii_n;
}

// How far (ray t) from t to the next region on this span; 0 inside one.
fn hii_ahead(t: f32) -> f32 {
  var gap = 1e30;
  for (var i = 0u; i < hii_n; i++) { if (t < hii_at[i].t1) { gap = min(gap, max(hii_at[i].t0 - t, 0.0)); } }
  return gap;
}

// Where no front is near, a step goes this share of the way to where the front could first be met.
const HII_STRIDE: f32 = 0.6;
// Longest step (ray t) from t that still follows the fronts; also sets hii_fp and hii_fine for the next gas sample.
fn hii_limit(ray: VtRay, t: f32) -> f32 {
  var best = 1e30;
  hii_fp = 0.0;
  hii_fine = 0.0;
  var least = 1e30;
  for (var i = 0u; i < hii_n; i++) {
    let h = &hii_at[i];
    if (t >= (*h).t1) { continue; }
    let p = (*h).oc + max(t, (*h).t0) * (*h).dl;
    let r = length(p);
    let wait = max((*h).t0 - t, 0.0);
    if (r > (*h).lit) { best = min(best, wait + max(r - (*h).lit, 0.05 * (*h).lit) / (*h).scale); continue; }
    let per = (*h).scale / length(ray.d);
    // The gas's detail folds the front this far either side of the map's.
    let fold = 1.5 * hii_patch((*h).row) * (*h).knot.front;
    let gap = select(0.0, max(abs((*h).knot.front - (*h).knot.r) - fold, 0.0), (*h).held);
    let px = (ray.fp0 + ray.fp_rate * max(t, 0.0)) * per;
    // The gap is the one toward the star. Along the ray the front comes nearer no faster than its lean allows at the ray's
    // angle to the radius (cloud/variety-2, remnant-march.wgsl RM_LEAN; here the lean is the map's own, never under 1). A
    // plain 0.4 of the gap stepped over lobes beside the ray and made such parts 15 % too bright; this, 2 % [M, on a corner
    // of one region against steps four times shorter]. A lobe can still be nearer, so no step passes a tenth of the region.
    let c = min(abs(dot(p, (*h).dl)) / max(r * (*h).scale, 1e-20), 1.0);
    let free = HII_STRIDE * gap / (c + max((*h).knot.lean, 1.0) * sqrt(1.0 - c * c));
    // Half as long where the front may be: detail under about a step is lost there.
    let base = max(1.5 * px, select(0.7, 0.35, gap <= 0.0) * hii_patch((*h).row) * r);
    let hollow = select(1e30, max(0.5 * abs((*h).knot.r - (*h).knot.w * (*h).knot.front), 0.12 * (*h).knot.w * (*h).knot.front), (*h).held && (*h).knot.w > 0.02);
    let near = min(min(max(base, min(free, hollow)), 0.1 * (*h).lit), crf_limit(i, p, px));
    // Each ray has its own pace: steps in step with the next ray's would print contour lines on a grazed wall.
    best = min(best, wait + near * (0.7 + 0.6 * ray.jitter) / (*h).scale);
    // Finer detail than this is smaller than a step, and than the depth clumps shift the front by: it would be grain.
    // Far from a front the steps are long, but the dust there is the wider dust and keeps its own detail, as it does
    // on both sides of the region's outer bound.
    if (near / (*h).pc < least) { least = near / (*h).pc; hii_fine = 0.6 * min(near, base) / (*h).pc * (1.0 - smoothstep(0.5, 0.9, r / (*h).lit)); }
    hii_fp = max(hii_fp, 2.0 * hii_patch((*h).row) * r / (*h).pc);
  }
  return best;
}

// Light and dust of every region on this span over [ta, tb]. dust: V optical
// depth added; keep: share of the disc's own dust left (its gas is swept out).
fn hii_step(ray: VtRay, ta: f32, tb: f32, kd: f32) -> HiiLight {
  var o = HiiLight(l_zero(), 0.0, 1.0, l_zero());
  // Gas is shared: a cloud is cut by every front, so clouds, walls and cavities are summed first.
  var clouds = 0.0;
  var dense = 0.0;
  var walls = 0.0;
  var open = 1.0;
  var flux = l_zero();
  let k3 = l_ext();
  let was = hii_lag;
  hii_lag = vt_lag;
  hii_x = max(vt_phi, 1e-4) / max(vt_phi_wide, 1e-4);
  let here = kd;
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
    var giant = 0.0;
    if (more.y > 0.0) {
      let pg = star - vt_tables[row + 4u].xyz;
      let gg2 = dot(pg, pg);
      giant = hii_dust * more.x * max(exp(-4.5 * gg2 / (more.y * more.y)) - 0.011109, 0.0) / 0.988891;
      clouds += part * giant;
    }
    let rs = length(star);
    if (rs > (*h).own) { (*h).held = false; continue; }
    let foot = (ray.fp0 + ray.fp_rate * max(t1, 0.0)) * (*h).scale / length(ray.d);
    if (!(*h).held) { (*h).knot = hii_knot(row, (*h).oc + t0 * (*h).dl, foot); }
    let A = (*h).knot;
    let B = hii_knot(row, p1, foot);
    (*h).knot = B;
    (*h).held = true;
    // Where no wall stops the light it runs on into the disc's thin gas: hand it over a long way, not at a ball's surface.
    let bound = 1.0 - smoothstep(0.85 * (*h).lit, (*h).lit, rs);
    let window = bound * (1.0 - (1.0 - 0.5 * (A.closed + B.closed)) * smoothstep(HII_FADE, 1.0, 1.3 * rs / (*h).lit));
    let R = sqrt(A.front * B.front);
    let K = 0.5 * (A.k + B.k);
    let w = 0.5 * (A.w + B.w);
    let a = 0.5 * (A.soft + B.soft);
    let k = K / R;
    let D = R * (1.0 - w);
    let b0 = A.front - A.r;
    let b1 = B.front - B.r;
    let d0 = b0 + hii_shift(A, was * (*h).pc);
    let d1 = b1 + hii_shift(B, hii_lag * (*h).pc);
    let dd = d1 - d0;
    let dm = 0.5 * (d0 + d1);
    let V = max(hii_volume(K, w), 1e-5);
    let cut = exp(-clamp(k * D, -60.0, 60.0));
    // Emission per volume that uses this direction's photons, 1e49/s per pc^3.
    let craft = vt_tables[row + 6u];
    let J = 0.5 * (A.used + B.used) * g.y * craft.z / (12.566371 * (R * R * R * V + 2.0 * a * a * R * hii_depth(K, w)));
    // The hot wind's surface is folded by the eddies it mixes with (Lancaster+2021 [R]; rms 0.3 of its radius [A]), not
    // by clumps: that would leave them as loose lit dots in the hollow.
    let fold = 0.3 * w * R;
    let glow0 = hii_edge_mean(d0, d1, k, a) - cut * hii_edge_mean(min(b0, d0) - D - fold * A.eddy, min(b1, d1) - D - fold * B.eddy, k, a);
    let per_world = (*h).scale / length(ray.d);
    let cr = crf_step(i, row, (*h).oc + t0 * (*h).dl, p1, star, foot, R, K, w, V, 0.5 * (A.used + B.used), g.y * craft.z);
    // Gas far denser than the ionised gas at this distance is still neutral: globules, lanes and pillar heads inside the front.
    let pm = star - cloud.xyz;
    let own_cloud = hii_dust * lum.x * exp(-0.5 * min(dot(pm, pm) / (cloud.w * cloud.w), 80.0));
    clouds += part * own_cloud;
    let here_n = (kd * length(ray.d) / (*h).scale + own_cloud + giant) / lum.y;
    let warm = sqrt(3.0 * g.y / (12.566371 * HII_RECOMB * max(rs * rs * rs, 1e-6)));
    let y = here_n / (1.6 * here_n / max(hii_x, 1e-3) + 4.0 * warm + 1e-20);
    let ion = 1.0 / (1.0 + y * y * y * y);
    let glow = ion * cr.glow * window * max(glow0, 0.0) * J * vt_ion_clumps(vt_phi, vt_phi_fp * (*h).pc);
    if (cr.skin > 0.0) {
      let L = hii_layers(row, cr.left, 1.0, 3.0);
      o.add += hii_lines(row, L) * ((*h).show * window * lum.z * cr.skin * ds * per_world * per_world);
    }
    let small = crf_bodies(i, t1 * (*h).scale);
    if (small.x + small.y > 0.0) {
      o.add += hii_lines(row, vec3f(0.3 * small.x, small.x + small.y, 2.0 * small.y)) * ((*h).show * lum.z * per_world * per_world);
    }
    if (glow > 0.0) {
      // Of all the star's photons in this direction. Where many leak, none of the gas is near the edge of ionisation
      // and the low-ion lines stay faint.
      let s = 1.0 - 0.5 * (A.used + B.used) * (1.0 - 0.5 * (hii_left(K, w, 1.0 - d0 / R, V) + hii_left(K, w, 1.0 - d1 / R, V)));
      let L = hii_layers(row, s, rs / R, hii_x);
      let c = hii_lines(row, L);
      o.add += c * ((*h).show * lum.z * glow * ds * per_world * per_world);
    }
    // Share of the step inside the front, softened like the glow.
    let inside = window * ion * select(1.0 - 0.5 * exp(-min(dm / a, 80.0)), 0.5 * exp(max(dm / a, -80.0)), dm < 0.0);
    // Swept wall: falls as e^(d / W) outside the front and holds swept R^2 per solid angle.
    let W = max(0.5 * (A.wall + B.wall), a);
    let e = W / R;
    let nw = craft.y * 0.5 * (A.closed + B.closed) * 0.5 * (A.swept + B.swept) / (W * (1.0 + 2.0 * e + 2.0 * e * e));
    let x0 = exp(min(d0, 0.0) / W);
    let x1 = exp(min(d1, 0.0) / W);
    var wall = 0.0;
    if (abs(dd) < 0.02 * W) { wall = select(0.0, exp(dm / W), dm < 0.0); }
    else { wall = (W * (x1 - x0)) / dd; }
    wall *= window * nw * lum.y * min(hii_x, 8.0);
    // Ionised gas keeps its grains, at its own density.
    let grains = sqrt((glow + window * cr.skin) / HII_RECOMB) * lum.y;
    // A piece keeps its gas where no light reaches it.
    dense += part * (grains + cr.gas * lum.y * (1.0 - inside * (1.0 - cr.shade))) + (*h).show * small.z;
    // A wall is eaten by every other region's light, not by its own: neighbours that meet open into one cavity. Each
    // still emits its own stars' photons once, so the light of the two adds up.
    let rest = max(1.0 - (*h).show * inside, 1e-4);
    walls += part * wall / rest;
    open *= rest;
    // Starlight here, dimmed by the wall it has come through.
    let rm = max(0.5 * (A.r + B.r), 0.02 * R);
    // Before the wall it crosses the ionised gas, whose density goes as the root of its glow: e^(-k d / 2).
    let half_k = max(0.5 * k, 1e-3 / R);
    let crossed = sqrt(J / HII_RECOMB) * lum.y * max(exp(-half_k * clamp(dm, 0.0, D)) - exp(-half_k * D), 0.0) / half_k;
    // Gas past the front is taken as dense all the way as it is here.
    let through = crossed + nw * lum.y * W * (1.0 - exp(min(dm, 0.0) / W)) + max(-dm, 0.0) * (here / per_world * (1.0 - inside) + clouds / max(ds, 1e-20)) + cr.over * lum.y;
    let mu = dot(star / max(rs, 1e-6), -normalize((*h).dl));
    let reach = l_mul(l_phase(mu), l_attn(k3, through, 60.0)) * (cr.star * (*h).show * bound * per_world * per_world / 12.566371);
    // The gas's own line light falls on the cloud too, from a body as wide as the region.
    flux += l_mul(reach, l_nebula(3u)) * (craft.w / (rm * rm)) + l_mul(reach, hii_lines(row, vec3f(1.0))) * (lum.z * g.y * g.z / (rs * rs + 0.5 * R * R));
  }
  o.keep *= open;
  o.dust = (clouds + walls) * open + dense;
  o.sca = l_mul(flux, l_mul(k3, l_nebula(4u))) * (o.dust + kd * o.keep * (tb - ta) * length(ray.d));
  return o;
}

// ------------------------------------------------------------ light past a region's own bounds
// The dust beyond hii_lit is the wider dust, lit through the light froxel: 1/r^2 from the star, dimmed by the region's
// wall and the mean dust on the way, and tapered by (1 - r^2 / reach^2)^2 to nothing where the disc's own light takes
// over. Inside, hii_step lights the dust; the two meet over the same few per cent of the radius.
const HII_JOIN: f32 = 0.925;
// Thin gas holds only so much ionised hydrogen: about this many times the layer's mean light [A].
const HII_HALO_MAX: f32 = 20.0;
fn hii_taper(s: f32, b2: f32, reach2: f32) -> f32 {
  let b = sqrt(b2);
  return atan(s / b) / b - 2.0 * s / reach2 + s * (b2 + s * s / 3.0) / (reach2 * reach2);
}
// Its integral over [s0, s1] of a line passing the star at b, where that is within sqrt(within2).
fn hii_chord(s0: f32, s1: f32, b2: f32, within2: f32, reach2: f32) -> f32 {
  if (within2 <= b2) { return 0.0; }
  let c = sqrt(within2 - b2);
  let x0 = clamp(s0, -c, c);
  let x1 = clamp(s1, -c, c);
  return select(0.0, hii_taper(x1, b2, reach2) - hii_taper(x0, b2, reach2), x1 > x0);
}
// xyz: light scattered to the viewer by a unit of dust in a froxel cell, over the bands' opacity and albedo; w: the thin
// gas's ionising light over the layer's own. at: the cell's middle from the star, pc; d: pc per t; [t0, t1]: the cell's
// depth from there; half: half its width, pc; kappa: V optical depth per pc; px: the region's radius in pixels.
fn hii_shine(row: u32, at: vec3f, d: vec3f, t0: f32, t1: f32, half: f32, kappa: f32, px: f32, per_world: f32) -> vec4f {
  let g = vt_tables[row];
  let reach = vt_tables[row + 8u].w;
  let speed = length(d);
  let u = d / speed;
  let along = dot(at, u);
  let off = at - along * u;
  let b2 = dot(off, off) + 0.25 * half * half + 1.0;
  let r2 = reach * reach;
  if (b2 >= r2) { return vec4f(0.0); }
  let s0 = along + t0 * speed;
  let s1 = along + t1 * speed;
  let lit = HII_JOIN * hii_lit(row);
  let c = sqrt(r2 - b2);
  if (s0 >= c || s1 <= -c) { return vec4f(0.0); }
  let all = max(hii_chord(s0, s1, b2, r2, r2) - hii_chord(s0, s1, b2, lit * lit, r2), 0.0) / (s1 - s0);
  let soft = b2 + 0.25 * lit * lit;
  let halo = max(hii_chord(s0, s1, soft, r2, r2), 0.0) / (s1 - s0);
  let pos = off + 0.5 * (clamp(s0, -c, c) + clamp(s1, -c, c)) * u;
  let r = max(length(pos), 1e-3);
  // Which way the light gets out is the front map's to say; without one, the mean.
  var wall = vt_tables[row + 9u].w;
  var open = 1.0;
  let cell = vt_tables[row + 1u];
  let own = smoothstep(HII_MIN_PX, 2.0 * HII_MIN_PX, px);
  if (cell.z > 0.0 && own > 0.0) {
    let m = hii_level(cell, hii_oct(pos / r), u32(log2(cell.z / 16.0))).b;
    let w = vt_tables[row + 6u].y * m.w * exp(m.y) * vt_tables[row + 3u].y / (1.0 + 2.0 * m.z + 2.0 * m.z * m.z);
    wall = mix(wall, w, own);
    open = mix(1.0, min((1.0 - m.w) / max(1.0 - g.z, 0.1), 4.0), own);
  }
  let k = vt_tables[0].xyz;
  let lum = vt_tables[row + 3u];
  let mix7 = vt_tables[row + 7u];
  let lines = vt_tables[HII_COLOUR].xyz * mix7.x + vt_tables[HII_COLOUR + 1u].xyz + vt_tables[HII_COLOUR + 2u].xyz * mix7.y;
  let light = vt_tables[HII_COLOUR + 3u].xyz * vt_tables[row + 6u].w + lines * (lum.z * g.y * g.z);
  let through = b_attn(k, wall + kappa * max(r - lit, 0.0), 60.0) * b_phase(vt_tables[2].xyz, -dot(pos / r, u));
  return vec4f(light * through * (all * per_world * per_world / 12.566371), halo * open * vt_tables[row + 9u].z);
}
