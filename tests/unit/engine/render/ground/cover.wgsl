// #import ../../../core/physics/matter/hapke.wgsl
// #import ../../../core/physics/light/fresnel.wgsl
// #import ../shaders/phase.wgsl
// #import ../shaders/srgb.wgsl
// #import ./stones.wgsl

const PI = 3.14159265;

// source: Jensen et al. 1999; Lekner & Dorf 1988, internal reflection darkening by water film (r_e = 0.066, r_i = 0.47)
fn wet_film_albedo(albedo: vec3f, wet: f32) -> vec3f {
  let r_e = 0.066;
  let r_i = 0.47;
  let wet_col = ((1.0 - r_e) * (1.0 - r_i) * albedo) / max(vec3f(1.0) - r_i * albedo, vec3f(0.08));
  return mix(albedo, wet_col, clamp(wet, 0.0, 1.0));
}

// source: photo-real/src/draw.rs (matte), Fujii energy-conserving Oren-Nayar rough diffuse
fn oren_nayar(n: vec3f, l: vec3f, v: vec3f, sigma: f32) -> f32 {
  let nl = max(dot(n, l), 0.0);
  if (nl <= 0.0) { return 0.0; }
  let nv = max(dot(n, v), 1e-3);
  let s = dot(l, v) - nl * nv;
  let t = select(1.0, max(nl, nv), s > 0.0);
  let k = 1.0 / (PI + (1.5707963 - 0.6666667) * sigma);
  return nl * max(1.0 + sigma * s / max(t, 1e-3), 0.0) * k;
}

// source: GGX microfacet specular (Walter et al. 2007)
fn ggx_specular(n: vec3f, l: vec3f, v: vec3f, rough: f32, ior: f32) -> f32 {
  let nl = max(dot(n, l), 0.0);
  let nv = max(dot(n, v), 1e-3);
  if (nl <= 0.0) { return 0.0; }
  let h = normalize(l + v);
  let nh = max(dot(n, h), 0.0);
  let vh = max(dot(v, h), 0.0);
  let a = max(rough * rough, 0.015);
  let a2 = a * a;
  let d_den = nh * nh * (a2 - 1.0) + 1.0;
  let d = a2 / max(PI * d_den * d_den, 1e-6);
  let f = fresnel(vh, ior);
  let k = (rough + 1.0) * (rough + 1.0) * 0.125;
  let g = (nl / (nl * (1.0 - k) + k)) * (nv / (nv * (1.0 - k) + k));
  return d * f * g / max(4.0 * nv, 1e-3);
}

// source: Deliot & Belcour 2023, footprint-stable stochastic micro-facet glints for snow, quartz sand, and wet gravel
fn micro_glint(world_p: vec3f, n: vec3f, l: vec3f, v: vec3f, fp_m: f32, strength: f32, seed: u32) -> f32 {
  if (strength <= 0.005 || fp_m > 1.5) { return 0.0; }
  let nl = max(dot(n, l), 0.0);
  if (nl <= 0.02) { return 0.0; }
  let h = normalize(l + v);
  let nh = max(dot(n, h), 0.0);
  if (nh < 0.55) { return 0.0; }
  let scale = max(fp_m * 0.9, 0.012);
  let cell = vec3i(floor(world_p / scale));
  let id = g_hash(cell.x, cell.y, cell.z, seed + 733u);
  let t1 = normalize(cross(select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 0.0, 1.0), abs(n.z) < 0.9), n));
  let t2 = cross(n, t1);
  let tilt_x = g_bell(id, 1u) * 0.55;
  let tilt_y = g_bell(id, 2u) * 0.55;
  let flake_n = normalize(n + t1 * tilt_x + t2 * tilt_y);
  let align = max(dot(flake_n, h), 0.0);
  let spark = pow(align, 180.0) * smoothstep(0.55, 0.95, g_unit(id, 3u));
  let fade = smoothstep(1.5, 0.04, fp_m);
  return spark * strength * fade * nl;
}

// source: Planck law c1 = 1.191043e8 W um^4 / (m^2 sr) normalized by 1 AU solar spectral irradiance 1850 W/(m^2 um)
fn planck_glow(kelvin: f32) -> vec3f {
  if (kelvin < 550.0) { return vec3f(0.0); }
  let um = vec3f(0.610, 0.550, 0.465);
  let c2 = 14387.77;
  let x = c2 / (um * kelvin);
  let rad = 1.0 / (pow(um, vec3f(5.0)) * max(exp(min(x, vec3f(60.0))) - vec3f(1.0), vec3f(1e-6)));
  return rad * 6.438e4;
}

fn sky_radiance(ray_d: vec3f, up: vec3f) -> vec3f {
  let air_h = cfg.skyZenith.w;
  let sun_c = clamp(dot(ray_d, cfg.sunDir.xyz), -1.0, 1.0);
  let sun_ang = acos(sun_c);
  let sun_r = max(cfg.sunDir.w, 0.00465);
  var sun_disc = vec3f(0.0);
  if (sun_ang < sun_r * 1.6) {
    let disc = 1.0 - smoothstep(sun_r * 0.85, sun_r * 1.25, sun_ang);
    sun_disc = cfg.sunFlux.rgb * disc * 18.0;
  }
  if (air_h <= 0.0) { return sun_disc; }

  if (!is_sphere() && sd_has_air()) {
    return sd_air_heaven(ray_d) + sun_disc;
  }

  let eye_alt = world_altitude(cfg.eyeM.xyz);
  if (is_sphere() && eye_alt > air_h * 4.0) {
    let r_m = cfg.eyeM.w;
    let t_ca = max(-dot(cfg.eyeM.xyz, ray_d), 0.0);
    let p_ca = cfg.eyeM.xyz + ray_d * t_ca;
    let h_min = length(p_ca) - r_m;
    if (h_min > -air_h * 0.5 && h_min < air_h * 14.0) {
      let n_ca = normalize(p_ca);
      let day = smoothstep(-0.18, 0.25, dot(n_ca, cfg.sunDir.xyz));
      let h_cl = max(h_min, 0.0);
      let chord_r = sqrt(6.2831853 * r_m * air_h) * exp(-h_cl / air_h);
      let hm = max(cfg.mie.w, 200.0);
      let chord_m = sqrt(6.2831853 * r_m * hm) * exp(-h_cl / hm);
      let tau = cfg.rayleigh.rgb * chord_r + cfg.mie.rgb * chord_m;
      let limb_thru = exp(-tau);
      let pr = 0.0596831 * (1.0 + sun_c * sun_c);
      let pm = phase_cs(sun_c, cfg.rayleigh.w);
      let limb_col = (cfg.skyHorizon.rgb * 1.25 + cfg.sunFlux.rgb * (cfg.rayleigh.rgb * pr * 2400.0 + cfg.mie.rgb * pm * 450.0)) * day;
      return sun_disc * limb_thru + limb_col * (vec3f(1.0) - limb_thru);
    }
    return sun_disc;
  }

  let day_eye = select(1.0, smoothstep(-0.14, 0.20, dot(up, cfg.sunDir.xyz)), is_sphere());
  let alt_thin = exp(-clamp(eye_alt, 0.0, 40000.0) / max(air_h, 1.0) * 0.45);
  let mu = max(dot(ray_d, up), 0.0);
  let horizon_t = pow(1.0 - mu, 3.0);
  let horiz_glow = pow(1.0 - mu, 10.0);
  var col = mix(cfg.skyZenith.rgb * alt_thin, cfg.skyHorizon.rgb * (0.45 + 0.55 * alt_thin), horizon_t);
  let pr = 0.0596831 * (1.0 + sun_c * sun_c);
  let pm = phase_cs(sun_c, cfg.rayleigh.w);
  let dust_haze = mix(cfg.skyHorizon.rgb, cfg.ambientBounce.rgb * 1.45 + cfg.skyHorizon.rgb * 0.45, clamp(cfg.mie.x * 2.4e4, 0.0, 0.75));
  col = mix(col, dust_haze, horiz_glow * 0.55);
  col += cfg.sunFlux.rgb * (cfg.rayleigh.rgb * pr * 1200.0 + cfg.mie.rgb * pm * 340.0) * (0.25 + 0.75 * horizon_t);
  return col * day_eye + sun_disc;
}

struct Aerial { thru: vec3f, inscatter: vec3f }

fn exp_column_m(alt_a: f32, alt_b: f32, dist_m: f32, scale_h: f32) -> f32 {
  let lo = max(min(alt_a, alt_b), 0.0);
  let hi = max(max(alt_a, alt_b), lo);
  let dh = (hi - lo) / max(scale_h, 1.0);
  let base = exp(-min(lo / max(scale_h, 1.0), 60.0));
  let factor = select((1.0 - exp(-min(dh, 60.0))) / dh, 1.0 - 0.5 * dh, dh < 1e-3);
  return base * dist_m * factor;
}

fn aerial_perspective(eye_m: vec3f, ray_d: vec3f, dist_m: f32, up: vec3f) -> Aerial {
  let air_h = cfg.skyZenith.w;
  if (air_h <= 0.0 || dist_m <= 0.0) {
    return Aerial(vec3f(1.0), vec3f(0.0));
  }
  if (!is_sphere() && sd_has_air()) {
    let a = sd_air_aerial(max(eye_m.z, 0.0), ray_d, dist_m);
    return Aerial(a[0], a[1]);
  }
  let hit_p = eye_m + ray_d * dist_m;
  let alt0 = max(world_altitude(eye_m), 0.0);
  let alt1 = max(world_altitude(hit_p), 0.0);
  let hm = max(cfg.mie.w, 200.0);
  var col_r = exp_column_m(alt0, alt1, dist_m, air_h);
  var col_m = exp_column_m(alt0, alt1, dist_m, hm);
  if (is_sphere()) {
    let up_hit = normalize(hit_p);
    let mu_v = max(abs(dot(ray_d, up_hit)), 0.08);
    let cap_r = (air_h / mu_v) * exp(-min(alt1 / air_h, 40.0));
    let cap_m = (hm / mu_v) * exp(-min(alt1 / hm, 40.0));
    col_r = min(col_r, cap_r * 1.4);
    col_m = min(col_m, cap_m * 1.4);
  }
  let ext_r = cfg.rayleigh.rgb * max(col_r, 0.0);
  let ext_m = (cfg.mie.rgb + vec3f(cfg.skyHorizon.w * 0.14)) * max(col_m, 0.0);
  let thru = exp(-(ext_r + ext_m));
  let sun_c = clamp(dot(ray_d, cfg.sunDir.xyz), -1.0, 1.0);
  let pr = 0.0596831 * (1.0 + sun_c * sun_c);
  let pm = phase_cs(sun_c, cfg.rayleigh.w);
  let total_ext = max(ext_r + ext_m, vec3f(1e-6));
  let scatter = (cfg.rayleigh.rgb * max(col_r, 0.0) * pr + cfg.mie.rgb * max(col_m, 0.0) * pm) / total_ext;
  let up_loc = select(up, normalize(hit_p), is_sphere());
  let day_hit = select(1.0, smoothstep(-0.15, 0.22, dot(up_loc, cfg.sunDir.xyz)), is_sphere());
  let horiz_tint = mix(cfg.skyHorizon.rgb, cfg.ambientBounce.rgb * 1.4 + cfg.skyHorizon.rgb * 0.5, clamp(cfg.mie.x * 2.2e4, 0.0, 0.65));
  let haze_col = (cfg.sunFlux.rgb * scatter * 1.4 + mix(horiz_tint, cfg.skyZenith.rgb, 0.25) * 0.55) * day_hit;
  return Aerial(thru, haze_col * (vec3f(1.0) - thru));
}

struct SurfaceLook {
  albedo: vec3f,
  rough: f32,
  ior: f32,
  glow: vec3f,
  wet: f32,
  snow: f32,
  rock: f32,
  ao: f32,
  glint: f32,
}

fn shade_cover(
  world_p: vec3f,
  normal: vec3f,
  page: PageData,
  relief: ReliefEval,
  cliff: CliffFace,
  bank: BankEval,
  fp_m: f32,
) -> SurfaceLook {
  let seed = cfg.atlasInfo.w;
  let up = world_up(world_p);
  let cos_up = clamp(dot(normal, up), 0.0, 1.0);
  let slope = sqrt(max(1.0 - cos_up * cos_up, 0.0)) / max(cos_up, 0.04);
  let alt_m = world_altitude(world_p);
  let p3 = select(vec3f(world_p.x, world_p.y, alt_m), world_p, is_sphere());
  let p_flat = select(vec3f(world_p.x, world_p.y, 0.5), world_p, is_sphere());

  // source: photo-real/src/valley.rs (Valley::at) & noise.rs (grain)
  let tone = pr_fbm(p_flat * (1.0 / 3.0), 0.68, fp_m / 3.0, seed + 12u);
  let speck = pr_grain(p_flat, 0.7, fp_m, seed + 35u);
  let wide = pr_gn(p_flat * (1.0 / 45.0), seed + 13u) + 0.5 * pr_gn(p_flat * (1.0 / 14.0), seed + 14u);
  let smooth_sand = clamp(cfg.sandParams.z * (1.0 - page.rock), 0.0, 1.0);

  if (page.albedo_w > 0.95) {
    var baked_col = page.albedo_rgb;
    let is_smooth_sand = (page.turf < 0.02 && page.rock < 0.02 && page.snow < 0.02 && page.ice < 0.02 && page.scree < 0.02 && page.rubble < 0.01 && cfg.lavaParams.x < 0.05 && page.water_depth_m < 0.05);
    let detail_band = smoothstep(page.texel_m * 3.0, page.texel_m * 0.45, fp_m);
    let micro_big = clamp(max(page.texel_m * 2.2, fp_m * 4.2), 0.12, 48.0);
    let micro_grain = pr_grain(p_flat, micro_big, fp_m, seed + 35u);
    let rock_w_b = clamp(page.rock, 0.0, 1.0);
    if (rock_w_b > 0.02 && cfg.rockBeds.y > 0.001) {
      let cliff_mod = clamp(1.0 + 0.24 * cliff.bed_tone - 0.42 * cliff.crack - 0.35 * cliff.runoff, 0.28, 1.45);
      baked_col *= mix(1.0, cliff_mod, rock_w_b);
    }
    if (page.water_depth_m < 0.08) {
      if (page.turf > 0.04) {
        // source: planet-land-2/planet-surfaces/colour.ts (clump, tufts, dry grass, bare soil patches)
        let veg_fade = smoothstep(42.0, 4.0, fp_m);
        let veg_l = clamp(max(page.texel_m * 2.6, fp_m * 5.0), 0.35, 56.0);
        let veg_m = pr_fbm(p_flat / veg_l, 0.72, fp_m / veg_l, seed + 61u);
        let veg_g = pr_grain(p_flat, clamp(max(page.texel_m * 1.8, fp_m * 3.8), 0.14, 32.0), fp_m, seed + 64u);
        let veg_v = (0.28 * veg_m + 0.44 * veg_g) * max(detail_band, veg_fade * 0.85) * page.turf;
        baked_col *= clamp(1.0 + veg_v, 0.48, 1.52);
        let dry_w = smoothstep(0.05, 0.36, veg_v) * 0.32 * page.turf;
        let soil_w = smoothstep(0.06, 0.36, -veg_v) * 0.30 * page.turf;
        baked_col = mix(baked_col, cfg.turfColor.rgb, dry_w);
        baked_col = mix(baked_col, baked_col * 0.58 + cfg.soilBase.rgb * 0.16, soil_w);
      }
      if (!is_smooth_sand && cfg.lavaParams.x < 0.05) {
        let non_veg = clamp(1.0 - page.turf * 0.75, 0.2, 1.0);
        let rock_fade = max(detail_band, smoothstep(32.0, 3.0, fp_m) * 0.65);
        baked_col *= clamp(1.0 + 0.34 * micro_grain * rock_fade * non_veg * (1.0 - 0.72 * page.snow), 0.50, 1.50);
      }
      if (cfg.lavaParams.x > 0.05 && detail_band > 0.01) {
        // source: planet-land-2/planet-surfaces/colour.ts (lava): vesicular basalt micro-grain and dark cooling cracks
        let cw = vec2f(g_gn2(p_flat.xy / 3.2, seed + 66u), g_gn2(p_flat.xy / 3.2 + vec2f(4.1, 9.2), seed + 67u)) * 0.35;
        let cell = g_cell2(p_flat.xy / 1.15 + cw, 0.85, seed + 68u);
        let w_crk = g_shows(0.55, fp_m) * detail_band;
        let crk = (1.0 - smoothstep(0.0, max(0.04, fp_m * 0.8), cell.edge)) * w_crk;
        baked_col *= clamp(1.0 + 0.28 * micro_grain * detail_band - 0.48 * crk, 0.25, 1.45);
      }
    }
    if (page.snow > 0.02 && page.snow < 0.96 && !is_sphere()) {
      // source: planet-land-2/planet-surfaces/colour.ts (snow = smooth(1.05, 0.6, tan)), pixel-rate snow shedding on steep ribs
      let page_slope = length(page.grad_xy);
      let steep_delta = slope - page_slope;
      let strip_rock = smoothstep(0.08, 0.48, steep_delta + 0.14 * micro_grain) * smoothstep(0.55, 0.95, slope) * (1.0 - page.snow * 0.65);
      let shelf_snow = smoothstep(0.08, 0.42, -steep_delta - 0.10 * micro_grain) * (1.0 - smoothstep(0.45, 0.80, slope)) * page.snow;
      baked_col = mix(baked_col, cfg.rockSecondary.rgb * clamp(0.82 + 0.32 * micro_grain, 0.45, 1.25), strip_rock * 0.72);
      baked_col = mix(baked_col, cfg.snowColor.rgb, shelf_snow * 0.45);
    }
    if (page.ice > 0.08) {
      // source: planet-land-2/planet-surfaces/colour.ts (blueIce on steep crevasse walls)
      let blue_w = 0.28 * smoothstep(0.28, 0.72, slope) * page.ice;
      baked_col = mix(baked_col, cfg.iceColor.rgb, blue_w);
    }
    var baked_rough2 = max(page.extra_rough * page.extra_rough, 0.015) + relief.lost_slope2;
    if (cfg.lavaParams.x > 0.05) {
      baked_rough2 = max(baked_rough2, 0.28 * 0.28 + 0.14 * detail_band * abs(micro_grain));
    }
    let baked_wet = clamp(max(page.wet, smoothstep(0.05, 0.45, page.water_depth_m)), 0.0, 1.0);
    if (page.water_depth_m > 0.08) {
      let river_w = smoothstep(0.08, 0.45, page.water_depth_m);
      baked_rough2 = mix(baked_rough2, cfg.waterColor.w * cfg.waterColor.w, river_w);
    } else if (baked_wet > 0.02 && cfg.lavaParams.x < 0.05) {
      baked_col = wet_film_albedo(baked_col, baked_wet * (1.0 - page.snow));
      baked_rough2 = mix(baked_rough2, 0.16 * 0.16, baked_wet * (1.0 - page.snow));
    }
    var baked_glow = vec3f(0.0);
    if (page.glow_t > 0.005) {
      baked_glow = planck_glow(500.0 + page.glow_t * 1500.0) * 0.93;
    }
    let baked_snow = clamp(page.snow, 0.0, 1.0);
    let baked_glint = max(baked_snow * 0.45, max(select(0.0, 0.25, is_smooth_sand), baked_wet * 0.35));
    let baked_ao = min(bank.contact_ao, page.sky_ao);
    let baked_ior = mix(mix(1.48, 1.333, baked_wet), 1.31, max(baked_snow * 0.5, page.ice));
    return SurfaceLook(
      clamp(baked_col, vec3f(0.003), vec3f(0.985)),
      clamp(sqrt(max(baked_rough2, 0.002)), 0.04, 0.99),
      baked_ior,
      baked_glow,
      baked_wet,
      baked_snow,
      rock_w_b,
      baked_ao,
      baked_glint,
    );
  }

  let soil_lo = cfg.soilBase.rgb * 0.72;
  let soil_hi = cfg.soilBase.rgb * 1.18;
  var base_col = mix(soil_lo, soil_hi, clamp(0.5 + 0.5 * tone + 0.35 * wide, 0.0, 1.0));
  var rough2 = cfg.soilBase.w * cfg.soilBase.w;
  var glint_w = 0.0;

  let tal = clamp(max(page.scree, smoothstep(cfg.soilAlt.w, cfg.soilAlt.w + 0.30, slope) * (1.0 - cfg.sandParams.z)), 0.0, 1.0);
  let part = pr_gn(vec3f(p_flat.x / 33.0, p_flat.y / 36.0, 0.5), seed + 28u) + 0.5 * pr_gn(vec3f(p_flat.x / 12.0, p_flat.y / 13.0, 0.5), seed + 29u);
  let scree_lo = cfg.soilAlt.rgb * 0.64;
  let scree_hi = cfg.soilAlt.rgb * 1.22;
  var scree_col = mix(scree_lo, scree_hi, clamp(0.45 + 0.6 * part + 0.35 * tone, 0.0, 1.0));
  let kin = pr_sm(0.0, 0.5, pr_gn(vec3f(p_flat.x / 190.0, p_flat.y / 230.0, 0.5), seed + 36u) + 0.25 * part);
  scree_col = mix(scree_col, vec3f(0.245, 0.208, 0.163) * (1.0 + 0.4 * tone), 0.6 * kin);
  base_col = mix(base_col, scree_col, clamp(tal * 1.5 - 0.35 + 0.6 * tone, 0.0, 1.0));

  if (cfg.sandParams.z > 0.01) {
    let sand_w = cfg.sandParams.z * (1.0 - smoothstep(cfg.rockSlope.x, cfg.rockSlope.y, slope));
    let sand_col = cfg.sandColor.rgb * (1.0 + 0.08 * tone + 0.05 * relief.ripple_phase + 0.04 * speck);
    base_col = mix(base_col, sand_col, sand_w);
    rough2 = mix(rough2, cfg.sandParams.w * cfg.sandParams.w, sand_w);
    glint_w = max(glint_w, sand_w * 0.35);
  }

  let turf_w = clamp(max(page.turf, cfg.turfColor.w * (1.0 - smoothstep(0.28, 0.65, slope)) * (1.0 - tal * 0.85)), 0.0, 1.0);
  if (turf_w > 0.01) {
    let turf_col = mix(cfg.turfColor.rgb, cfg.turfGreen.rgb, clamp(0.35 + 1.2 * tone + 0.5 * wide, 0.0, 1.0)) * (1.0 + 0.5 * speck);
    base_col = mix(base_col, turf_col, 0.88 * turf_w);
    rough2 = mix(rough2, 0.78 * 0.78, turf_w);
  }

  base_col = mix(base_col, vec3f(0.115, 0.095, 0.070) * (1.0 + 0.5 * tone), 0.75 * page.runoff);
  base_col *= 1.0 + 0.55 * speck * (0.55 + 0.45 * tal) * (1.0 - 0.90 * smooth_sand);

  if (bank.fine_share > 0.01) {
    base_col = mix(base_col, base_col * 0.86 + vec3f(0.03, 0.026, 0.02), bank.fine_share * (1.0 - page.snow));
  }
  if (bank.far_cover > 0.005) {
    let mean_stone = mix(stone_color_a().rgb, stone_color_b().rgb, 0.14);
    let clast_tone = 1.0 + 0.62 * speck * bank.far_cover;
    base_col = mix(base_col, mean_stone * clast_tone, bank.far_cover * 0.68);
    rough2 += bank.far_slope2;
  }

  let rock_w = clamp(max(page.rock, smoothstep(cfg.rockSlope.x, cfg.rockSlope.y, slope)), 0.0, 1.0);
  if (rock_w > 0.01 && sd_wall_count() == 0u) {
    let b_col = select(select(mix(cfg.rockWeathered.rgb, cfg.rockSecondary.rgb, 0.52), mix(cfg.rockWeathered.rgb, cfg.rockSecondary.rgb, 0.22), cliff.kind < 1.5), cfg.rockWeathered.rgb, cliff.kind < 0.5);
    var r_col = b_col * (1.0 + 0.14 * cliff.bed_tone);
    let warm = cliff.bed_warm * 0.045;
    r_col = vec3f(r_col.r * (1.0 + warm), r_col.g, r_col.b * (1.0 - 1.5 * warm));
    let m_drift = pr_fbm(p3 * 0.16, 0.62, fp_m * 0.16, seed + 61u);
    r_col *= 1.0 + 0.28 * m_drift;
    let grey = vec3f(rec709_luma(r_col) * 0.97);
    r_col = mix(r_col, grey, 0.25 * (1.0 - cliff.fresh));
    let o_var = clamp(0.5 + 0.85 * pr_fbm(p3 * 0.11, 0.6, fp_m * 0.11, seed + 62u), 0.0, 1.0);
    r_col = mix(r_col, mix(cfg.rockFresh.rgb, cfg.rockFresh.rgb * vec3f(1.02, 0.80, 0.54), o_var), 0.72 * cliff.fresh);
    r_col = mix(r_col, vec3f(0.30, 0.165, 0.085), 0.50 * cliff.rust);
    r_col = mix(r_col, cfg.rockStain.rgb, 0.72 * cliff.runoff);
    let lic_m = smoothstep(0.08, 0.58, pr_fbm(p3 * 0.9, 0.7, fp_m * 0.9, seed + 63u) + 0.42 * cliff.lichen - 0.18) * cliff.lichen;
    r_col = mix(r_col, cfg.rockStain.rgb * 1.45, 0.48 * lic_m);
    r_col *= 1.0 - 0.40 * cliff.crack;
    base_col = mix(base_col, r_col, rock_w);
    let r_rough = mix(cfg.rockWeathered.w, cfg.rockFresh.w, cliff.fresh);
    rough2 = mix(rough2, r_rough * r_rough, rock_w);
  }

  var glow = vec3f(0.0);
  if (cfg.lavaParams.x > 0.01) {
    let lava_w = cfg.lavaParams.x;
    // source: planet-land-2/planet-surfaces/render.ts (lava): dark basalt crust with silvery glass sheen on ropes and rusty weathered rubble
    let old_w = clamp(page.rubble * 1.3, 0.0, 1.0);
    let glass = clamp(1.0 - 2.0 * page.rubble, 0.0, 1.0) * clamp(0.55 + 0.45 * pr_gn(p3 / 3.0, seed + 55u) + 0.35 * pr_gn(p3 / 17.0, seed + 56u), 0.0, 1.0);
    var crust_col = cfg.rockWeathered.rgb;
    crust_col = mix(crust_col, vec3f(0.24, 0.12, 0.07), (0.02 + 0.08 * old_w) * clamp(0.4 + 0.6 * pr_gn(p3 / 6.0, seed + 57u), 0.0, 1.0));
    crust_col = mix(crust_col, vec3f(0.22, 0.21, 0.19), 0.18 * glass);
    crust_col *= 1.0 + 0.18 * tone + 0.16 * page.scree;
    crust_col *= 1.0 - 0.45 * page.wet;
    let plain_w = lava_w * (1.0 - 0.82 * rock_w);
    base_col = mix(base_col, crust_col, plain_w);
    let t_k = cfg.lavaParams.y * (0.86 + 0.16 * pr_gn(p3 * 0.35, seed + 66u));
    glow = planck_glow(t_k) * relief.lava_crack * 0.85;
    rough2 = mix(rough2, mix(0.28, 0.66, old_w) * mix(0.28, 0.66, old_w), plain_w);
  }

  let snow_alt = smoothstep(cfg.waterLevel.w - 90.0, cfg.waterLevel.w + 130.0, alt_m);
  let snow_slope = 1.0 - smoothstep(0.32, 0.74, slope);
  let auto_snow = cfg.snowColor.w * snow_alt * snow_slope;
  let snow_field = clamp(max(page.snow, auto_snow), 0.0, 1.0);
  let melt_rim = smoothstep(0.0, 0.22, snow_field) * (1.0 - smoothstep(0.22, 0.55, snow_field));
  var wet = clamp(max(page.wet, melt_rim * 0.82), 0.0, 1.0);
  if (cfg.waterLevel.y > 0.001) {
    let shore_wet = 1.0 - smoothstep(0.0, cfg.waterLevel.y, alt_m - cfg.waterLevel.x);
    wet = max(wet, shore_wet * 0.94);
  }
  if (wet > 0.01 && cfg.lavaParams.x <= 0.01) {
    let wet_eff = wet * (1.0 - snow_field);
    base_col = wet_film_albedo(base_col, wet_eff);
    rough2 = mix(rough2, 0.15 * 0.15, wet_eff);
    glint_w = max(glint_w, wet_eff * 0.32);
  }

  if (cfg.snowParams.w > 0.01) {
    let ice_w = cfg.snowParams.w * smoothstep(0.38, 0.95, slope + 0.25 * pr_gn(p3 / 18.0, seed + 81u)) * (1.0 - 0.85 * rock_w);
    let vein = 0.82 + 0.32 * pr_fbm(p3 * 0.4, 0.65, fp_m * 0.4, seed + 82u);
    base_col = mix(base_col, cfg.iceColor.rgb * vein, ice_w);
    rough2 = mix(rough2, cfg.iceColor.w * cfg.iceColor.w, ice_w);
  }

  if (snow_field > 0.01) {
    // source: photo-real/src/valley.rs (snow_col & dirt on sun cups and thin snow edges)
    let dirt = clamp(
      0.30 + 1.2 * max(relief.snow_cup, 0.0) + 1.7 * smoothstep(0.85, 0.0, snow_field)
      + 0.8 * pr_sm(0.1, 0.5, pr_gn(vec3f(p_flat.x / 5.0, p_flat.y / 23.0, 0.5), seed + 37u)),
      0.0,
      1.0,
    );
    let snow_col = pr_snow_col(p_flat, dirt, cfg.snowColor.rgb, seed + 27u);
    base_col = mix(base_col, snow_col, smoothstep(0.02, 0.14, snow_field));
    rough2 = mix(rough2, cfg.snowParams.z * cfg.snowParams.z, snow_field);
    glint_w = max(glint_w, snow_field * 0.65);
  }

  let total_rough = clamp(sqrt(max(rough2 + relief.lost_slope2, 0.002)), 0.05, 0.99);
  let ior = mix(mix(1.48, 1.333, wet), 1.31, max(snow_field * 0.5, max(cfg.snowParams.w, page.ice)));
  if (page.albedo_w > 0.01) {
    base_col = mix(base_col, page.albedo_rgb, page.albedo_w);
  }
  return SurfaceLook(base_col, total_rough, ior, glow, wet, snow_field, rock_w, min(bank.contact_ao, page.sky_ao), glint_w);
}

fn light_surface(
  world_p: vec3f,
  normal: vec3f,
  view_dir: vec3f,
  look: SurfaceLook,
  sun_vis: f32,
  sky_open: f32,
  bounce_vis: f32,
  fp_m: f32,
) -> vec3f {
  let sun_dir = cfg.sunDir.xyz;
  let up = world_up(world_p);
  var direct = vec3f(0.0);

  let use_pr_air = !is_sphere() && sd_has_air();
  let beam_rgb = select(cfg.sunFlux.rgb, sd_air_beam(world_altitude(world_p)), use_pr_air);

  if (sun_vis > 0.0) {
    if (is_airless()) {
      let nl = max(dot(normal, sun_dir), 0.0);
      let nv = max(dot(normal, view_dir), 0.02);
      let g_ang = acos(clamp(dot(sun_dir, view_dir), -1.0, 1.0));
      let extra = relief_extra();
      let phase = hapkePhase(g_ang, max(extra.z, 0.8), max(extra.w, 0.04), 0.24, 0.45);
      let w_rgb = vec3f(hapkeW(clamp(look.albedo.r, 0.01, 0.98)), hapkeW(clamp(look.albedo.g, 0.01, 0.98)), hapkeW(clamp(look.albedo.b, 0.01, 0.98)));
      let brdf = vec3f(hapkePart(w_rgb.r, nl, nv, phase), hapkePart(w_rgb.g, nl, nv, phase), hapkePart(w_rgb.b, nl, nv, phase));
      let hide = 1.0 / (1.0 + slopesHide(max(nl, 0.01), look.rough * 0.6));
      direct = beam_rgb * sun_vis * brdf * hide * 1.15;
    } else {
      // source: photo-real/src/draw.rs (sg = 0.7 * (1 - snow)) & planet-land-2/planet-surfaces/render.ts (Lambertian on low-roughness sand/snow)
      let sg_scale = select(0.45, 0.85, sd_wall_count() > 0u);
      let sg = mix(look.rough * sg_scale, 0.0, look.snow);
      let diff = oren_nayar(normal, sun_dir, view_dir, sg);
      let spec_w = mix(0.08, 1.0, max(look.wet, max(cfg.snowParams.w * 0.65, cfg.lavaParams.x * 0.40)));
      let spec = ggx_specular(normal, sun_dir, view_dir, mix(look.rough, 0.12, look.wet), look.ior) * spec_w;
      let sparkle = micro_glint(world_p, normal, sun_dir, view_dir, fp_m, look.glint, cfg.atlasInfo.w);
      direct = beam_rgb * sun_vis * (look.albedo * diff + vec3f(spec + sparkle * 0.45));
    }
  }

  let sun_up = max(dot(up, sun_dir), 0.0);
  let day_sky = select(1.0, smoothstep(-0.14, 0.20, dot(up, sun_dir)), is_sphere());
  var sky_hemi = vec3f(0.0);
  var bounce = vec3f(0.0);
  if (use_pr_air) {
    let sky_dir = normalize(normal + up * 0.35);
    let even_sky = scene_data[5].rgb * scene_data[6].rgb;
    let dir_sky = sd_air_sky(vec3f(sky_dir.x, sky_dir.y, max(sky_dir.z, 0.06)));
    let dir_mix = select(0.15, 0.45, sd_wall_count() > 0u);
    let sky_irr = mix(even_sky, dir_sky, dir_mix);
    sky_hemi = sky_irr * sky_open * look.ao;
    let ground_lit = (beam_rgb * sun_up + even_sky * PI) * (1.0 / PI);
    // source: planet-land-2/planet-surfaces/render.ts, self-albedo interreflected bounce in shadows
    var bounce_alb = cfg.ambientBounce.rgb;
    if (sd_wall_count() == 0u) { bounce_alb = look.albedo; }
    bounce = bounce_alb * ground_lit * (0.58 * bounce_vis + 0.42 * (1.0 - sky_open) + 0.28 * max(-dot(normal, sun_dir), 0.0) * (1.0 - clamp(dot(normal, up), 0.0, 1.0))) * look.ao;
  } else {
    let sky_dir = normalize(normal + up * 0.45);
    let sky_col = mix(cfg.skyHorizon.rgb, cfg.skyZenith.rgb, clamp(dot(sky_dir, up), 0.0, 1.0));
    sky_hemi = sky_col * sky_open * look.ao * (0.42 + 0.58 * clamp(dot(normal, up), 0.0, 1.0)) * 0.52 * day_sky;
    var b_alb = cfg.ambientBounce.rgb;
    if (is_airless()) { b_alb = look.albedo; }
    bounce = b_alb * (cfg.sunFlux.rgb * sun_up * 0.19 + cfg.skyHorizon.rgb * 0.18 * day_sky) * (0.55 * bounce_vis + 0.45 * (1.0 - sky_open)) * look.ao;
  }

  var lit = direct + look.albedo * (sky_hemi + bounce) + look.glow;

  if (look.wet > 0.15 && !is_airless() && day_sky > 0.02) {
    let refl = 2.0 * dot(normal, view_dir) * normal - view_dir;
    let f = fresnel(max(dot(normal, view_dir), 0.0), look.ior);
    let env = sky_radiance(refl, up);
    lit += env * f * look.wet * sky_open * 0.72 * day_sky;
  }
  return lit;
}
