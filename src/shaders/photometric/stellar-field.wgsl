// Arms of the old and middle-aged disc: density of the stars over its mean on the
// circle, broad like the wave they answer to: x over 1 Gyr, y 100 Myr-1 Gyr. The rows hold
// their depths (stellar-volume.ts armDepth, stellar-ages.ts middleDepth); von Mises across the arm, ARM_K sharp, as arms
// are more peaked than a sinusoid and narrower than the gaps (Rix & Rieke 1993).
// The mean is exact for equally spaced arms.
const ARM_K: f32 = 1.5;
const ARM_MEAN: f32 = .367425; // exp(-ARM_K) I0(ARM_K)
// Strength of each arm here over the mean arm's (physics/gas/arm-state.ts); the star map sets it, others read 1.
var<private> arm_gain: array<f32, 8> = array<f32, 8>(1., 1., 1., 1., 1., 1., 1., 1.);
fn arms(xy: vec2f, depths: vec2f) -> vec2f {
  let r = length(xy);
  let u = min(254.999, r * 64.);
  let i = u32(u);
  let f = fract(u);
  let angle = atan2(xy.y, xy.x);
  let n = clips[stellar_sys].disc.x;
  let m = max(n, 1.);
  var ridge = 0.;
  for (var a = 0u; a < u32(ceil(n)); a++) {
    let t = mix(clips[stellar_sys].arms[i].phase[a/4u][a%4u], clips[stellar_sys].arms[i+1u].phase[a/4u][a%4u], f);
    let x = min(abs(fract((t-angle) * .15915494 + .5) - .5) * m, .5);
    ridge = max(ridge, arm_gain[a] * exp(ARM_K*(cos(6.283185*x)-1.)) * smoothstep(f32(a), f32(a+1u), n));
  }
  let start = mix(.12, clips[stellar_sys].bar.z, clips[stellar_sys].shape.x);
  return max(vec2f(.1), mix(vec2f(1.), vec2f(ridge/ARM_MEAN), min(1., n) * depths * smoothstep(.7*start, start+.22, r)));
}

// #light-layers begin amounts
// The light one ray carries: three bands per filter layer. One layer here;
// light-layers.ts writes this block for a march that carries several.
alias Light = vec3f;
fn l_zero() -> Light { return vec3f(0.0); }
fn l_peak(i: u32) -> Light { return bitcast<vec3f>(vec3u(peak[i], peak[i+1u], peak[i+2u])); }
fn l_mul(a: Light, b: Light) -> Light { return a * b; }
// #light-layers end
fn spectrum(pop: u32) -> Light { return l_peak(32u*stellar_sys + 8u+3u*pop); }
// Share of the light of the stars over 1 Gyr (0) and of .1-1 Gyr (1) that is drawn star by
// star (subsystems/near-field.ts), by the row of dv_drawn; under 0: none is.
var<private> dv_drawn: f32 = -1.;
fn left_of(group: u32, light: Light) -> Light {
  if (dv_drawn < 0.) { return light; }
  let i = 128u + 8u*min(u32(dv_drawn), 14u) + 4u*group;
  let f = dv_drawn - f32(min(u32(dv_drawn), 14u));
  return light - l_mul(light, l_peak(i)*(1. - f) + l_peak(i + 8u)*f);
}

// Unit integral over height. Average across the voxel for thin layers.
// Cancellation-free branchless exp2 sheet integral (max rel err <= 3.49e-6 vs fp64).
fn sheet(z: f32, h: f32, dz: f32) -> f32 {
  let inv_h = 1.0 / h;
  let az = abs(z);
  let a = (az - 0.5 * dz) * inv_h;
  let d = dz * inv_h;
  const K: f32 = 2.8853900817779268;
  let ea = exp2(-K * abs(a));
  let ed = exp2(-K * d);
  let one_m_ed = select(1.0 - ed, 2.0 * d * (1.0 - d * (1.0 - 0.6666667 * d)), d < 0.02);
  let eb = select(ed / max(ea, 1e-30), ea * ed, a >= 0.0);
  let num = select(one_m_ed, ea * one_m_ed, a >= 0.0);
  return num / ((1.0 + ea) * (1.0 + eb) * dz);
}

// Light per unit area of the thin disc's stars over 1 Gyr (x) and of 100 Myr
// to 1 Gyr (y), each of unit integral before its arms. Filled once per system version into the face-on star
// map (stellar-source.wgsl) beside the young stars' own places
// (volume/young-map.ts); the march reads both at its footprint. `surf` below:
// x and w = these two, yz = the knots (under 10 Myr) and the skirt (10-100 Myr),
// of unit integral too.
// The accepted look's older stars are one group, filtered to `voxel`.
fn stellar_disc_surface(p: vec2f, voxel: f32) -> vec2f {
  if (accepted_look()) { return al_surface(p, voxel); }
  let r = length(p);
  let u = clamp(r * 64. - .5, 0., 254.999);
  let i = u32(u);
  let row = mix(clips[stellar_sys].arms[i].ages, clips[stellar_sys].arms[i+1u].ages, fract(u));
  return exp(-r/.55) * row.xy * arms(p, row.zw);
}

// The populations' unit-luminosity densities at p (galaxy frame). The march
// weights them with the band spectra at every sample; the
// starlight tables light the dust with them (volume/starlight-fill.wgsl).

// The bar.s wings are sech^2, with the mean height above the plane of an exponential of the disc
// is the scale height itself. sech^2(z / z0) has mean height z0 ln 2, so it
// takes the scale height over ln 2 (as the gas layers' gravity does, gas/vertical.ts).
const SECH2: f32 = 1.4426950;

// Old stars of many ages, each layer with its own speed, add up to an exponential in height, and the measured scale
// heights are those of exponentials (Bland-Hawthorn & Gerhard 2016 sec. 5.1; Juric+2008). Unit integral, mean over dz.
fn less_than_one(x: f32) -> f32 { return select(1. - exp(-x), x*(1. - x*(.5 - x/6.)), x < .02); }
fn slab(z: f32, h: f32, dz: f32) -> f32 {
  let d = max(dz, 1e-5*h)/h;
  let low = abs(z)/h - .5*d;
  let beyond = exp(-max(low, 0.))*less_than_one(d);
  return select(less_than_one(-low) + less_than_one(low + d), beyond, low >= 0.)/(2.*d*h);
}

struct DiscLight { thick: f32, old: f32, young: vec3f }

// Few groups of young stars stand over one place, each at its own height: seen from the side they are clouds of
// light in the layer, not columns through all of it. `tall`: their light times height, and times height squared, in
// units of the layer's height (volume/young-map.ts), filtered like the light itself. Zero: the whole layer.
fn own_layer(light: vec2f, tall: vec4f, lay: vec4f) -> vec4f {
  let at = tall.xz / max(light, vec2f(1e-9));
  let wide = sqrt(max(tall.yw / max(light, vec2f(1e-9)) - at*at, vec2f(.01))) / .9069;
  let known = tall.yw > vec2f(0.);
  let mid = lay.x + lay.z * select(vec2f(0.), at, known);
  let high = lay.z * select(vec2f(1.), wide, known);
  return vec4f(mid.x, high.x, mid.y, high.y);
}

// Disc populations: thick disc, thin disc over 1 Gyr, and in the thin young
// layer the knots, the skirt and the stars of 100 Myr to 1 Gyr. `lay`: the
// mid-planes of the gas and of the older disc, and the heights under and over
// 100 Myr
// (physics/stellar-layers.ts). `own`: mid-plane and height of the knots and of the skirt here (own_layer).
fn disc_density(p: vec3f, dz: f32, surf: vec4f, lay: vec4f, own: vec4f) -> DiscLight {
  if (accepted_look()) { return al_disc(p, dz, surf, lay, own); }
  let r = length(p.xy);
  let h = max(.01, clips[stellar_sys].disc.w);
  let z = p.z - lay.y;
  let thick = .423;
  let old = exp(-r/thick)*slab(z, 2.15*h, dz)/(6.283185*thick*thick);
  if (min(abs(z), abs(p.z - lay.x)) >= 8.*h+dz) { return DiscLight(old, 0., vec3f(0.)); }
  var young = vec2f(0.);
  if (surf.y > 0.) { young.x = sheet(p.z - own.x, own.y, dz); }
  if (surf.z > 0.) { young.y = sheet(p.z - own.z, own.w, dz); }
  return DiscLight(old, surf.x*slab(z, .68*h, dz), surf.yzw*vec3f(young, sheet(z,lay.w,dz)));
}

fn bulge_scale() -> f32 { return max(.015, clips[stellar_sys].bulge.x / 1.678); }

// A boxy bulge is the X-shaped part of the Milky Way's bar: Sormani+2022 (arXiv:2204.13114, table 1, component 1), a fit
// to the star-count and velocity model of Portail+2017. Lengths over the mean scale length (.70 x .44 kpc)^.5, heights
// over the vertical one (.18 kpc; both Wegg & Gerhard 2013); the two c exponents, 1.99 and 2.23, are taken as 2.
fn bulge_density(p: vec3f, voxel: f32, dz: f32) -> f32 {
  let bar = clips[stellar_sys].bar;
  let bulge = clips[stellar_sys].bulge;
  let x = dot(p.xy, bar.xy);
  let y = dot(p.xy, vec2f(-bar.y, bar.x));
  let s = bulge_scale();
  var bulge_d = 0.0;
  if (bulge.w > 0.0 && accepted_look()) { bulge_d += bulge.w * al_peanut(p, x, y, s, dz); }
  else if (bulge.w > 0.0) {
    let zs = 1.272*s*max(.05, bulge.y);
    // The same second moment for a sample as tall as dz.
    let z1 = sqrt(zs*zs + .037*dz*dz);
    let q = vec3f(x/(.883*s), y/(.706*s), p.z/z1);
    let t = exp(-exp2(.4365*log2(max(dot(q,q), 1e-12))));
    let arm = x/(1.353*s) + vec2f(.409,-.409)*q.z;
    let cross = exp(-arm*arm - (y*y)/(.714*s*s));
    let peanut = 2.*t/(1. + t*t) * (1. + .626*(cross.x + cross.y)) * exp(-dot(p,p)/(62.*s*s))/(55.54*s*s*z1);
    bulge_d += bulge.w * peanut;
  }
  if (bulge.w < 1.0) {
    let re = max(.025,bulge.x);
    let flat = max(.2,bulge.y);
    let rb = max(.35*voxel,length(vec3f(p.xy,p.z/flat))) / re;
    let fit = clips[stellar_sys].spheroid.xyz;
    let lrb = log2(rb);
    let spheroid = max(fit.z * exp2((-1.44269504089 * fit.x) * exp2(lrb / bulge.z) - fit.y * lrb) - clips[stellar_sys].halo.w, 0.) / (flat*re*re*re);
    bulge_d += (1.0 - bulge.w) * spheroid;
  }
  return bulge_d;
}

// Half-size of the star map over the starlight's (stellar-volume.ts starSpan).
fn star_span() -> f32 { return select(0.6, 1.0, accepted_look()); }

// Profile and numbers: physics/stellar-bar.ts barShape: a thin bar and the lens inside it, .4 of the light.
const LENS_AREA: f32 = 0.60006175;
fn lens_axis(q: f32) -> f32 { return min(.95, .74 * sqrt(q / .37)); }
fn bar_part(u: f32, v: f32, c: f32) -> f32 {
  let a = log2(max(vec2f(u, v), vec2f(1e-6)));
  let e = exp2(c * a.x) + exp2(c * a.y);
  if (e >= 1.) { return 0.; }
  return exp(-2.904 * pow(e, 1. / (.72 * c))) - .0548;
}
fn bar_density(p: vec3f, dz: f32) -> f32 {
  if (accepted_look() && !(al_placed() && clips[stellar_sys].disc.y < 16.)) { return al_bar(p, dz); }
  let bar = clips[stellar_sys].bar;
  let bulge = clips[stellar_sys].bulge;
  let major = max(.04,bar.z);
  let u = abs(dot(p.xy, bar.xy))/major;
  if (u >= 1.0) { return 0.; }
  let y = dot(p.xy, vec2f(-bar.y, bar.x));
  let axis = max(.025,bar.w) / major;
  let v = abs(y) / major;
  // The accepted look's ordinary galaxies have the plain bar of their pictures.
  let light = select(.6 * bar_part(u, v / (.8 * axis), 2.7) / (.65276 * .8 * axis)
    + .4 * bar_part(u / .5, v / (.5 * lens_axis(axis)), 2.05) / (LENS_AREA * .25 * lens_axis(axis)),
    bar_part(u, v / axis, 2.7) / (.65276 * axis), accepted_look());
  if (light <= 0.) { return 0.; }
  let hz = mix(.72,.4,bulge.w)*SECH2*max(.01, clips[stellar_sys].disc.w);
  // Thin at the centre, where the bulge has the X, thick to half the length, thin again at the ends: the height of all
  // the bar's stars in Sormani+2022 (.68 kpc at 1.5-2 kpc, .52 at 3, .30 at 4, for a half length of 5).
  let r2 = dot(p.xy,p.xy)/(major*major);
  let wings = sheet(p.z, hz + bulge.w*max(.12*major - hz, 0.)*(1.-exp(-25.*r2))*exp(-7.98*r2*r2*sqrt(r2)), dz);
  return light*wings / (major*major);
}

fn halo_density(p: vec3f, voxel: f32) -> f32 {
  let halo = clips[stellar_sys].halo;
  let fit_h = clips[stellar_sys].halo_fit;
  let rh = max(.35*voxel, length(vec3f(p.xy, p.z/halo.y))) / halo.x;
  let lrh = log2(rh);
  let density = max(fit_h.z * exp2((-1.44269504089 * fit_h.x) * exp2(lrh / halo.z) - fit_h.y * lrh) - fit_h.w, 0.);
  return density/(halo.y*halo.x*halo.x*halo.x);
}

// Band emissivity of the eight stellar populations at p.
fn stellar_emissivity(p: vec3f, voxel: f32, dz: f32, surf: vec4f, lay: vec4f, own: vec4f) -> Light {
  if (clips[stellar_sys].spheroid.w > 0.) { return l_zero(); }
  let disc = disc_density(p, dz, surf, lay, own);
  var j = spectrum(4u) * disc.thick;
  if (disc.old > 0.) {
    j += left_of(0u, spectrum(3u)*disc.old) + spectrum(5u)*disc.young.x + spectrum(7u)*disc.young.y + left_of(select(1u, 0u, accepted_look()), spectrum(6u)*disc.young.z);
  }
  j += spectrum(0u) * bulge_density(p, voxel, dz);
  let bar = bar_density(p, dz);
  if (bar > 0.) { j += spectrum(2u) * bar; }
  return j + spectrum(1u) * halo_density(p, voxel);
}

// ---------------------------------------------------------------- the accepted look
// The disc's older stars and the bulge as the pictures accepted on 22 December had them (generator/index.ts): arms and patches of
// the stars themselves, layers of sech^2. A galaxy made so has its mark (1, 8 or 16) + its arms' strength in disc.y, the
// others 0 (stellar-volume.ts stellarPattern).
fn accepted_look() -> bool { return clips[stellar_sys].disc.y > 0.; }
// Its groups of young stars stand at their places and not in the noise: the mark is 8 there, 16 with the slender bar (generator/index.ts acceptedMark).
fn al_placed() -> bool { return clips[stellar_sys].disc.y >= 8.; }
// GAMER eq. 11. Divide by the angular mean for equally spaced arms.
fn al_arms(xy: vec2f) -> vec2f {
  let r = length(xy);
  let u = min(254.999, r * 64.);
  let i = u32(u);
  let f = fract(u);
  let angle = atan2(xy.y, xy.x);
  let n = clips[stellar_sys].disc.x;
  let width = max(clips[stellar_sys].disc.z, .06);
  let aw = 1.6 / width;
  var ridge = 0.;
  var twirl = 0.;
  for (var a = 0u; a < u32(ceil(n)); a++) {
    let t = mix(clips[stellar_sys].arms[i].phase[a/4u][a%4u], clips[stellar_sys].arms[i+1u].phase[a/4u][a%4u], f);
    if (a == 0u) { twirl = t; }
    let x = abs(fract((t-angle) * .15915494 + .5) - .5) * 2.;
    ridge = max(ridge, pow(max(0., 1.-x), aw) * smoothstep(f32(a), f32(a+1u), n));
  }
  let m = max(n, 1.);
  let mean = m * (1.-pow(1.-1./m, aw+1.))/(aw+1.);
  let start = mix(.12, clips[stellar_sys].bar.z, clips[stellar_sys].shape.x);
  let strength = min(1., n) * (clips[stellar_sys].disc.y - select(1., select(8., 16., clips[stellar_sys].disc.y >= 16.), al_placed())) * smoothstep(.7*start, start+.22, r);
  return vec2f(mix(1., ridge/mean, strength * .90), twirl);
}

// Smooth lattice noise with independent, repeatable phases for each octave.
fn al_lattice(q: vec3f) -> f32 {
  let b = vec3u(vec3i(floor(q)));
  let h = b.x + 317u*b.y + 65537u*b.z;
  var lo = h + vec4u(0, 1, 317, 318);
  var hi = lo + 65537u;
  lo = (lo ^ (lo >> vec4u(16))) * 0x7feb352du;
  hi = (hi ^ (hi >> vec4u(16))) * 0x7feb352du;
  lo = (lo ^ (lo >> vec4u(15))) * 0x846ca68bu;
  hi = (hi ^ (hi >> vec4u(15))) * 0x846ca68bu;
  let f = fract(q);
  let w = f*f*(3.-2.*f);
  let v = mix(vec4f(lo), vec4f(hi), w.z) * 2.32830644e-10 - .5;
  let row = mix(v.xz, v.yw, w.x);
  return mix(row.x, row.y, w.y);
}

// Eq. 5 and 6. Regularise the inverse at zero. Filter each octave
// across a voxel, then fade unresolved contrast back to the mean.
fn al_patterns(p: vec3f, phase: f32, voxel: f32) -> vec2f {
  let a = .48*phase;
  let q = vec3f(mat2x2f(cos(a), -sin(a), sin(a), cos(a))*p.xy, p.z) + clips[stellar_sys].shape.y;
  var disc = 0.;
  var young = 0.;
  for (var k = 1.; k <= 7.; k += 1.) {
    let fd = k / 1.15;
    let fs = (20.+3.*k) / 4.;
    let wd = 1.-smoothstep(.25, 1., voxel*fd);
    let ws = 1.-smoothstep(.25, 1., voxel*fs);
    if (wd > 0.) { disc += wd*al_lattice(q*fd + k*13.)/k; }
    if (ws > 0.) { young += ws*al_lattice(q*fs - k*23.)/k; }
  }
  // The nonlinear transforms change the mean as high octaves fade.
  // Reciprocal mean of the inverse and mean of the eighth power,
  // sampled over 600k uniform lattice positions at the voxel sizes below.
  // Restore unit mean before blending to preserve population luminosity.
  let oldNorm = array<f32, 11>(.16566,.16458,.16016,.15561,.14963,.14116,.13064,.11854,.10645,.09656,.09);
  let youngNorm = array<f32, 13>(3.007,2.975,2.856,2.603,2.283,1.961,1.675,1.443,1.269,1.148,1.071,1.028,1.008);
  let d = clamp(voxel * 10., 0., 9.999);
  let y = clamp(voxel * 100. - 3., 0., 11.999);
  let inv = mix(oldNorm[u32(d)], oldNorm[u32(d)+1u], fract(d)) / sqrt(.0081 + disc*disc);
  let clusters = pow(max(0., 1.+young), 8.) / mix(youngNorm[u32(y)], youngNorm[u32(y)+1u], fract(y));
  return vec2f(mix(1., inv, .38*(1.-smoothstep(.25, 1., voxel))),
    mix(1., clusters, 1.-smoothstep(.04, .15, voxel)));
}

// Surface density of the disc's older stars, filtered to `voxel`.
fn al_surface(p: vec2f, voxel: f32) -> vec2f {
  let rd = .55;
  let arm = al_arms(p);
  let phi = al_patterns(vec3f(p, 0.), arm.y, voxel);
  let surface = exp(-length(p)/rd)*arm.x*phi.x/(6.283185*rd*rd);
  return vec2f(surface, surface*phi.y);
}
// Its disc: spectra 3 and 6 are the older stars' outer and inner ones. Under exp(-r/rd) the radial mean of exp(-r/rd) is
// 1/4, so each part integrates to one. Its star clusters (spectra 5 and 7, split the same way) follow the same arms with a sharper pattern, in a thinner layer.
fn al_disc(p: vec3f, dz: f32, surf: vec4f, lay: vec4f, own: vec4f) -> DiscLight {
  let r = length(p.xy);
  let h = max(.01, clips[stellar_sys].disc.w);
  let z = p.z - lay.y;
  let rd = .55;
  let thick = .423;
  let old = exp(-r/thick)*sheet(z, 2.15 * h, dz)/(6.283185*thick*thick);
  if (min(abs(z), abs(p.z - lay.x)) >= 8.*h+dz) { return DiscLight(old, 0., vec3f(0.)); }
  let inner = exp(-r/rd);
  let field = surf.x*sheet(z,.68*h,dz);
  if (al_placed()) {
    var groups = vec2f(0.);
    if (surf.y > 0.) { groups.x = surf.y*sheet(p.z - own.x, own.y, dz); }
    if (surf.z > 0.) { groups.y = surf.z*sheet(p.z - own.z, own.w, dz); }
    return DiscLight(old, field*(1.-inner)/.75, vec3f(groups, 4.*field*inner));
  }
  let young = surf.w*sheet(z,.25*h,dz);
  return DiscLight(old, field*(1.-inner)/.75, vec3f(young*(1.-inner)/.75, 4.*young*inner, 4.*field*inner));
}
fn al_bar(p: vec3f, dz: f32) -> f32 {
  let bar = clips[stellar_sys].bar;
  let bulge = clips[stellar_sys].bulge;
  let major = max(.04,bar.z);
  let u = abs(dot(p.xy, bar.xy))/major;
  if (u >= 1.0) { return 0.; }
  let y = dot(p.xy, vec2f(-bar.y, bar.x));
  let s = bulge_scale();
  let minor = max(.025,bar.w);
  let hz = mix(.72,.4,bulge.w)*max(.01, clips[stellar_sys].disc.w);
  let lobe = .25*major*bulge.w*tanh(min(10.,dot(p.xy,p.xy)/(s*s)))*exp(-4.*u*u);
  let wings = sheet(p.z, hz + .5*lobe, dz);
  return (1.-u*u)*exp(-abs(y)/minor)*wings / (2.666667*major*minor);
}
// Boxy exponential with the measured geometric mean in-plane scale.
// Displace the two vertical profiles symmetrically to conserve column.
fn al_peanut(p: vec3f, x: f32, y: f32, s: f32, dz: f32) -> f32 {
  let bulge = clips[stellar_sys].bulge;
  let elong = mix(1., 1.26, bulge.w);
  let v = vec2f(x/elong,y*elong)/s;
  let box = mix(length(v), sqrt(length(v*v)), bulge.w);
  let height = max(.005, 2.*s * bulge.y * (1.-.25*bulge.w));
  let split = bulge.w * 1.85*s * tanh(min(10.,dot(v,v))) * exp(-.012*box*box);
  let vertical = sheet(p.z, height + .5*split, dz);
  return exp(-box)*vertical/(mix(6.283185,7.4163,bulge.w)*s*s);
}

