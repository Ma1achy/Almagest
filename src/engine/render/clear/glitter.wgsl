// #import ../../../core/physics/light/within/beckmann.wgsl
// #import ../../../core/math/integration/erf.wgsl
// #import ../../../core/physics/light/fresnel.wgsl

const CLR_PI: f32 = 3.14159265359;
fn clr_ortho_u(axis: vec3f) -> vec3f {
  let guide = select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 1.0, 0.0), abs(axis.y) < 0.9);
  return normalize(cross(axis, guide));
}

// source: Walter et al. (2007) GGX microfacet specular BRDF with Smith height-correlated visibility.
fn clr_ggx(nrm: vec3f, viewOut: vec3f, lightDir: vec3f, rough: f32) -> vec2f {
  let nl = dot(nrm, lightDir);
  let nv = max(1e-3, dot(nrm, viewOut));
  if (nl <= 0.0) { return vec2f(0.0); }
  let halfVec = normalize(lightDir + viewOut);
  let nh = clamp(dot(nrm, halfVec), 0.0, 1.0);
  let vh = clamp(dot(viewOut, halfVec), 0.0, 1.0);
  let alpha = clamp(rough * rough, 0.0008, 1.0);
  let a2 = alpha * alpha;
  let dDen = nh * nh * (a2 - 1.0) + 1.0;
  let ndf = a2 / max(1e-30, CLR_PI * dDen * dDen);
  let vis = 0.5 / (nl * sqrt(nv * nv * (1.0 - a2) + a2) + nv * sqrt(nl * nl * (1.0 - a2) + a2));
  return vec2f(ndf * vis * nl, vh);
}

// source: Heitz (2014), Smith masking for Beckmann slopes, height-correlated G2.
fn clr_beckmann_lambda(c: f32, variance: f32) -> f32 {
  if (c >= 1.0) { return 0.0; }
  let a = c / sqrt(variance * (1.0 - c * c));
  return beckmann_lambda(a);
}

// source: Cox & Munk (1954) total mean square slope. Walter et al. (2007) eqs. 20, 21, radiance toward viewer.
fn clr_slope_response(view: vec3f, light: vec3f, nrm: vec3f, variance: f32, nView: f32, nLight: f32, through: bool) -> f32 {
  let nv = dot(view, nrm);
  let nl = dot(light, nrm);
  if (nv <= 0.0 || select(nl <= 0.0, nl >= 0.0, through)) { return 0.0; }
  let weighted = select(view + light, nView * view + nLight * light, through);
  if (dot(weighted, weighted) == 0.0) { return 0.0; }
  let halfDir = normalize(weighted) * select(-1.0, 1.0, dot(weighted, nrm) >= 0.0);
  let nh = min(1.0, dot(nrm, halfDir));
  let vh = dot(view, halfDir);
  let lh = dot(light, halfDir);
  if (nh <= 0.0 || vh <= 0.0 || select(lh <= 0.0, lh >= 0.0, through)) { return 0.0; }
  let tan2 = dot(cross(nrm, halfDir), cross(nrm, halfDir)) / (nh * nh);
  let dist = exp(-tan2 / variance) / (CLR_PI * variance * nh * nh * nh * nh);
  let visible = dist / (1.0 + clr_beckmann_lambda(nv, variance) + clr_beckmann_lambda(abs(nl), variance));
  let reflected = fresnel(min(1.0, vh), nLight / nView);
  if (!through) { return visible * reflected / (4.0 * nv); }
  let jac = nView * vh + nLight * lh;
  if (jac == 0.0) { return 0.0; }
  return visible * (1.0 - reflected) * abs(vh * lh) * nView * nView / (nv * jac * jac);
}

// source: equal solid angle Fibonacci cap, irradiance normalised by projected area pi sin²(radius).
fn clr_disc_response(view: vec3f, sun: vec3f, nrm: vec3f, variance: f32, radius: f32, nView: f32, nLight: f32, through: bool, count: u32) -> f32 {
  if (radius <= 0.0) { return clr_slope_response(view, sun, nrm, variance, nView, nLight, through); }
  let east = clr_ortho_u(sun);
  let north = cross(sun, east);
  let cap = 2.0 * sin(0.5 * radius) * sin(0.5 * radius);
  var sum = 0.0;
  for (var i = 0u; i < count; i++) {
    let z = cap * (f32(i) + 0.5) / f32(count);
    let phi = CLR_PI * (3.0 - sqrt(5.0)) * f32(i);
    let light = sun * (1.0 - z) + sqrt(z * (2.0 - z)) * (cos(phi) * east + sin(phi) * north);
    sum += clr_slope_response(view, light, nrm, variance, nView, nLight, through);
  }
  return sum * (2.0 / (2.0 - cap)) / f32(count);
}
