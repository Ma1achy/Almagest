// Integer hashes and seeded uniform deviates shared by the sky layers, artefacts and noise.

fn pcg3d_sky(a_in: u32, b_in: u32, c_in: u32) -> vec3<u32> {
  var x = a_in * 1664525u + 1013904223u;
  var y = b_in * 1664525u + 1013904223u;
  var z = c_in * 1664525u + 1013904223u;
  x = x + y * z;
  y = y + z * x;
  z = z + x * y;
  x = x ^ (x >> 16u);
  y = y ^ (y >> 16u);
  z = z ^ (z >> 16u);
  x = x + y * z;
  y = y + z * x;
  z = z + x * y;
  return vec3<u32>(x, y, z);
}

fn u32_to_u01(v: u32) -> f32 {
  return f32(v >> 8u) * (1.0 / 16777216.0);
}

fn pcg3d_voxel(ix: i32, iy: i32, iz: i32, salt: u32) -> vec3<u32> {
  let ux = bitcast<u32>(ix) ^ salt;
  let uy = bitcast<u32>(iy) ^ (salt * 0x9e3779b9u);
  let uz = bitcast<u32>(iz) ^ (salt * 0x85ebca6bu);
  return pcg3d_sky(ux, uy, uz);
}

fn seed_offset_uvw(seed: u32) -> vec3<f32> {
  let h = pcg3d_sky(seed, seed ^ 0x9e3779b9u, seed ^ 0x85ebca6bu);
  return vec3<f32>(u32_to_u01(h.x), u32_to_u01(h.y), u32_to_u01(h.z));
}

fn normal_pair(h: vec3<u32>) -> vec2<f32> {
  let radius = sqrt(-2.0 * log(max(u32_to_u01(h.x), 5.96e-8)));
  let angle = 6.283185307 * u32_to_u01(h.y);
  return radius * vec2<f32>(cos(angle), sin(angle));
}

// Log Poisson probability for the rejection test. Avoid subtracting two
// large log factorials near the mode. Expand log(k/mu) in (k-mu)/(k+mu).
fn log_poisson(k: f32, mu: f32) -> f32 {
  if (k < 8.) {
    let factorial = array<f32,8>(1,1,2,6,24,120,720,5040);
    return k*log(mu)-mu-log(factorial[u32(k)]);
  }
  let d = k-mu;
  let r = d/(k+mu);
  var deviance = k*log(k/mu)-d;
  if (abs(r)<.125) {
    let t = r*r;
    deviance = d*r + 2.*k*r*t*(1./3.+t*(1./5.+t*(1./7.+t/9.)));
  }
  let inv = 1./k;
  let correction = inv*(1./12.-inv*inv*(1./360.-inv*inv/1260.));
  return -deviance-.5*log(k)-.9189385332-correction;
}

// Invert the discrete CDF below ten expected electrons.
fn small_count(mu: f32, h: vec3u) -> f32 {
  if (!(mu>0.)) { return 0.; }
  // Chop down in groups of four, retaining the original quantile stream.
  var left = u32_to_u01(h.z);
  // At the very top of the 24-bit quantile range, invert the survival
  // function to avoid losing the residual in a near-unit CDF. For mu<10
  // the mass beyond 40 is below 2e-13, far below a uniform step.
  if (left > .99999) {
    var right = 1.-left;
    for (var j=40.; j>0.; j-=1.) {
      right -= exp(log_poisson(j,mu));
      if (right<=0.) { return j; }
    }
    return 0.;
  }
  var p = exp(-mu);
  // Most dark pixels hold no more than three electrons.
  if (left < p) { return 0.; }
  left -= p; p *= mu;
  if (left < p) { return 1.; }
  left -= p; p *= mu*.5;
  if (left < p) { return 2.; }
  left -= p; p *= mu/3.;
  if (left < p) { return 3.; }
  left -= p; p *= mu*.25;
  let m2 = mu*mu;
  for (var k=4.; k<40.; k+=4.) {
    let p1 = p*mu/(k+1.);
    let p2 = p*m2/((k+1.)*(k+2.));
    let p3 = p2*mu/(k+3.);
    let pair = p+p1;
    let group = pair+(p2+p3);
    if (left < group) {
      if (left < pair) { return select(k+1.,k,left<p); }
      return select(k+3.,k+2.,left-pair<p2);
    }
    left -= group;
    p = p3*mu/(k+4.);
  }
  return 40.;
}

fn photon_count(mu: f32, h: vec3u) -> f32 {
  if (!(mu >= 10.)) { return small_count(mu,h); }

  // Hörmann's PTRS. Use a separate stream from the Box-Muller read noise.
  let b = .931+2.53*sqrt(mu);
  let a = -.059+.02483*b;
  let squeeze = .9277-3.6224/(b-2.);
  let inv_alpha = 1.1239+1.1328/(b-3.4);
  var attempt = 0u;
  loop {
    let bits = pcg3d_sky(h.x,h.y,h.z+attempt);
    attempt++;
    let u = u32_to_u01(bits.x)-.5;
    let v = u32_to_u01(bits.y);
    let us = .5-abs(u);
    if (us==0.) { continue; }
    let k = floor((2.*a/us+b)*u+mu+.43);
    if (us>=.07 && v<=squeeze) { return k; }
    if (k<0. || (us<.013 && v>us)) { continue; }
    if (v==0. || log(v*inv_alpha/(a/(us*us)+b)) <= log_poisson(k,mu)) { return k; }
  }
}

// One proposal at a time so a band that rejects does not stall the
// other bands of neighbouring pixels. A negative result means retry.
fn ideal_proposal(mu: f32, bits: vec3u) -> f32 {
  if (!(mu >= 10.)) { return small_count(mu,bits); }
  let b = .931+2.53*sqrt(mu);
  let a = -.059+.02483*b;
  let u = u32_to_u01(bits.x)-.5;
  // Never accept a distant proposal just because the ordinate was zero.
  let v = max(u32_to_u01(bits.y),1./33554432.);
  let us = .5-abs(u);
  if (us==0.) { return -1.; }
  // Round the displacement before adding a large integer pedestal.
  let k = floor(mu)+floor((2.*a/us+b)*u+fract(mu)+.43);
  if (us>=.07 && v<=.9277-3.6224/(b-2.)) { return k; }
  if (k<0. || (us<.013 && v>us)) { return -1.; }
  let inv_alpha = 1.1239+1.1328/(b-3.4);
  return select(-1.,k,log(v*inv_alpha/(a/(us*us)+b)) <= log_poisson(k,mu));
}

fn ideal_counts(mu: vec3f, key: vec2u, seed: u32) -> vec3f {
  var total = vec3f(0);
  var band = 0u;
  var attempt = 0u;
  loop {
    let bits = pcg3d_sky(key.x,key.y,(seed ^ (band*0x9e3779b9u))+attempt);
    let k = ideal_proposal(mu[band],bits);
    if (k>=0.) {
      total[band] = k;
      band++;
      if (band==3u) { break; }
      attempt = 0u;
    } else {
      attempt += 0x85ebca6bu;
    }
  }
  return total;
}
