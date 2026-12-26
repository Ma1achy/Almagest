// #import ./bindings.wgsl

// Band fluxes for sky sources: K-corrected galaxy SEDs with IGM attenuation, and stellar Planck colours.
// Future O stage: scene (to be replaced by the Band Registry LUTs, track S).

// Madau (1995) / Inoue et al. (2014) intergalactic neutral hydrogen Lyman-series & Lyman-limit transmission
fn madau_igm_transmission(lam_obs_um: f32, z_gal: f32) -> f32 {
  if (z_gal <= 0.05) {
    return 1.0;
  }
  let lam_rest = lam_obs_um / (1.0 + z_gal);
  if (lam_rest >= 0.1216) {
    return 1.0;
  }
  var tau_igm = 0.0;
  // Lyman-alpha forest blanketing (912 A < lam_rest < 1216 A)
  let zp1_lya = max(lam_obs_um / 0.121567, 1.0);
  tau_igm = tau_igm + 0.0036 * pow(zp1_lya, 3.46);
  if (lam_rest < 0.10257) {
    let zp1_lyb = max(lam_obs_um / 0.102572, 1.0);
    tau_igm = tau_igm + 0.0017 * pow(zp1_lyb, 3.46);
  }
  // Photoelectric Lyman-limit continuum break (lam_rest < 912 A -> Lyman-break dropout!)
  if (lam_rest < 0.09118) {
    let xc = max(lam_obs_um / 0.091175, 1.0);
    let xm = 1.0 + z_gal;
    tau_igm = tau_igm + 0.25 * pow(xc, 3.0) * (pow(xm, 0.46) - pow(xc, 0.46)) + 1.85 * pow(xm / 2.5, 2.2);
  }
  return exp(-min(tau_igm, 18.0));
}

fn eval_galaxy_sed_at_band(z_gal: f32, sed_kind: u32, lam_obs_um: f32) -> f32 {
  let lam_rest = lam_obs_um / max(1.0 + z_gal, 1.0);
  let igm = madau_igm_transmission(lam_obs_um, z_gal);
  if (igm <= 1e-5 || lam_rest < 0.075) {
    return 0.0;
  }
  var f_sed = 0.0;
  if (sed_kind == 0u) {
    // Passive early-type / elliptical (10 Gyr SSP: steep 4000 A break & NUV - r ~ 5.8 mag -> ~0.004x in UV!)
    if (lam_rest < 0.37) {
      let uv_t = clamp((lam_rest - 0.16) / 0.21, 0.0, 1.0);
      f_sed = 0.0018 + 0.042 * pow(uv_t, 2.6);
    } else if (lam_rest < 0.46) {
      f_sed = mix(0.044, 0.58, smoothstep(0.37, 0.45, lam_rest));
    } else if (lam_rest < 1.30) {
      f_sed = 0.58 + 0.82 * smoothstep(0.46, 1.15, lam_rest);
    } else {
      f_sed = 1.40 * pow(1.30 / max(lam_rest, 1.30), 1.45);
    }
  } else if (sed_kind == 1u) {
    // Intermediate dust-reddened spiral (Calzetti-attenuated UV, warm-white optical, DL07 PAH MIR)
    if (lam_rest < 0.37) {
      f_sed = 0.22 + 0.34 * smoothstep(0.13, 0.36, lam_rest);
    } else if (lam_rest < 1.4) {
      f_sed = 0.62 + 0.46 * smoothstep(0.37, 0.85, lam_rest);
    } else if (lam_rest < 4.5) {
      f_sed = 1.05 * pow(1.4 / lam_rest, 1.15);
    } else {
      let pah_peak = 0.85 * exp(-pow((lam_rest - 8.5) / 3.2, 2.0));
      f_sed = 0.34 + pah_peak + 0.35 * smoothstep(12.0, 24.0, lam_rest);
    }
  } else {
    // Star-forming late-type / dwarf (strong UV continuum + moderate Balmer/[O III], Calzetti E(B-V)~0.15)
    if (lam_rest < 0.42) {
      f_sed = 0.68 + 0.24 * smoothstep(0.14, 0.38, lam_rest);
    } else if (lam_rest < 2.5) {
      let ha_boost = 0.26 * exp(-pow((lam_rest - 0.656) / 0.055, 2.0));
      let oiii_boost = 0.22 * exp(-pow((lam_rest - 0.501) / 0.042, 2.0));
      f_sed = 0.78 * pow(0.42 / lam_rest, 0.62) + ha_boost + oiii_boost;
    } else {
      f_sed = 0.38 + 0.95 * smoothstep(4.5, 16.0, lam_rest);
    }
  }
  return f_sed * igm;
}

fn k_corrected_3band_rgb(z_gal: f32, sed_kind: u32) -> vec3<f32> {
  let lams = u_sky.band_lambdas_mode.xyz;
  return vec3<f32>(
    eval_galaxy_sed_at_band(z_gal, sed_kind, max(lams.x, 0.11)),
    eval_galaxy_sed_at_band(z_gal, sed_kind, max(lams.y, 0.11)),
    eval_galaxy_sed_at_band(z_gal, sed_kind, max(lams.z, 0.11)),
  );
}
