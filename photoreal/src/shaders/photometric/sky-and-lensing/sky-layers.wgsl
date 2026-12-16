// #import ./bindings.wgsl
// #import ./hash.wgsl
// #import ./sky-geometry.wgsl
// #import ./spectra.wgsl
// #import ./lensed-sources.wgsl

// Scene-stage sky layers: cosmic-web modulation, the multi-shell 3D deep field, the background composite
// behind the foreground, and Galactic cirrus. Future O stage: scene.

// Fast 1-tap hardware-trilinear cosmic-web filament modulation (replaces 5x analytical vnoise3_f32!)
fn eval_cosmic_web_3d(u_dir: vec3<f32>, seed: u32) -> f32 {
  let off = seed_offset_uvw(seed);
  let tap = textureSampleLevel(t_turb3d, s_turb3d, u_dir * 0.42 + off, 0.0);
  let ridge = clamp(0.5 + 0.85 * (tap.x - 0.5) + 0.45 * (tap.z - 0.5), 0.0, 1.0);
  return pow(ridge, 2.15);
}

// Fast 2-tap hardware-trilinear Galactic Integrated Flux Nebula (IFN) dust cirrus
fn eval_galactic_cirrus_3d(u_dir: vec3<f32>, persp_scale: f32, lam_um: f32, seed: u32, strength: f32) -> vec4<f32> {
  if (strength <= 1e-3) {
    return vec4<f32>(0.0);
  }
  let gal_n = normalize(vec3<f32>(0.28, -0.46, 0.84));
  let lat_env = 0.35 + 0.65 * exp(-abs(dot(u_dir, gal_n)) * 2.2);
  let off = seed_offset_uvw(seed ^ 0x7f4a7c15u);
  let t0 = textureSampleLevel(t_turb3d, s_turb3d, u_dir * 0.38 + off, 0.0);
  let t1 = textureSampleLevel(t_turb3d, s_turb3d, u_dir * 1.12 + off * 1.73 + vec3<f32>(t0.w * 0.08), 0.0);
  let fbm = 0.62 * t0.w + 0.38 * t1.z;
  let wisp = pow(smoothstep(0.45, 0.84, fbm), 1.75) * lat_env * strength;
  if (wisp <= 1e-4) {
    return vec4<f32>(0.0);
  }
  let col_opt = vec3<f32>(0.32, 0.38, 0.52);
  let col_mir = vec3<f32>(0.95, 0.48, 0.22);
  let col = select(col_opt, col_mir, lam_um > 4.5);
  let amp = select(0.012, 0.026, lam_um > 4.5) * clamp(persp_scale, 0.75, 1.4);
  let tau = select(0.18, 0.03, lam_um > 2.0) * wisp;
  return vec4<f32>(col * (wisp * amp), tau);
}

// Table header: three (offset, length, deg^-2, maximum Re) rows and
// mean radiance. Each source occupies two rows (see deep-field.ts).

fn field_gauss(uv: vec2f, axes: vec2f, pitch: f32) -> f32 {
  let v = max(vec2f(0.40*pitch*pitch),axes*axes+vec2f(pitch*pitch/12.0));
  return 0.15915494*exp(-0.5*dot(uv,uv/v))*inverseSqrt(v.x*v.y);
}

// Nonnegative Gaussian mixtures fitted to the enclosed Sersic light,
// convolved component by component with the detector pixel response.
fn field_profile(uv: vec2f, re: f32, shape: vec4f, pitch: f32, phase: f32) -> vec3f {
  let axes = re*vec2f(1,shape.x);
  let n = shape.y;
  let a = field_gauss(uv,axes*.68,pitch);
  let b = field_gauss(uv,axes*1.2,pitch);
  var light = .572*a + .428*b;
  if (n>.8) {
    let c = field_gauss(uv,axes*.32,pitch);
    let d = field_gauss(uv,axes*2.3,pitch);
    light = .104*c+.386*a+.463*b+.047*d;
    if (n>1.5) {
      let e = field_gauss(uv,axes*.09,pitch);
      light = .032*e+.183*c+.271*a+.311*b+.203*d;
      if (n>3.0) { light = (.117*e+.205*c+.181*a+.207*b+.290*d); }
    }
  }
  let detail = smoothstep(.8,2.5,re/pitch);
  if (detail>0.0 && shape.z>=0.) {
    let u = uv/axes;
    if (shape.z>0.5) {
      // Patchy dust and age gradients tilt each knot's continuum.
      // Partition the parent flux separately in every observed band.
      let wave = clamp(u_sky.band_lambdas_mode.xyz/(.55*(1.+shape.w)),vec3f(.18),vec3f(2.));
      var knots = vec3f(0);
      var weights = vec3f(0);
      for(var k=0; k<3; k++) {
        let t = phase + (2.4+.65*sin(phase*5.0))*f32(k);
        let centre = axes*vec2f(cos(t),sin(t))*(.4+.46*f32(k)+.21*sin(7.0*t));
        let age = cos(phase*3.+2.094395*f32(k));
        let weight = exp(.85*sin(4.*t)+1.45*age*log(wave));
        let width = re*(.15+.07*sin(3.*t)+.035*age);
        knots += weight*field_gauss(uv-centre,vec2f(width),pitch);
        weights += weight;
      }
      return mix(vec3f(light),knots/weights,(.34+.16*sin(phase))*detail);
    } else {
      if (n>3.0) { return vec3f(light); }
      // Zero angular mean at each radius. Suppress unresolved structure.
      let r = length(u);
      let az = atan2(u.y,u.x+1e-7)*select(-1.0,1.0,phase>3.141593);
      light *= 1.0+.68*detail*smoothstep(.35,1.0,r)*cos(2.0*az-5.0*log(1.0+r)+phase);
    }
  }
  return vec3f(light);
}

// Gaia DR3 G counts per square degree in half-degree cones. Interpolate
// cumulative counts in |b|, then invert in log N. The two end sightlines
// are NGC 6744 and M51. Longitude and extinction scatter remain unresolved.
fn star_counts(latitude:f32) -> array<f32,6> {
  let low = array<f32,6>(409,1718,5913,9859,15654,23906);
  let mid = array<f32,6>(155,525,1350,2050,3100,4600);
  let high = array<f32,6>(81,281,719,1101,1694,2967);
  var counts:array<f32,6>;
  for(var i=0;i<6;i++) {
    let disc = smoothstep(0.,1.,clamp((latitude-26.1)/14.,0.,1.));
    counts[i] = mix(mix(low[i],mid[i],disc),high[i],smoothstep(40.1,68.6,latitude));
  }
  return counts;
}

fn star_magnitude(rank:f32, counts:array<f32,6>) -> f32 {
  let edges = array<f32,6>(14,16,18,19,20,21);
  if (rank<counts[0]) { return 14.+log(max(1e-6,rank/counts[0]))/1.04; }
  for (var i=1;i<6;i++) {
    if (rank<counts[i]) {
      let fraction = log(rank/counts[i-1])/log(counts[i]/counts[i-1]);
      return mix(edges[i-1],edges[i],fraction);
    }
  }
  // A finite column of faint dwarfs beyond the Gaia sample.
  return 21.-2.*log(max(.0001,2.-rank/counts[5]));
}

fn foreground_stars(dir:vec3f,pitch:f32,seed:u32) -> vec3f {
  // A fixed sphere and random density rank keep positions stationary
  // through camera, latitude and exposure edits.
  let radius = 13000.;
  let counts = star_counts(u_sky.wave_and_flags.w);
  let per_degree = radius*radius/3282.80635;
  let pos = dir*radius;
  let extent = 3.25*pitch;
  let reach = .52*abs(dir)+vec3f(.02+extent*radius/206264.806);
  let lo = vec3i(floor(pos-reach));
  let hi = vec3i(floor(pos+reach));
  var sky = vec3f(0);

  for (var z=lo.z; z<=hi.z; z++) {
    for (var y=lo.y; y<=hi.y; y++) {
      for (var x=lo.x; x<=hi.x; x++) {
        let h = pcg3d_voxel(x,y,z,seed+3u*821u);
        let rank = u32_to_u01(h.x)*per_degree;
        if (rank>=2.*counts[5]) { continue; }
        let a = pcg3d_sky(h.x,h.y,h.z);
        let q = vec3f(f32(x),f32(y),f32(z))+vec3f(u32_to_u01(h.y),u32_to_u01(h.z),u32_to_u01(a.x));
        let r = length(q);
        if (abs(r-radius)>=.5) { continue; }
        let centre = q/r;
        let delta = (dir-centre)*206264.806;
        let dist = dot(delta,delta);
        if (dist>extent*extent) { continue; }
        let mag = star_magnitude(rank,counts);
        let l = max(vec3f(.1),u_sky.band_lambdas_mode.xyz);
        let c = 14388.0/(3000.+4800.*pow(u32_to_u01(a.z),1.+smoothstep(14.,23.,mag)));
        let colour = pow(vec3f(.64)/l,vec3f(3))*(exp(c/.64)-1.0)/(exp(vec3f(c)/l)-1.0);
        sky += colour*pow(10.0,.4*(22.5-mag))*field_gauss(vec2f(sqrt(dist),0),vec2f(0),pitch);
      }
    }
  }
  return sky;
}

// Indirect lists in the unlensed image plane. Lens deflection moves the
// lookup point, never the galaxy. Source profiles are integrated before
// the common telescope and detector passes.
struct ConeSource {
  pos: vec4f,
  axes: vec4f,
  source: vec4f,
  shape: vec4f,
}

fn cone_source(base:u32, header:vec4f, entry:u32) -> ConeSource {
  let j = base+u32(header.z+field[base+entry/4u][entry%4u]);
  let pos = field[j];
  let idx = u32(pos.w);
  return ConeSource(pos,field[j+1u],field[idx],field[idx+1u]);
}

fn cone_light(hit:ConeSource, pixel:vec2f, pitch:f32) -> vec3f {
  let pos = hit.pos;
  let axes = hit.axes;
  let source = hit.source;
  let delta = pixel-pos.xy;
  let d2 = dot(delta,delta)/(axes.w*axes.w);
  if (d2>=1.) { return vec3f(0); }
  let uv = pitch*vec2f(dot(delta,axes.xy),dot(delta,vec2f(-axes.y,axes.x)));
  let profile = field_profile(uv,source.w*pos.z,hit.shape,pitch,axes.z);
  return (1.-smoothstep(.8,1.,d2))*pos.z*pos.z*source.rgb*profile;
}

fn cone_field(pixel:vec2f, pitch:f32, density:f32) -> vec3f {
  let base = u32(field[3].w+field[u32(field[3].w)].w);
  let header = field[base];
  let mean = field[3].rgb*density;
  let cell = floor(pixel/16.);
  if (header.w==0. || any(cell<vec2f(0)) || any(cell>=header.xy)) { return mean; }
  let bin = field[base+1u+u32(cell.x+header.x*cell.y)];
  var sky = vec3f(0);
  for(var i=0u;i<u32(bin.y);i++){
    sky += cone_light(cone_source(base,header,u32(bin.x)+i),pixel,pitch);
  }
  return mix(mean,sky,header.w);
}

// Host-frame kpc. A foreground satellite is not behind the host's dust.
fn local_group(ray:vec3f, eye:vec3f, pitch:f32, transmission:vec3f) -> vec3f {
  let base = u32(field[3].w);
  let header = field[base];
  let a = 1.+header.z;
  var light = vec3f(0);
  for(var i=0u;i<u32(header.x);i++){
    let j = base+1u+3u*i;
    let obj = field[j];
    let offset = obj.xyz-eye;
    let depth = dot(offset,ray);
    if (depth<=0.) { continue; }
    let residual = offset-depth*ray;
    let limit = max(6.*obj.w,3.25*pitch*depth/206264.806);
    if (dot(residual,residual)>limit*limit) { continue; }
    let shape = field[j+2u];
    let colour = field[j+1u];
    // An oblate source has a fixed world normal. Its projected major
    // axis is the line of nodes and q² = cos²(i) + q0² sin²(i).
    let view = normalize(offset);
    let nodes = cross(view,shape.xyz);
    let axis = select(vec3f(1,0,0),nodes*inverseSqrt(max(dot(nodes,nodes),1e-12)),dot(nodes,nodes)>1e-12);
    let mu = dot(view,shape.xyz);
    let q = sqrt(mix(colour.w*colour.w,1.,mu*mu));
    let xy = vec2f(dot(residual,axis),dot(residual,cross(view,axis)))*(206264.806/depth);
    let dl = depth*.001*a*a;
    // Negative detail flag selects a smooth, quiescent spheroid.
    let profile = field_profile(xy,obj.w*206264.806/depth,
      vec4f(q,shape.w,select(0.,-1.,shape.w>1.),0),pitch,shape.x*6.);
    light += select(transmission,vec3f(1),dot(obj.xyz,ray)<0.)*colour.rgb*profile*
      (1.-smoothstep(.8,1.,length(residual)/limit))/(dl*dl);
  }
  return light;
}

fn eval_deep_field_shell_3d(
  eye_world: vec3<f32>,
  dir_bg: vec3<f32>,
  r_shell: f32,
  px_per_rad: f32,
  grid_res: f32,
  spawn_prob: f32,
  size_cells: f32,
  flux_scale: f32,
  z_min: f32,
  z_max: f32,
  pre_web: f32,
  seed_salt: u32,
  lam_um: f32,
) -> vec4<f32> {
  if (spawn_prob <= 1e-5) {
    return vec4<f32>(0.0);
  }
  let hit = intersect_world_shell_3d(eye_world, dir_bg, r_shell);
  let dir_s = hit.u_dir;
  let p3 = dir_s * grid_res;
  let fl_p3 = floor(p3);
  let base_c = vec3<i32>(fl_p3);
  let fr = p3 - fl_p3;
  let p_size = clamp(hit.persp_scale, 0.62, 1.45);
  // Compact sources can be smaller than two arcseconds. A larger radius
  // floor would overrun the one-cell neighbour search and cut off profiles.
  let ang_scale = (size_cells * p_size) / grid_res;
  let max_ang = ang_scale * 1.25;
  let max_chord = 4.1833 * max_ang;
  let max_chord2 = max_chord * max_chord;

  // Conservative half-cell reach pruning: accounts for both angular footprint AND |q_norm - grid_res| <= 0.5 radial band!
  let reach_v = 0.505 * abs(dir_s) + vec3<f32>(max_chord * grid_res + 0.02);
  let dx_lo = select(0, -1, fr.x <= reach_v.x);
  let dx_hi = select(0,  1, fr.x >= 1.0 - reach_v.x);
  let dy_lo = select(0, -1, fr.y <= reach_v.y);
  let dy_hi = select(0,  1, fr.y >= 1.0 - reach_v.y);
  let dz_lo = select(0, -1, fr.z <= reach_v.z);
  let dz_hi = select(0,  1, fr.z >= 1.0 - reach_v.z);

  let eff_spawn_thresh = min(spawn_prob * mix(0.14, 1.65, pre_web), 0.68);
  let flux_persp = pow(clamp(hit.persp_scale, 0.65, 2.0), 1.3);

  var acc_rgb = vec3<f32>(0.0);
  var acc_tau = 0.0;

  for (var dz: i32 = dz_lo; dz <= dz_hi; dz = dz + 1) {
    for (var dy: i32 = dy_lo; dy <= dy_hi; dy = dy + 1) {
      for (var dx: i32 = dx_lo; dx <= dx_hi; dx = dx + 1) {
        let cx = base_c.x + dx;
        let cy = base_c.y + dy;
        let cz = base_c.z + dz;
        let h0 = pcg3d_voxel(cx, cy, cz, seed_salt);
        let u_spawn = u32_to_u01(h0.x);
        if (u_spawn > eff_spawn_thresh) {
          continue;
        }
        let h1 = pcg3d_sky(h0.y, bitcast<u32>(cx) + 17u, bitcast<u32>(cy) + 31u);

        let q = vec3<f32>(
          f32(cx) + u32_to_u01(h0.y),
          f32(cy) + u32_to_u01(h0.z),
          f32(cz) + u32_to_u01(h1.x),
        );
        let q_norm = length(q);
        if (q_norm < grid_res - 0.5 || q_norm >= grid_res + 0.5) {
          continue;
        }
        let s_dir = q / max(q_norm, 1e-6);
        let diff = dir_s - s_dir;
        if (dot(diff, diff) > max_chord2) {
          continue;
        }
        let h2 = pcg3d_sky(h0.z, bitcast<u32>(cz) + 47u, h1.x);

        let rv = vec3<f32>(
          u32_to_u01(h1.y) * 2.0 - 1.0,
          u32_to_u01(h1.z) * 2.0 - 1.0,
          u32_to_u01(h2.x) * 2.0 - 1.0 + 0.0013,
        );
        var t1 = cross(s_dir, rv);
        if (dot(t1, t1) < 1e-5) {
          t1 = cross(
            s_dir,
            select(vec3<f32>(1.0, 0.0, 0.0), vec3<f32>(0.0, 1.0, 0.0), abs(s_dir.x) > 0.8),
          );
        }
        t1 = normalize(t1);
        let t2 = cross(s_dir, t1);

        let size_jit = 0.42 + 0.86 * pow(u32_to_u01(h1.y ^ h2.z), 1.65);
        let gal_ang_rad = ang_scale * size_jit;
        let rel = vec2<f32>(dot(diff, t1), dot(diff, t2)) / gal_ang_rad;
        let r2_rel = dot(rel, rel);
        if (r2_rel > 16.5) {
          continue;
        }

        let outer_taper = smoothstep(16.5, 9.0, r2_rel);
        // Uniform random 3D disc inclination -> broad distribution from thin edge-on streaks (q=0.14) to face-on ellipses!
        let q_ax = 0.14 + 0.84 * u32_to_u01(h2.y);
        let u_g = rel.x;
        let v_disc = rel.y / q_ax;
        let r_disc = sqrt(u_g * u_g + v_disc * v_disc + 0.025);
        let q_bulge = mix(0.65, 1.0, q_ax);
        let r_bulge = sqrt(u_g * u_g + (rel.y / q_bulge) * (rel.y / q_bulge) + 0.018);

        let z_gal = mix(z_min, z_max, pow(u32_to_u01(h2.z), 0.78));
        let early_thresh = mix(0.30, 0.60, pre_web);
        let is_early = u32_to_u01(h0.z) < early_thresh;
        let is_clumpy_irr = !is_early && (u32_to_u01(h1.z ^ h0.y) > 0.72);
        // Steep Schechter + group-brightest luminosity draw
        let u_lum_g = u32_to_u01(h0.x ^ h2.y);
        let lum_draw = 0.18 + 3.10 * pow(u_lum_g, 2.7) + select(0.0, 4.2 * pow((u_lum_g - 0.90) / 0.10, 2.2), u_lum_g > 0.90);
        // Hogg (1999), eqs. 21–22. Tolman dims bolometric radiance by
        // (1+z)^4. The observed bandwidth contracts by 1+z for AB I_nu.
        let stretch = 1.0 + z_gal;
        let tolman = stretch / pow(stretch, 4.0);

        // Sub-pixel Nyquist anti-aliasing gate only below 2 px radius (keeps Mode A HST/JWST deep-field sharp!)
        let r_gal_px = gal_ang_rad * px_per_rad;
        let res_arm_gate = smoothstep(2.0, 4.5, r_gal_px);
        let res_knot_gate = smoothstep(3.2, 7.8, r_gal_px);

        var bulge_i = select(1.45, 0.42, is_clumpy_irr) * exp(-2.35 * pow(r_bulge, 0.66));
        var disc_i = exp(-1.28 * r_disc);
        var hii_i = 0.0;
        var gal_tau = 0.0;

        if (!is_early) {
          if (is_clumpy_irr && res_arm_gate > 1e-3) {
            // High-z / Cosmic-Noon clumpy chain & tadpole irregulars (HST UDF / JWST JADES morphology!)
            let cl_w = max(sin(u_g * 5.4 + 1.7 * cos(v_disc * 4.3)) * cos(v_disc * 4.9 - 1.4 * sin(u_g * 4.1)), 0.0);
            disc_i = disc_i * (0.62 + 1.25 * res_arm_gate * cl_w);
            hii_i = 1.15 * res_arm_gate * exp(-1.05 * r_disc) * pow(cl_w, 2.1);
          } else if (res_arm_gate > 1e-3) {
            let theta = atan2(v_disc, u_g);
            let wind = select(-1.0, 1.0, (h1.x & 256u) == 0u);
            let m_arms = select(2.0, 3.0, (h1.z & 7u) == 0u);
            let arm_phase = m_arms * (theta - wind * 2.45 * log(r_disc + 0.26));
            let arm_wave = max(cos(arm_phase), -0.45);
            disc_i = disc_i * (1.0 + 0.55 * res_arm_gate * smoothstep(0.18, 0.82, r_disc) * arm_wave);

            if (z_gal < 1.35 && res_knot_gate > 1e-3) {
              let knot_wave = max(
                sin(u_g * 7.5 + cos(v_disc * 6.8)) * cos(v_disc * 7.1 - sin(u_g * 6.3)),
                0.0,
              );
              hii_i =
                0.85 *
                res_knot_gate *
                exp(-1.15 * r_disc) *
                smoothstep(0.25, 0.85, r_disc) *
                max(arm_wave, 0.0) *
                pow(knot_wave, 2.6);
            }
          }

          let incl_sin = sqrt(max(1.0 - q_ax * q_ax, 0.0));
          if (incl_sin > 0.52 && lam_um < 3.5 && r_gal_px > 4.0) {
            let near_sign = select(-1.0, 1.0, (h2.x & 512u) == 0u);
            let lane_offset = near_sign * 0.14 * incl_sin * (1.0 - q_ax);
            let dy_lane = (rel.y - lane_offset) / max(0.065 + 0.14 * q_ax, 0.05);
            let lane_profile = exp(-dy_lane * dy_lane) * exp(-0.65 * abs(u_g));
            let dust_strength = clamp((incl_sin - 0.52) * 2.05, 0.0, 0.88) * smoothstep(4.0, 9.0, r_gal_px);
            let near_mask = smoothstep(-0.08, 0.16, rel.y * near_sign + 0.06);
            bulge_i = bulge_i * (1.0 - 0.84 * dust_strength * lane_profile * near_mask);
            disc_i = disc_i * (1.0 - 0.66 * dust_strength * lane_profile);
            gal_tau = 0.55 * dust_strength * lane_profile * outer_taper;
          } else {
            gal_tau = 0.12 * exp(-1.25 * r_disc) * outer_taper;
          }
        } else {
          disc_i = 0.34 * exp(-1.02 * r_bulge);
          gal_tau = 0.05 * exp(-1.6 * r_bulge) * outer_taper;
        }

        let col_disc = k_corrected_3band_rgb(z_gal, select(1u, 0u, is_early));
        let col_bulge = k_corrected_3band_rgb(min(z_gal + 0.35, 4.5), 0u);
        let col_hii = k_corrected_3band_rgb(z_gal, 2u);
        let scale_f = flux_scale * flux_persp * lum_draw * tolman * outer_taper;
        let gal_rgb =
          (col_bulge * bulge_i * 0.58 + col_disc * disc_i * 0.88 + col_hii * hii_i * 0.38) * scale_f;
        acc_rgb = acc_rgb + gal_rgb;
        acc_tau = acc_tau + gal_tau;
      }
    }
  }
  return vec4<f32>(acc_rgb, min(acc_tau, 3.2));
}

// Cosmic web, projected light cone and lensed sources behind the host.
fn scene_background_sky(
  p_px: vec2<f32>,
  eye_3d: vec3<f32>,
  px_per_rad: f32,
  alpha_px: vec2<f32>,
  has_lens: bool,
  dir_unlens: vec3<f32>,
  lam_um: f32,
  dens_raw: f32,
  bg_visible: bool,
  seed: u32,
) -> vec3<f32> {
  var i_bg = vec3<f32>(0.0);

  // Zero-floor continuous deep-field density: dens_raw == 0 => 100% pitch-black sky!
  // Skip occluded background sky shells behind opaque foreground dust (`max(t_fg) <= 1.5e-3`).
  if (bg_visible && obs.sky_cfg.x > 0.5 && dens_raw > 1e-4) {
    let dens = select(dens_raw, dens_raw * (dens_raw / 0.35), dens_raw < 0.35);
    var source_pixel = p_px-alpha_px;
    var dir_bg_inf = dir_unlens;
    var dir_bg_mid = dir_unlens;
    if (has_lens) {
      dir_bg_inf = pixel_to_world_dir(p_px - alpha_px);
      dir_bg_mid = pixel_to_world_dir(p_px - alpha_px * 0.65);
    }

    // Softened isothermal halo (sigma_v ~140 km/s, distant sources).
    // Use the full ray trace instead whenever the explicit lens is active.
    if (obs.lens_cfg0.x<.5) {
      let pitch = sqrt(obs.flux_cfg.x);
      let d = (p_px-u_sky.lens_centre.xy)*pitch;
      source_pixel = p_px-.5*d/(pitch*sqrt(dot(d,d)+4.0));
      dir_bg_inf = pixel_to_world_dir(source_pixel);
    }
    let web_inf = eval_cosmic_web_3d(dir_bg_inf, seed ^ 0x10203040u);
    let hit_web_mid = intersect_world_shell_3d(eye_3d, dir_bg_mid, 152.0);
    let web_mid = eval_cosmic_web_3d(hit_web_mid.u_dir, seed ^ 0x50607080u);

    let void_sky = vec3<f32>(0.00004, 0.00004, 0.00005) * min(dens, 0.45);
    let web_col = k_corrected_3band_rgb(0.85, 0u) * 0.00065;
    // Linearly responsive deep-field density with smooth C1 ramp near 0 (dens_raw == 0 => exact 0.000 pitch-black!)
    let dens_eff = dens_raw * smoothstep(0.0, 0.06, dens_raw);
    i_bg = void_sky + web_col * (pow(0.45 * web_inf + 0.55 * web_mid, 1.65) * min(dens_eff, 1.35));

    // D4 uses measured apparent counts at the default Scene density.
    if (u_sky.sky_fx_cfg.z > .5) {
      i_bg += telescope_flux[u32(p_px.y)*u32(obs.screen_cfg.x)+u32(p_px.x)].xyz;
    } else {
      i_bg += cone_field(source_pixel,sqrt(obs.flux_cfg.x),dens_eff/.35);
    }
    // Optional scene population for arcminute fields. Keep this in angular sky coordinates
    // before foreground attenuation, PSF, detector and all presentation.
    if (u_sky.sky_fx_cfg.x > .5) {
      i_bg += eval_deep_field_shell_3d(
        eye_3d, dir_bg_inf, 1e6, px_per_rad, 44000.0, min(.26*dens_eff,.65),
        .105, 9.0, .35, 2.75, web_inf, seed ^ 0x3916fab1u, lam_um,
      ).xyz;
    }

    i_bg = i_bg + eval_calibrated_lensed_sources_rgss(p_px, alpha_px);

  } else if (bg_visible) {
    i_bg = eval_calibrated_lensed_sources_rgss(p_px, alpha_px);
  }
  return i_bg;
}

// Layer 3 (Milky Way IFN cirrus over the composed scene).
fn scene_galactic_cirrus(
  i_scene_in: vec3<f32>,
  eye_3d: vec3<f32>,
  dir_unlens: vec3<f32>,
  lam_um: f32,
  seed: u32,
  cirrus_str: f32,
  in_disc_w: f32,
) -> vec3<f32> {
  var i_scene = i_scene_in;
    let eye_mw_local = eye_3d * 0.035;
    let hit_cirrus = intersect_world_shell_3d(eye_mw_local, dir_unlens, 40.0);
    let cirrus = eval_galactic_cirrus_3d(
      hit_cirrus.u_dir,
      hit_cirrus.persp_scale,
      lam_um,
      seed,
      cirrus_str * (1.0 - in_disc_w),
    );
    i_scene = i_scene * exp(-cirrus.w) + cirrus.xyz;
  return i_scene;
}

// Resolved stars of the diffuse population (star-population.wgsl). The
// raster leaves cumulative counts N(<m) per pixel at STAR_EDGES apparent
// magnitudes and the light those stars carry. Candidates sit at fixed sky
// directions on shells of a world grid, level k holding 4^k per steradian,
// so a star keeps its place and rank under rotation and zoom. A candidate
// exists while its rank is below the drawn count where it falls, and its
// magnitude is the count curve, interpolated between pixel centres,
// inverted at that rank: a star crossing the limit appears at the limit and
// nothing changes as it crosses a pixel edge. Every star is drawn as its
// Nyquist reconstruction (star_psf_axis). Light beyond the drawn count
// stays smooth. Each footprint is charged for the actual sampled ranks.

fn star_load(q: vec2i) -> StarPixel { return star_unpack(textureLoad(star_image, q, 0)); }

// The star field at a sub-pixel position, bilinear between pixel centres.
fn star_sample(c: vec2f, size: vec2i) -> StarPixel {
  let f = c - .5;
  let base = vec2i(floor(f));
  let t = f - floor(f);
  var mixed = StarPixel(array<f32, 4>(0., 0., 0., 0.), 0., 0., vec3f(0));
  for (var j = 0; j < 4; j++) {
    let o = vec2i(j & 1, j >> 1);
    let w = select(1. - t.x, t.x, o.x == 1) * select(1. - t.y, t.y, o.y == 1);
    let s = star_load(clamp(base + o, vec2i(0), size - 1));
    for (var e = 0u; e < STAR_EDGES; e++) { mixed.n[e] += w * s.n[e]; }
    mixed.cut += w * s.cut;
    mixed.drawn += w * s.drawn;
    mixed.rgb += w * s.rgb;
  }
  return mixed;
}

fn star_omega(c: vec2f) -> f32 {
  let slope = (c - obs.screen_cfg.xy * 0.5) / obs.reserved0.y;
  return obs.flux_cfg.x * pow(1.0 + dot(slope, slope), -1.5) / 4.25451703e10;
}

fn star_edge(s: StarPixel, j: u32) -> f32 {
  return s.cut - STAR_EDGE_STEP * f32(STAR_EDGES - 1u - j);
}

// Counts with an empty bright edge borrow a negligible floor so every
// segment has a finite log slope.
fn star_n(s: StarPixel, j: u32) -> f32 { return max(s.n[j], s.n[STAR_EDGES - 1u] * 1e-9 + 1e-30); }

fn star_slope(s: StarPixel, j: u32) -> f32 {
  return log(star_n(s, j + 1u) / star_n(s, j)) / STAR_EDGE_STEP;
}

// Steeper than the flux slope (0.4 ln 10) so the bright tail converges.
fn star_tail_slope(s: StarPixel) -> f32 { return max(star_slope(s, 0u), 1.4); }

// Expected light (middle band, nMgy) of the stars ranked below `limit`
// in the piecewise exponential count model.
fn star_model_light(s: StarPixel, limit: f32) -> f32 {
  let beta = 0.92103404;
  let n0 = star_n(s, 0u);
  let a0 = star_tail_slope(s);
  let m0 = star_edge(s, 0u);
  if (limit <= n0) {
    let m = m0 + log(max(limit, 1e-30) / n0) / a0;
    return a0 * limit * exp(beta * (22.5 - m)) / (a0 - beta);
  }
  var light = a0 * n0 * exp(beta * (22.5 - m0)) / (a0 - beta);
  for (var j = 0u; j + 1u < STAR_EDGES; j++) {
    let nj = star_n(s, j);
    if (nj >= limit) { break; }
    let a = max(star_slope(s, j), 1e-6);
    let span = select(STAR_EDGE_STEP, log(limit / nj) / a, star_n(s, j + 1u) > limit);
    let g = a - beta;
    let part = select((exp(g * span) - 1.0) / g, span, abs(g) < 1e-3);
    light += a * nj * exp(beta * (22.5 - star_edge(s, j))) * part;
  }
  return light;
}

fn star_magnitude_at(s: StarPixel, rank: f32) -> f32 {
  let n0 = star_n(s, 0u);
  if (rank < n0) { return star_edge(s, 0u) + log(max(rank, 1e-30) / n0) / star_tail_slope(s); }
  for (var j = 0u; j + 1u < STAR_EDGES; j++) {
    if (rank < star_n(s, j + 1u)) {
      return star_edge(s, j) + log(rank / star_n(s, j)) / max(star_slope(s, j), 1e-6);
    }
  }
  return s.cut;
}

// Stars drawn per pixel: all brighter than the isolated detection limit,
// at most STAR_PIXEL_CAP per pixel (scene/star-counts.ts).
fn star_drawn(s: StarPixel) -> f32 {
  return min(s.n[STAR_EDGES - 1u], star_hdr(2u));
}

// A star fades in over the last part of the drawn ranks, so a moving limit
// (zoom, exposure, crowding) never switches a bright star on at once.
const STAR_FADE = .6;
fn star_fade(x: f32) -> f32 { return 1. - smoothstep(STAR_FADE, 1., x); }

// Each source pixel apportions its available light among the stars in
// a 4 x 4 tent. This is the support of the luminosity estimate only.
// The image of each star is always its own pixel-integrated PSF.
fn star_claim(d: vec2f) -> f32 {
  let w = max(vec2f(0.), .5 - abs(d) * .25);
  return w.x * w.y;
}

fn star_payment(available: vec3f, requested: vec3f) -> vec3f {
  return min(vec3f(1.), available / max(requested, vec3f(1e-30)));
}

fn star_remainder(available: vec3f, requested: vec3f) -> vec3f {
  return max(available - requested, vec3f(0.));
}

// Per band either the entire request is met and light remains, or
// there is a shortfall and no remainder. Encode these mutually exclusive
// cases in one float. Zero light and zero demand use a unit multiplier.
fn star_balance(available: vec3f, requested: vec3f) -> vec3f {
  return select(-star_payment(available, requested), star_remainder(available, requested), available > requested);
}

fn star_factor(balance: vec3f) -> vec3f {
  return select(-balance, vec3f(1.), balance > vec3f(0.));
}

// At fine plate scales the stars are sparse. Move only the shortfall
// under bright stars, proportionally to the tile's unspent continuum.
// Each band transfers exactly min(total excess, total shortfall) * blend.
fn star_pool(light: vec3f, request: vec3f, excess: vec3f, shortfall: vec3f, blend: f32) -> vec3f {
  let shared_light = blend * min(excess, shortfall);
  let take = max(light - request, vec3f(0.)) / max(excess, vec3f(1e-30));
  let give = max(request - light, vec3f(0.)) / max(shortfall, vec3f(1e-30));
  return light + shared_light * (give - take);
}

@group(0) @binding(22) var payments_out: texture_storage_2d<rgba32uint, write>;
@group(0) @binding(23) var payments: texture_2d<u32>;
@group(0) @binding(24) var catalogue_image: texture_2d<u32>;

// At an image edge the source still pays exactly the flux deposited.
fn star_axis(p: f32, c: f32, length_px: f32, sigma: f32) -> f32 {
  if (abs(p - c) > STAR_PSF_REACH) { return 0.; }
  let w = star_psf_axis(p - c, sigma);
  if (min(c, length_px - c) >= STAR_PSF_REACH) { return w; }
  let lo = max(.5, ceil(c - STAR_PSF_REACH - .5) + .5);
  let hi = min(length_px - .5, floor(c + STAR_PSF_REACH - .5) + .5);
  let k = .70710678 / sigma;
  let norm = star_erf((hi - c + .5) * k) - star_erf((lo - c - .5) * k);
  return (star_erf((p - c + .5) * k) - star_erf((p - c - .5) * k)) / max(norm, 1e-6);
}

fn star_funding(c: vec2f, size: vec2i, factors: texture_2d<u32>) -> vec3f {
  let base = vec2i(floor(c - .5)) - 1;
  var amount = vec3f(0);
  for (var y = 0; y < 4; y++) {
    for (var x = 0; x < 4; x++) {
      let q = base + vec2i(x, y);
      if (all(q >= vec2i(0)) && all(q < size)) {
        amount += star_claim(vec2f(q) + .5 - c) * star_factor(bitcast<vec3f>(textureLoad(factors, q, 0).xyz));
      }
    }
  }
  return amount;
}

// Reconstruct the remaining continuum on the detector grid. An
// unsampled remainder would outline the discrete tent debits as dark
// rings. Reflect edge taps to keep each input weight sum equal to one.
fn star_continuum(p: vec2i, size: vec2i, factors: texture_2d<u32>) -> vec3f {
  var residual = vec3f(0);
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let q = clamp(p + vec2i(x, y), vec2i(0), size - 1);
      let w = select(.25, .5, x == 0) * select(.25, .5, y == 0);
      residual += w * max(vec3f(0.), bitcast<vec3f>(textureLoad(factors, q, 0).xyz));
    }
  }
  return residual;
}

// Project only once per source pixel, then reuse the same subpixel
// coordinates and fluxes for both the budget and the PSF. One workgroup
// owns a tile. Prefixes in lane order keep blends deterministic on redraw.
@group(0) @binding(25) var sources_out: texture_storage_2d<rgba32uint, write>;
@group(0) @binding(26) var sources: texture_2d<u32>;
var<workgroup> counts: array<u32, 64>;

fn source_address(tile: vec2i, index: i32) -> vec2i {
  return tile * vec2i(8, 9) + vec2i(index % 8, index / 8);
}

fn source_record(c: vec2f, flux: vec3f) -> vec4u {
  return vec4u(bitcast<vec3u>(flux), pack2x16float(c));
}

@compute @workgroup_size(8, 8)
fn project_stars(@builtin(global_invocation_id) id: vec3u, @builtin(local_invocation_index) lane: u32) {
  if (star_hdr(0u) < .5 || obs.counts_pad.z == 0u || obs.counts_pad.w != 0u) { return; }
  let size = vec2i(obs.screen_cfg.xy);
  let pixel = vec2i(id.xy);
  let tile = pixel / 8;
  let origin = vec2f(tile * 8);
  let p = vec2f(pixel) + .5;
  let reach = .5;
  let diagonal = .707107;
  var local: array<vec4u, 8>;
  var count = 0u;
  if (all(pixel < size) && star_hdr(STAR_HDR_CATALOGUE) > -50.) {
    let src = textureLoad(catalogue_image, pixel, 0);
    if (any(src.xyz != vec3u(0))) {
      local[0] = source_record(vec2f(pixel) - origin + unpack2x16float(src.w), bitcast<vec3f>(src.xyz));
      count = 1u;
    }
  }
  // Bilinear interpolation cannot exceed the largest adjacent count.
  var highest = -100.;
  if (all(pixel < size)) {
    for (var y = -1; y <= 1; y++) {
      for (var x = -1; x <= 1; x++) {
        let q = clamp(pixel + vec2i(x,y), vec2i(0), size - 1);
        highest = max(highest, unpack2x16float(textureLoad(star_image, q, 0).y).y);
      }
    }
  }
  let bound = min(exp2(highest), star_hdr(2u)) * 1.00001 / star_omega(obs.screen_cfg.xy * .5 + abs(p - obs.screen_cfg.xy * .5) + reach);
  let dir = pixel_to_world_dir(p);
  let angle = diagonal / obs.reserved0.y;
  let salt = obs.counts_pad.y ^ 0x5bd1e995u;
  var start = 0.0;
  var radius = 1.0;
  for (var k = 0u; k < 22u && start < bound; k++) {
    let density = radius * radius;
    let pos = dir * radius;
    let ext = .5 * abs(dir) + vec3f(.001 + angle * (radius + .5));
    let lo = vec3i(floor(pos - ext));
    let hi = vec3i(floor(pos + ext));
    for (var z = lo.z; z <= hi.z; z++) {
      for (var y = lo.y; y <= hi.y; y++) {
        for (var x = lo.x; x <= hi.x; x++) {
          let hsh = pcg3d_voxel(x, y, z, salt + k * 0x632be5abu);
          let rank = start + u32_to_u01(hsh.x) * density;
          if (rank >= bound) { continue; }
          let a = pcg3d_sky(hsh.x, hsh.y, hsh.z);
          let q = vec3f(f32(x), f32(y), f32(z)) + vec3f(u32_to_u01(hsh.y), u32_to_u01(hsh.z), u32_to_u01(a.x));
          let r = length(q);
          if (abs(r - radius) >= .5) { continue; }
          let c = world_dir_to_pixel(q / r);
          if (c.z <= 0.) { continue; }
          if (any(vec2i(floor(c.xy)) != pixel)) { continue; }
          let s = star_sample(c.xy, size);
          let n = rank * star_omega(c.xy);
          let top = star_drawn(s);
          if (n >= top || s.rgb.y <= 0.) { continue; }
          let m = star_magnitude_at(s, n);
          let scale = s.rgb.y / max(star_model_light(s, s.n[STAR_EDGES - 1u]), 1e-30);
          let tilt = (u32_to_u01(a.y) - .5) * .6;
          // Unit-mean tilt: E[exp(t)] = sinh(.3)/.3 for t uniform in +-.3.
          let colour = vec3f(s.rgb.x * exp(tilt) / 1.0150756, s.rgb.y, s.rgb.z * exp(-tilt) / 1.0150756) / s.rgb.y;
          let flux = colour * (exp(0.92103404 * (22.5 - m)) * scale * star_fade(n / top));
          if (count < 8u) {
            local[count] = source_record(c.xy - origin, flux);
            count++;
          }
        }
      }
    }
    start += density;
    radius *= 2.0;
  }
  counts[lane] = count;
  workgroupBarrier();
  var first = 0u;
  for (var i = 0u; i < lane; i++) { first += counts[i]; }
  // 71 slots for at most 32 expected stars. Excess requests remain
  // diffuse, as at the confusion cap. Never truncate a PSF.
  for (var i = 0u; i < count && first + i < 71u; i++) {
    textureStore(sources_out, source_address(tile, i32(first + i + 1u)), local[i]);
  }
  if (lane == 63u) {
    textureStore(sources_out, source_address(tile, 0), vec4u(min(first + count, 71u)));
  }
}

fn population_stars(p: vec2f, size: vec2i, billing: bool, factors: texture_2d<u32>) -> vec3f {
  let reach = select(STAR_PSF_REACH, 2., billing);
  let sigma = star_psf_sigma();
  let lo = max(vec2i(0), vec2i(p - reach)) / 8;
  let hi = min(size - 1, vec2i(p + reach)) / 8;
  var sky = vec3f(0);
  for (var y = lo.y; y <= hi.y; y++) {
    for (var x = lo.x; x <= hi.x; x++) {
      let tile = vec2i(x, y);
      let count = i32(textureLoad(sources, source_address(tile, 0), 0).x);
      for (var i = 1; i <= count; i++) {
        let src = textureLoad(sources, source_address(tile, i), 0);
        let c = vec2f(tile * 8) + unpack2x16float(src.w);
        let d = p - c;
        if (any(abs(d) > vec2f(reach))) { continue; }
        let flux = bitcast<vec3f>(src.xyz);
        if (billing) {
          sky += flux * star_claim(d);
        } else {
          let weight = star_axis(p.x, c.x, f32(size.x), sigma) * star_axis(p.y, c.y, f32(size.y), sigma);
          sky += flux * star_funding(c, size, factors) * weight;
        }
      }
    }
  }
  if (billing) { return sky; }
  return sky + star_continuum(vec2i(p), size, factors);
}

// A narrow field contains much less light per detector pixel. Budget
// sparse samples over a tile, otherwise even a lone G=16 star can cost
// more than all the light under its PSF. Preserve the continuum profile.
var<workgroup> tile_excess: array<vec3f, 256>;
var<workgroup> tile_shortfall: array<vec3f, 256>;

@compute @workgroup_size(16, 16)
fn budget_stars(@builtin(global_invocation_id) id: vec3u, @builtin(local_invocation_index) lane: u32) {
  let q = vec2i(id.xy);
  let size = vec2i(obs.screen_cfg.xy);
  if (star_hdr(0u) < .5 || obs.counts_pad.z == 0u || obs.counts_pad.w != 0u) { return; }
  var available = vec3f(0);
  var claim = vec3f(0);
  if (all(q < size)) {
    available = star_load(q).rgb;
    claim = population_stars(vec2f(q) + .5, size, true, star_image);
  }
  // Expand the accounting footprint continuously below one arcminute
  // per pixel. This changes the available flux, never the PSF width.
  let blend = 1. - smoothstep(15., 60., sqrt(obs.flux_cfg.x));
  if (blend > 0.) {
    tile_excess[lane] = max(available - claim, vec3f(0.));
    tile_shortfall[lane] = max(claim - available, vec3f(0.));
    for (var step = 128u; step > 0u; step >>= 1u) {
      workgroupBarrier();
      if (lane < step) {
        tile_excess[lane] += tile_excess[lane + step];
        tile_shortfall[lane] += tile_shortfall[lane + step];
      }
    }
    workgroupBarrier();
    available = star_pool(available, claim, tile_excess[0], tile_shortfall[0], blend);
  }
  if (all(q < size)) {
    let balance = star_balance(available, claim);
    textureStore(payments_out, q, bitcast<vec4u>(vec4f(balance, 0.)));
  }
}
