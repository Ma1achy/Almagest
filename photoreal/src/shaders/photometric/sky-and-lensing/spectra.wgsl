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

// Planck B_nu(T_eff, lambda) + Kurucz Fe II / Mg II UV metal line-blanketing normalised at V = 0.55 um
fn planck_fnu_norm_v(teff_k: f32, lam_um: f32) -> f32 {
  let lam = clamp(lam_um, 0.09, 500.0);
  let x = clamp(14387.77 / (lam * teff_k), 0.02, 42.0);
  let xv = clamp(14387.77 / (0.55 * teff_k), 0.02, 42.0);
  let b_lam = pow(0.55 / lam, 3.0) * (exp(xv) - 1.0) / max(exp(x) - 1.0, 1e-12);
  // Kurucz UV metal line blanketing below 0.36 um for cool/solar stars (T_eff < 8500 K)
  var uv_blanket = 1.0;
  if (lam < 0.34 && teff_k < 9500.0) {
    let t_ratio = clamp(5800.0 / max(teff_k, 2800.0), 0.3, 2.5);
    let dl = (0.34 - lam) / 0.14;
    let tau_bl = 0.78 * dl * dl * pow(t_ratio, 3.2);
    uv_blanket = exp(-min(tau_bl, 18.0));
  }
  return b_lam * uv_blanket;
}

// High-Galactic-latitude Milky Way field star 3-band flux ratios (55% M/K, 35% G/F, 8.8% A, 1.2% faint hot WD/BHB)
fn star_teff_rgb_3band(u_imf: f32) -> vec4<f32> {
  var teff = 5600.0;
  var lum_mod = 1.0;
  if (u_imf < 0.55) {
    // Cool M & K dwarfs / K giants (3400 - 4650 K: golden-orange in optical, 10^-5..10^-4 in GALEX UV!)
    teff = mix(3400.0, 4650.0, u_imf / 0.55);
    lum_mod = 0.92;
  } else if (u_imf < 0.90) {
    // Solar G & F turnoff stars (5050 - 6500 K: warm ivory-yellow/white in optical, faint in NUV, ~0 in FUV)
    teff = mix(5050.0, 6500.0, (u_imf - 0.55) / 0.35);
    lum_mod = 1.08;
  } else if (u_imf < 0.988) {
    // Warm-white A / late-B stars (7100 - 9400 K)
    teff = mix(7100.0, 9400.0, (u_imf - 0.90) / 0.088);
    lum_mod = 0.95;
  } else {
    // Rare hot White Dwarfs / BHB halo stars (14500 - 23000 K: intrinsically faint in optical, visible in FUV/NUV!)
    teff = mix(14500.0, 23000.0, clamp((u_imf - 0.988) / 0.012, 0.0, 1.0));
    lum_mod = 0.18;
  }
  let lams = u_sky.band_lambdas_mode.xyz;
  let rgb = vec3<f32>(
    planck_fnu_norm_v(teff, max(lams.x, 0.11)),
    planck_fnu_norm_v(teff, max(lams.y, 0.11)),
    planck_fnu_norm_v(teff, max(lams.z, 0.11)),
  );
  return vec4<f32>(rgb, lum_mod);
}
