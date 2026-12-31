// #import ./front-map.wgsl
// #import ./crafted.wgsl
// source: e0d9805e3 kinds/nebula/shaders/hii-march.wgsl
const HII_RIM_MEAN: f32 = 0.100889;
const HII_FADE: f32 = 0.35;
// source: measured against 4000 knots, 1.4 % rms of the peak without jitter; e0d9805e3 took 0.6 and 1.5 pixels and jittered
const HII_STRIDE: f32 = 0.4;
const HII_STEP_PX: f32 = 0.4;
const HII_KNOTS: u32 = 128u;
// source: cloud/pillars tools/nebular/craft/march.ts, no step longer than .15 of what is lit; here half, since the light carries the gas's own detail
const HII_DEEP: f32 = 0.03;
const HII_KNOT_WALL: f32 = 6.0;
const HII_READ_DEPTH: f32 = 0.012;
const HII_READS: f32 = 6.0;
// source: cloud/pillars tools/nebular/craft/march.ts: a clump holds the front back by .8 of a patch for each e-fold it stands over the gas round it
const HII_LAG: f32 = 0.8;
const HII_CLUMP: f32 = 0.35;
// source: cloud/pillars tools/nebular/craft/march.ts ionClumps: light that fills a share e of its volume goes as the field to the power .518 sqrt(-ln e), e .03 at 30 pc and as the square of the radius; the mean of the field to the .4 falls to .55 where 12 pc are resolved
const HII_FILLS_PC2: f32 = 27.0;
const HII_SHINE: f32 = 0.518;
const HII_SHINE_LEAST: f32 = 0.55;
const HII_SHINE_PC: f32 = 12.0;
fn hii_shine(m: HiiMap) -> f32 { return HII_SHINE * sqrt(-log(clamp(HII_FILLS_PC2 / (m.radius_pc * m.radius_pc), 0.01, 0.3))); }
// source: the same march: gas denser than the light can reach through stays dark, though light stands all round it
fn hii_reached(cloud: f32, over: f32, thin: f32, r: f32) -> f32 {
  let y = cloud / (1.6 * cloud / max(over, 1e-3) + 4.0 * thin * pow(max(r, 1e-3), -1.5) + 1e-20);
  return 1.0 / (1.0 + y * y * y * y);
}
struct HiiGas { clump: f32, shine: f32, grain: f32, cloud: f32, reached: f32 }
fn hii_shine_mean(wide_pc: f32) -> f32 { return HII_SHINE_LEAST + (1.0 - HII_SHINE_LEAST) * wide_pc / (wide_pc + HII_SHINE_PC); }
// source: scene/regions/hii-clusters.ts birthGas, atoms a square centimetre in one mean front
fn hii_cloud(off: u32, p: vec3f) -> f32 {
  let form = neb_row(off, NEBULA_SHAPE);
  let clump = neb_row(off, NEBULA_CLOUD);
  let giant = neb_row(off, NEBULA_GIANT);
  if (giant.w <= 0.0) { return 0.0; }
  let a = p - clump.xyz;
  let b = p - giant.xyz;
  return form.y * exp(-0.5 * min(dot(a, a) / (clump.w * clump.w), 160.0)) + form.z * max(exp(-4.5 * dot(b, b) / (giant.w * giant.w)) - 0.011109, 0.0) / 0.988891;
}
fn hii_gas(m: HiiMap, off: u32, p: vec3f, wide: f32, around: f32) -> HiiGas {
  let unit = neb_row(off, NEBULA_SIZE).x;
  let patch_wide = max(hii_patch(m) * length(p), wide);
  let gas = neb_gas(neb_row(off, NEBULA_PLACE).xyz + p * unit, wide * unit, patch_wide * unit);
  let over = gas.x / gas.y;
  let p_shine = hii_shine(m);
  let cloud = gas.x * hii_cloud(off, p);
  return HiiGas(clamp(HII_CLUMP * (1.0 - wide / patch_wide) + log(over), -2.0, 2.0),
    pow(gas.x / around, p_shine) * pow(hii_shine_mean(m.radius_pc) / hii_shine_mean(wide * m.radius_pc), p_shine * (1.0 - p_shine) / 0.24),
    clamp(over, 0.2, 4.0), cloud, hii_reached(cloud, over, m.thin, length(p)));
}
// source: cloud/pillars tools/nebular/craft/march.ts: where a step holds dust enough to be seen, the field is read several times along it, each time as fine as its part of the step
fn hii_clouds(off: u32, a: vec3f, b: vec3f, ds: f32, px: f32, k: f32, simple: f32) -> f32 {
  let body = hii_cloud(off, 0.5 * (a + b));
  let reads = u32(clamp(min(k * body * ds / HII_READ_DEPTH, 0.5 * ds / px), 1.0, HII_READS));
  if (reads < 2u) { return simple; }
  let unit = neb_row(off, NEBULA_SIZE).x;
  let at = neb_row(off, NEBULA_PLACE).xyz;
  let wide = max(px, 0.5 * ds / f32(reads)) * unit;
  var sum = 0.0;
  for (var i = 0u; i < reads; i++) { sum += neb_gas(at + mix(a, b, (f32(i) + neb_draw) / f32(reads)) * unit, wide, wide).x; }
  return body * sum / f32(reads);
}
fn hii_layers(s: f32, rho: f32, edge: vec4f) -> vec4f {
  let r = pow(1.0 - edge.x, 0.3333333) / max(rho, 0.05);
  let u = s / edge.x * r * r;
  let hi = u * u / (1.0 + u * u);
  return vec4f(hi / edge.y, 1.0, (1.0 - hi) / ((1.0 + s / 0.15) * edge.z), 1.0 / ((1.0 + s / 0.028) * HII_RIM_MEAN));
}

fn hii_far(m: HiiMap, r: f32, x: f32, knot: HiiKnot, held: bool, px: f32) -> f32 {
  let reach = 1.3 * m.widest;
  if (r > reach) { return max(r - reach, 0.05 * reach); }
  let fold = 1.5 * hii_patch(m) * knot.front;
  let gap = select(0.0, max(abs(knot.front - knot.r) - fold, 0.0), held);
  let c = min(abs(x) / max(r, 1e-20), 1.0);
  let free = HII_STRIDE * gap / (c + max(knot.lean, 1.0) * sqrt(1.0 - c * c));
  let base = max(HII_STEP_PX * px, select(0.5, 0.25, gap <= 0.0) * hii_patch(m) * r);
  let hollow = select(1e30, max(0.5 * abs(knot.r - knot.w * knot.front), 0.12 * knot.w * knot.front), held && knot.w > 0.02);
  return min(max(base, min(free, hollow)), max(HII_DEEP * reach, base));
}

fn neb_front(off: u32, oc: vec3f, d: vec3f, pixel: f32) -> NebPieces {
  let m = hii_map(off);
  let size = neb_row(off, NEBULA_SIZE);
  let ts = -dot(oc, d);
  let near = oc + ts * d;
  let nn = dot(near, near);
  let lit_reach = 1.3 * m.widest;
  let giant = neb_row(off, NEBULA_GIANT);
  let reach = max(lit_reach, giant.w + length(giant.xyz));
  if (nn >= reach * reach) { return neb_begin(0.0, 0.0, 1u); }
  let h = sqrt(reach * reach - nn);
  let from_t = max(ts - h, 0.0);
  let to_t = ts + h;
  if (to_t <= from_t) { return neb_begin(0.0, 0.0, 1u); }
  var lit = neb_begin(from_t * size.x, to_t * size.x, NEB_PIECES);
  let piece = (to_t - from_t) / f32(NEB_PIECES);
  let edge = neb_row(off, NEBULA_OWN);
  let star = neb_group(off, NEB_WIND);
  let dust = neb_row(off, NEBULA_GRAINS).xyz;
  let scatters = neb_row(off, NEBULA_SCATTERS);
  let all = neb_colour(off, vec4f(1.0));
  let around = neb_gas(neb_row(off, NEBULA_PLACE).xyz, size.x, size.x).x;
  var shade: array<vec3f, NEB_PIECES>;
  crf_begin(m, oc, d, pixel, from_t, to_t);
  var t = from_t;
  var A: HiiKnot;
  var gasA: HiiGas;
  for (var step = 0u; step <= HII_KNOTS && t < to_t; step++) {
    let px = max(t, 0.0) * pixel;
    let p0 = oc + t * d;
    var go = 0.0;
    if (step > 0u) { go = hii_far(m, A.r, dot(p0, d), A, true, px); }
    if (step > 0u && crf_at.ids != 0u) { go = min(go, crf_limit(m, p0, px)); }
    go = max(go, (to_t - t) / f32(HII_KNOTS + 1u - step) * clamp((f32(step) - HII_KNOT_WALL) / (f32(HII_KNOTS) - HII_KNOT_WALL), 0.0, 1.0));
    let u = min(to_t, t + go * select(1.0, 0.1 + 0.9 * neb_draw, step == 1u));
    let p1 = oc + u * d;
    let B = hii_knot(m, p1, px);
    let ds = u - t;
    let gasB = hii_gas(m, off, p1, max(px, select(0.5 * ds, 0.35 * HII_DEEP * reach, step == 0u)), around);
    if (step == 0u) { A = B; gasA = gasB; continue; }
    let middle = 0.5 * (p0 + p1);
    let rs = max(length(middle), 1e-6);
    let bound = 1.0 - smoothstep(0.85 * lit_reach, lit_reach, rs);
    let window = bound * (1.0 - (1.0 - 0.5 * (A.closed + B.closed)) * smoothstep(HII_FADE, 1.0, 1.3 * rs / lit_reach));
    let R = sqrt(A.front * B.front);
    let K = 0.5 * (A.k + B.k);
    let w = 0.5 * (A.w + B.w);
    let a = 0.5 * (A.soft + B.soft);
    let k = K / R;
    let D = R * (1.0 - w);
    let lag = HII_LAG * hii_patch(m) * R;
    let d0 = A.front - A.r - lag * gasA.clump;
    let d1 = B.front - B.r - lag * gasB.clump;
    let dd = d1 - d0;
    let dm = 0.5 * (d0 + d1);
    let V = max(hii_volume(K, w), 1e-5);
    let cut = exp(-clamp(k * D, -60.0, 60.0));
    let used = 0.5 * (A.used + B.used);
    let J = used / (12.566371 * (R * R * R * V + 2.0 * a * a * R * hii_depth(K, w)));
    let fold = 0.3 * w * R;
    let glow0 = hii_edge_mean(d0, d1, k, a) - cut * hii_edge_mean(d0 - D - fold * A.eddy, d1 - D - fold * B.eddy, k, a);
    let grain = 0.5 * (gasA.grain + gasB.grain);
    let craft = crf_step(m, p0, p1, middle, px, grain, R, K, w, V, used);
    let reached = 0.5 * (gasA.reached + gasB.reached);
    let glow = reached * craft.glow * window * max(glow0, 0.0) * J * 0.5 * (gasA.shine + gasB.shine);
    let skin = window * craft.skin;
    let at = min(u32((0.5 * (t + u) - from_t) / piece), NEB_PIECES - 1u);
    let share = ds / piece;
    var shines = vec3f(0.0);
    var sigma = vec3f(0.0);
    if (glow > 0.0) {
      let s = 1.0 - used * (1.0 - 0.5 * (hii_left(K, w, 1.0 - d0 / R, V) + hii_left(K, w, 1.0 - d1 / R, V)));
      shines = neb_colour(off, hii_layers(s, rs / R, edge)) * glow;
    }
    if (skin > 0.0) { shines += neb_colour(off, hii_layers(craft.left, 1.0, edge)) * skin; }
    let small = crf_bodies(u);
    if (small.x + small.y > 0.0) { shines += neb_colour(off, vec4f(0.3 * small.x, small.x + small.y, 2.0 * small.y, 2.0 * small.y)) / ds; }
    let W = max(0.5 * (A.wall + B.wall), a);
    let e = W / R;
    let nw = 0.5 * (A.closed + B.closed) * 0.5 * (A.swept + B.swept) / (W * (1.0 + 2.0 * e + 2.0 * e * e));
    let x0 = exp(min(d0, 0.0) / W);
    let x1 = exp(min(d1, 0.0) / W);
    var wall = select(0.0, exp(dm / W), dm < 0.0);
    if (abs(dd) >= 0.02 * W) { wall = (W * (x1 - x0)) / dd; }
    wall *= bound * nw * grain;
    // source: cloud/pillars tools/nebular/craft/march.ts: what the front has not reached keeps its clouds, and the glowing gas its own dust
    let inside = window * reached * select(1.0 - 0.5 * exp(-min(dm / a, 80.0)), 0.5 * exp(max(dm / a, -80.0)), dm < 0.0);
    let cloud = hii_clouds(off, p0, p1, ds, px, dust.y, 0.5 * (gasA.cloud + gasB.cloud)) * (1.0 - inside);
    let ionised = neb_row(off, NEBULA_SHAPE).w * sqrt(glow + skin);
    wall += cloud + ionised + craft.gas * (1.0 - inside * (1.0 - craft.shade));
    if (wall > 0.0) {
      let through = nw * W * (1.0 - exp(min(dm, 0.0) / W)) + max(-dm, 0.0) * cloud + craft.over;
      let mu = dot(middle / rs, -d);
      sigma = dust * wall;
      let flux = craft.star * (star / (rs * rs) + all / (rs * rs + 0.5 * R * R)) * exp(-min(dust * through, vec3f(60.0)));
      shines += sigma * scatters.xyz * flux * phase_cs(clamp(mu, -1.0, 1.0), scatters.w);
    }
    // source: the march gives a piece the mean of what comes through it; here each step stands in the shade of those before it
    let thick = sigma * ds + dust * (small.z / max(dust.y, 1e-30));
    lit.emission[at] += shines * exp(-min(shade[at], vec3f(60.0))) * galStepMean(thick) * share;
    shade[at] += thick;
    t = u;
    A = B;
    gasA = gasB;
  }
  for (var i = 0u; i < NEB_PIECES; i++) {
    lit.emission[i] /= galStepMean(shade[i]);
    lit.extinction[i] = shade[i] / (piece * size.x);
  }
  return lit;
}
