// The front of an ionised region as a read of its map: shared by the march (hii-march.wgsl, whose head says what the rows
// of a region hold) and by the maker of the stored sum (hii-sum-fill.wgsl).
@group(1) @binding(24) var t_hii: texture_2d_array<f32>;

const HII_ROWS: u32 = 12u;
const HII_COLOUR: u32 = 8u;
// Mean of the [S II] group's share over a region's photons, 0.028 ln(1 + 1 / 0.028) (hii-clusters.ts RIM_MEAN).
const HII_RIM_MEAN: f32 = 0.100889;
const HII_MAX: u32 = 12u;
// alphaB x (cm per pc)^3 / 1e49.
const HII_RECOMB: f32 = 7.61e-7;
// Share of the largest front radius from which light in open directions thins out (its light is in hii-clusters.ts, escaping).
const HII_FADE: f32 = 0.35;
// Below this radius in pixels a region is a Gaussian of the same light; the map is full at twice it.
const HII_MIN_PX: f32 = 3.0;

struct HiiKnot { r: f32, front: f32, k: f32, w: f32, used: f32, soft: f32, swept: f32, wall: f32, closed: f32, eddy: f32, lean: f32 }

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
// Layer 0 is the tile; 1 where its flow carries a point for a strain of 1/4, in eddy sizes (stir.ts, stirFlow).
fn hii_tile(u: vec3f, layer: f32) -> vec3f { return (fract(u) * 64.0 + vec3f(0.5, 0.5, 0.5 + 65.0 * layer)) / vec3f(65.0, 65.0, 130.0); }
fn hii_flow(u: vec3f, strain: f32) -> vec3f { return (4.0 * strain) * textureSampleLevel(t_stir, s_vt, hii_tile(u, 1.0), 0.0).xyz; }
// Every region has a part of the tile of its own, by its place in its galaxy.
fn hii_place(row: u32, p: vec3f, L: f32) -> vec3f { return p / (3.0 * L) + fract(0.137 * vt_tables[row + 9u].x * vt_tables[row + 8u].xyz); }
// Nothing at the star, where all directions meet.
fn hii_ease(r: f32, R: f32) -> f32 { return r / (r + 0.15 * R); }
// The large eddies: one read. Their strain is the most an eddy can take nearly everywhere, whatever the gas, so only the
// region's age sets it (stir.ts, eddyStrain).
fn hii_stir(row: u32, p: vec3f, px: f32) -> vec4f { // w: the eddies' own x, unit rms
  let R = vt_tables[row].x;
  let L = 0.4 * R;
  let u = hii_place(row, p, L);
  let own = vt_tables[row + 10u].zw;
  let ease = hii_ease(length(p), R);
  if (own.x > 0.0) {
    let strain = min(own.y / sqrt(L), 0.25);
    let d = hii_flow(u, strain);
    return vec4f(d * (L * ease), d.x / strain);
  }
  let fine = 1.0 - smoothstep(0.02, 0.08, px / (3.0 * L));
  var s = textureSampleLevel(t_stir, s_vt, hii_tile(u, 0.0), 0.0).xyz;
  let larson = 0.0877 * sqrt(L);
  let push = min(larson, 0.08) * L;
  if (fine > 0.0) { s += min(0.044194 * larson, 0.01) * L / push * fine * textureSampleLevel(t_stir, s_vt, hii_tile(8.0 * u + vec3f(0.2, 0.6, 0.4), 0.0), 0.0).xyz; }
  return vec4f(s * (push * ease), s.x);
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

// The small eddies, an eighth as large: they ride on the large ones, and the front's speed there, from the map just read,
// sets how far they go: dense walls are torn, thin sides stay smooth. They move a point by less than half a texel of the
// map (1/80 of the radius), so the map is not read again: only the distance to the front changes. Left out where they are
// under a pixel, where they are weak, and away from the front, where all the gas is lit or none is.
var<private> hii_smalls: u32 = 0u; // TEMP-DEBUG
fn hii_small(row: u32, p: vec3f, px: f32, front: f32, swept: f32) -> f32 {
  let own = vt_tables[row + 10u].zw;
  let L = 0.05 * vt_tables[row].x;
  if (own.x <= 0.0) { return 0.0; }
  let r = length(p);
  let n0 = 3.0 * swept / front;
  let nII = sqrt(3.0 * vt_tables[row].y / (12.566371 * HII_RECOMB * front * front * front));
  let strain = min(min(own.x * sqrt(max(n0 / max(nII, 1e-6), 1.0) * L), own.y / sqrt(L)), 0.25);
  let push = strain * L * hii_ease(r, 20.0 * L);
  let keep = (1.0 - smoothstep(4.0, 6.0, abs(r - front) / (0.25 * L))) * (1.0 - smoothstep(0.25, 0.5, px / max(push, 1e-9)));
  if (keep <= 0.0) { return 0.0; }
  hii_smalls += 1u; // TEMP-DEBUG
  return keep * (push / strain) * dot(hii_flow(8.0 * hii_place(row, p, 8.0 * L) + vec3f(0.2, 0.6, 0.4), strain), p / max(r, 1e-6));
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
  let swept = exp(m.b.y);
  let r1 = max(r + hii_small(row, p, px, front, swept), 1e-6);
  // Where no wall stops it, light runs out in thin gas over a long way.
  let open = 0.2 * (1.0 - m.b.w) * front;
  let soft = max(sqrt(0.5 * (0.06 * m.a.y * front * front + px * px / 12.0) + open * open), 5e-3 * front);
  return HiiKnot(r1, front, m.a.z, m.b.x, m.a.w, soft, swept, max(m.b.z * front, soft), m.b.w, stir.w, near.lean);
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
// Clumping of a region's light (vt_ion_clumps is the thin layer's): dense ionised gas fills a share e of a region this
// wide (hii-clusters.ts, filling). For lognormal gas ln n then has an rms of sqrt(ln(1/e) / 3), and light, as n^2, goes as
// the field (ln rms 2.23) to twice that over 2.23. Its mean at a footprint (fp, pc) follows from the measured one of 0.4.
fn hii_clumps(phi: f32, fp: f32, front: f32) -> f32 {
  let p = 0.518 * sqrt(-log(clamp(27.0 / (front * front), 0.01, 0.3)));
  return pow(max(phi, 1e-6), p) * pow(0.55 + 0.45 * fp / (fp + 12.0), -p * (1.0 - p) / 0.24);
}
// Line strengths where the ionised gas is n dense (rms, cm^-3), over those at the region's own density: gas too dense to
// cool in the far infrared is warmer and stronger in [O III]; collisions put [S II] out (hii-clusters.ts, denseHigh, denseRim).
fn hii_dense(row: u32, L: vec4f, rms: f32) -> vec4f {
  let own = vt_tables[row + 11u].z;
  let n = rms * vt_tables[row + 11u].w;
  return L * vec4f(exp(1.87 * (n / (n + 350.0) - own / (own + 350.0))), 1.0, 1.0, (1.0 + own / 2100.0) / (1.0 + n / 2100.0));
}
// Which lines shine at a share s of the photons left, at rho of the front's radius, in gas x times as dense as around it.
// High-ion ones need photons above 35 eV, many for each atom: thin gas near the star. [N II] and [O II] take the rest and
// grow as the light runs out; [S II] (w) shines only at the last of it. Each group's mean over a region's photons is 1
// (hii-clusters.ts, highShare, lowShare, rimShare), so the region keeps its own totals.
fn hii_layers(row: u32, s: f32, rho: f32, x: f32) -> vec4f {
  let own = vt_tables[row + 7u];
  let r = pow(1.0 - own.z, 0.3333333) / max(rho, 0.05);
  let u = s / own.z * r * r / max(x, 0.02);
  let hi = u * u / (1.0 + u * u);
  return vec4f(hi / own.w, 1.0, (1.0 - hi) / ((1.0 + s / 0.15) * vt_tables[row + 11u].y), 1.0 / (1.0 + s / 0.028));
}

// No front of a mapped region goes beyond this radius (pc; hii-build's cap with room for the stirring).
fn hii_lit(row: u32) -> f32 { return 1.3 * min(2.6 * vt_tables[row].x, vt_tables[row].w); }
// ... nor any of its birth cloud beyond this.
fn hii_own(row: u32) -> f32 { return max(hii_lit(row), 5.0 * vt_tables[row + 2u].w); }
