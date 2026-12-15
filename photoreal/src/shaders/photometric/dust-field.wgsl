// One world-space dust detail field F(x), unit mean, sampled by the volume
// march at every step. Swap this file for a better F; the contract is only
//   fn dust_field(world: vec3f, footprint: f32) -> f32   (unit mean, >= 0)
// where `footprint` is the pixel's size at `world` in scene units. Octaves
// finer than the footprint are read at the mip of that footprint (their
// local mean), so nothing aliases and the mean is kept.
//
// Requires from the including module: `u_vol: VolumetricUniform`,
// `t_noise: texture_3d<f32>` (the 64^3 unit-mean lognormal column mips,
// turbulence.ts columnMips) and `s_noise` (repeat, trilinear, mipmapped).

fn df_shear(r: f32) -> vec2f {
  let u = clamp(15. * sqrt(r / max(u_vol.dust_ism.w, 1e-6)), 0., 15.);
  let i = min(u32(u), 14u);
  let j = i + 1u;
  let a = u_vol.dust_shear[i / 4u][i % 4u];
  let b = u_vol.dust_shear[j / 4u][j % 4u];
  return vec2f(u_vol.dust_winding * mix(a, b, u - f32(i)), .5 * u * abs(b - a));
}

fn df_channel(densities: vec4f, sigma: f32) -> f32 {
  let u = clamp(sigma, 0., 1.) * 4.0;
  let i = min(u32(u), 3u);
  return mix(vec4f(1.0, densities.xyz)[i], densities[i], u - f32(i));
}

// One unit-mean lognormal octave. `pitch` is the footprint in texels.
fn df_octave(pos: vec3f, pitch: f32, sigma: f32) -> f32 {
  return df_channel(textureSampleLevel(t_noise, s_noise, pos, log2(max(pitch, 1.0))), sigma);
}

// Each column tile holds wavelengths from 1/2 to 1/32 of its period, so
// octaves a decade apart still form a continuous cascade.
const DF_OCTAVES: u32 = 4u;

fn dust_field(world: vec3f, footprint: f32) -> f32 {
  if (clip.cfg.w <= 0.) { return 1.; }
  // Flow frame: backtrace the differential rotation over one eddy
  // turnover, so eddies are sheared along the local flow (gas-field.ts).
  let r = length(world.xy);
  let shear = df_shear(r);
  let cs = vec2f(cos(shear.x), sin(shear.x));
  let flow = world.x * cs + world.y * vec2f(-cs.y, cs.x);
  let stretch = .5 * (shear.y + sqrt(4. + shear.y * shear.y));
  let stream = vec3f(flow.x, flow.y * stretch, world.z * 1.6 * stretch);
  let seed = vec3f(.137, .731, .419);
  var f = 1.0;
  var scale = .42;
  // Rotate every octave so lattice axes never line up.
  var p = stream;
  for (var i = 0u; i < DF_OCTAVES; i++) {
    // The mip at the footprint is the octave's local mean (every mip is
    // unit mean), so the mean column does not depend on the footprint. An
    // octave whose texel exceeds the whole tile is exactly one.
    let pitch = footprint * 64. / scale;
    if (pitch >= 64.) { break; }
    f *= df_octave(p / scale + seed * f32(i + 1u), pitch, clip.cfg.w * select(.75, .85, i < 1u));
    p = vec3f(2. * p.x - p.y + 2. * p.z, 2. * p.x + 2. * p.y - p.z, -p.x + 2. * p.y + 2. * p.z) / 3.
        + .035 * scale * (f - 1.); // warp the next octave by this one
    scale *= .1;
  }
  return f;
}
