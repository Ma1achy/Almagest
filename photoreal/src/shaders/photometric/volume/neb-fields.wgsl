// Composition and nebular state as field functions for the brick volume
// (BRICKS.md 4-5, 7.4): the fill kernels read the composition, and
// `vt_emit3` calls `neb_emit3`. Twin: physics/nebular/fields.ts, identical
// arithmetic (tests/unit/neb-fields.test.ts runs this file against it).
//
// The host declares
//   vt_comp  compositionTable(): (total O/H, F*) -> gas O/H, log D/G in C, silicate w/o Fe, Fe
//            (COMP_NOH x COMP_NF rows; any indexable array, BRICKS: uniform, binding 5)
//   vt_neb   nebBandTable(frame bands): (Z, age, U) -> band f_nu per unit Hα, Hα per photon
//            (770 rows; BRICKS: uniform, binding 19)
//   u_neb    struct NebFrame { units: vec4f } (x band units per unit j_rec x weight)
// and imports this file. The smooth H II / DIG state is per system and is
// passed to neb_emit3 (BRICKS: system table row VT_SYS_NEB).

const COMP_OH0: f32 = 7.0;
const COMP_DOH: f32 = 0.05;
const COMP_NOH: u32 = 49u;
const COMP_NF: u32 = 21u;
// Jenkins (2009) F* of the sheet phases (H2, cold, warm, lifted) at PHASE_NH; ionised 0.5.
const NEB_SOLAR_OH: f32 = 8.69;

// Byler et al. (2017) grid nodes: log Z/Zsun, log age (yr), log U.
const NEB_LOG_Z = array<f32, 11>(-1.98, -1.5, -0.98, -0.58, -0.39, -0.3, -0.2, -0.1, 0.0, 0.1, 0.2);
const NEB_LOG_AGE = array<f32, 10>(5.698970004336019, 6.0, 6.301029995663981, 6.477121254719663, 6.602059991327962,
  6.698970004336019, 6.778151250383644, 6.845098040014257, 7.0, 7.301029995663981);
const NEB_LOG_U = array<f32, 7>(-4.0, -3.5, -3.0, -2.5, -2.0, -1.5, -1.0);

fn comp_fstar(n_h: f32) -> f32 {
  return clamp(0.772 + 0.461 * log2(max(n_h, 1e-4)) * 0.30103, 0.0, 1.0);
}

fn comp_at(i: u32, j: u32) -> vec4f {
  return vt_comp[i * COMP_NF + j];
}

// Bilinear in (total 12 + log O/H, F*).
fn comp_sample(oh: f32, fstar: f32) -> vec4f {
  let x = clamp((oh - COMP_OH0) / COMP_DOH, 0.0, f32(COMP_NOH - 1u));
  let y = clamp(fstar, 0.0, 1.0) * f32(COMP_NF - 1u);
  let i0 = min(u32(floor(x)), COMP_NOH - 2u);
  let j0 = min(u32(floor(y)), COMP_NF - 2u);
  let fx = x - f32(i0);
  let fy = y - f32(j0);
  return mix(mix(comp_at(i0, j0), comp_at(i0, j0 + 1u), fy), mix(comp_at(i0 + 1u, j0), comp_at(i0 + 1u, j0 + 1u), fy), fx);
}

// Dust/gas mass (x) and silicate mass fraction (y) at [alpha/Fe]: the Fe
// part scales by 10^-[alpha/Fe] exactly.
fn comp_dust(oh: f32, fstar: f32, alpha_fe: f32) -> vec2f {
  let c = comp_sample(oh, fstar);
  let carbon = exp2(c.y * 3.3219281);
  let silicate = exp2(c.z * 3.3219281) + exp2((c.w - alpha_fe) * 3.3219281);
  return vec2f(carbon + silicate, silicate / (carbon + silicate));
}

// Gas-phase 12 + log(O/H) over the sheet phases (rho: H2, cold, warm,
// lifted) and the ionised fraction; fstar holds the phases' F*.
fn comp_gas_oh(oh: f32, rho: vec4f, fstar: vec4f, x_ion: f32) -> f32 {
  let g = vec4f(comp_sample(oh, fstar.x).x, comp_sample(oh, fstar.y).x, comp_sample(oh, fstar.z).x, comp_sample(oh, fstar.w).x);
  let a = exp2((g - 12.0) * 3.3219281);
  let den = rho.x + rho.y + rho.z + rho.w;
  let neutral = select(a.z, dot(rho, a) / max(den, 1e-30), den > 0.0);
  let ionised = exp2((comp_sample(oh, 0.5).x - 12.0) * 3.3219281);
  return 12.0 + log2(mix(neutral, ionised, x_ion)) * 0.30103;
}

struct NebAxis { i: u32, f: f32 }

fn neb_axis_z(x: f32) -> NebAxis {
  let v = clamp(x, NEB_LOG_Z[0], NEB_LOG_Z[10]);
  var hi = 1u;
  while (hi < 10u && NEB_LOG_Z[hi] < v) { hi++; }
  return NebAxis(hi - 1u, (v - NEB_LOG_Z[hi - 1u]) / (NEB_LOG_Z[hi] - NEB_LOG_Z[hi - 1u]));
}

fn neb_axis_age(x: f32) -> NebAxis {
  let v = clamp(x, NEB_LOG_AGE[0], NEB_LOG_AGE[9]);
  var hi = 1u;
  while (hi < 9u && NEB_LOG_AGE[hi] < v) { hi++; }
  return NebAxis(hi - 1u, (v - NEB_LOG_AGE[hi - 1u]) / (NEB_LOG_AGE[hi] - NEB_LOG_AGE[hi - 1u]));
}

fn neb_axis_u(x: f32) -> NebAxis {
  let v = clamp(x, NEB_LOG_U[0], NEB_LOG_U[6]);
  var hi = 1u;
  while (hi < 6u && NEB_LOG_U[hi] < v) { hi++; }
  return NebAxis(hi - 1u, (v - NEB_LOG_U[hi - 1u]) / (NEB_LOG_U[hi] - NEB_LOG_U[hi - 1u]));
}

// Band weights (xyz, per unit Hα) and Hα per photon (w) at total O/H, age, log U.
fn neb_weight(oh: f32, age_yr: f32, log_u: f32) -> vec4f {
  let a = neb_axis_z(oh - NEB_SOLAR_OH);
  let b = neb_axis_age(log2(max(age_yr, 1.0)) * 0.30103);
  let c = neb_axis_u(log_u);
  var s = vec4f(0.0);
  for (var di = 0u; di < 2u; di++) {
    for (var dj = 0u; dj < 2u; dj++) {
      for (var dk = 0u; dk < 2u; dk++) {
        let w = select(1.0 - a.f, a.f, di == 1u) * select(1.0 - b.f, b.f, dj == 1u) * select(1.0 - c.f, c.f, dk == 1u);
        s += w * vt_neb[((a.i + di) * 10u + b.i + dj) * 7u + c.i + dk];
      }
    }
  }
  return s;
}

// neb = (j_rec H II smooth, j_rec DIG, x_ion, total 12 + log O/H);
// hii = (log U, age yr) of the unresolved H II remainder, then of the DIG.
fn neb_emit3(neb: vec4f, hii: vec4f) -> vec3f {
  let h = neb_weight(neb.w, hii.y, hii.x).xyz;
  let d = neb_weight(neb.w, hii.w, hii.z).xyz;
  return u_neb.units.x * (neb.x * h + neb.y * d);
}

// Chord through an H II shell prim at impact parameter b (same units as the radii).
fn neb_shell_chord(r_in: f32, r_out: f32, b: f32) -> f32 {
  return 2.0 * (sqrt(max(r_out * r_out - b * b, 0.0)) - sqrt(max(r_in * r_in - b * b, 0.0)));
}
