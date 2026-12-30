// #import ../../../../makers/land/terrain/rock-look/solid/noise.wgsl

// source: legacy rock-look/rock-look/law.ts EON matte + GGX microfacet specular
fn rock_matte_e(mu: f32, r: f32) -> f32 {
  let m = 1.0 - clamp(mu, 0.0, 1.0);
  let c1: f32 = 0.2877934;
  return (1.0 + r * m * (0.0571085 + m * (0.4918819 + m * (-0.3321814 + m * 0.0714430)))) / (1.0 + c1 * r);
}

fn rock_eon_matte(rho: vec3f, r: f32, mi: f32, mo: f32, li: f32) -> vec3f {
  let c1: f32 = 0.2877934;
  let c2: f32 = 0.0724882;
  let s = li - mi * mo;
  let st = select(s, s / max(max(mi, mo), 1e-4), s > 0.0);
  let a = 1.0 / (1.0 + c1 * r);
  let avg = a * (1.0 + c2 * r);
  let one = (rho / ROCK_PI) * (a * (1.0 + r * st));
  let again = (rho * rho * avg) / max(vec3f(0.05), vec3f(1.0) - rho * (1.0 - avg));
  let mult = max(1e-5, 1.0 - rock_matte_e(mo, r)) * max(1e-5, 1.0 - rock_matte_e(mi, r)) / max(1e-5, 1.0 - avg);
  return one + (again / ROCK_PI) * mult;
}

fn rock_ggx_spec(f0: f32, a_in: f32, n: vec3f, l: vec3f, v: vec3f) -> f32 {
  let mi = max(dot(n, l), 0.0);
  let mo = max(dot(n, v), 1e-3);
  if (mi <= 0.0) {
    return 0.0;
  }
  let hv = normalize(l + v);
  let nh = max(dot(n, hv), 0.0);
  let vh = max(dot(v, hv), 0.0);
  let a = max(0.02, a_in);
  let a2 = a * a;
  let denom = nh * nh * (a2 - 1.0) + 1.0;
  let d = a2 / (ROCK_PI * denom * denom);
  let vis = 0.5 / (mi * sqrt(mo * mo * (1.0 - a2) + a2) + mo * sqrt(mi * mi * (1.0 - a2) + a2) + 1e-6);
  let m = 1.0 - clamp(vh, 0.0, 1.0);
  let f = f0 + (1.0 - f0) * m * m * m * m * m;
  return min(d * vis * f * mi, 60.0);
}

// source: legacy rock-look/rock-look/law.ts matteAll
fn rock_eon_matte_all(rho: vec3f, r: f32, f0: f32, mo: f32) -> vec3f {
  let c1: f32 = 0.2877934;
  let c2: f32 = 0.0724882;
  let a = 1.0 / (1.0 + c1 * r);
  let avg = a * (1.0 + c2 * r);
  let e = rock_matte_e(mo, r);
  let m = 1.0 - clamp(mo, 0.0, 1.0);
  let f = f0 + (1.0 - f0) * m * m * m * m * m;
  let base = rho * e + (rho * rho * avg) / max(vec3f(0.05), vec3f(1.0) - rho * (1.0 - avg)) * (1.0 - e);
  return base * (1.0 - clamp(f, 0.0, 0.95));
}
