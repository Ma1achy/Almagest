// Item 4 toggle: cancellation-free exp2 sheet, bar/bulge early-outs, trig-free warp, fused Sersic log2/exp2.
override RW_STELLAR: bool = false;

// GAMER eq. 11. Divide by the angular mean for equally spaced arms.
// The gas kinematics provide the signed shock offset and corotation.
fn arms(xy: vec2f, dust: bool) -> vec2f {
  let r = length(xy);
  let u = min(254.999, r * 64.);
  let i = u32(u);
  let f = fract(u);
  let delta = select(0., mix(clips[stellar_sys].arms[i].shock.x, clips[stellar_sys].arms[i+1u].shock.x, f), dust);
  let angle = atan2(xy.y, xy.x) - delta;
  let n = clips[stellar_sys].disc.x;
  let width = max(clips[stellar_sys].disc.z, .06);
  let aw = select(1.6, 4.2, dust) / width;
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
  return vec2f(mix(1., ridge/mean, strength * select(.90, .46, dust)), twirl);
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

fn spectrum(pop: u32) -> vec3f {
  let i = 32u*stellar_sys + 8u+3u*pop;
  return bitcast<vec3f>(vec3u(peak[i], peak[i+1u], peak[i+2u]));
}

// Unit integral over height. Average across the voxel for thin layers.
fn sheet(z: f32, h: f32, dz: f32) -> f32 {
  return .5*(tanh(clamp((z+.5*dz)/h,-10.,10.))-tanh(clamp((z-.5*dz)/h,-10.,10.)))/dz;
}

// Cancellation-free exp2 + Pade [3/3] sheet integral (max rel err <= 7.72e-6 vs fp64).
fn sheet_fast(z: f32, h: f32, dz: f32) -> f32 {
  let inv_h = 1.0 / h;
  let az = abs(z);
  let hd = 0.5 * dz;
  let a = (az - hd) * inv_h;
  if (a >= 12.0) { return 0.0; }
  let d = dz * inv_h;
  const K: f32 = 2.8853900817779268;
  if (a >= 0.0) {
    let ea = exp2(-K * a);
    if (d <= 0.5) {
      let x = 2.0 * d;
      let x2 = x * x;
      let num = 120.0 + 2.0 * x2;
      let den = 120.0 + x * (60.0 + x * (12.0 + x));
      let one_minus_ed = (x * num) / den;
      let eb = ea * (1.0 - one_minus_ed);
      return (2.0 * inv_h * ea * num) / (den * (1.0 + ea) * (1.0 + eb));
    }
    let ed = exp2(-K * d);
    let eb = ea * ed;
    return (ea * (1.0 - ed)) / ((1.0 + ea) * (1.0 + eb) * dz);
  }
  let b = (az + hd) * inv_h;
  let ea = exp2(K * a);
  let eb = exp2(-K * b);
  if (d <= 0.5) {
    let x = 2.0 * d;
    let x2 = x * x;
    let num = 120.0 + 2.0 * x2;
    let den = 120.0 + x * (60.0 + x * (12.0 + x));
    return (2.0 * inv_h * num) / (den * (1.0 + ea) * (1.0 + eb));
  }
  return (1.0 - ea * eb) / ((1.0 + ea) * (1.0 + eb) * dz);
}

// The disc's in-plane modulation (arms and patterns) at the mid-plane,
// filtered to `voxel`: x = surface density of the disc populations per unit
// area (exponential x arm ridge x pattern contrast), y = x times the young
// clusters' contrast. Filled once per system version into the face-on star
// map (stellar-source.wgsl); the march reads it at its footprint.
fn stellar_disc_surface(p: vec2f, voxel: f32) -> vec2f {
  let r = length(p);
  let rd = .55;
  let warp = clips[stellar_sys].shape.z * .1 * pow(max(r-1., 0.), 2.) * sin(atan2(p.y,p.x)-clips[stellar_sys].shape.w);
  let arm = arms(p, false);
  let phi = patterns(vec3f(p, warp), arm.y, voxel);
  let surface = exp(-r/rd)*arm.x*phi.x/(6.283185*rd*rd);
  return vec2f(surface, surface*phi.y);
}

// Band emissivity of the eight stellar populations at p (galaxy frame),
// with the disc's in-plane modulation `surf` (stellar_disc_surface) supplied.
fn stellar_emissivity(p: vec3f, voxel: f32, dz: f32, surf: vec2f) -> vec3f {
  if (clips[stellar_sys].spheroid.w > 0.) { return vec3f(0); }
  let r = length(p.xy);
  let bar = clips[stellar_sys].bar;
  let bulge = clips[stellar_sys].bulge;
  let x = dot(p.xy, bar.xy);
  let y = dot(p.xy, vec2f(-bar.y, bar.x));
  let h = max(.01, clips[stellar_sys].disc.w);
  var warp = 0.0;
  if (RW_STELLAR) {
    let shape = clips[stellar_sys].shape;
    if (r > 1.0 && shape.z != 0.0) {
      let rw = r - 1.0;
      warp = shape.z * 0.1 * (rw * rw) * ((p.y * cos(shape.w) - p.x * sin(shape.w)) / r);
    }
  } else {
    warp = clips[stellar_sys].shape.z * .1 * pow(max(r-1., 0.), 2.) * sin(atan2(p.y,p.x)-clips[stellar_sys].shape.w);
  }
  let z = p.z - warp;
  let rd = .55;
  let thick = .423;
  var sh_thick = 0.0;
  if (RW_STELLAR) { sh_thick = sheet_fast(z, 2.15 * h, dz); }
  else { sh_thick = sheet(z, 2.15 * h, dz); }
  var j = spectrum(4u) * (exp(-r/thick)*sh_thick/(6.283185*thick*thick));
  if (abs(z) < 6.*h+dz) {
    // Under exp(-r/rd) the radial mean of exp(-r/rd) is 1/4.
    // Each overlapping basis therefore integrates to one independently.
    let inner = exp(-r/rd);
    let outer = (1.-inner)/.75;
    let field = spectrum(3u)*outer + spectrum(6u)*(4.*inner);
    let young = spectrum(5u)*outer + spectrum(7u)*(4.*inner);
    if (RW_STELLAR) {
      j += field*(surf.x*sheet_fast(z,.68*h,dz)) + young*(surf.y*sheet_fast(z,.25*h,dz));
    } else {
      j += field*(surf.x*sheet(z,.68*h,dz)) + young*(surf.y*sheet(z,.25*h,dz));
    }
  }

  let s = max(.015, bulge.x / 1.678);
  if (RW_STELLAR) {
    var bulge_d = 0.0;
    if (bulge.w > 0.0) {
      let elong = mix(1., 1.26, bulge.w);
      let v = vec2f(x/elong,y*elong)/s;
      let box = mix(length(v), sqrt(length(v*v)), bulge.w);
      let height = max(.005, 2.*s * bulge.y * (1.-.25*bulge.w));
      let split = bulge.w * 1.85*s * tanh(min(10.,dot(v,v))) * exp(-.012*box*box);
      let vertical = sheet_fast(p.z, height + .5*split, dz);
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
    j += spectrum(0u) * bulge_d;
    let major = max(.04,bar.z);
    let u = abs(x)/major;
    if (u < 1.0) {
      let minor = max(.025,bar.w);
      let hz = mix(.72,.4,bulge.w)*h;
      let lobe = .25*major*bulge.w*tanh(min(10.,dot(p.xy,p.xy)/(s*s)))*exp(-4.*u*u);
      let wings = sheet_fast(p.z, hz + .5*lobe, dz);
      j += spectrum(2u) * ((1.-u*u)*exp(-abs(y)/minor)*wings / (2.666667*major*minor));
    }
    let halo = clips[stellar_sys].halo;
    let fit_h = clips[stellar_sys].halo_fit;
    let rh = max(.35*voxel, length(vec3f(p.xy, p.z/halo.y))) / halo.x;
    let lrh = log2(rh);
    let density = fit_h.z * exp2((-1.44269504089 * fit_h.x) * exp2(lrh / halo.z) - fit_h.y * lrh);
    return j + spectrum(1u)*density/(halo.y*halo.x*halo.x*halo.x);
  }

  // Boxy exponential with the measured geometric mean in-plane scale.
  // Displace the two vertical profiles symmetrically to conserve column.
  let elong = mix(1., 1.26, bulge.w);
  let v = vec2f(x/elong,y*elong)/s;
  let box = mix(length(v), sqrt(length(v*v)), bulge.w);
  // bulge.y is Wegg & Gerhard's exponential z0 over the in-plane scale.
  // sech^2(z/h) tails as exp(-2|z|/h), so the sheet needs h = 2 z0.
  let height = max(.005, 2.*s * bulge.y * (1.-.25*bulge.w));
  // In integrated light a B/P bulge is a peanut: the bar thickens toward
  // its ends, so isophotes dent gently on the minor axis while each column
  // stays centrally peaked. The flare follows the elongated box
  // isodensities, not a slab in x, so no sightline stays unflared.
  // The X itself shows only in unsharp masks
  // (Bureau et al. 2006; Ness & Lang 2016), so no light leaves the axis.
  let split = bulge.w * 1.85*s * tanh(min(10.,dot(v,v))) * exp(-.012*box*box);
  let vertical = sheet(p.z, height + .5*split, dz);
  let peanut = exp(-box)*vertical/(mix(6.283185,7.4163,bulge.w)*s*s);
  let re = max(.025,bulge.x);
  let flat = max(.2,bulge.y);
  let rb = max(.35*voxel,length(vec3f(p.xy,p.z/flat))) / re;
  let fit = clips[stellar_sys].spheroid.xyz;
  let spheroid = fit.z * exp(-fit.x*pow(rb,1./bulge.z)-fit.y*log(rb)) / (flat*re*re*re);
  j += spectrum(0u)*mix(spheroid,peanut,bulge.w);
  let major = max(.04,bar.z);
  let minor = max(.025,bar.w);
  let u = abs(x)/major;
  let hz = mix(.72,.4,bulge.w)*h;
  let lobe = .25*major*bulge.w*tanh(min(10.,dot(p.xy,p.xy)/(s*s)))*exp(-4.*u*u);
  let wings = sheet(p.z, hz + .5*lobe, dz);
  j += spectrum(2u) * (max(0.,1.-u*u)*exp(-abs(y)/minor)*wings/ (2.666667*major*minor));
  let halo = clips[stellar_sys].halo;
  let fit_h = clips[stellar_sys].halo_fit;
  let rh = max(.35*voxel, length(vec3f(p.xy, p.z/halo.y))) / halo.x;
  let density = fit_h.z * exp(-fit_h.x*pow(rh,1./halo.z)-fit_h.y*log(rh));
  return j + spectrum(1u)*density/(halo.y*halo.x*halo.x*halo.x);
}

// The whole field at p, its disc modulation evaluated in place (fills and
// tests; the march reads the modulation from the star map).
fn stellar_density(p: vec3f, voxel: f32, dz: f32) -> vec3f {
  return stellar_emissivity(p, voxel, dz, stellar_disc_surface(p.xy, voxel));
}
