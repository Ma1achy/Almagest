// source: Extinction interpolation X(R_V) = a + b (1/R_V − 1/3.1), normalized to V.

struct DustComposition {
  k_a: vec4f,
  k_b: vec4f,
  alb_a: vec4f,
  alb_b: vec4f,
  g_a: vec4f,
  g_b: vec4f,
  rv: vec4f,
  units: vec4f,
  pah: vec4f,
}

struct DustOptics {
  r_v: f32,
  k: vec3f,
  albedo: vec3f,
  g: vec3f,
}

fn dust_r_v(dtau_v: f32) -> f32 {
  let n_h = max(dtau_v / max(u_dust_comp.units.x, 1e-20), 1e-6);
  let x = clamp((log2(n_h) * 0.30103 - u_dust_comp.rv.z) / (u_dust_comp.rv.w - u_dust_comp.rv.z), 0.0, 1.0);
  return mix(u_dust_comp.rv.x, u_dust_comp.rv.y, x * x * (3.0 - 2.0 * x));
}

fn dust_optics(dtau_v: f32) -> DustOptics {
  let r_v = dust_r_v(dtau_v);
  let d = 1.0 / r_v - 1.0 / 3.1;
  var o: DustOptics;
  o.r_v = r_v;
  o.k = max(u_dust_comp.k_a.xyz + d * u_dust_comp.k_b.xyz, vec3f(0.0));
  o.albedo = clamp(u_dust_comp.alb_a.xyz + d * u_dust_comp.alb_b.xyz, vec3f(0.0), vec3f(0.95));
  o.g = clamp(u_dust_comp.g_a.xyz + d * u_dust_comp.g_b.xyz, vec3f(-0.5), vec3f(0.92));
  return o;
}

fn dust_q_pah(radius: f32, ionised: f32) -> f32 {
  let oh = u_dust_comp.units.y + u_dust_comp.units.z * radius;
  let x = clamp((oh - u_dust_comp.units.w + 0.1) / 0.2, 0.0, 1.0);
  return mix(u_dust_comp.pah.x, u_dust_comp.pah.y, x * x * (3.0 - 2.0 * x)) * (1.0 - clamp(ionised, 0.0, 1.0));
}
