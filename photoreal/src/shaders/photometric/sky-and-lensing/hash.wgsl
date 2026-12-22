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

// Poisson counts of means from ten up at the quantile of a unit normal
// (Cornish and Fisher). No rejection loop, and a count never jumps to
// another draw when its mean changes slightly from one frame to the next.
// Round the displacement before adding a large integer pedestal.
fn poisson_quantile(mu: vec3f, z: vec3f) -> vec3f {
  let s = sqrt(mu);
  let k = s*z+(z*z-1.)/6.+(z-z*z*z)/(72.*s);
  return max(vec3f(0),floor(mu)+floor(k+fract(mu)+.5));
}

// `z` is a unit normal that shares no bits with h.z.
fn photon_draw(mu: f32, h: vec3u, z: f32) -> f32 {
  if (!(mu >= 10.)) { return small_count(mu,h); }
  return poisson_quantile(vec3f(mu),vec3f(z)).x;
}

fn photon_count(mu: f32, h: vec3u) -> f32 {
  return photon_draw(mu,h,normal_pair(h).x);
}

fn ideal_counts(mu: vec3f, key: vec2u, seed: u32) -> vec3f {
  var total = vec3f(0);
  if (any(mu >= vec3f(10))) {
    // Two radii and two 16-bit angles make three independent normals.
    let h = pcg3d_sky(key.x,key.y,seed);
    let radius = sqrt(-2.*log(max(vec2f(u32_to_u01(h.x),u32_to_u01(h.y)),vec2f(5.96e-8))));
    let angle = 6.283185307/65536.*(vec2f(vec2u(h.z & 0xffffu,h.z >> 16u))+.5);
    total = poisson_quantile(max(mu,vec3f(1)),vec3f(radius.x*vec2f(cos(angle.x),sin(angle.x)),radius.y*cos(angle.y)));
  }
  for (var band=0u; band<3u; band++) {
    if (!(mu[band] >= 10.)) { total[band] = small_count(mu[band],pcg3d_sky(key.x,key.y,seed ^ ((band+1u)*0x9e3779b9u))); }
  }
  return total;
}
