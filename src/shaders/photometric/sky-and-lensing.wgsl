// #import ./sky-and-lensing/bindings.wgsl
// #import ./sky-and-lensing/hash.wgsl
// #import ./sky-and-lensing/sky-geometry.wgsl
// #import ./sky-and-lensing/lens-model.wgsl
// #import ./sky-and-lensing/spectra.wgsl
// #import ./sky-and-lensing/sky-layers.wgsl
// #import ./sky-and-lensing/lensed-sources.wgsl
// #import ./sky-and-lensing/optics.wgsl
// #import ./sky-and-lensing/detector.wgsl
// #import ./sky-and-lensing/display.wgsl
// #import ./sky-and-lensing/look.wgsl
// #import ./sky-and-lensing/press.wgsl
// #import ./sky-and-lensing/scene-light.wgsl

// Compose linear sky radiance first. Only fs_display reads the telescope output.
struct VsOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) uv: vec2<f32>,
}

@vertex
fn vs_main(@builtin(vertex_index) vi: u32) -> VsOut {
  let x = f32((vi << 1u) & 2u);
  let y = f32(vi & 2u);
  var vertex: VsOut;
  vertex.pos = vec4<f32>(x * 2.0 - 1.0, 1.0 - y * 2.0, 0.0, 1.0);
  vertex.uv = vec2<f32>(x, y);
  return vertex;
}

@fragment
fn fs_main(input: VsOut) -> @location(0) vec4<f32> {
  let p = min(vec2u(input.pos.xy),vec2u(obs.screen_cfg.xy)-1u);
  return scene_radiance(input.pos.xy,raster_light(p.y*u32(obs.screen_cfg.x)+p.x));
}

// Linear scene radiance at a pixel centre (fragment position).
fn scene_radiance(pos: vec2<f32>, em: vec4f) -> vec4<f32> {
  let w_u = u32(obs.screen_cfg.x);
  let h_u = u32(obs.screen_cfg.y);
  let px = min(u32(floor(pos.x)), w_u - 1u);
  let py = min(u32(floor(pos.y)), h_u - 1u);
  let pix_idx = py * w_u + px;

  var i_fg = max(em.xyz, vec3<f32>(0.0));
  let tau_v = em.w;
  // The raster's own expression: no full-screen transmittance read.
  let t_fg = clamp(exp(-obs.k_ext_flags.xyz * tau_v), vec3<f32>(0.0), vec3<f32>(1.0));

  if (obs.counts_pad.z == 0u) {
    return vec4<f32>(i_fg, 1.0);
  }

  if (obs.counts_pad.z == 2u && obs.counts_pad.w == 1u) {
    return vec4<f32>(i_fg, tau_v);
  }

  let debug_mode = obs.counts_pad.w;
  if (debug_mode == 1u) {
    return vec4<f32>(colormap_inferno(1.0 - exp(-tau_v * 0.55)), 1.0);
  }
  if (debug_mode == 2u) {
    return vec4<f32>(t_fg, 1.0);
  }
  if (debug_mode == 5u) {
    return vec4<f32>(colormap_turbo(clamp(fg_trans[pix_idx].w / 240.0, 0.0, 1.0)), 1.0);
  }

  let p_px = vec2<f32>(pos.x, pos.y);
  let seed = obs.counts_pad.y;

  if (debug_mode == 0u && obs.counts_pad.z == 1u) {
    i_fg = optics_motion_blur(i_fg, p_px, w_u, h_u);
  }

  // Sky and scattering already occur once in the complete scene.
  if (obs.screen_cfg.w > 0.0) { return vec4<f32>(i_fg, tau_v); }

  var i_total = i_fg;

  if (debug_mode == 0u) {
    let fp = sky_focal_and_pan_px();
    let px_per_rad = fp.x;
    let eye_3d = camera_eye_world_3d(obs);
    let alpha_px = total_lens_deflection_px(p_px);
    let has_lens = dot(alpha_px, alpha_px) > 1e-6;
    let dir_unlens = pixel_to_world_dir(p_px);
    let lam_um = u_sky.band_lambdas_mode.y;
    let dens_raw = clamp(u_sky.wave_and_flags.y, 0.0, 2.5);
    let bg_visible = max(t_fg.x, max(t_fg.y, t_fg.z)) > 1.5e-3;

    let i_bg = scene_background_sky(
      p_px, eye_3d, px_per_rad, alpha_px, has_lens, dir_unlens, lam_um, dens_raw, bg_visible, seed,
    );

    var i_cluster_members = vec3<f32>(0.0);
    if (bg_visible) {
      i_cluster_members = eval_cluster_member_galaxies(p_px);
    }

    let cirrus_str = u_sky.sky_fx_cfg.y;
    let mode_b_active = u32(round(u_sky.artefact_cfg.w)) > 0u;

    // Project sky radiance through the same rectilinear Jacobian as
    // diffuse chords. The procedural sky is a relative radiance model.
    let slope = (p_px - obs.screen_cfg.xy * 0.5) / obs.reserved0.y;
    let omega = obs.flux_cfg.x * pow(1.0 + dot(slope,slope), -1.5);
    i_total = i_fg + t_fg * (i_bg + i_cluster_members) * omega;

    let pitch = sqrt(obs.flux_cfg.x);
    if (obs.sky_cfg.x>.5 && dens_raw>1e-4) {
      let scale = field[u32(field[3].w)].y;
      i_total += local_group(dir_unlens,eye_3d*scale,pitch,t_fg)*omega*smoothstep(0.,.06,dens_raw);
    }
    if (u_sky.foreground_cfg.x>.5 && pitch<1.75) {
      i_total += foreground_stars(dir_unlens,pitch,seed)*omega*(1.0-smoothstep(1.25,1.75,pitch));
    }

    // Galactic cirrus is an Earth-observer foreground that will move to the observing context with the survey foreground.
    if (cirrus_str > 1e-3 && (mode_b_active || cirrus_str > 0.35) && obs.sky_cfg.x > 0.5) {
      let in_disc_w = observer_in_disc_weight(eye_3d);
      i_total = scene_galactic_cirrus(i_total, eye_3d, dir_unlens, lam_um, seed, cirrus_str, in_disc_w);
    }

    let unmodelled = u32(u_sky.foreground_cfg.z);
    if (unmodelled > 0u) {
      i_total = select(i_total,i_fg,(vec3u(unmodelled) & vec3u(1u,2u,4u)) != vec3u(0u));
    }

    // Behind all of them and in every band that sees it; bent like the deep field.
    i_total += t_fg * first_light(p_px - alpha_px) * omega;

    if (u_sky.artefact_cfg.x == 1.0) {
      i_total += satellite_trail(p_px, seed);
    }

  }
  if (has_layer(obs)) { i_total = with_layer(vec2u(px, py), i_fg, i_total); }
  return vec4<f32>(max(i_total, vec3<f32>(0.0)), tau_v);
}

// Survey stretches of noiseless stacks band visibly in smooth 8-bit sky.
// Add one code of triangular dither before the target quantises. Pixels
// already at black or white keep their value.
fn survey_dither(c: vec4f, p: vec2f) -> vec4f {
  // HDR output has no 8-bit steps. The retina already carries photon noise.
  if (u_cam_opt.opt2.w > 0.5 || u_cam_opt.opt3.y > 0.5) { return c; }
  let h = pcg3d_sky(u32(p.x),u32(p.y),0x6d2b79f5u);
  let d = (u32_to_u01(h.x)-u32_to_u01(h.y))/255.0;
  let keep = (c.rgb <= vec3f(0)) | (c.rgb >= vec3f(1));
  return vec4f(select(saturate(c.rgb+d),c.rgb,keep),c.a);
}

@group(0) @binding(31) var marks: texture_2d<f32>;

@fragment
fn fs_display(input: VsOut) -> @location(0) vec4<f32> {
  // Nearest-neighbour crop addresses the same detector sample (including
  // its noise) for every replica. Linear taps retain the uncropped WCS.
  let centre = obs.screen_cfg.xy * 0.5;
  let crop = select(1.0, max(1.0, u_cam_opt.digital_crop), obs.counts_pad.z == 1u);
  let address = floor(centre + (input.pos.xy - centre) / crop);
  let px = u32(address.x);
  let py = u32(address.y);
  if (obs.counts_pad.z == 1u && obs.counts_pad.w == 7u) {
    let zoom = max(1u, u32(ceil(obs.screen_cfg.y / f32(textureDimensions(marks).y))));
    let ink = textureLoad(marks, vec2u(input.pos.xy) / zoom, 0);
    var colour = vec3f(0.02, 0.03, 0.045);
    if (has_layer(obs)) {
      colour = unpack_light(textureLoad(layer_light, vec2u(px, py), 0).x) + colour * textureLoad(layer_through, vec2u(px, py), 0).rgb;
    }
    return vec4f(mix(colour, ink.rgb, ink.a), 1.0);
  }
  let filtered = telescope_pixel(py*u32(obs.screen_cfg.x)+px);
  let debug_mode = obs.counts_pad.w;
  if (obs.counts_pad.z == 2u && u_cam_opt.opt1.y > 0.5) {
    return vec4<f32>(detector_image(input.pos.xy,optical_at(input.pos.xy)),filtered.w);
  }
  if (obs.counts_pad.z != 1u || debug_mode == 1u || debug_mode == 2u || debug_mode == 5u) {
    return filtered;
  }
  let p_px = address + 0.5;
  var observed = filtered.xyz;
  // A look develops the light itself, before any detector noise.
  if (debug_mode == 0u && look.m0.w <= 0.5) { observed = detector_image(p_px,filtered.xyz); }
  return develop_display(input,p_px,filtered,observed);
}

@fragment
fn fs_cells(input: VsOut) -> @location(0) vec4f {
  let centre = obs.screen_cfg.xy*.5;
  let address = floor(centre+(input.pos.xy-centre)/max(1.,u_cam_opt.digital_crop));
  let p = address+.5;
  let filtered = telescope_pixel(u32(address.y)*u32(obs.screen_cfg.x)+u32(address.x));
  return develop_display(input,p,filtered,sampled_image(p));
}

fn develop_display(input: VsOut, p_px: vec2f, filtered: vec4f, i_total: vec3f) -> vec4f {
  let debug_mode = obs.counts_pad.w;
  if (look.m0.w > 0.5 && debug_mode == 0u) { return survey_dither(look_output(filtered.xyz,p_px),input.pos.xy); }
  var extra_disp_rgb = vec3<f32>(0.0);
  if (debug_mode == 0u) {
    if (obs.lens_cfg0.x > 0.5 && u_sky.wave_and_flags.z > 0.5) {
      extra_disp_rgb = overlay_lens_critical_line_rgb(p_px);
    }
  }
  if (u_cam_opt.legacy_rgb > 0.5 && debug_mode == 0u) {
    // legacypipe sdss_rgb uses nMgy/pixel and returns display RGB directly.
    return survey_dither(legacy_rgb_output(i_total, obs.display_weights.xyz),input.pos.xy);
  }
  if (u_cam_opt.press.w>0.0 && debug_mode==0u) {
    // Release processing also starts from a sky-subtracted frame.
    return survey_dither(press_output(black_point(i_total,display_levels().x)+extra_disp_rgb,p_px),input.pos.xy);
  }
  let c_lin = max(white_balance(display_exposure(i_total, extra_disp_rgb, filtered.xyz)),vec3f(0));
  let rgba = display_tonemap(c_lin,p_px);
  if (u_cam_opt.opt0.w <= 0.5) { return survey_dither(rgba,input.pos.xy); }
  return rgba;
}
