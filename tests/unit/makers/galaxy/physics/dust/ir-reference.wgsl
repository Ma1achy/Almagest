// Dust infrared emission as a field function for the brick volume (S4,
// BRICKS.md 5.5): a voxel emits exactly the power its dust absorbs from the
// light groups, with the spectrum of Draine & Li (2007) dust heated by one
// MMP83 intensity U. Twin: makers/galaxy/physics/nebular/fields.ts dustIrEmit3.
//
// The host declares
//   vt_dust_ir: array<vec4f>  dustIrBandTable(frame bands): (log U, q_PAH) -> band L_nu per unit power, P(U=1)/H
// and imports this file.

const DUST_MASS_PER_H: f32 = 1.398e-26;
const DIR_NU: u32 = 30u;
const DIR_NQ: u32 = 7u;
const DIR_LOG_U = array<f32, 30>(-1.0, -0.823909, -0.69897, -0.522879, -0.39794, -0.30103, -0.154902, -0.09691, 0.0, 0.079181, 0.176091, 0.30103, 0.39794, 0.477121, 0.60206, 0.69897, 0.845098, 0.90309, 1.079181, 1.176091, 1.30103, 1.39794, 2.0, 2.477121, 3.0, 3.477121, 4.0, 4.477121, 5.0, 5.477121);
const DIR_Q_PAH = array<f32, 7>(0.004699999999999999, 0.011200000000000002, 0.0177, 0.025, 0.0319, 0.039, 0.0458);

struct DirAxis { i: u32, f: f32 }

fn dir_axis_u(x: f32) -> DirAxis {
  let v = clamp(x, DIR_LOG_U[0], DIR_LOG_U[DIR_NU - 1u]);
  var hi = 1u;
  while (hi < DIR_NU - 1u && DIR_LOG_U[hi] < v) { hi++; }
  return DirAxis(hi - 1u, (v - DIR_LOG_U[hi - 1u]) / (DIR_LOG_U[hi] - DIR_LOG_U[hi - 1u]));
}

fn dir_axis_q(x: f32) -> DirAxis {
  let v = clamp(x, DIR_Q_PAH[0], DIR_Q_PAH[DIR_NQ - 1u]);
  var hi = 1u;
  while (hi < DIR_NQ - 1u && DIR_Q_PAH[hi] < v) { hi++; }
  return DirAxis(hi - 1u, (v - DIR_Q_PAH[hi - 1u]) / (DIR_Q_PAH[hi] - DIR_Q_PAH[hi - 1u]));
}

// p_abs: absorbed power per gram of dust (erg s^-1 g^-1); rho_d: dust mass
// density (g per volume unit). Returns band L_nu per volume unit.
fn dust_ir_emit3(p_abs: f32, rho_d: f32, q_pah: f32) -> vec3f {
  let q = dir_axis_q(q_pah);
  let p1 = mix(vt_dust_ir[q.i].w, vt_dust_ir[q.i + 1u].w, q.f);
  let u = dir_axis_u(log2(max(p_abs * DUST_MASS_PER_H / p1, 1e-30)) * 0.30103);
  let a = mix(vt_dust_ir[u.i * DIR_NQ + q.i].xyz, vt_dust_ir[u.i * DIR_NQ + q.i + 1u].xyz, q.f);
  let b = mix(vt_dust_ir[(u.i + 1u) * DIR_NQ + q.i].xyz, vt_dust_ir[(u.i + 1u) * DIR_NQ + q.i + 1u].xyz, q.f);
  return mix(a, b, u.f) * (p_abs * rho_d);
}
