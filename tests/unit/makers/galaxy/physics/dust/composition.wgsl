// Dust composition per volume sample: one extinction curve family and one
// set of scattering optics for every mode (makers/galaxy/physics/dust/composition.ts).
// The host declares `u_dust_comp: DustComposition` and imports this file.
//
// Per channel c, X(R_V) = a_c + b_c (1 / R_V - 1 / 3.1) for the band
// extinction ratio k (exact at R_V 3.1, normalised to V so tau_V does not
// move), the single-scattering albedo and the HG asymmetry g. R_V rises from
// the diffuse value to the grain-growth value with local hydrogen density.

struct DustComposition {
  k_a: vec4f,     // xyz band k_ext at R_V 3.1
  k_b: vec4f,     // xyz d k / d (1 / R_V)
  alb_a: vec4f,
  alb_b: vec4f,
  g_a: vec4f,
  g_b: vec4f,
  rv: vec4f,      // x diffuse R_V, y dense R_V, zw log10 n_H ramp
  units: vec4f,   // x tau_V per scene unit per cm^-3, y 12+log(O/H) at R=0, z gradient per scene unit, w PAH break
  pah: vec4f,     // x q_PAH below the break, y above
}

struct DustOptics {
  r_v: f32,
  k: vec3f,       // tau_c / tau_V
  albedo: vec3f,
  g: vec3f,
}

// dtau_v: tau_V per scene unit at the sample (density times dust_field).
// Dust-to-gas (metallicity) is already in the deposited dust density
// (gas-field.ts dustToGas at deposit): do not apply it again here.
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

// PAH mass fraction (IR emission LUT axis) from the galactocentric radius in
// scene units and the ionised fraction of the sample (PAHs die in H II gas).
fn dust_q_pah(radius: f32, ionised: f32) -> f32 {
  let oh = u_dust_comp.units.y + u_dust_comp.units.z * radius;
  let x = clamp((oh - u_dust_comp.units.w + 0.1) / 0.2, 0.0, 1.0);
  return mix(u_dust_comp.pah.x, u_dust_comp.pah.y, x * x * (3.0 - 2.0 * x)) * (1.0 - clamp(ionised, 0.0, 1.0));
}
