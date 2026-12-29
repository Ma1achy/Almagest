// #import ./splat-types.wgsl

// Recover cancellation in projections close to the optical axis.
fn precise_axis(d: vec3f, tail: vec3f, axis: vec3f, low: vec3f) -> f32 {
  let p = axis*d;
  let xy = p.x+p.y;
  let v = xy-p.x;
  let err = (p.x-(xy-v))+(p.y-v);
  return (xy+p.z) + (err + dot(fma(axis,d,-p),vec3f(1)) + dot(low,d) + dot(axis,tail));
}

@group(0) @binding(0) var<uniform> obs: ObsUniform;
@group(0) @binding(1) var<storage, read> base_splats: array<RadiativeSplat3D>;
@group(0) @binding(2) var<storage, read> residuals: array<SplatResidual>;
@group(0) @binding(3) var<storage, read> band_lut: array<vec4<f32>>;
@group(0) @binding(4) var<storage, read> lod_weights: array<f32>;
@group(0) @binding(5) var<storage, read_write> proj_prims: array<TileProjectedPrim>;
@group(0) @binding(6) var<storage, read_write> tile_bounds: array<vec4<u32>>;
@group(0) @binding(7) var<storage, read_write> tile_counts: array<atomic<u32>>;
// Per-source band flux for the gas and stellar grids.
@group(0) @binding(8) var<storage, read_write> dust_emit: array<vec4<f32>>;

@group(0) @binding(9) var<uniform> optics: CameraOpticsUniform;

// Evaluate one integrated source against the fixed detector noise in
// a resolution element. No pixel neighbours, draw order or meter history.
fn resolved_share(flux: vec3f, range2: f32) -> f32 {
  let f = obs.reserved0.y;
  let reads = optics.sampling.w;
  let signal = dot(flux, optics.conversion.xyz) * reads * obs.flux_cfg.y * f*f / max(range2, 1e-16);
  let area = max(4., optics.opt0.y*optics.opt0.y / obs.flux_cfg.x);
  let sky = (dot(optics.background.xyz, vec3f(1)) + 3.*optics.background.w*optics.background.w)
            * reads / optics.sampling.y;
  return smoothstep(3., 7., signal * inverseSqrt(max(signal + area*sky, 1e-20)));
}

const K_SDSS_R: f32 = .86012; // extinction at .6166 um over V's (spectra.ts attenuationKLambda)

fn partition_flux(emitted: vec3f, share: f32) -> mat2x3f {
  let point = emitted * share;
  return mat2x3f(point, emitted - point);
}

// The unreddened SSP supplies colours only. The V measurement already
// includes the extinction toward the Sun. Relative attenuation changes
// the colour while preserving the observed normalisation at k_V = 1.
fn catalogue_flux(scale: f32, sed: vec3f, k: vec3f, tau: f32) -> vec3f {
  return scale * sed * exp(-tau * (k - 1.));
}

fn lut_header_f32(idx: u32) -> f32 {
  return band_lut[idx / 4u][idx % 4u];
}

fn find_interval(val: f32, offset: u32, count: u32) -> vec3<f32> {
  let k_first = lut_header_f32(offset);
  let k_last = lut_header_f32(offset + count - 1u);
  let x = clamp(val, k_first, k_last);
  var hi: u32 = 1u;
  for (var i: u32 = 1u; i < count - 1u; i = i + 1u) {
    if (lut_header_f32(offset + i) <= x) {
      hi = i + 1u;
    }
  }
  let lo = hi - 1u;
  let k_lo = lut_header_f32(offset + lo);
  let k_hi = lut_header_f32(offset + hi);
  let frac = clamp((x - k_lo) / max(k_hi - k_lo, 1e-8), 0.0, 1.0);
  return vec3<f32>(f32(lo), f32(hi), frac);
}

fn eval_band_lut(offset: u32, log_amp: f32, u_vec: vec4<f32>, dust_or_neb: f32, is_dust_emit: bool, lines_only: bool) -> vec3<f32> {
  // The writer reserves -22 for zero. Dwarfs can be fainter than
  // the diffuse cutoff even when their apparent flux is significant.
  if (log_amp == -22.0) {
    return vec3<f32>(0.0);
  }
  let amp = softplus_f32(log_amp);
  if (is_dust_emit) {
    let iq = find_interval(u_vec.x, LUT_QPAH, BAND_LUT_N_QPAH);
    let iu = find_interval(u_vec.y, LUT_UMIN, BAND_LUT_N_UMIN);
    let iq0 = u32(iq.x); let iq1 = u32(iq.y); let fq = iq.z;
    let iu0 = u32(iu.x); let iu1 = u32(iu.y); let fu = iu.z;

    let off_dd = offset + BAND_LUT_HEADER_VEC4S + 2u * BAND_LUT_N_STAR;
    let off_dp = off_dd + BAND_LUT_N_DUST;

    let d00 = iq0 * BAND_LUT_N_UMIN + iu0;
    let d01 = iq0 * BAND_LUT_N_UMIN + iu1;
    let d10 = iq1 * BAND_LUT_N_UMIN + iu0;
    let d11 = iq1 * BAND_LUT_N_UMIN + iu1;

    let w00 = (1.0 - fq) * (1.0 - fu);
    let w01 = (1.0 - fq) * fu;
    let w10 = fq * (1.0 - fu);
    let w11 = fq * fu;

    let dd = w00 * band_lut[off_dd + d00].xyz + w01 * band_lut[off_dd + d01].xyz
           + w10 * band_lut[off_dd + d10].xyz + w11 * band_lut[off_dd + d11].xyz;
    let dp = w00 * band_lut[off_dp + d00].xyz + w01 * band_lut[off_dp + d01].xyz
           + w10 * band_lut[off_dp + d10].xyz + w11 * band_lut[off_dp + d11].xyz;
    let gp = clamp(dust_or_neb, 0.0, 1.0);
    return amp * mix(dd, dp, gp);
  }

  let ia = find_interval(u_vec.x, LUT_AGE, BAND_LUT_N_AGE);
  let iz = find_interval(u_vec.y, 0u, BAND_LUT_N_Z);
  let ia0 = u32(ia.x); let ia1 = u32(ia.y); let fa = ia.z;
  let iz0 = u32(iz.x); let iz1 = u32(iz.y); let fz = iz.z;

  let off_sc = offset + BAND_LUT_HEADER_VEC4S;
  let off_sn = off_sc + BAND_LUT_N_STAR;

  let s00 = iz0 * BAND_LUT_N_AGE + ia0;
  let s01 = iz0 * BAND_LUT_N_AGE + ia1;
  let s10 = iz1 * BAND_LUT_N_AGE + ia0;
  let s11 = iz1 * BAND_LUT_N_AGE + ia1;

  let w00 = (1.0 - fz) * (1.0 - fa);
  let w01 = (1.0 - fz) * fa;
  let w10 = fz * (1.0 - fa);
  let w11 = fz * fa;

  let sc = w00 * band_lut[off_sc + s00].xyz + w01 * band_lut[off_sc + s01].xyz
         + w10 * band_lut[off_sc + s10].xyz + w11 * band_lut[off_sc + s11].xyz;
  let sn = w00 * band_lut[off_sn + s00].xyz + w01 * band_lut[off_sn + s01].xyz
         + w10 * band_lut[off_sn + s10].xyz + w11 * band_lut[off_sn + s11].xyz;
  let f_neb = clamp(dust_or_neb, 0.0, 1.0);
  return amp * (select(sc, vec3f(0), lines_only) + f_neb * sn);
}

// An H II region too small to see (family 3, volume/regions-as-points.ts): the four rows of its galaxy's colour (layout.ts VtSysRows.colour) in this
// filter layer. share: high-ion lines, [N II], [S II] with [O I], and starlight, over the hydrogen light.
const FAMILY_REGION = 3u;
fn region_flux(galaxy: u32, table: u32, log_amp: f32, share: vec4f) -> vec3f {
  let row = 16u * BAND_LUT_TOTAL_VEC4S + 1u + 16u * galaxy + 4u * table; // renderer.ts REGION_LINES_AT
  let rim = vec3f(band_lut[row].w, band_lut[row + 1u].w, band_lut[row + 2u].w);
  return softplus_f32(log_amp) * (share.x * band_lut[row].xyz + band_lut[row + 1u].xyz + share.y * band_lut[row + 2u].xyz + share.z * rim + share.w * band_lut[row + 3u].xyz);
}

// Packets of a stored flow (family 2): the strengths of its spectrum's three groups, each a
// row of the band table's line block (photometric/spectra.ts flowLineRows), after the four tables.
// #flow const FAMILY_LINES = 2u;
// #flow fn line_flux(table: u32, log_amp: f32, share: vec4f) -> vec3f {
// #flow   let first = 16u * BAND_LUT_TOTAL_VEC4S + 1u + 64u; // after four galaxies' tables and their regions' rows (renderer.ts FLOW_LINES_AT)
// #flow   let row = first + (arrayLength(&band_lut) - first) / 4u * table + 3u * u32(share.w);
// #flow   return softplus_f32(log_amp) * (share.x * band_lut[row].xyz + share.y * band_lut[row + 1u].xyz + share.z * band_lut[row + 2u].xyz);
// #flow }

fn debug_archetype_color(arch: u32, comp: u32) -> vec3<f32> {
  if (arch == ARCHETYPE_FRACTAL_DUST) { return vec3<f32>(0.92, 0.28, 0.16); }
  if (arch == ARCHETYPE_HII_NEBULA) { return vec3<f32>(1.00, 0.22, 0.72); }
  if (arch == VOLUME_CLUSTER) { return vec3<f32>(0.18, 0.95, 0.56); }
  if (arch == ARCHETYPE_POINT_STAR) { return vec3<f32>(0.88, 0.96, 1.00); }
  if (arch == ARCHETYPE_AGN_OUTFLOW) { return vec3<f32>(0.30, 0.95, 1.00); }
  if (comp == 0u) { return vec3<f32>(1.00, 0.78, 0.24); }
  if (comp == 2u) { return vec3<f32>(1.00, 0.48, 0.14); }
  if (comp == 3u) { return vec3<f32>(0.16, 0.88, 0.92); }
  if (comp == 5u || comp == 8u || comp == 9u) { return vec3<f32>(0.64, 0.42, 0.96); }
  return vec3<f32>(0.24, 0.54, 1.00);
}

fn pack_tile_i16(v: i32) -> u32 {
  return u32(clamp(v, -16384, 16383) + 32768) & 0xffffu;
}

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let idx = gid.x;
  if (idx >= obs.counts_pad.x) {
    return;
  }

  // A compact primitive can still reference a culled catalogue entry.
  dust_emit[2u * idx] = vec4f(0.0);
  var w_lod = lod_weights[idx];
  // #place star_second
  if (w_lod <= 0.) {
    tile_bounds[idx] = vec4<u32>(0u, 0u, 0u, 0u);
    return;
  }

  let sp = base_splats[idx];
  // One of zero stands for all but in a fixture.
  let res = residuals[min(idx, arrayLength(&residuals) - 1u)];

  let pop_u = sp.meta_word;
  let comp = meta_component(pop_u);
  let prov = meta_provenance(pop_u);
  let flags = meta_flags(pop_u);
  let is_dust_emit = (flags & 1u) != 0u;
  let is_fg_star = (flags & 2u) != 0u;
  let is_dust_ext = (flags & 4u) != 0u;
  let hier_lvl = meta_level(pop_u);
  let archetype = meta_archetype(pop_u);

  let prov_filter = i32(obs.k_ext_flags.w);
  if (prov_filter >= 0 && i32(prov) != prov_filter) {
    tile_bounds[idx] = vec4<u32>(0u, 0u, 0u, 0u);
    return;
  }

  let present_mode = obs.counts_pad.z;
  let is_star_like = archetype == ARCHETYPE_POINT_STAR || is_fg_star;

  let pos = sp.pos + res.dpos_da.xyz;

  let log_amp = sp.log_amp + res.dpos_da.w;
  let u_vec = splat_scores(sp) + unpack_u_scores(res.du_flags.xy);
  let dust_or_neb = max(sp.dust_or_neb + res.dscale_dtau.w, 0.0);

  let debug_mode = select(0u, obs.counts_pad.w, present_mode == 1u);
  let enable_dust = obs.flux_cfg.w > 0.5 && debug_mode != 3u && debug_mode != 4u;
  let tau_v0_unw = select(0.0, max(u_vec.z, 0.0), is_dust_ext && enable_dust);

  // The tables of this source's galaxy, at its redshift: four layers each.
  let galaxy = 4u * min(sp.seed_id >> 24u, 3u) * BAND_LUT_TOTAL_VEC4S;
  let layer_lut = galaxy + u32(obs.screen_cfg.w) * BAND_LUT_TOTAL_VEC4S;
  var flux_unw_nmgy = eval_band_lut(galaxy, log_amp, u_vec, dust_or_neb, is_dust_emit, false);
  let is_region = meta_family(pop_u) == FAMILY_REGION;
  let of_galaxy = min(sp.seed_id >> 24u, 3u);
  if (is_region) { flux_unw_nmgy = region_flux(of_galaxy, 0u, log_amp, u_vec); }
  // #flow let is_lines = meta_family(pop_u) == FAMILY_LINES;
  // #flow if (is_lines) { flux_unw_nmgy = line_flux(0u, log_amp, u_vec); }
  if (debug_mode == 3u) {
    let lum = max(flux_unw_nmgy.x + flux_unw_nmgy.y + flux_unw_nmgy.z, tau_v0_unw * 1.5) * 0.35;
    // The tree level colours the march (dust-volume-march.wgsl); splats stay grey.
    flux_unw_nmgy = vec3<f32>(lum, lum, lum);
  } else if (debug_mode == 4u) {
    let lum = max(flux_unw_nmgy.x + flux_unw_nmgy.y + flux_unw_nmgy.z, max(u_vec.z, 0.0) * 1.8) * 0.35;
    flux_unw_nmgy = debug_archetype_color(archetype, comp) * lum;
  }
  let flux_obs_nmgy = flux_unw_nmgy * w_lod;

  // All filters must agree on bounds and sorted pairs, even when the
  // isolated line is too faint to survive the continuum culling threshold.
  var emitted = flux_obs_nmgy;
  if (obs.screen_cfg.w > 0.0) {
    emitted = w_lod * eval_band_lut(layer_lut, log_amp, u_vec, dust_or_neb, is_dust_emit, false);
    if (is_region) { emitted = w_lod * region_flux(of_galaxy, u32(obs.screen_cfg.w), log_amp, u_vec); }
    // #flow if (is_lines) { emitted = w_lod * line_flux(u32(obs.screen_cfg.w), log_amp, u_vec); }
  }
  // A single star's colour (near-field.ts) is an optical depth over a hot continuum; it leaves r alone.
  if (archetype == ARCHETYPE_POINT_STAR && u_vec.w > -1. && u_vec.w < 0.) { emitted *= exp(8. * u_vec.w * (obs.k_ext_flags.xyz - K_SDSS_R)); }
  // Match StellarField.catalogue. Fully resolved populations never
  // deposit their continuum, but retain the complete nebular delta.
  if (archetype == VOLUME_STELLAR && (flags & 7u) == 0u && obs.low_right.w > 0.) {
    let lines = w_lod * eval_band_lut(layer_lut, log_amp, u_vec, dust_or_neb, false, true);
    emitted = mix(emitted, lines, obs.low_right.w);
  }
  // ClusterFrame splits only the stellar continuum. Restore the line
  // share of resolved members to the parent gas, in the active band.
  if (archetype == VOLUME_CLUSTER && dust_or_neb > 0. && w_lod < 1.) {
    emitted += (1. - w_lod) * eval_band_lut(layer_lut, log_amp, u_vec, dust_or_neb, false, true);
  }
  if (!is_star_like) {
    // Per unit source area: the march multiplies by flux_cfg.y, so the deposit
    // does not depend on the camera's distance or focal length.
    dust_emit[2u * idx] = vec4<f32>(emitted, 0.0);
    tile_bounds[idx] = vec4<u32>(0u);
    return;
  }
  if (nuclear_point(pop_u)) {
    // Only the nebular delta of the nuclear SSP belongs to this gas.
    let lines = eval_band_lut(layer_lut, log_amp, u_vec, 0.35, false, true);
    dust_emit[2u * idx] = vec4f(w_lod * lines, 0.);
  }
  // Split before any frustum or tile test. Secondary filters inherit the
  // same decision, with the complement taken in their own spectral units.
  // Hipparcos has measured flux. Its luminosity is debited before
  // normalising the procedural catalogue. Return confused light to the disc.
  let measured_star = archetype == ARCHETYPE_POINT_STAR && u_vec.w <= -1.;
  var measured_share = 1.;
  if (measured_star) {
    // Hipparcos V < 6.5 mean occupancy in the four-pixel-wide cubic
    // footprint. Fade from 30 to 10 independent beams per source.
    // Apply the same detector test as for the procedural catalogue.
    let d = pos - camera_eye_world_3d(obs);
    let density = 8785. / (12.5663706 * 206264.806 * 206264.806);
    let occupancy = density * 16. * obs.flux_cfg.x;
    measured_share = (1. - smoothstep(1./30., 1./10., occupancy)) *
        resolved_share(flux_unw_nmgy, dot(d, d));
    dust_emit[2u * idx] = vec4f(emitted * (1. - measured_share), 0.);
    if (measured_share <= 0.) {
      tile_bounds[idx] = vec4u(0);
      return;
    }
  } else if (population_member(pop_u)) {
    let eye = vec3f(obs.inv_cam_r0.w, obs.inv_cam_r1.w, obs.inv_cam_r2.w)
              + obs.screen_cfg.z * obs.cam_r2.xyz;
    let delta = pos - eye;
    let parts = partition_flux(emitted, resolved_share(flux_unw_nmgy, dot(delta, delta)));
    dust_emit[2u * idx] = vec4f(parts[1], 0.);
    emitted = parts[0];
    if (all(emitted == vec3f(0))) {
      tile_bounds[idx] = vec4u(0);
      return;
    }
  }
  let max_flux_raw = max(flux_obs_nmgy.x, max(flux_obs_nmgy.y, flux_obs_nmgy.z));
  if (max_flux_raw <= 0.) {
    tile_bounds[idx] = vec4<u32>(0u, 0u, 0u, 0u);
    return;
  }

  let pan = vec3<f32>(obs.inv_cam_r0.w, obs.inv_cam_r1.w, obs.inv_cam_r2.w);
  let p_rel = pos - pan;
  let r0 = obs.cam_r0.xyz;
  let r1 = obs.cam_r1.xyz;
  let r2 = obs.cam_r2.xyz;
  var mu_v = vec3<f32>(dot(r0, p_rel), dot(r1, p_rel), dot(r2, p_rel));
  if (obs.reserved0.y > 1e5 * max(obs.screen_cfg.z-mu_v.z,obs.reserved0.z)) {
    let v = p_rel-pos;
    let subpixel = select(vec3f(0),sp.quat.xyz,is_star_like && sp.quat.w==2.);
    let tail = (pos-(p_rel-v)) + (-pan-v) - obs.low_origin.xyz + subpixel;
    mu_v.x = precise_axis(p_rel,tail,r0,obs.low_right.xyz);
    mu_v.y = precise_axis(p_rel,tail,r1,obs.low_down.xyz);
  }

  // #place star_seen
  let shift = obs.screen_cfg.z;
  let w_scr = obs.screen_cfg.x;
  let h_scr = obs.screen_cfg.y;
  let tiles_x_u = u32(obs.tile_cfg.x);
  let tiles_x_i = i32(tiles_x_u);
  let tiles_y_i = i32(u32(obs.tile_cfg.y));
  let source_area = obs.flux_cfg.y;

  // =========================================================================
  // Assign point flux before the global telescope pass.
  {
    // Differentiate the local continuum along the hot/cool SED
    // contrast through the active filters (including film layers).
    // The luminosity-weighted coefficient sums to zero per phase.
    // This leaves r and the integrated colours of each SSP intact.
    if (sp.quat.w == 2. && debug_mode == 0u) {
      let offset = layer_lut + BAND_LUT_HEADER_VEC4S;
      let iz = find_interval(u_vec.y, 0u, BAND_LUT_N_Z);
      let lo = offset + u32(iz.x) * BAND_LUT_N_AGE;
      let hi = offset + u32(iz.y) * BAND_LUT_N_AGE;
      let hot = mix(band_lut[lo].xyz, band_lut[hi].xyz, iz.z);
      let cool = mix(band_lut[lo+BAND_LUT_N_AGE-1u].xyz, band_lut[hi+BAND_LUT_N_AGE-1u].xyz, iz.z);
      let contrast = (hot - cool) / max(hot + cool, vec3f(1e-30));
      emitted *= 1. + sp.scale.x * clamp(3. * contrast, vec3f(-.9), vec3f(.9));
    }
    let depth = shift-mu_v.z;
    if (depth <= select(select(obs.reserved0.z, 1e-7, measured_star), obs.layer_cfg.z, has_layer(obs))) {
      tile_bounds[idx] = vec4u(0);
      return;
    }
    let s_eff_s = obs.reserved0.y/depth;
    let cx_px_s = obs.cam_r0.w + mu_v.x * s_eff_s;
    let cy_px_s = obs.cam_r1.w + mu_v.y * s_eff_s;
    // The LUT gives integrated flux at D_A (including the spectral
    // correction). Use the actual range for an off-axis point source.
    let slope = mu_v.xy/depth;
    let tot_2d_scale = source_area * s_eff_s * s_eff_s / (1.0 + dot(slope, slope));

    var point_flux = emitted * tot_2d_scale;
    var transmission_weight = 1.;
    if (measured_star && debug_mode == 0u) {
      // At the Sun the measured flux already includes extinction. Away
      // from the reference sightline transition to the 3D dust column.
      let sun = sp.quat.xyz;
      let eye = pan + shift * r2;
      let distance = max(length(pos - sun), 1e-7);
      transmission_weight = smoothstep(0., distance * .1, length(eye - sun));
      let sed = emitted / max(softplus_f32(log_amp) * lut_header_f32(LUT_FLUX), 1e-30);
      let range_ratio = distance / max(length(pos - eye), 1e-7);
      let scale = -sp.dust_or_neb * range_ratio * range_ratio;
      let tau = u_vec.z / 1.085736;
      let observed = catalogue_flux(scale, sed, obs.k_ext_flags.xyz, (-1. - u_vec.w) + tau);
      let intrinsic = catalogue_flux(scale * exp(tau), sed, obs.k_ext_flags.xyz, -1. - u_vec.w);
      point_flux = measured_share * mix(observed, intrinsic, transmission_weight);
    }
    // Include the corners of the separable cubic in the radial test.
    let half_width = select(2., 5.5 * obs.low_origin.w + .5, sp.quat.w == 2.);
    let ext_s = sqrt(2.) * half_width;

    if (cx_px_s + ext_s < 0.0 || cx_px_s - ext_s >= w_scr || cy_px_s + ext_s < 0.0 || cy_px_s - ext_s >= h_scr) {
      tile_bounds[idx] = vec4<u32>(0u, 0u, 0u, 0u);
      return;
    }

    // Tile boundaries are pixel edges, half a pixel before the first centre.
    let reach = half_width - .5;
    let utx0_s = i32(floor((cx_px_s - reach) / f32(TILE_SIZE_PX)));
    let utx1_s = i32(floor((cx_px_s + reach) / f32(TILE_SIZE_PX)));
    let uty0_s = i32(floor((cy_px_s - reach) / f32(TILE_SIZE_PX)));
    let uty1_s = i32(floor((cy_px_s + reach) / f32(TILE_SIZE_PX)));
    if (utx1_s < 0 || utx0_s >= tiles_x_i || uty1_s < 0 || uty0_s >= tiles_y_i) {
      tile_bounds[idx] = vec4<u32>(0u, 0u, 0u, 0u);
      return;
    }

    // Preserve the historical star counter for before/after occupancy maps.
    let prio_tag_s = 2u;
    // Projected star flags retain the v1 split level. Frame and family never enter flux_arch.
    let star_flags = flags | ((hier_lvl & 3u) << 4u) | (archetype << 6u) | ((hier_lvl >> 2u) << 9u);
    let arch_flags_s = ARCHETYPE_POINT_STAR | (star_flags << 8u);
    // Reserve two contiguous axis ranges, covering whole clipped
    // tiles. A full table just leaves the inline integral.
    var axes = vec2f(0);
    if (half_width > 16. && obs.counts_pad.x < (1u<<22u)) {
      let first = max(vec2i(utx0_s,uty0_s),vec2i(0))*16;
      let end = min(vec2i(utx1_s,uty1_s)+1,vec2i(tiles_x_i,tiles_y_i))*16;
      let count = u32(end.x-first.x+end.y-first.y);
      let head = 2u*u32(obs.tile_cfg.z);
      // Allocate in 16-pixel units. Fewer than 2^22 sources
      // times at most 1024 units cannot wrap the counter.
      if (count <= 16384u && arrayLength(&tile_counts) <= (1u<<24u)) {
        let used = atomicAdd(&tile_counts[head],count/16u);
        if (used+count/16u <= (arrayLength(&tile_counts)-head-1u)/16u) {
          let start = head+1u+16u*used;
          axes = vec2f(f32(start)-f32(first.x),f32(start+u32(end.x-first.x))-f32(first.y));
        }
      }
    }
    proj_prims[idx] = TileProjectedPrim(
      vec4<f32>(cx_px_s, cy_px_s, select(1. - transmission_weight, -obs.low_origin.w, sp.quat.w == 2.), ext_s * ext_s),
      vec4<f32>(0.0),
      vec4<f32>(0.0),
      // Axial offset (depth - shift) for the dust volume transmittance.
      vec4<f32>(axes, 0.0, -mu_v.z),
      vec4<f32>(point_flux, bitcast<f32>(arch_flags_s)),
    );

    let depth13_s = encode_view_depth13(mu_v.z,shift);
    tile_bounds[idx] = vec4<u32>(
      pack_tile_i16(utx0_s) | (pack_tile_i16(uty0_s) << 16u),
      pack_tile_i16(utx1_s) | (pack_tile_i16(uty1_s) << 16u),
      depth13_s,
      prio_tag_s | select(0u,8u,any(axes != vec2f(0))),
    );

    let ty_lo_s = max(uty0_s, 0);
    let ty_hi_s = min(uty1_s, tiles_y_i - 1);
    let tx_lo_s = max(utx0_s, 0);
    let tx_hi_s = min(utx1_s, tiles_x_i - 1);
    let slot_off_s = select(0u, 1u, prio_tag_s == 2u);
    for (var ty_s: i32 = ty_lo_s; ty_s <= ty_hi_s; ty_s = ty_s + 1) {
      let row_off_s = u32(ty_s) * tiles_x_u;
      for (var tx_s: i32 = tx_lo_s; tx_s <= tx_hi_s; tx_s = tx_s + 1) {
        atomicAdd(&tile_counts[2u * (row_off_s + u32(tx_s)) + slot_off_s], 1u);
      }
    }
    return;
  }
}
