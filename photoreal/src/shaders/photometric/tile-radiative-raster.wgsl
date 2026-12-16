// #import ./tile-sort.wgsl
// #import ./sky-and-lensing/hash.wgsl

// Pass 5: 16x16 Shared-Memory Front-to-Back f32 3DGRT Volumetric Radiative Integrator.
//   - Subpixel flux assignment for resolved point stars (`ARCHETYPE_POINT_STAR`)
/*gas*///   - Two-point Gaussian chord integration for molecular dust
/*endgas*//*legacy://   - Flux-conserving 3-Point Gauss-Hermite front-to-back ray-chord quadrature along [t_* - dt, t_* + dt]
//     for resolved volumetric molecular dust, Stromgren H II nebulae, and AGN outflows (`log2_diam_px > 3.8`)
*///   - Multi-phase ionized gas spectral stratification (inner [O III] 5007 A cavity -> outer Ha/[N II]/[S II] wall & caps)
//   - Tier-A 3D Volumetric Dust & PDR In-Scattering: 4-tap Dual-Cascade 96x96x64 3D shadow march + intra-cloud
//     directional turbulence self-shadow + Draine (2003) 3-band albedo + Wrenninge 3-octave HG + Nubis2 powder rim!

@group(0) @binding(1) var<storage, read> proj_prims: array<TileProjectedPrim>;
@group(0) @binding(5) var<storage, read_write> fg_emission: array<vec4<f32>>;
@group(0) @binding(6) var<storage, read_write> fg_trans: array<vec4<f32>>;
@group(0) @binding(8) var t_turb3d: texture_3d<f32>;
@group(0) @binding(9) var s_turb3d: sampler;
@group(0) @binding(10) var<uniform> u_vol: VolumetricUniform;
@group(0) @binding(11) var<storage, read> splat_lights: array<SplatLightCache>;

/*gas*/@group(0) @binding(14) var t_column: texture_3d<f32>;
@group(0) @binding(13) var s_column: sampler;
// Planar slices with the spectrum of a projected column (turbulence.ts columnTile).
@group(0) @binding(18) var t_disc: texture_3d<f32>;

/*endgas*/const CHUNK_SIZE: u32 = 64u;

@group(0) @binding(15) var<uniform> optics: CameraOpticsUniform;
@group(0) @binding(16) var<uniform> plan: array<vec4f,2>;
@group(0) @binding(17) var continuum: texture_storage_2d<rgba32uint, write>;
@group(0) @binding(20) var<uniform> star_header: array<vec4f, 24>;
@group(0) @binding(21) var star_image: texture_storage_2d<rgba32uint, write>;
@group(0) @binding(22) var dust_response: texture_storage_2d<rgba32uint, write>;
// #import ./star-population.wgsl

// Evaluate the integrated star, never the brightness of a single tap.
// Use the preceding metered shutter/aperture (ISO is a display gain).
// Foreground light contributes shot noise and overlapping stars contribute
// confusion variance in one resolution element.
fn resolved_share(star: vec3f, foreground: vec3f, neighbours: vec3f) -> f32 {
  let meter = plan[0];
  let pupil = optics.exposure.x / max(meter.y, 1e-6);
  // The radiative pass precedes metering. Manual uses the requested
  // plan immediately, including on the first draw after a program edit.
  let automatic = optics.exposure.w > .5 && optics.exposure.z >= 0. &&
    (optics.exposure.w < 2.5 || optics.exposure.z > 0.) && meter.y > 0. && plan[1].x>0.;
  let dose = select(1., pupil*pupil*meter.x/optics.exposure.y, automatic);
  let reads = select(optics.sampling.w,max(plan[1].x,1.),automatic && plan[1].x>0.);
  let electrons = optics.conversion.xyz * dose * reads;
  let signal = dot(star, electrons);
  let area = max(4., optics.opt0.y*optics.opt0.y / obs.flux_cfg.x);
  let read_noise = optics.background.w;
  let sky = (dose * dot(optics.background.xyz, vec3f(1)) + 3. * read_noise * read_noise)
            * reads / optics.sampling.y;
  let confusion = dot(neighbours,electrons);
  let variance = signal + area * (sky + dot(foreground,electrons)) + confusion*confusion;
  // Smooth transition across a five-sigma catalogue limit.
  return smoothstep(3., 7., signal * inverseSqrt(max(variance,1e-20)));
}

// Detector terms of a point source, as in resolved_share: x = electrons per
// nMgy (all bands, flat in nMgy), y = background variance in electrons over
// one PSF area (sky, read noise and `foreground`), z = that area in pixels.
fn star_detector(foreground: vec3f) -> vec3f {
  let meter = plan[0];
  let pupil = optics.exposure.x / max(meter.y, 1e-6);
  let automatic = optics.exposure.w > .5 && optics.exposure.z >= 0. &&
    (optics.exposure.w < 2.5 || optics.exposure.z > 0.) && meter.y > 0. && plan[1].x>0.;
  let dose = select(1., pupil*pupil*meter.x/optics.exposure.y, automatic);
  let reads = select(optics.sampling.w,max(plan[1].x,1.),automatic && plan[1].x>0.);
  let electrons = optics.conversion.xyz * dose * reads;
  let area = max(4., optics.opt0.y*optics.opt0.y / obs.flux_cfg.x);
  let read_noise = optics.background.w;
  let sky = (dose * dot(optics.background.xyz, vec3f(1)) + 3. * read_noise * read_noise)
            * reads / optics.sampling.y;
  return vec3f(dot(electrons, vec3f(1)), area * (max(sky, 0.) + dot(max(foreground, vec3f(0)), electrons)), area);
}

// Faintest apparent magnitude (middle band) of an isolated point at three
// sigma, the lower edge of resolved_share. The march splits here and the
// sky pass draws stars down to it (end of raster_tile).
fn star_cut_mag(det: vec3f) -> f32 {
  let x = .5 * (9. + sqrt(81. + 36. * det.y));
  return clamp(22.5 - 2.5 * log(max(x / max(det.x, 1e-30), 1e-30)) / log(10.), 0., 30.);
}

// Inverse error function, single precision (Giles 2010).
fn star_erfinv(x: f32) -> f32 {
  var w = -log(max((1. - x) * (1. + x), 1e-30));
  var p: f32;
  if (w < 5.) {
    w -= 2.5;
    p = 2.81022636e-08; p = 3.43273939e-07 + p*w; p = -3.5233877e-06 + p*w; p = -4.39150654e-06 + p*w;
    p = 0.00021858087 + p*w; p = -0.00125372503 + p*w; p = -0.00417768164 + p*w; p = 0.246640727 + p*w;
    p = 1.50140941 + p*w;
  } else {
    w = sqrt(w) - 3.;
    p = -0.000200214257; p = 0.000100950558 + p*w; p = 0.00134934322 + p*w; p = -0.00367342844 + p*w;
    p = 0.00573950773 + p*w; p = -0.0076224613 + p*w; p = 0.00943887047 + p*w; p = 1.00167406 + p*w;
    p = 2.83297682 + p*w;
  }
  return p * x;
}

// Split a stellar chord's light at its own depth. Three Gauss-Hermite nodes
// along the chord (centre t, deviation sigma, distance pc per unit t)
// carry the extinction in front of them. Light of stars brighter than the
// cut goes to the resolved account and its luminosity to distance-modulus
// bins; stars the solar-neighbourhood catalogue owns at a node's world
// position (`star_owned_mag`) leave both moments of the LF. `sun_ray`
// marks rays passing near enough to the Sun for any star to be owned.
fn split_resolved(light: vec3f, t: f32, sigma: f32, near: f32, pc: f32, trans: vec3f, cut: f32,
                  eye: vec3f, dir: vec3f, sun_ray: bool,
                  bins: ptr<function, array<f32, STAR_BINS>>, stars: ptr<function, vec3f>,
                  owned: ptr<function, array<f32, 4>>, faint_moments: ptr<function, vec4f>) -> vec3f {
  let extinction = -2.5 * log(max(trans.y, 1e-30)) / log(10.);
  // Gauss-Hermite nodes when the chord lies in front of the near plane;
  // otherwise the 1/6, 1/2 and 5/6 quantiles of the surviving Gaussian, so
  // an observer inside a splat sees its light at the depths it occupies.
  let lower = (near - t) / max(sigma, 1e-12);
  let clipped = lower > -1.7320508;
  let below = .5 * (1. + erf_approx_f32(lower * .70710678));
  var nodes = vec3f(-1.7320508, 0., 1.7320508);
  var weights = vec3f(.16666667, .66666667, .16666667);
  if (clipped) {
    for (var i = 0; i < 3; i++) {
      let u = below + (f32(2 * i + 1) / 6.) * (1. - below);
      nodes[i] = max(1.41421356 * star_erfinv(clamp(2. * u - 1., -.9999999, .9999999)), lower);
    }
    weights = vec3f(1. / 3.);
  }
  let nearest = max(t + nodes.x * sigma, near) * pc;
  // The brightest diffuse star at the nearest node is below the cut.
  let faint = 5. * log(max(nearest, 1e-3) / 10.) / log(10.) + extinction + STAR_LF_TOP > cut + .25;
  let sample_faint = star_hdr(2u) > 0.;
  if (faint && !sun_ray && !sample_faint) {
    *faint_moments += vec4f(trans * light, 0.);
    return vec3f(0.);
  }
  var removed = 0.0;
  var supplied = 0.0;
  for (var i = 0; i < 3; i++) {
    let node = t + nodes[i] * sigma;
    let w = weights[i];
    let d = max(max(node, near) * pc, 1e-3);
    let modulus = 5. * log(d / 10.) / log(10.);
    var own_mag = -99.;
    if (sun_ray) { own_mag = star_owned_mag(eye + dir * (d / star_hdr(1u))); }
    if (sample_faint) {
      // The second moment transforms with the square of transmission
      // and inverse distance squared twice. Exclude all owned ranks.
      let threshold = max(own_mag, cut - modulus - extinction);
      let second = max(0., star_square_brighter(16.) - star_square_brighter(threshold));
      let flux0 = 1e9 * trans.y * (10. / d) * (10. / d);
      (*faint_moments).w += w * light.y * trans.y * flux0 * second;
      if (faint && !sun_ray) { continue; }
    }
    supplied += w * star_light_brighter(own_mag);
    removed += w * star_reserved(cut - modulus - extinction, own_mag);
    // Light in units of one M = 0 star, before extinction.
    let lum = w * light.y * 1e-9 * (d / 10.) * (d / 10.);
    if (own_mag > STAR_LF_TOP) {
      for (var j = 0u; j < STAR_EDGES; j++) {
        let m = cut - STAR_EDGE_STEP * f32(STAR_EDGES - 1u - j);
        (*owned)[j] += lum * star_brighter(min(own_mag, m - modulus - extinction));
      }
    }
    let x = clamp((modulus + extinction) / STAR_BIN_STEP, 0., f32(STAR_BINS) - 1.001);
    let k = u32(x);
    let f = x - f32(k);
    (*bins)[k] += lum * (1. - f);
    (*bins)[k + 1u] += lum * f;
  }
  // Only the unowned interval of the LF can fund procedural points.
  *stars += trans * light * max(removed - supplied, 0.);
  let unresolved = light * max(0., 1. - removed);
  *faint_moments += vec4f(trans * unresolved, 0.);
  return vec3f(0.);
}

/*gas*/// A hard cutoff at T = 1e-2 dropped all light behind it. Toward the
// bright bulge that was a one-pixel step to black, jagged along the
// dust texture: the owner's "cliff". Fade the light still to come to
// zero over the next decade of the clearest channel instead, so the
// image and the transmittance behind it (field galaxies) stay continuous.
// Light in front of T = 1e-2 is unchanged. The linear readbacks keep
// their own cutoff. Median whole-frame wall time on a shared GPU (noisy
// by about a fifth) toward the centre went from 100-119 to 123 ms at a
// 10 degree field, and from 39 to 41 ms at 68 degrees.
fn attenuate(physical: ptr<function, vec3f>, step: vec3f, fade: bool) -> vec3f {
  *physical *= step;
  let t = *physical;
  let reach = smoothstep(-6.9077553, -4.6051702, log(max(max(t.x, max(t.y, t.z)), 1e-30)));
  return t * select(1., reach, fade);
}

/*endgas*/// Cubic B-spline assignment is a four-box convolution. Translated
// weights sum to one and have variance 1/3 px² at every subpixel phase.
// In particular a centred star still illuminates the adjacent pixels.
fn stellar_weight(offset: f32) -> f32 {
  let x = abs(offset);
  let tail = max(0.0, 2.0 - x);
  return select(tail*tail*tail, 4.0 - x*x*(6.0 - 3.0*x), x < 1.0) / 6.0;
}

/*gas*/var<workgroup> sh_dust_frame: array<vec4<f32>, 64>;
/*endgas*//*legacy:// Compact 6.50 KiB workgroup SRAM layout (<= 8,192 B -> unlocks FULL 4-workgroup / 1,024-thread occupancy per Apple Silicon GPU core!)
*/var<workgroup> sh_aabb_arch: array<vec2<u32>, 64>;
var<workgroup> sh_flux_qmax: array<vec4<f32>, 64>;
/*gas*/var<workgroup> sh_kd_seed_idx: array<vec3<u32>, 64>;
/*endgas*//*legacy:var<workgroup> sh_kd_seed_idx: array<vec4<u32>, 64>;
*/var<workgroup> sh_u00: array<vec3<f32>, 64>;
var<workgroup> sh_ux: array<vec3<f32>, 64>;
var<workgroup> sh_uy: array<vec3<f32>, 64>;
var<workgroup> sh_dhat_chord: array<vec4<f32>, 64>;
var<workgroup> sh_tile_meta: vec2<u32>;
var<workgroup> sh_any_alive: atomic<u32>;
var<workgroup> sh_alive_flag: u32;

// Tonry & Schneider (1988). Independent Poisson samples before the PSF.
// For an unresolved luminosity function F = sum(n L), Q = sum(n L²),
// the equivalent stars have flux Q/F and expected count F²/Q. Share
// the deviate between bands, and never key it to the detector frame.
fn fluctuation_gain(mean: f32, variance: f32, h: vec3u) -> f32 {
  if (mean <= 0. || variance <= 0.) { return 1.; }
  let count = mean * mean / variance;
  if (count >= 30.) { return max(0., 1. + normal_pair(h).x * inverseSqrt(count)); }
  return photon_count(count, u32_to_u01(h.z), 0.) / max(count, 1e-30);
}

// Unsplit populations use the empirical SSP fluctuation luminosity
// packed by the culler, with discrete stars covering sparse chords.
fn stellar_sample(pixel: vec2u, pitch: f32, norm: f32, column: f32, material: u32) -> vec3f {
  let count = column * pitch * pitch / norm;
  if (count <= 30.) { return vec3f(1); }
  let h = pcg3d_sky(pixel.x, pixel.y, (material & 0xfffu) ^ obs.counts_pad.y);
  let fluctuation = smoothstep(30., 60., count) * normal_pair(h).x * inverseSqrt(count);
  let f = vec3u(material >> 12u, material >> 18u, material >> 24u) & vec3u(63u);
  return vec3f(1) + vec3f(f) / 63. * fluctuation;
}

fn misses_perspective_tile(
  ray_origin: vec3<f32>,
  ray_at_corner: vec3<f32>,
  ray_dx: vec3<f32>,
  ray_dy: vec3<f32>,
  q_max: f32,
) -> bool {
  let half_span = 0.5 * f32(TILE_SIZE_PX - 1u);
  let ray_center = ray_at_corner + half_span * (ray_dx + ray_dy);
  let cross_center = cross(ray_origin, ray_center);
  let cross_radius = half_span * (abs(cross(ray_origin, ray_dx)) + abs(cross(ray_origin, ray_dy)));
  let cross_lower = max(abs(cross_center) - cross_radius, vec3<f32>(0.0));
  let ray_upper = abs(ray_center) + half_span * (abs(ray_dx) + abs(ray_dy));
  // Allow for cancellation in the raster's f32 closest-approach expression o + t*d.
  let q_radius = sqrt(max(q_max, 0.0)) + 0.0001 * (1.0 + length(ray_origin));
  return dot(cross_lower, cross_lower) > q_radius * q_radius * dot(ray_upper, ray_upper);
}

// Zero-matrix register-lean Draine (2003) HG + Nubis2 powder in-scattering using already-computed `(1 - tr_step)`!
fn eval_lean_cloud_inscatter_rgb(
  one_minus_trans: vec3<f32>,
  dtau_v: f32,
  tau_shadow_v: f32,
  cos_theta: f32,
  irradiance_rgb: vec3<f32>,
  k_ext: vec3<f32>,
  albedo_rgb: vec3<f32>,
  g_rgb: vec3<f32>,
  ms_boost: f32,
) -> vec3<f32> {
  let powder = mix(
    0.68 + 0.32 * (1.0 - exp(-1.8 * dtau_v)),
    1.0,
    clamp(0.5 * (1.0 + cos_theta), 0.0, 1.0),
  );
  let tau_sh_rgb = min(tau_shadow_v * k_ext, vec3<f32>(24.0));
  let atten0 = exp(-tau_sh_rgb);
  let atten_ms = exp(-tau_sh_rgb * 0.45) * (vec3<f32>(1.0) - atten0);
  let b_ms = 0.50 * clamp(ms_boost, 0.2, 1.6);
  let ph0 = vec3<f32>(
    phase_draine_hg(cos_theta, g_rgb.x),
    phase_draine_hg(cos_theta, g_rgb.y),
    phase_draine_hg(cos_theta, g_rgb.z),
  );
  let ph1 = vec3<f32>(
    phase_draine_hg(cos_theta, g_rgb.x * 0.55),
    phase_draine_hg(cos_theta, g_rgb.y * 0.55),
    phase_draine_hg(cos_theta, g_rgb.z * 0.55),
  );
  let alb_ms = albedo_rgb * (albedo_rgb * b_ms);
  let sum_ms = albedo_rgb * ph0 * atten0 + alb_ms * (ph1 * 1.18) * atten_ms;
  let eff_scatter = min(powder * sum_ms, vec3<f32>(0.92) * max(ph0, vec3<f32>(1.0)));
  return one_minus_trans * (eff_scatter * irradiance_rgb);
}

// Bound the effective star count for every pinhole ray in the tile.
// With D = |d|, N = |view ray| and surviving fraction F, chord_len = NF/D.
// Cauchy gives |t|D <= |o|. The conditional depth correction satisfies
// sqrt(F) D correction <= 0.399/sqrt(F) < 40 (F > 1e-4 after clipping).
// Thus sqrt(F) |pitch| <= (|o| + 40)/(D focal). Only certify the order-two
// branch, whose integral averages four exp(-|u|²/2) terms and is <= 1.
fn sparse_stellar_tile(
  o: vec3f, d: vec3f, dx: vec3f, dy: vec3f, focal: f32, log_density: f32,
) -> bool {
  // Local coordinates are 0..15. Pad both the direction variation and
  // reciprocal, and leave a factor of two below stellar_sample's cutoff.
  let lower = abs(d) - 16.0 * (abs(dx) + abs(dy));
  let min_d = max(lower.x, max(lower.y, lower.z));
  if (min_d <= 1e-6 || focal < 16.0 || log_density > 100.0) { return false; }
  let inv = 1.01 / min_d;
  let depth = (length(o) + 41.0) * inv;
  // Orthogonal projection cannot increase either transverse derivative.
  if (depth * max(length(dx), length(dy)) > 0.5) { return false; }
  let pitch = depth / focal;
  return exp2(log_density) * inv * pitch * pitch < 15.0;
}

// Four independent strips retain the parent tile's affine origin and list.
// A strip has exactly one loader per chunk entry. Spill still owns a full tile.
@compute @workgroup_size(16, 4, 1)
fn main(
  @builtin(workgroup_id) local_tile: vec3<u32>,
  @builtin(local_invocation_id) lid: vec3<u32>,
) {
  let wid = local_tile + vec3<u32>(0u, first_row, 0u);
  let tid = lid.y * 16u + lid.x;
  let tiles_x = u32(obs.tile_cfg.x);
  let tile_id = wid.y * tiles_x + wid.x;
  if (tid == 0u) {
    sh_tile_meta = vec2<u32>(tile_offsets[tile_id], tile_cursors[tile_id]);
  }
  let info = workgroupUniformLoad(&sh_tile_meta);
  if (info.x != DEFERRED_TILE) {
    raster_tile(wid.xy, lid.xy + vec2u(0, local_tile.z * 4u), tid, info.x, info.y);
  }
}

// Compile inclusive pixel bounds into tile-local coverage once per entry.
// The original Y bounds are in groups of four rows. Bit 20 distinguishes
// the point-star sentinel from a rectangle that misses this tile.
const STAR_IMPULSE = 1u << 20u;
fn tile_coverage(xb: u32, arch: u32, tile: vec2u) -> u32 {
  if (xb == 0u) { return STAR_IMPULSE; }
  let x = i32(tile.x * 16u) + 16384;
  let y = i32(tile.y * 4u);
  let x0 = u32(clamp(i32(xb & 65535u) - x, 0, 16));
  let x1 = u32(clamp(i32(xb >> 16u) - x + 1, 0, 16));
  let y0 = u32(clamp(i32((arch >> 3u) & 1023u) - y, 0, 4));
  let y1 = u32(clamp(i32((arch >> 13u) & 1023u) - y + 1, 0, 4));
  let columns = (0xffffu << x0) & ((1u << x1) - 1u);
  let rows = (15u << y0) & ((1u << y1) - 1u);
  return columns | (rows << 16u);
}

fn raster_tile(wid: vec2<u32>, lid: vec2<u32>, tid: u32, tile_off: u32, tile_cnt: u32) {
  let n_vol_lights = min(u32(round(u_vol.hg_g_cnt.w)), MAX_VOL_LIGHTS);
  let w_u = u32(obs.screen_cfg.x);
  let h_u = u32(obs.screen_cfg.y);
  let px = wid.x * 16u + lid.x;
  let py = wid.y * 16u + lid.y;
  let inside = (px < w_u) && (py < h_u);

  let xp0 = f32(wid.x * 16u) + 0.5;
  let yp0 = f32(wid.y * 16u) + 0.5;
  let fx_loc = f32(lid.x);
  let fy_loc = f32(lid.y);
  let xp = xp0 + fx_loc;
  let yp = yp0 + fy_loc;
  let cx = obs.cam_r0.w;
  let cy = obs.cam_r1.w;
  let step_persp = 1./obs.reserved0.y;
  let o_ray_const = vec3f(0.,0.,obs.screen_cfg.z);
  let plane_pitch = o_ray_const.z*step_persp;
  let dv_tile0 = vec3<f32>((xp0 - cx) * step_persp, (yp0 - cy) * step_persp, -1.0);

  let d_v = vec3<f32>((xp-cx)*step_persp, (yp-cy)*step_persp, -1.0);
  let sqrt_d_v_norm2 = sqrt(dot(d_v, d_v));
  let d_v_hat = d_v / max(sqrt_d_v_norm2, 1e-6);
  let d_gal_hat = normalize(vec3<f32>(
    dot(obs.inv_cam_r0.xyz, d_v_hat),
    dot(obs.inv_cam_r1.xyz, d_v_hat),
    dot(obs.inv_cam_r2.xyz, d_v_hat),
  ));

  let k_ext = obs.k_ext_flags.xyz;
  let present_mode = obs.counts_pad.z;
  let is_full_scene = present_mode >= 1u;
  let debug_mode = select(0u, obs.counts_pad.w, present_mode == 1u);
  let is_scatter_debug = debug_mode == 6u;
  let near_clip = obs.reserved0.z;

  let vol_scat_str = select(0.0, u_vol.cfg0.x, is_full_scene && (debug_mode == 0u || is_scatter_debug));
  let albedo_rgb = u_vol.albedo_g.xyz;
  let g_rgb = u_vol.hg_g_cnt.xyz;
  let ms_boost = u_vol.cfg0.z;
  let max_albedo = max(albedo_rgb.x, max(albedo_rgb.y, albedo_rgb.z));
  let enable_inscatter = obs.screen_cfg.w == 0.0 && (vol_scat_str > 1e-3) && (max_albedo > 1e-3) && (n_vol_lights > 0u);

  let hii_oiii = u_vol.hii_oiii_tint.xyz;
  let hii_if = u_vol.hii_if_tint.xyz;
  let hii_strat = u_vol.hii_oiii_tint.w;

/*gas*/  // The unresolved cold phase shares one projected turbulent column.
  // Independent phases per packet erase the cascade wherever sheets overlap.
  // Intersect the ray with the disc, fading to local 3D clouds at grazing angles.
  var diffuse = 1.0;
  if (plane_pitch > 0. && is_full_scene && abs(d_gal_hat.z) > .3) {
    let origin = vec3f(obs.inv_cam_r0.w,obs.inv_cam_r1.w,obs.inv_cam_r2.w);
    let pivot = origin + ((xp-cx)*obs.cam_r0.xyz + (yp-cy)*obs.cam_r1.xyz)*plane_pitch;
    let xy = pivot.xy - d_gal_hat.xy * (pivot.z / d_gal_hat.z);
    let phase = phase_from_seed_u32(obs.counts_pad.y);
    let pitch = plane_pitch / abs(d_gal_hat.z);
    // Backtrace differential rotation over one eddy turnover (eddy_shear).
    // A radius must never be a texture coordinate.
    let r2 = dot(xy, xy);
    let shear = eddy_shear(sqrt(r2));
    let cs = vec2f(cos(shear.x), sin(shear.x));
    let flow = xy.x * cs + xy.y * vec2f(-cs.y, cs.x);
    // Oblique slices through the turbulent volume with different scales
    // and normals avoid repeating a lattice tile across the disc.
    let warp = column_sample(vec3f(xy, dot(xy, vec2f(.51,-.37))) + phase, pitch * 64., .25);
    let p = .032 * (warp - 1.) + flow.x * vec3f(.81,.52,-.27) + flow.y * vec3f(-.59,.69,-.42);
    let q = .027 * (1. - warp) + flow.x * vec3f(-.44,.31,.84) + flow.y * vec3f(.76,.63,.16);
    // A simple shear of strain gamma stretches eddies by its largest
    // singular value. Filter each slice at its own scale.
    let footprint = pitch * 64. * .5 * (shear.y + sqrt(4. + shear.y * shear.y));
    // Two independent unit-mean lognormal columns at two scales: a
    // continuous cascade with unit mean, no level-set mask and no gaps.
    let sigma = u_vol.dust_disc_sigma;
    let a = disc_sample(p / DISC_A + phase, footprint / DISC_A, sigma);
    let b = disc_sample(q / DISC_B - phase.zxy, footprint / DISC_B, sigma);
    let face = smoothstep(.3,.67,abs(d_gal_hat.z));
    // Overlapping nuclear layers dilute coherent column fluctuations.
    let strength = smoothstep(0.,12.,o_ray_const.z) * face * mix(.64,1.,smoothstep(.10,.36,r2));
    diffuse = mix(1., a * b, strength);
  }
/*endgas*/  let split_stars = present_mode == 1u && debug_mode == 0u;
  // Zeroth and first optical-depth moments of direct stellar radiance.
  // dI/d(dust scale) = -k sum(tau_V * I). Keep observed stars separate.
  var response = vec4f(0);
  var catalogue = vec3f(0);
  var unresolved_rgb = vec3f(0);
  var crowded_rgb = vec3f(0);
  var accum_rgb = vec3<f32>(0.0);
  var trans_rgb = vec3<f32>(1.0);
/*gas*/  var physical_rgb = trans_rgb;
/*endgas*/  var accum_tau_v: f32 = 0.0;
  var overdraw: f32 = 0.0;
  // Resolved stars of the diffuse population (star-population.wgsl).
  let star_on = is_full_scene && debug_mode == 0u && star_hdr(0u) > .5;
  let star_pc = star_hdr(1u) * sqrt_d_v_norm2;
  let star_cut = star_cut_mag(star_detector(vec3f(0)));
  var star_bins: array<f32, STAR_BINS>;
  var star_rgb = vec3f(0);
  var faint_moments = vec4f(0);
  var star_owned: array<f32, 4>;
  let star_eye = camera_eye_world_3d(obs);
  // Rays passing within 700 pc of the Sun, the farthest any population star
  // (M > STAR_LF_TOP) can be owned by the catalogue.
  var star_sun_ray = false;
  if (star_hdr(STAR_HDR_CATALOGUE) > -50.) {
    let sun = vec3f(star_hdr(STAR_HDR_SUN), star_hdr(STAR_HDR_SUN + 1u), star_hdr(STAR_HDR_SUN + 2u)) - star_eye;
    star_sun_ray = length(sun - d_gal_hat * max(dot(sun, d_gal_hat), 0.)) * star_hdr(1u) < 700.;
  }

/*gas*/  // The display fades light behind the cutoff instead (see attenuate).
  // The column readback (stage bit 8) never terminates a ray.
  let column_readback = present_mode == 2u && (obs.counts_pad.w & 0x100u) != 0u;
  let opaque_thresh = select(select(1.5e-3, 1e-7, present_mode == 1u), 0.0, column_readback);
/*endgas*//*legacy:  let opaque_thresh = select(1.5e-3, 1.0e-2, present_mode == 1u);
*/  var base: u32 = 0u;
  while (base < tile_cnt) {
    let batch_len = min(CHUNK_SIZE, tile_cnt - base);
    let pixel_alive = inside && max(trans_rgb.x, max(trans_rgb.y, trans_rgb.z)) > opaque_thresh;
    // Pixel termination remains exact. Poll the entire tile only for
    // long lists, amortising the atomic and two extra barriers.
    if (base % (8u * CHUNK_SIZE) == 7u * CHUNK_SIZE) {
      if (pixel_alive) {
        atomicStore(&sh_any_alive, 1u);
      }
      workgroupBarrier();
      if (tid == 0u) {
        sh_alive_flag = atomicExchange(&sh_any_alive, 0u);
      }
      if (workgroupUniformLoad(&sh_alive_flag) == 0u) {
        break;
      }
    }
    if (tid < batch_len) {
      let entry = tile_entries[tile_off + base + tid];
      let prim_idx = select(entry & TILE_PRIM_INDEX_MASK, entry, wide_tile_indices(obs.counts_pad.x));
      let pl = proj_prims[prim_idx];
      let xb_u = bitcast<u32>(pl.a_row1.w);
      let arch_u = bitcast<u32>(pl.flux_arch.w);
      sh_aabb_arch[tid] = vec2<u32>(tile_coverage(xb_u, arch_u, wid), arch_u);/*gas*/
      // A supplementary line-only LUT can give pure stellar emitters
      // exactly zero flux. Keep the sort and tile entries identical but
      // reject the empty contribution before every pixel whitens the ray.
      let kind = arch_u & 7u;
      if (obs.screen_cfg.w > 0.0 && all(pl.flux_arch.xyz == vec3f(0.0)) &&
          (kind == ARCHETYPE_POINT_STAR ||
           (kind == ARCHETYPE_DIFFUSE_STELLAR && unpack2x16float(bitcast<u32>(pl.a_row0.w)).x == 0.0))) {
        sh_aabb_arch[tid] = vec2<u32>(0u);
      }/*endgas*/
      sh_flux_qmax[tid] = vec4<f32>(pl.flux_arch.xyz, pl.mu_qmax.w);
/*legacy:      var packed_aspect = 0u;
*/      if (is_full_scene && (arch_u & 7u) == ARCHETYPE_FRACTAL_DUST) {
/*gas*/        // The eye-to-cloud distance is identical for every ray in the tile.
        // Store it in the padding of the shared axes to bound shell work.
        let axes = dust_axes(pl.a_row0.xyz, pl.a_row1.xyz, pl.a_row2.xyz);
        sh_dust_frame[tid] = vec4<f32>(axes, distance(o_ray_const, pl.mu_qmax.xyz));
/*endgas*//*legacy:        let inv_sx_p = length(pl.a_row0.xyz);
        let inv_sy_p = length(pl.a_row1.xyz);
        let inv_sz_p = length(pl.a_row2.xyz);
        // Limit compression of the procedural turbulence inside thin disc dust.
        let r_yx_p = select(1.0, clamp(inv_sx_p / max(inv_sy_p, 1e-5), 0.45, 1.0), inv_sx_p >= 1e-5);
        let r_zx_p = select(1.0, clamp(inv_sx_p / max(inv_sz_p, 1e-5), 0.48, 1.0), inv_sx_p >= 1e-5);
        packed_aspect = pack2x16float(vec2<f32>(r_yx_p, r_zx_p));
*/      }
/*gas*/      sh_kd_seed_idx[tid] = vec3<u32>(bitcast<u32>(pl.a_row0.w), bitcast<u32>(pl.a_row2.w), prim_idx);
/*endgas*//*legacy:      sh_kd_seed_idx[tid] = vec4<u32>(bitcast<u32>(pl.a_row0.w), bitcast<u32>(pl.a_row2.w), prim_idx, packed_aspect);
*/      // Precompute workgroup-shared affine ray-whitening basis ONCE per primitive (or store 2D Moffat star centre in sh_u00!)
      if (dot(pl.a_row0.xyz, pl.a_row0.xyz) >= 1e-10) {
        {
          // Whiten offsets at the rebased plane to retain f32 precision.
          let do_c = vec3<f32>(dv_tile0.xy * o_ray_const.z, 0.0) - pl.mu_qmax.xyz;
          sh_u00[tid] = vec3<f32>(
            dot(pl.a_row0.xyz, do_c),
            dot(pl.a_row1.xyz, do_c),
            dot(pl.a_row2.xyz, do_c),
          );
          sh_dhat_chord[tid] = vec4<f32>(
            dot(pl.a_row0.xyz, dv_tile0),
            dot(pl.a_row1.xyz, dv_tile0),
            dot(pl.a_row2.xyz, dv_tile0),
            0.0,
          );
          sh_ux[tid] = vec3<f32>(pl.a_row0.x, pl.a_row1.x, pl.a_row2.x) * step_persp;
          sh_uy[tid] = vec3<f32>(pl.a_row0.y, pl.a_row1.y, pl.a_row2.y) * step_persp;
          let arch = arch_u & 7u;
          if (o_ray_const.z == 0. && arch == ARCHETYPE_DIFFUSE_STELLAR && (arch_u & (1u << 23u)) != 0u) {
            let kd = unpack2x16float(bitcast<u32>(pl.a_row0.w));
            if (kd.y <= 1.2 && sparse_stellar_tile(
              sh_u00[tid], sh_dhat_chord[tid].xyz, sh_ux[tid], sh_uy[tid], obs.reserved0.y, kd.x,
            )) {
              // stellar_sample returns one. Restore the original zero opacity
              // when clearing the density tag, keeping detail and all masks.
              sh_aabb_arch[tid].y &= ~(1u << 23u);
              sh_kd_seed_idx[tid].x &= 0xffff0000u;
            }
          }
          if (o_ray_const.z == 0. && is_full_scene && (arch == ARCHETYPE_FRACTAL_DUST || arch == ARCHETYPE_HII_NEBULA || arch == ARCHETYPE_AGN_OUTFLOW) &&
              misses_perspective_tile(sh_u00[tid], sh_dhat_chord[tid].xyz, sh_ux[tid], sh_uy[tid], pl.mu_qmax.w)) {
            // Clear both masks so every pixel rejects this entry.
            sh_aabb_arch[tid] = vec2<u32>(0u);
          }
        }
      } else {
        sh_u00[tid] = pl.mu_qmax.xyz;
      }
    }
    workgroupBarrier();

    let pixel_mask = (1u << lid.x) | (1u << (16u + (lid.y >> 2u)));
    if (pixel_alive) {
      for (var k: u32 = 0u; k < batch_len; k = k + 1u) {
        if (is_full_scene && max(trans_rgb.x, max(trans_rgb.y, trans_rgb.z)) < opaque_thresh) {
          break;
        }
        // Read ONLY 8-byte `sh_aabb_arch[k]` before touching payload arrays!
        let meta_k = sh_aabb_arch[k];
        let coverage = meta_k.x;
        let arch_word = meta_k.y;
        let arch = arch_word & 0x7u;

        if (is_full_scene && coverage == STAR_IMPULSE && arch == ARCHETYPE_POINT_STAR) {
          if (!is_scatter_debug) {
            let mu_s = sh_u00[k];
            let dx_s = xp - mu_s.x;
            let dy_s = yp - mu_s.y;
            if (mu_s.z < 0.) {
              // Independent point sources, even with zero model luminosity
              // or coincident centroids. No rank, tile or confusion cap.
              let sigma = star_psf_sigma();
              let weight = star_axis(xp, mu_s.x, obs.screen_cfg.x, sigma) *
                           star_axis(yp, mu_s.y, obs.screen_cfg.y, sigma);
              catalogue += sh_flux_qmax[k].xyz * weight * mix(vec3f(1.), trans_rgb, -mu_s.z - 1.);
              continue;
            }
            let r2_px = dx_s * dx_s + dy_s * dy_s;
            let fq_s = sh_flux_qmax[k];
            if (r2_px <= fq_s.w) {
              // The telescope PSF follows assignment. Linear diagnostics
              // retain their independent analytic pixel integral.
              var env_s = max(1.0 - abs(dx_s), 0.0) * max(1.0 - abs(dy_s), 0.0);
              if (present_mode == 1u) {
                // Nyquist reconstruction, as for the population's stars (star_psf_axis).
                let sigma_s = star_psf_sigma();
                env_s = star_psf_axis(dx_s, sigma_s) * star_psf_axis(dy_s, sigma_s);
              } else if (present_mode != 1u) {
                let k_sig = abs(mu_s.z);
                let px_frac_x = 0.5 * (erf_approx_f32((dx_s + 0.5) * k_sig) - erf_approx_f32((dx_s - 0.5) * k_sig));
                let px_frac_y = 0.5 * (erf_approx_f32((dy_s + 0.5) * k_sig) - erf_approx_f32((dy_s - 0.5) * k_sig));
                env_s = max(px_frac_x * px_frac_y, 0.0);
              }
              let star = trans_rgb * fq_s.xyz;
              let deposit = star * env_s;
              if (split_stars && env_s > 0.) {
                let share = resolved_share(star, accum_rgb + unresolved_rgb, crowded_rgb);
                let point = deposit * share;
                accum_rgb += point;
                unresolved_rgb += deposit - point;
                crowded_rgb += deposit;
              } else {
                accum_rgb += deposit;
              }
              overdraw = overdraw + 1.0;
            }
          }
          continue;
        }

        if ((coverage & pixel_mask) != pixel_mask) {
          continue;
        }

        var u_loc = vec3<f32>(0.0);
        var chord_len = 1.0;
        var dt_norm2 = 1.0;
/*gas*/        var chord_dir = sh_dhat_chord[k].xyz;
/*endgas*/        var t_star = 0.0;
        var axial_offset = 0.0;
        {
          let o_tilde = sh_u00[k] + o_ray_const.z * (fx_loc * sh_ux[k] + fy_loc * sh_uy[k]);
          let d_tilde = sh_dhat_chord[k].xyz + fx_loc * sh_ux[k] + fy_loc * sh_uy[k];
          dt_norm2 = max(dot(d_tilde, d_tilde), 1e-12);
          let inv_dt_norm = inverseSqrt(dt_norm2);
          t_star = -dot(o_tilde, d_tilde) / dt_norm2;
          u_loc = o_tilde + t_star * d_tilde;
/*gas*/          chord_dir = d_tilde * inv_dt_norm;
/*endgas*/          axial_offset = t_star;
          t_star += o_ray_const.z;
          chord_len = sqrt_d_v_norm2 * inv_dt_norm;
        }
        let q_perp = dot(u_loc, u_loc);
        let fq_k = sh_flux_qmax[k];
        let q_max_k = fq_k.w;

        if (q_perp <= q_max_k) {
          let log2_diam_px = f32((arch_word >> 24u) & 0xffu) * 0.0625;

          if (is_full_scene) {
            let erf_arg = (near_clip - t_star) * sqrt(0.5 * dt_norm2);
            if (erf_arg >= 4.25) {
              continue;
            }
            // Far from the near plane the existing f32 erf tail rounds to +/-1.
            if (erf_arg > -4.25) {
              let front_frac = 0.5 * (1.0 - erf_approx_f32(erf_arg));
              if (front_frac <= 1e-4) {
                continue;
              }
              chord_len = chord_len * front_frac;
            }
          }

          // Rectilinear pixels subtend cos³(field angle)/f² sr.
          let chord_emit = chord_len / (sqrt_d_v_norm2 * sqrt_d_v_norm2 * sqrt_d_v_norm2);
          let chord_tau = chord_len;

          let ksi = sh_kd_seed_idx[k];
          let kd_unpacked = unpack2x16float(ksi.x);
          let stellar = (arch_word & (1u << 23u)) != 0u;
          let kappa_v = select(kd_unpacked.x, 0.0, stellar);
          // For a clipped chord use the conditional mean depth of the
          // surviving Gaussian, including when the observer is inside it.
          var correction = 0.0;
          if (stellar) {
            let q = (near_clip - t_star) * sqrt(dt_norm2);
            if (q > -4.25) {
              correction = 0.39894228 * exp(-0.5*q*q) * sqrt_d_v_norm2 / (dt_norm2 * chord_len);
            }
          }
          // Keep the small pivot-relative offset separate from the large
          // eye distance until after rotation to preserve the material key.
          let pitch = (t_star+correction)/obs.reserved0.y;
          let view = vec3<f32>((vec2<f32>(xp,yp)-vec2<f32>(cx,cy))*pitch,-axial_offset-correction);
          let detail = kd_unpacked.y;
          let flux_k = fq_k.xyz;
          let seed_k = ksi.y;
          let max_tr = max(trans_rgb.x, max(trans_rgb.y, trans_rgb.z));
          let max_flux_k = max(flux_k.x, max(flux_k.y, flux_k.z));

          // Ultra-fast zero-branch path for pure emission diffuse stellar sheets (`arch == 0 && kappa_v == 0 && detail <= 1.2`)
          if (is_full_scene && arch == ARCHETYPE_DIFFUSE_STELLAR && kappa_v <= 1e-5 && detail <= 1.2) {
            if (!is_scatter_debug) {
              // Integrate the projected chord over the square pixel. The
              // transverse derivatives remove the along-ray displacement.
              var du = sh_ux[k];
              var dv = sh_uy[k];
              {
/*gas*/                let d = chord_dir;/*endgas*//*legacy:                let d = normalize(sh_dhat_chord[k].xyz + fx_loc * du + fy_loc * dv);*/
                du = t_star * (du - d * dot(d, du));
                dv = t_star * (dv - d * dot(d, dv));
              }
              // Gauss-Legendre on [-1/2,1/2] (NIST DLMF §3.5).
              // A single sample misses narrow peaks between pixel centres.
              // Use order four below one pixel per sigma, two otherwise.
              var integral = 0.0;
              if (max(dot(du,du),dot(dv,dv)) > 1.0) {
                let nodes = vec4<f32>(-0.4305681558,-0.1699905218,0.1699905218,0.4305681558);
                let weights = vec4<f32>(0.1739274226,0.3260725774,0.3260725774,0.1739274226);
                for (var j = 0; j < 4; j++) {
                  let row = u_loc + nodes[j]*dv;
                  let q = dot(row,row) + 2.0*dot(row,du)*nodes + dot(du,du)*nodes*nodes;
                  integral += weights[j]*dot(weights, exp(-0.5*q));
                }
              } else {
                let a = (du+dv)/sqrt(12.0);
                let b = (du-dv)/sqrt(12.0);
                let q = vec4<f32>(dot(u_loc+a,u_loc+a),dot(u_loc-a,u_loc-a),
                                  dot(u_loc+b,u_loc+b),dot(u_loc-b,u_loc-b));
                integral = dot(vec4<f32>(0.25),exp(-0.5*q));
              }
              overdraw += 1.0;
              var light = flux_k * (chord_emit * integral);
              if (stellar && !star_on) {
                // The catalogue owns the bright tail. Integrate the faint
                // population here at its actual chord depth, without a
                // second point field modulating the entire column.
                light *= stellar_sample(vec2u(px,py), pitch, sqrt_d_v_norm2, exp2(kd_unpacked.x)*chord_len*integral, seed_k);
              }
              // Every star of the population, including sparse tiles whose
              // fluctuation tag was cleared.
              if (star_on) {
                let direct = trans_rgb * light;
                response += vec4f(direct, direct.y * accum_tau_v);
                light = split_resolved(light, t_star, inverseSqrt(dt_norm2), near_clip, star_pc, trans_rgb,
                                       star_cut, star_eye, d_gal_hat, star_sun_ray, &star_bins, &star_rgb, &star_owned, &faint_moments);
              }
              accum_rgb += trans_rgb * light;
            }
            continue;
          }

/*legacy:          // =========================================================================
          // Resolved Volumetric Gas & Dust Branch (`is_full_scene` on Dust / H II / AGN):
          //   - Zero-spill 2-point Gauss-Hermite density integration -> single Hillaire slab step!
          // =========================================================================
*/          let is_vol_cloud =
            is_full_scene &&
            (arch == ARCHETYPE_FRACTAL_DUST || arch == ARCHETYPE_HII_NEBULA || arch == ARCHETYPE_AGN_OUTFLOW);

          if (is_vol_cloud) {
            let taper_in = select(0.74, mix(0.72, 0.46, smoothstep(6.5, 9.2, log2_diam_px)), present_mode == 1u);
            let q_taper_vol = smoothstep(q_max_k, q_max_k * taper_in, q_perp);
            let g_perp = exp(-0.5 * q_perp) * q_taper_vol;
            let peak_f_pix = max_flux_k * chord_emit * g_perp * obs.flux_cfg.z;
            let peak_t_pix = kappa_v * chord_tau * g_perp;
            // Transmittance-weighted culling: far-side clouds occluded behind A_V >= 3..5 foreground midplane dust skip 3D textures!
            if (present_mode == 1u && max_tr * peak_f_pix < 2.2e-5 && max_tr * peak_t_pix < 3.5e-4) {
              continue;
            }
            overdraw = overdraw + 1.0;
/*gas*/            let front_phase = arch == ARCHETYPE_HII_NEBULA && detail >= 2.;
            let phase = phase_from_seed_u32(select(seed_k, seed_k & 0xfffu, front_phase));/*endgas*//*legacy:            let phase = phase_from_seed_u32(seed_k);*/
            // Keep full 5-octave parsec-scale MHD turbulence on visible foreground clouds, gating ultra-deep octaves only on faint wings/occluded tails:
            let eff_log2_diam = select(min(log2_diam_px, 4.8), log2_diam_px, g_perp >= 0.022 && max_tr >= 0.05);

/*legacy:            // Single-point crisp ray-midpoint evaluation (eliminates 2-point box-filter high-frequency cancellation
            // that previously halved S4/S5 parsec filament Laplacian variance while doubling 3D texture fetches!):
            let aspect_yz = unpack2x16float(ksi.w);
*/            var acc_emit_tint = vec3<f32>(1.0);
            var acc_m_tau = 1.0;
            if (arch == ARCHETYPE_FRACTAL_DUST) {
/*gas*/              // Measure one detector pixel perpendicular to the optical axis.
              // Motion of the closest point along a grazing chord is not a
              // larger pixel and must not erase resolved transverse structure.
              // The thin wings converge to the analytic envelope. Skip
              // the texture reads there and fade out isolated peaks.
              var dust_density = 1.0;
              if (detail >= 2.0) {
                // The Mach law is already projected. Sample once on
                // the chord. The texture period spans four correlation lengths.
                let axes = sh_dust_frame[k].xyz;
                // Whitened closest points slide along grazing rays. Sample
                // in physical units at the cloud range instead. The range
                // is constant over the image of each nearby cloud.
                let radius = min(axes.x, min(axes.y, axes.z));
                let radial = normalize(chord_dir * axes);
                let depth = t_star * sqrt_d_v_norm2;
                let range = max(sh_dust_frame[k].w, near_clip);
                // A range shell subtends one pixel at its axial depth.
                // Keep the analytic ridge and core at the chord depth instead.
                let shell_pixel = range * step_persp / sqrt_d_v_norm2;
                let pixel = abs(t_star) * step_persp;
                let local = 1.0 - smoothstep(4.0, 12.0, range / max(axes.x,max(axes.y,axes.z)));
                let shift = mix(-dot(u_loc * axes, radial), range - depth, local);
                let outer = max(axes.x, axes.y);
                let length_scale = mix(clamp(outer, .012, .022), max(.012, sqrt(radius * outer)), local);
                let centre = (u_loc * axes + shift * radial) / length_scale;
                let footprint = shell_pixel * 16.0 / length_scale;
                // The 64^3 grid stretches by up to ~1.6 across the flow.
                // Only skip when even the coarsest density mip is uniform.
                let stream_pitch = shell_pixel * 64. * 1.6;
                let packet_pitch = 1.5 * footprint;
                if (min(packet_pitch, stream_pitch / .18) < 64.) {
                  // Share the outer eddies across neighbouring packets.
                  // Project onto a shell at each packet range. This avoids
                  // sliding along a grazing chord or sampling behind the eye.
                  let gas_sigma = clamp((detail - 2.0) * u_vol.dust_ism.y, 0., 1.);
                  let eye = camera_eye_world_3d(obs);
                  let world = eye + d_gal_hat * range;
                  let seed = phase_from_seed_u32(obs.counts_pad.y);
                  // Stretch the column along the local flow. Backtrace the
                  // differential rotation of one eddy turnover, not of the
                  // arm (eddy_shear). A fixed galaxy-wide stretch instead lies
                  // along some sightlines, whose eddies then fan out from
                  // their vanishing points, and straight rays now curve
                  // through the periodic box.
                  let r2 = dot(world.xy, world.xy);
                  let shear = eddy_shear(sqrt(r2));
                  let cs = vec2f(cos(shear.x), sin(shear.x));
                  let flow = 1.13 * (world.x * cs + world.y * vec2f(-cs.y, cs.x));
                  // Independent long waves displace the mid-surface so the
                  // two faces are asymmetric.
                  let warp = .008*sin(34.*flow.x+seed.x) + .004*sin(63.*flow.y+seed.y);
                  // The shear shortens eddies across the flow. Stratification
                  // bounds their height at least as much, so a sightline along
                  // the flow does not see columns taller than they are wide.
                  let stretch = .5 * (shear.y + sqrt(4. + shear.y * shear.y));
                  let stream = vec3f(flow,1.13*stretch*(world.z+warp));
                  let p = .6666667 * (stream.x + stream.y + stream.z) - stream;
                  let q = .6666667 * (stream.x - stream.y + stream.z) * vec3f(1.,-1.,1.) - stream;
                  // Filter at the largest stretch.
                  let sheared = stream_pitch * stretch / 1.6;
                  // Continue the cascade one twelvefold octave below the
                  // stream mesh where the pixel resolves it (see `small`).
                  let eddy = .47 * (1. - smoothstep(.5,4.,sheared / .096));
                  let swirl = .47 * eddy * (1. - smoothstep(.5,4.,12. * sheared / .096));
                  let coarse = .72 * sqrt(1. - eddy*eddy - swirl*swirl);
                  var large = column_sample(p / .18 + seed, sheared / .18, coarse);
                  var folds = column_sample(q.yzx / .096 + seed.zxy, sheared / .096, coarse);
                  if (eddy > 0.) {
                    large *= column_sample(12. * p.zxy / .18 - seed.yzx, 12. * sheared / .18, .72 * eddy);
                    folds *= column_sample(12. * q / .096 + seed.yxz, 12. * sheared / .096, .72 * eddy);
                  }
                  if (swirl > 0.) {
                    large *= column_sample(144. * p.yzx / .18 + seed.zyx, 144. * sheared / .18, .72 * swirl);
                    folds *= column_sample(144. * q.zxy / .096 - seed.xzy, 144. * sheared / .096, .72 * swirl);
                  }

                  // Continue the packet's k^-5/3 cascade below the 64^3 mesh.
                  // Split log variance at a twelvefold scale ratio and filter
                  // each density at its own footprint.
                  let sigma = min(.95,gas_sigma + .35*local);
                  // Sub-Alfvenic structure stretches along the mean field,
                  // which follows the packet's major axis (DESIGN.md R5).
                  let uvw = centre * vec3f(.31 / u_vol.dust_ism.z, .31, .36);
                  // Each twelvefold octave carries 0.47^2 of the log variance
                  // of the one above. That is shallower than k^-5/3 (0.41^2):
                  // 0.41 steepened the Earth-view |b| 2-10 ln-column spectrum
                  // to slope_N z -2.2 against Planck (sky-earth.json), 0.47
                  // gives -1.0 (slope_s -1.5 -> +0.4). Keep adding octaves
                  // until the pixel resolves no more of the cascade.
                  let fine = .47 * (1. - smoothstep(.5,4.,packet_pitch));
                  let finer = .47 * fine * (1. - smoothstep(.5,4.,12. * packet_pitch));
                  let finest = .47 * finer * (1. - smoothstep(.5,4.,144. * packet_pitch));
                  var small = column_sample(uvw + phase, packet_pitch,
                    sigma * sqrt(1. - fine*fine - finer*finer - finest*finest));
                  if (fine > 0.) {
                    small *= column_sample(12. * uvw.yzx - phase.zxy, 12. * packet_pitch, sigma * fine);
                  }
                  if (finer > 0.) {
                    small *= column_sample(144. * uvw.zxy + phase.yzx, 144. * packet_pitch, sigma * finer);
                  }
                  if (finest > 0.) {
                    small *= column_sample(1728. * uvw - phase.yxz, 1728. * packet_pitch, sigma * finest);
                  }
                  // Each mip stores mean density. Fade to the parent column
                  // at the packet boundary, preserving transparent wings.
                  let weight = mix(.28,1.,smoothstep(.005,.035,axes.z)) *
                    (1. - smoothstep(3.,9.,q_perp)) * smoothstep(.001,.018,peak_t_pix);
                  dust_density = mix(1., mix(.5*(large+folds),small,.34), weight);
                }
                // Mix Gaussian columns with the same integrated mass.
                // Compress cold knots in both sky dimensions (factor core)
                // and aligned fronts only across the lane (factor sqrt(inv)).
                // Leave soft parent wings and recover the pixel variance
                // lost to compression as the narrow component goes unresolved.
                let across = vec2f(chord_dir.z, -chord_dir.y);
                let side = length(across);
                let normal = across / max(side, .0001);
                let pitch = pixel * length(normal / axes.yz);
                let aspect = axes.x / axes.y;
                let ridge = smoothstep(1.45, 1.95, aspect) *
                  smoothstep(2.05, 2.20, detail) * smoothstep(.15, .7, side);
                let unresolved = min(1., pitch*pitch/12.);
                // Bend the cross-section of loose filaments along the major
                // axis. Translate only the narrow component, fading the
                // offset with its compression at the pixel scale.
                let bow = .12 * phase.x * min(2., u_loc.x*u_loc.x - .5) *
                  (1. - smoothstep(2., 3.5, aspect)) * (1. - unresolved);
                let y = dot(normal, u_loc.yz);
                let variance = mix(.05, .44, smoothstep(.72, 1., abs(normal.y)));
                let inv = 1. / (variance + (1. - variance) * unresolved);
                let core = 1.0 / (.18 + .82 * min(1., pixel*pixel/(12.*radius*radius)));
                let compact = mix(1., core * exp(.5*q_perp*(1.-core)), .16 * smoothstep(2.3, 2.7, detail) * smoothstep(.15, .55, abs(radial.z)));
                let lane = mix(1., sqrt(inv)*exp(.5*(y*y - (y-bow)*(y-bow)*inv)), .70);
                // Thick envelopes average over independent layers.
                let cold = (1. - smoothstep(.042,.092,axes.z)) *
                  (.92 + .08 * smoothstep(.03,.17,kappa_v * radius));
                dust_density *= mix(compact, lane, ridge) * mix(1., diffuse, cold);
              } else if (q_perp < dust_limit()) {
                {
                  dust_density = dust_foreground(u_loc, chord_dir, sh_dust_frame[k].xyz, phase, detail,
                    sh_dust_frame[k].w, t_star * sqrt_d_v_norm2, near_clip * sqrt_d_v_norm2, step_persp / sqrt_d_v_norm2);
                }
                dust_density = mix(dust_density, 1.0, smoothstep(select(1.6, 2.4, CONFINE_DUST), dust_limit(), q_perp));
              }
              // Condition the 3D clouds on the observed low-extinction
              // window, anchored at the Sun even for other observers.
              // Taper the outer half to the unconstrained column.
              let radius = star_hdr(91u);
              if (radius > 0.) {
                let window = star_header[23];
                let world = star_eye + d_gal_hat * max(sh_dust_frame[k].w, near_clip);
                let delta = world - star_header[21].xyz;
                let depth = dot(delta, window.xyz);
                if (depth > 0.) {
                  let separation = length(delta - depth * window.xyz) / depth;
                  dust_density *= mix(window.w, 1., smoothstep(.5 * radius, radius, separation));
                }
              }
              acc_emit_tint = vec3<f32>(dust_density);
              if (CONFINE_DUST) {
                // The same unit-mean field modulates mass and emissivity.
                // Do not renormalise unresolved columns or add a second sheet.
                acc_m_tau = dust_density;
              } else {
                let axes = sh_dust_frame[k].xyz;
                let sheet = smoothstep(1.4, 3.2, min(axes.x, axes.y) / axes.z);
                let core = dust_core(u_loc.z, chord_dir.z);
                // The closed form assumes an entire Gaussian chord. Near
                // the eye defer to the clipped shells, blending back as
                // the cloud subtends a smaller angle.
                let major = max(axes.x, max(axes.y, axes.z));
                let far = smoothstep(3.0 * major, 14.0 * major, sh_dust_frame[k].w);
                let pixel = abs(t_star) * step_persp;
                let unresolved = smoothstep(0.00047, 0.00115, pixel) * clamp(detail, 0.0, 1.0);
                let envelope = dust_envelope(dust_density, peak_t_pix, far, unresolved, chord_dir.z);
                // A narrow core keeps the lane continuous. Leave enough mass
                // at the parent scale height to cover the bulge shoulders.
                acc_m_tau = mix(envelope, mix(1.0, core, sheet), 0.38 * far);
/*endgas*//*legacy:              let u_turb = vec3<f32>(u_loc.x, u_loc.y * aspect_yz.x, u_loc.z * aspect_yz.y);
              let fil = eval_dust_filament_3d_tex(t_turb3d, s_turb3d, u_turb, phase, detail, eff_log2_diam);
              acc_m_tau = min(fil, 6.0);
              acc_emit_tint = vec3<f32>(acc_m_tau);
              // The column cap flattens resolved peaks when dust itself shines.
              // Roll off mid-IR emission smoothly without changing extinction.
              if (obs.sky_cfg.y > 0.5 && fil > 3.0) {
                acc_emit_tint = vec3<f32>(3.0 + 3.0*log(fil/3.0));
*/              }
            } else if (arch == ARCHETYPE_HII_NEBULA) {
/*gas*/              // Colour comes from the passband integral of the SSP and
              // nebular spectrum. Foreground gas alone supplies extinction.
              if (detail >= 2.0) {
                // Clumpy recombination emission and embedded stars.
                // Use the same unit-mean column texture in all bands.
                let footprint = 24.0 * exp2(-log2_diam_px);
                let large = column_sample(.19 * u_loc + phase, footprint, 1.0);
                let small = column_sample(.78 * u_loc.yzx - phase, 4.0*footprint, 1.0);
                // Open fronts break out on one side of the cloud. An
                // odd gradient preserves the symmetric envelope integral.
                let front = 1.0 + .91*sin(phase.x)*tanh(3.0*u_loc.x);
                // Taper the fingers towards the ionising source and
                // deflect their tips with the large-scale density field.
                let finger = u_loc*vec3f(.11,.39,.39) / (1.0+.24*abs(u_loc.x));
                let pillar = column_sample(finger+phase.zxy+.038*min(large,3.0), 2.2*footprint, 1.0);
                // Limb-brighten a swept front. Multiplying a circular
                // Gaussian by 4.5 q exp(-q) preserves the 2D integral.
                // Dense fingers shadow their interiors and expose a skin.
                let skin = 4.0 * pillar / ((1.0+pillar)*(1.0+pillar));
                let rim = 4.5*q_perp*exp(-q_perp);
                let shell = mix(1.,rim,.72) * front;
                let knots = mix(small,large,.62) * mix(1.,skin,.75);
                let core = 12.0 * exp(-5.5*q_perp) * mix(1.0,small,.45);
                let resolved = smoothstep(1.5,4.0,log2_diam_px);
                // The same total spectrum illuminates the cloud, but its
                // continuum comes from the embedded association. Separate
                // the two profiles before applying foreground extinction.
                let f = vec3u(seed_k >> 12u,seed_k >> 18u,seed_k >> 24u) & vec3u(63u);
                let continuum = mix(1.,core,.72);
                let line = .08 + .92*knots*shell;
                let emission = mix(vec3f(line),vec3f(continuum),vec3f(f)/63.);
                acc_emit_tint = mix(vec3f(1.),emission,resolved);
              }
/*endgas*//*legacy:              let hii_v = eval_hii_shell_3d_tex(t_turb3d, s_turb3d, u_loc, q_perp, phase, detail, eff_log2_diam);
              var emit_tint = vec3<f32>(1.0);
              let z_t = hii_v.z * hii_strat;
              if (z_t < 0.0) {
                emit_tint = mix(vec3<f32>(1.0), hii_oiii, min(-z_t, 1.0));
              } else if (z_t > 0.0) {
                emit_tint = mix(vec3<f32>(1.0), hii_if, min(z_t, 1.0));
              }
              acc_emit_tint = emit_tint * hii_v.x;
              acc_m_tau = hii_v.y;
              // Close-up S4/S5 dark Bok-globule & elephant-trunk self-absorption inside L0 H II blisters
              // (zero effect at S1-S3 where eff_log2_diam < 6.4 -> 100.00% flux conservation in physics_validator!):
              let w_bok_self = smoothstep(6.4, 8.8, eff_log2_diam);
              if (peak_t_pix <= 1e-5 && w_bok_self > 1e-3) {
                let tr_bok = exp(-min(hii_v.y * 0.34 * w_bok_self * k_ext, vec3<f32>(4.2)));
                acc_emit_tint = acc_emit_tint * tr_bok * (1.0 + 0.18 * w_bok_self);
              }
*/            } else {
              let u_agn = u_loc * vec3<f32>(1.8, 1.8, 0.65);
              let fil_agn = min(eval_dust_filament_3d_tex(t_turb3d, s_turb3d, u_agn, phase, detail, eff_log2_diam), 6.0);
              acc_emit_tint = vec3<f32>(fil_agn);
              acc_m_tau = fil_agn;
            }

            let cloud_emit_rgb = select(flux_k * acc_emit_tint * (chord_emit * g_perp), vec3<f32>(0.0), is_scatter_debug);
            let dtau_v = clamp(peak_t_pix * acc_m_tau, 0.0, 18.0);
            if (dtau_v > 1e-5) {
              let tau_rgb = dtau_v * k_ext;
              let tr_step = exp(-min(tau_rgb, vec3<f32>(30.0)));
              let one_minus_tr = vec3<f32>(1.0) - tr_step;
              let phi = select(
                vec3<f32>(1.0) - 0.5 * tau_rgb,
                one_minus_tr / max(tau_rgb, vec3<f32>(1e-4)),
                tau_rgb >= vec3<f32>(1e-3),
              );
              var inscatter_rgb = vec3<f32>(0.0);
              if (enable_inscatter && max_tr * dtau_v > 3.2e-3) {
                let lc = splat_lights[ksi.z];
                if (lc.l0_dir_tau.w >= 0.0) {
                  let us_xy = unpack2x16float(bitcast<u32>(lc.l0_irr_ustep.w));
                  let us_z = unpack2x16float(bitcast<u32>(lc.l1_irr_ustep.w));
                  let light_dot = dot(u_loc, vec3<f32>(us_xy.x, us_xy.y, us_z.x));
                  // `u_light_step` points FROM cloud centre TOWARD the light source:
                  // - `light_dot > 0` is the ILLUMINATED front rim facing the star/bulge (low self-shadowing, high irradiance!)
                  // - `light_dot < 0` is the self-shielded shadow side away from the star/bulge (deep ink-black IRDC core!)
                  let light_depth_frac = clamp(0.46 - 0.88 * light_dot, 0.05, 1.35);
                  let tau_intra = (0.25 + 0.34 * light_depth_frac) * dtau_v + 0.16 * peak_t_pix * min(acc_m_tau, 2.8) * light_depth_frac;
                  let core_shield = exp(-0.46 * max(dtau_v * light_depth_frac - 0.85, 0.0) * k_ext * smoothstep(4.8, 7.2, log2_diam_px));
                  // Zero-spill close-range directional irradiance gradient across camera-enclosing clouds (`log2_diam_px > 6.0`):
                  let near_grad = mix(
                    1.0,
                    clamp(1.0 + 0.72 * light_dot, 0.36, 2.35),
                    smoothstep(5.8, 8.2, log2_diam_px),
                  );
                  let l0_irr = lc.l0_irr_ustep.xyz * near_grad * core_shield;
                  let l0_cos = dot(lc.l0_dir_tau.xyz, d_gal_hat);
                  let l1_irr = lc.l1_irr_ustep.xyz * near_grad * core_shield;
                  let l1_cos = dot(lc.l1_dir_tau.xyz, d_gal_hat);
                  if (max(l0_irr.x, max(l0_irr.y, l0_irr.z)) > 1e-6) {
                    inscatter_rgb = inscatter_rgb + eval_lean_cloud_inscatter_rgb(
                      one_minus_tr, dtau_v, lc.l0_dir_tau.w + tau_intra, l0_cos,
                      l0_irr, k_ext, albedo_rgb, g_rgb, ms_boost,
                    );
                  }
                  if (max(l1_irr.x, max(l1_irr.y, l1_irr.z)) > 1e-6) {
                    inscatter_rgb = inscatter_rgb + eval_lean_cloud_inscatter_rgb(
                      one_minus_tr, dtau_v, lc.l1_dir_tau.w + tau_intra * 0.65, l1_cos,
                      l1_irr, k_ext, albedo_rgb, g_rgb, ms_boost,
                    );
                  }
                }
              }
              accum_rgb = accum_rgb + trans_rgb * (cloud_emit_rgb * phi + inscatter_rgb);
/*gas*/              trans_rgb = attenuate(&physical_rgb, tr_step, present_mode == 1u);
/*endgas*//*legacy:              trans_rgb = trans_rgb * tr_step;
*/              accum_tau_v = accum_tau_v + dtau_v;
            } else {
              accum_rgb = accum_rgb + trans_rgb * cloud_emit_rgb;
            }
            continue;
          }
          overdraw = overdraw + 1.0;

          // =========================================================================
          // Smooth Stellar / Cluster / Linear Parity (`present_mode == 0u`) Single-Chord Path
          // =========================================================================
          let q_3d = q_perp;
          var env_emit: f32 = 0.0;
          var env_tau: f32 = 0.0;

          if (arch == ARCHETYPE_DIFFUSE_STELLAR) {
            let q_taper_s = select(1.0, smoothstep(q_max_k, q_max_k * 0.72, q_3d), is_full_scene);
            if (is_full_scene && detail > 1.2) {
              let c_exp = clamp(detail, 1.60, 2.55);
              let q_gen = pow(
                pow(abs(u_loc.x) + 1e-5, c_exp) +
                pow(abs(u_loc.y) + 1e-5, c_exp) +
                pow(abs(u_loc.z) + 1e-5, c_exp),
                2.0 / c_exp,
              );
              let g = exp(-0.5 * q_gen) * (1.0 - 0.14 * (c_exp - 2.0)) * q_taper_s;
              env_emit = g;
              env_tau = g;
            } else {
              let g = exp(-0.5 * q_3d) * q_taper_s;
              env_emit = g;
              env_tau = g;
            }
          } else if (arch == ARCHETYPE_FRACTAL_DUST) {
            let phase = phase_from_seed_u32(seed_k);
/*gas*/            // Only the canonical Python parity path reaches this branch.
/*endgas*/            let g = exp(-0.5 * q_3d) * eval_dust_filament_3d(u_loc, phase, detail);
            env_emit = g;
            env_tau = g;
          } else if (arch == ARCHETYPE_HII_NEBULA) {
            let phase = phase_from_seed_u32(seed_k);
            let g = exp(-0.5 * q_3d);
            env_emit = g * eval_hii_shell_3d(u_loc, q_3d, phase, detail);
            let r_u = sqrt(max(q_3d, 0.0));
            env_tau = g * smoothstep(0.45, 1.35, r_u) * 1.25;
          } else if (arch == ARCHETYPE_STAR_CLUSTER) {
            // Smoothly hand off unresolved L0 cluster puff to resolved dynamic-octree King/EFF individual stars
            // (`CameraStarfieldRefiner` spawns thousands of stars around `ctx.anchors` as `log2_diam_px` crosses 3.8..6.0;
            // fading the unresolved diffuse ball eliminates giant circular blue dandelion puffballs at S3/S4/S5 while
            // keeping `present_mode == 0u` (`is_full_scene == false`) at 100.00% flux conservation!):
            var unres_fade = 1.0;
            var q_sc = q_3d;
            let phase = phase_from_seed_u32(seed_k);
            if (is_full_scene) {
              unres_fade = 1.0 - 0.94 * smoothstep(3.6, 5.8, log2_diam_px);
              if (unres_fade <= 1e-3) {
                continue;
              }
              let ph_w = phase * 0.318309886;
              let w_sc = textureSampleLevel(t_turb3d, s_turb3d, u_loc * 0.52 + ph_w, 0.0);
              let u_sc = u_loc + (w_sc.xyz - vec3<f32>(0.5)) * (1.25 * smoothstep(2.6, 5.0, log2_diam_px));
              q_sc = dot(u_sc, u_sc);
            }
            let q_taper_sc = select(1.0, smoothstep(q_max_k, q_max_k * 0.45, q_3d), is_full_scene);
            let king = ((0.62 * 2.2 * exp(-1.1 * q_sc)) + 0.38 * 0.65 * exp(-0.36 * q_sc)) * q_taper_sc * unres_fade;
            env_emit = king;
            if (!is_full_scene) {
              // Frozen transport twin uses the original King mixture
              // and seed-space granularity before cluster refinement.
              env_emit = 0.62 * 2.2 * exp(-1.1 * q_3d) + 0.38 * 0.65 * exp(-0.325 * q_3d);
              if (detail > 1e-4) {
                let ng = vnoise3_f32(u_loc * 3.4 + phase * 6.13, 0x165667b1u);
                env_emit *= mix(1.0, clamp(0.58 + 1.15 * ng * ng, 0.38, 1.85), clamp(detail, 0.0, 1.0));
              }
            }
            env_tau = 0.0;
          } else if (arch == ARCHETYPE_POINT_STAR) {
            env_emit = 0.84 * 1.35 * exp(-0.675 * q_3d) + 0.16 * 0.32 * exp(-0.16 * q_3d);
            env_tau = 0.0;
          } else {
            let phase = phase_from_seed_u32(seed_k);
            let g = exp(-0.5 * q_3d) * eval_dust_filament_3d(u_loc * vec3<f32>(1.8, 1.8, 0.65), phase, detail);
            env_emit = g;
            env_tau = g;
          }

          var emit_rgb = select(flux_k * (chord_emit * env_emit), vec3<f32>(0.0), is_scatter_debug);
          if (stellar && !star_on) {
            emit_rgb *= stellar_sample(vec2u(px,py), pitch, sqrt_d_v_norm2, exp2(kd_unpacked.x)*chord_len*env_emit, seed_k);
          }
          if (star_on && (arch == ARCHETYPE_DIFFUSE_STELLAR || arch == ARCHETYPE_STAR_CLUSTER)) {
            let direct = trans_rgb * emit_rgb;
            response += vec4f(direct, direct.y * accum_tau_v);
            emit_rgb = split_resolved(emit_rgb, t_star, inverseSqrt(dt_norm2), near_clip, star_pc, trans_rgb,
                                      star_cut, star_eye, d_gal_hat, star_sun_ray, &star_bins, &star_rgb, &star_owned, &faint_moments);
          }
          let tau_v = clamp(kappa_v * chord_tau * env_tau, 0.0, 18.0);
          if (tau_v > 1e-5) {
            let tau_rgb = tau_v * k_ext;
            let phi = self_atten_phi(tau_rgb);
            accum_rgb = accum_rgb + trans_rgb * emit_rgb * phi;
/*gas*/            trans_rgb = attenuate(&physical_rgb, exp(-min(tau_rgb, vec3<f32>(30.0))), present_mode == 1u);
/*endgas*//*legacy:            trans_rgb = trans_rgb * exp(-min(tau_rgb, vec3<f32>(30.0)));
*/            accum_tau_v = accum_tau_v + tau_v;
          } else {
            accum_rgb = accum_rgb + trans_rgb * emit_rgb;
          }
        }
      }
    }
    workgroupBarrier();
    base = base + CHUNK_SIZE;
  }

  if (inside) {
    let pix_idx = py * w_u + px;
    if (star_hdr(0u) > .5) {
      // Stars are drawn down to the isolated detection limit (the sky pass
      // caps their density per pixel); a crowded field is not smooth below
      // its confusion limit, its stars blend into texture. Cumulative counts
      // at the edges, faintest last (the cut), less the stars the catalogue
      // owns at each edge.
      let h = pcg3d_sky(px, py, obs.counts_pad.y ^ 0x7cba15efu);
      let fraction = population_fraction(response.xyz, star_rgb + faint_moments.xyz, catalogue);
      star_rgb *= fraction;
      let faint = faint_moments.xyz * fraction;
      // The raster tap ends here, before the sky pass reconstructs
      // either the stellar continuum or the resolved population.
      if (present_mode == 2u && (obs.counts_pad.w & 1u) != 0u) {
        accum_rgb += faint + star_rgb;
        star_rgb = vec3f(0.);
      } else if (star_hdr(2u) > 0.) {
        unresolved_rgb += faint * fluctuation_gain(faint.y, faint_moments.w * fraction.y, h);
      } else {
        accum_rgb += faint;
      }
      let drawn = star_cut;
      var counts: array<f32, 4>;
      for (var j = 0u; j < STAR_EDGES; j++) {
        let m = star_cut - STAR_EDGE_STEP * f32(STAR_EDGES - 1u - j);
        var n = 0.0;
        for (var k = 0u; k < STAR_BINS; k++) {
          if (star_bins[k] > 0.) { n += star_bins[k] * star_brighter(m - STAR_BIN_STEP * f32(k)); }
        }
        counts[j] = max(n - star_owned[j], 0.);
      }
      // Only transfer what the sky pass will decode. Keep quantisation
      // remainders in the continuum, including out-of-gamut channels.
      let star_texel = star_pack(counts, star_cut, drawn, star_rgb);
      accum_rgb += star_rgb - star_unpack(star_texel).rgb;
      textureStore(star_image, vec2u(px, py), star_texel);
    }
    if (split_stars || star_on) {
      response.w /= max(response.y, 1e-30);
      textureStore(dust_response, vec2u(px,py), bitcast<vec4u>(response));
      textureStore(continuum, vec2u(px,py), bitcast<vec4u>(vec4f(unresolved_rgb,0)));
    }
    fg_emission[pix_idx] = vec4<f32>(accum_rgb + catalogue, accum_tau_v);
    fg_trans[pix_idx] = vec4<f32>(trans_rgb, overdraw);
  }
}

var<workgroup> sh_gathered: atomic<u32>;

// Revisit the same conservative bounds as scatter. Gathering costs a scan of
// the primitive array, but only for tiles beyond the first pool allocation.
fn covers_tile(b: vec4<u32>, xy: vec2<u32>, tiles_x: u32) -> bool {
  if ((b.w & 3u) == 0u) {
    return false;
  }
  let y0 = unpack_tile_i16(b.x >> 16u);
  let y1 = unpack_tile_i16(b.y >> 16u);
  let y = i32(xy.y);
  if (y < y0 || y > y1) {
    return false;
  }
  let span = conic_row_tile_span_i32(
    unpack_tile_i16(b.x), unpack_tile_i16(b.y), y0, y1, y, i32(tiles_x), b.w,
  );
  return span.x <= i32(xy.x) && i32(xy.x) <= span.y;
}

// Each worker owns a disjoint slice large enough for the busiest tile and
// scratch. It can start its next whole tile as soon as its pixels are finished,
// without a device-wide barrier or a synchronous readback in the display loop.
@compute @workgroup_size(16, 16, 1)
fn spill_tiles(
  @builtin(workgroup_id) wid: vec3<u32>,
  @builtin(num_workgroups) groups: vec3<u32>,
  @builtin(local_invocation_id) lid: vec3<u32>,
) {
  let tid = lid.y * 16u + lid.x;
  let tiles_x = u32(obs.tile_cfg.x);
  let off = wid.x * (arrayLength(&tile_entries) / groups.x);
  for (var t = wid.x; t < u32(obs.tile_cfg.z); t += groups.x) {
    if (tid == 0u) {
      sh_tile_meta.x = tile_offsets[t];
      atomicStore(&sh_gathered, 0u);
    }
    if (workgroupUniformLoad(&sh_tile_meta).x != DEFERRED_TILE) {
      continue;
    }
    let xy = vec2<u32>(t % tiles_x, t / tiles_x);
    for (var i = tid; i < obs.counts_pad.x; i += 256u) {
      let b = tile_bounds[i];
      if (covers_tile(b, xy, tiles_x)) {
        let slot = atomicAdd(&sh_gathered, 1u);
        tile_entries[off + slot] = tile_entry(b.z, i, obs.counts_pad.x);
      }
    }
    workgroupBarrier();
    storageBarrier();
    if (tid == 0u) {
      let count = atomicLoad(&sh_gathered);
      sh_tile_meta.y = count;
      tile_cursors[t] = count;
    }
    let cnt = workgroupUniformLoad(&sh_tile_meta).y;
    let sorted = sort_tile(off, cnt, tid);
    storageBarrier();
    raster_tile(xy, lid.xy, tid, sorted, cnt);
    storageBarrier();
    workgroupBarrier();
  }
}
/*gas*/
// Sample the existing curl-warped ridges in physical cloud coordinates.
// The columns are orthogonal with equal length, so rotating off the grid
// introduces no preferred stretch. Independent phases break up repeats.
fn dust_axes(a: vec3<f32>, b: vec3<f32>, c: vec3<f32>) -> vec3<f32> {
  return vec3<f32>(1.0) / max(vec3<f32>(length(a), length(b), length(c)), vec3<f32>(1e-8));
}

// Periods of the two disc column slices in scene units. Each tile holds
// wavelengths of 1/2 to 1/32 of its period, so together they span the
// cascade from the kpc complexes down to the packets.
const DISC_A: f32 = .5;
const DISC_B: f32 = .18;

// Differential rotation backtrace over one eddy turnover (DESIGN.md R4)
// and its local strain q Omega t_e, interpolated in sqrt(R) from the
// table of gas-field.ts shearTable.
fn eddy_shear(r: f32) -> vec2f {
  let u = clamp(15. * sqrt(r / max(u_vol.dust_ism.w, 1e-6)), 0., 15.);
  let i = min(u32(u), 14u);
  let j = i + 1u;
  let a = u_vol.dust_shear[i / 4u][i % 4u];
  let b = u_vol.dust_shear[j / 4u][j % 4u];
  // R d/dR = (u / 2) d/du.
  return vec2f(u_vol.dust_winding * mix(a, b, u - f32(i)), .5 * u * abs(b - a));
}

fn sigma_channel(densities: vec4f, sigma: f32) -> f32 {
  let u = sigma * 4.0;
  let i = min(u32(u), 3u);
  return mix(vec4f(1.0, densities.xyz)[i], densities[i], u - f32(i));
}

fn column_sample(pos: vec3f, footprint: f32, sigma: f32) -> f32 {
  return sigma_channel(textureSampleLevel(t_column, s_column, pos, log2(max(footprint, 1.0))), sigma);
}

fn disc_sample(pos: vec3f, footprint: f32, sigma: f32) -> f32 {
  return sigma_channel(textureSampleLevel(t_disc, s_column, pos, log2(max(footprint, 1.0))), sigma);
}

fn dust_texture(q: vec3<f32>) -> vec4<f32> {
  return textureSampleLevel(t_turb3d, s_turb3d, q, 0.0);
}

fn dust_sample(p: vec3<f32>, phase: vec3<f32>, pixel: f32, detail: f32) -> f32 {
  let q = mat3x3<f32>(
    vec3<f32>(1.0, 2.0, 2.0), vec3<f32>(2.0, 1.0, -2.0), vec3<f32>(-2.0, 2.0, -1.0),
  ) * (p * 2.1) + phase * 0.318309886;
  let a = dust_texture(q);
  var field = dot(a.xy - 0.5, vec2f(1.0, 0.72));
  // Fade each finer band with its physical footprint. The smooth alpha
  // channel bends the next set of ridges without imposing a common axis.
  let fine = 1.0 - smoothstep(0.00047, 0.00115, pixel);
  let micro = 1.0 - smoothstep(0.00008, 0.00036, pixel);
  if (fine > 0.0) {
    let b = dust_texture(q.zxy * 5.71 + a.w * 0.08);
    field += fine * dot(b.xy - 0.5, vec2f(0.83, 0.60));
    if (micro > 0.0) {
      let c = dust_texture(q.yzx * 19.3 + b.w * 0.11);
      field += micro * dot(c.xy - 0.5, vec2f(0.75, 0.44));
    }
  }
  if (CONFINE_DUST) {
    // Budget only sub-splat variance. The three filtered bands have
    // different powers. Normalise their sum before spending the budget.
    // Measured over 65,536 uniform phases of the filtered RGBA8 bake.
    let variance = 0.0630 + 0.0436 * fine * fine + 0.0319 * micro * micro;
    let centre = -0.1544 - 0.1307 * fine - 0.1058 * micro;
    let strength = clamp(detail / 1.38, 0.0, 1.0) * (1.0 - smoothstep(0.006, 0.020, pixel));
    let sigma = 0.96 * strength;
    // Third cumulant of the skewed ridges corrects the lognormal mean.
    let bias = sigma * sigma * (0.5 - (0.042 - 0.014 * fine - 0.005 * micro) * sigma);
    return exp(sigma * (field - centre) * inverseSqrt(variance) - bias);
  }
  // Round 8 reference for comparisons before the golden rebaseline.
  // Keep contrast as the finer bands fade. The baked ridges are skewed,
  // so the Gaussian log-normal correction would change the mean column.
  // Fit log(mean(exp(sig * field))) over uniformly phased GPU samples
  // at the band transitions. The browser test checks the filtered volume.
  let coarse = 1.0 - fine;
  let bias = 0.57 + coarse * (0.2 + 0.77 * coarse * coarse)
                  + micro * (0.77 * micro - 0.72);
  let strength = min(detail / 1.38, 1.0) * (1.0 - smoothstep(0.006, 0.020, pixel));
  let sig = mix(2.484, 1.601, fine) * strength;
  return exp(sig * (field * 5.0) - strength * strength * bias);
}

// Retain the analytic column in tenuous wings. Otherwise a single
// intermittent ridge can appear as a detached opaque knot. Nearby shells
// sample fewer independent structures, so temper their contrast too.
fn dust_envelope(density: f32, tau: f32, far: f32, unresolved: f32, dir_z: f32) -> f32 {
  let contrast = mix(0.12, mix(0.24, 1.0, far), smoothstep(0.01, 0.18, tau));
  let envelope = mix(1.0, density, contrast);
  // Approximate gaps between unresolved knots with the Poisson opacity
  // (1 - exp(-2)) / 2. Grazing chords cross overlapping ridges, so fade
  // back to full coverage along the layer. Emissivity uses the full mass.
  let gaps = smoothstep(0.2, 0.95, abs(dir_z));
  return envelope * mix(1.0, 0.43233236, unresolved * gaps);
}

// Embed a cold layer of one quarter the parent height in flattened clouds.
// In whitened coordinates its density relative to the envelope is
// 4 exp(-7.5 z²). Average over z = centre_z + t dir_z with t ~ N(0, 1).
// A ray normal to the sheet sees the same integrated mass.
fn dust_core(centre_z: f32, dir_z: f32) -> f32 {
  let inv_var = 1.0 / (1.0 + 15.0 * dir_z * dir_z);
  return 4.0 * sqrt(inv_var) * exp(-7.5 * centre_z * centre_z * inv_var);
}

fn dust_chord(
  centre: vec3<f32>, direction: vec3<f32>, frame: vec3<f32>,
  phase: vec3<f32>, detail: f32, pixel: f32,
) -> f32 {
  if (detail <= 1e-4 || pixel >= 0.020) { return 1.0; }
  // Two equal samples one standard deviation either side of the midpoint
  // integrate a quadratic density variation against the Gaussian exactly.
  // Elongate the distant ridges along the cloud tangent. Nearby shells
  // retain the isotropic field to avoid directional aliasing.
  let stretched = frame * vec3f(0.68, 0.95, 1.0);
  let band = dust_frequency(frame);
  let a = dust_sample((centre + direction) * stretched * band, phase, pixel * band, detail);
  let b = dust_sample((centre - direction) * stretched * band, phase, pixel * band, detail);
  return 0.5 * (a + b);
}

// Close to a flattened cloud, the whitened closest point slides rapidly
// along the ray as latitude changes. Sampling there stretches even isotropic
// turbulence into horizontal streaks. Use concentric shells about the eye
// instead, with Gaussian weights to preserve the analytic foreground column.
fn dust_foreground(
  centre: vec3<f32>, direction: vec3<f32>, frame: vec3<f32>,
  phase: vec3<f32>, detail: f32, distance: f32, depth: f32, near: f32, angular_pixel: f32,
) -> f32 {
  if (detail <= 1e-4) { return 1.0; }
  let major = max(frame.x, max(frame.y, frame.z));
  // Beyond the blend radius the entire cloud uses ordinary quadrature.
  // Test the shared bound before doing any per-ray shell geometry.
  var far_density = 1.0;
  if (distance > 2.5 * major) {
    far_density = dust_chord(centre, direction, frame, phase, detail, abs(depth) * angular_pixel);
  }
  if (distance >= 3.5 * major) { return far_density; }
  let sigma = length(direction * frame);
  let blend = smoothstep(2.5 * major, 3.5 * major, distance);
  // Closely spaced shells keep a single local ridge from dominating
  // the narrow foreground column when the eye lies inside the cloud.
  let band = dust_frequency(frame);
  const shells = 10u;
  let spacing = (distance + 2.0 * major - near) / f32(shells);
  var norm = 0.0;
  var density = 0.0;
  for (var j = 0u; j < shells; j++) {
    let t = near + (f32(j) + 0.5) * spacing;
    let node = (t - depth) / sigma;
    // Beyond 4.292 sigma the Gaussian weight is below 1e-4.
    if (abs(node) > 4.291932) { continue; }
    let weight = exp(-0.5 * node * node);
    // Increase the local correlation length equally in all directions.
    let p = (centre + node * direction) * frame * 0.62;
    density += weight * dust_sample(p * band, phase, t * angular_pixel * band, detail);
    norm += weight;
  }
  if (norm == 0.0) { return 1.0; }
  return mix(density / norm, far_density, blend);
}

// A compile-time switch keeps the round 8 reference out of the hot path.
const CONFINE_DUST = true;

fn dust_limit() -> f32 {
  // q is squared perpendicular distance in whitened splat coordinates.
  return select(7.0, 3.0, CONFINE_DUST);
}

// The coarsest baked period is 1 / (4 * 3 * 2.1) scene units. Keep
// even the stretched ridges below the cloud diameter and scale the
// detector footprint with them, so unresolved structure tends to unity.
fn dust_frequency(frame: vec3f) -> f32 {
  let radius = max(frame.x, max(frame.y, frame.z));
  return select(1.0, max(1.7, 0.032 / max(radius, 1e-6)), CONFINE_DUST);
}
/*endgas*/