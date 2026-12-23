// GAMER eq. 11. Divide by the angular mean for equally spaced arms.
// The gas kinematics provide the signed shock offset and corotation.
fn arms(xy: vec2f, dust: bool) -> vec2f {
  let width = max(clips[stellar_sys].disc.z, .06);
  return ridge_at(xy, select(0u, 1u, dust), select(1.6, 4.2, dust) / width, select(.90, .46, dust));
}
// lane: 0 on the crest, 1 at the shock, 2 where the drifting stars are.
fn ridge_at(xy: vec2f, lane: u32, aw: f32, contrast: f32) -> vec2f {
  let r = length(xy);
  let u = min(254.999, r * 64.);
  let i = u32(u);
  let f = fract(u);
  let shock = mix(clips[stellar_sys].arms[i].shock, clips[stellar_sys].arms[i+1u].shock, f);
  let delta = select(select(0., shock.x, lane == 1u), shock.w, lane == 2u);
  let angle = atan2(xy.y, xy.x) - delta;
  let n = clips[stellar_sys].disc.x;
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
  let strength = min(1., n) * clips[stellar_sys].disc.y * smoothstep(.7*start, start+.22, r);
  return vec2f(mix(1., ridge/mean, strength * contrast), twirl);
}

// Smooth lattice noise with independent, repeatable phases for each octave.
fn lattice(q: vec3f) -> f32 {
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
fn patterns(p: vec3f, phase: f32, voxel: f32) -> vec2f {
  let a = .48*phase;
  let q = vec3f(mat2x2f(cos(a), -sin(a), sin(a), cos(a))*p.xy, p.z) + clips[stellar_sys].shape.y;
  var disc = 0.;
  var young = 0.;
  for (var k = 1.; k <= 7.; k += 1.) {
    let fd = k / 1.15;
    let fs = (20.+3.*k) / 4.;
    let wd = 1.-smoothstep(.25, 1., voxel*fd);
    let ws = 1.-smoothstep(.25, 1., voxel*fs);
    if (wd > 0.) { disc += wd*lattice(q*fd + k*13.)/k; }
    if (ws > 0.) { young += ws*lattice(q*fs - k*23.)/k; }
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

// #light-layers begin
// The light one ray carries: three bands per filter layer. One layer here;
// light-layers.ts writes this block for a march that carries several.
alias Light = vec3f;
fn l_zero() -> Light { return vec3f(0.0); }
fn l_peak(i: u32) -> Light { return bitcast<vec3f>(vec3u(peak[i], peak[i+1u], peak[i+2u])); }
// #light-layers end
fn spectrum(pop: u32) -> Light { return l_peak(32u*stellar_sys + 8u+3u*pop); }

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

// The disc's in-plane modulation (arms and patterns) at the mid-plane,
// filtered to `voxel`: x = surface density of the disc populations per unit
// area (exponential x arm ridge x pattern contrast), y = x times the young
// clusters' contrast. Filled once per system version into the face-on star
// map (stellar-source.wgsl); the march reads it at its footprint.
fn stellar_disc_surface(p: vec2f, voxel: f32) -> vec4f {
  let r = length(p);
  let rd = .55;
  let warp = clips[stellar_sys].shape.z * .1 * pow(max(r-1., 0.), 2.) * sin(atan2(p.y,p.x)-clips[stellar_sys].shape.w);
  let arm = arms(p, false);
  let phi = patterns(vec3f(p, warp), arm.y, voxel);
  if (clips[stellar_sys].halo_fit.w > 0.) {
    // Split by age. Old stars answer the arms weakly; the young light the
    // shock itself, in clumps; the drifting ones have run on and spread.
    let width = max(clips[stellar_sys].disc.z, .06);
    let u = min(254.999, r * 64.);
    let row = mix(clips[stellar_sys].arms[u32(u)].shock, clips[stellar_sys].arms[u32(u)+1u].shock, fract(u));
    let old = mix(1., arm.x, .45) * mix(1., phi.x, .5);
    let birth = ridge_at(p, 1u, 5. / width, .97).x;
    let wake = ridge_at(p, 2u, 2.4 / width, .62).x;
    let giant = giants(p, voxel);
    return vec4f(exp(-r/rd)*old/(6.283185*rd*rd), row.y*birth*phi.x*mix(1., phi.y, .55)*giant.x, row.z*wake*phi.x*giant.y, 0.);
  }
  let surface = exp(-r/rd)*arm.x*phi.x/(6.283185*rd*rd);
  return vec4f(surface, surface*phi.y, 0., 0.);
}

// Giant clumps of restless discs: some ten bright knots inside two scale
// lengths, exp(k noise) over its mean. x for the young, y weaker
// for stars that have begun to leave them.
fn giants(p: vec2f, voxel: f32) -> vec2f {
  // every disc is a little patchy; restless ones break up
  let k = (1.6 + 9. * clips[stellar_sys].halo.w) * (1. - smoothstep(1., 1.9, length(p)));
  if (k <= 0.) { return vec2f(1.); }
  let q = vec3f(mat2x2f(.8, .6, -.6, .8) * p, 0.) + clips[stellar_sys].shape.y;
  let n = .9 * lattice(q * .95) + .8 * lattice(q * 2.1 + 11.)
    + .45 * (1. - smoothstep(.25, 1., voxel * 4.6)) * lattice(q.yxz * 4.6 + 29.);
  let e = vec2f(k, .4 * k);
  // ln of the mean of exp(e n), fitted to 2 million draws (2e-3)
  return exp(e * n - e * e * (0.028497 - e * (0.0001337 + 1.33e-05 * e)));
}

// The populations' unit-luminosity densities at p (galaxy frame). The march
// weights them with the band spectra at every sample; the light groups
// integrate them once per system version (stellar-source.wgsl).

// Disc populations: x = thick disc, y = field stars, z = young clusters,
// w = share of the inner spectrum's weight. The disc's in-plane modulation
// `surf` (stellar_disc_surface) is supplied.
fn disc_density(p: vec3f, dz: f32, surf: vec4f) -> vec4f {
  let r = length(p.xy);
  let h = max(.01, clips[stellar_sys].disc.w);
  var warp = 0.0;
  let shape = clips[stellar_sys].shape;
  if (r > 1.0 && shape.z != 0.0) {
    let rw = r - 1.0;
    warp = shape.z * 0.1 * (rw * rw) * ((p.y * cos(shape.w) - p.x * sin(shape.w)) / r);
  }
  let z = p.z - warp;
  let rd = .55;
  let thick = .423;
  let old = exp(-r/thick)*sheet(z, 2.15 * h, dz)/(6.283185*thick*thick);
  if (abs(z) >= 6.*h+dz) { return vec4f(old, 0., 0., 0.); }
  // a restless disc has no thin layer for its young stars
  let low = mix(.25, .6, clips[stellar_sys].halo.w * clips[stellar_sys].halo_fit.w);
  return vec4f(old, surf.x*sheet(z,.68*h,dz), surf.y*sheet(z,low*h,dz), exp(-r/rd));
}
// Drifting stars, 10 Myr to 1 Gyr (star ages given): between the young and the old in height.
fn drift_density(p: vec3f, dz: f32, surf: vec4f) -> f32 {
  if (surf.z <= 0.) { return 0.; }
  let h = max(.01, clips[stellar_sys].disc.w);
  let r = length(p.xy);
  let shape = clips[stellar_sys].shape;
  let rw = max(r - 1., 0.);
  let z = p.z - shape.z * .1 * rw * rw * (p.y * cos(shape.w) - p.x * sin(shape.w)) / max(r, 1e-6);
  return surf.z * sheet(z, mix(.42, .65, clips[stellar_sys].halo.w) * h, dz);
}

// Under exp(-r/rd) the radial mean of exp(-r/rd) is 1/4. Each overlapping
// basis (x = outer, y = inner spectrum) therefore integrates to one
// independently.
fn disc_split(inner: f32) -> vec2f { return vec2f((1.-inner)/.75, 4.*inner); }

fn bulge_scale() -> f32 { return max(.015, clips[stellar_sys].bulge.x / 1.678); }

// Boxy exponential with the measured geometric mean in-plane scale.
// Displace the two vertical profiles symmetrically to conserve column.
fn bulge_density(p: vec3f, voxel: f32, dz: f32) -> f32 {
  let bar = clips[stellar_sys].bar;
  let bulge = clips[stellar_sys].bulge;
  let x = dot(p.xy, bar.xy);
  let y = dot(p.xy, vec2f(-bar.y, bar.x));
  let s = bulge_scale();
  var bulge_d = 0.0;
  if (bulge.w > 0.0) {
    let elong = mix(1., 1.26, bulge.w);
    let v = vec2f(x/elong,y*elong)/s;
    let box = mix(length(v), sqrt(length(v*v)), bulge.w);
    let height = max(.005, 2.*s * bulge.y * (1.-.25*bulge.w));
    let split = bulge.w * 1.85*s * tanh(min(10.,dot(v,v))) * exp(-.012*box*box);
    let vertical = sheet(p.z, height + .5*split, dz);
    let peanut = exp(-box)*vertical/(mix(6.283185,7.4163,bulge.w)*s*s);
    bulge_d += bulge.w * peanut;
  }
  if (bulge.w < 1.0) {
    let re = max(.025,bulge.x);
    let flat = max(.2,bulge.y);
    let rb = max(.35*voxel,length(vec3f(p.xy,p.z/flat))) / re;
    let fit = clips[stellar_sys].spheroid.xyz;
    let lrb = log2(rb);
    let spheroid = fit.z * exp2((-1.44269504089 * fit.x) * exp2(lrb / bulge.z) - fit.y * lrb) / (flat*re*re*re);
    bulge_d += (1.0 - bulge.w) * spheroid;
  }
  return bulge_d;
}

fn bar_density(p: vec3f, dz: f32) -> f32 {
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

fn halo_density(p: vec3f, voxel: f32) -> f32 {
  let halo = clips[stellar_sys].halo;
  let fit_h = clips[stellar_sys].halo_fit;
  let rh = max(.35*voxel, length(vec3f(p.xy, p.z/halo.y))) / halo.x;
  let lrh = log2(rh);
  let density = fit_h.z * exp2((-1.44269504089 * fit_h.x) * exp2(lrh / halo.z) - fit_h.y * lrh);
  return density/(halo.y*halo.x*halo.x*halo.x);
}

// Band emissivity of the eight stellar populations at p.
fn stellar_emissivity(p: vec3f, voxel: f32, dz: f32, surf: vec4f) -> Light {
  if (clips[stellar_sys].spheroid.w > 0.) { return l_zero(); }
  let disc = disc_density(p, dz, surf);
  var j = spectrum(4u) * disc.x;
  if (disc.w > 0.) {
    let part = disc_split(disc.w);
    j += (spectrum(3u)*part.x + spectrum(6u)*part.y)*disc.y;
    if (clips[stellar_sys].halo_fit.w > 0.) {
      j += spectrum(5u)*disc.z + spectrum(7u)*drift_density(p, dz, surf);
    } else {
      j += (spectrum(5u)*part.x + spectrum(7u)*part.y)*disc.z;
    }
  }
  j += spectrum(0u) * bulge_density(p, voxel, dz);
  let bar = bar_density(p, dz);
  if (bar > 0.) { j += spectrum(2u) * bar; }
  return j + spectrum(1u) * halo_density(p, voxel);
}

// The whole field at p, its disc modulation evaluated in place (fills and
// tests; the march reads the modulation from the star map).
fn stellar_density(p: vec3f, voxel: f32, dz: f32) -> Light {
  return stellar_emissivity(p, voxel, dz, stellar_disc_surface(p.xy, voxel));
}
