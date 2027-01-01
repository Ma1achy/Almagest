// #import ../look-common.wgsl
// #import ../../../../core/random/lattice.wgsl
// #import ../../../../core/math/numbers.wgsl

// source: Box and Muller (1958)
fn recipe_normal(pixel: vec2u, channel: u32) -> f32 {
  let a = (f32(lattice_weather(pixel.x, pixel.y, channel, 11u) >> 8u) + 0.5) / 16777216.0;
  let b = f32(lattice_weather(pixel.x, pixel.y, channel, 12u) >> 8u) / 16777216.0;
  return normal_radius(a) * cos(6.283185307 * b);
}

// source: branch cloud/galaxy-real, develop.py expose: the counts of light, sky and reading, with the sky taken off
fn recipe_noise(seen: vec3f, arcsec2: f32, look: LookUniform) -> vec3f {
  let electrons = max(look.q0.xyz, vec3f(1e-30));
  let counts = (max(seen, vec3f(0.0)) + look.q1.xyz * arcsec2) * electrons + look.q2.x;
  return sqrt(counts) / electrons;
}

fn recipe_exposed(seen: vec3f, pixel: vec2u, arcsec2: f32, look: LookUniform) -> vec3f {
  return seen + vec3f(recipe_normal(pixel, 0u), recipe_normal(pixel, 1u), recipe_normal(pixel, 2u)) * recipe_noise(seen, arcsec2, look);
}

// source: branch cloud/galaxy-real, develop.py colour: each filter through its own asinh curve, then red, green and blue, as observatories make their pictures; a core grades into white
fn recipe_colour(share: vec3f, look: LookUniform) -> vec3f {
  let softness = look.tone.x;
  let y = asinh(softness * max(share - vec3f(look.tone.z), vec3f(0.0))) / asinh(softness);
  let mean = (y.x + y.y + y.z) / 3.0;
  let hue = y - vec3f(mean);
  let level = select(mean, 0.75 + 0.25 * (1.0 - exp(-(mean - 0.75) / 0.25)), mean > 0.75);
  let strongest = max(abs(hue.x), max(abs(hue.y), abs(hue.z)));
  let held = 1.0 + (look.tone.y - 1.0) * min(strongest / max(mean, 1e-9) / 0.5, 1.5);
  return clamp(vec3f(level) + look.tone.y * hue / held * clamp((1.05 - level) / 0.4, 0.0, 1.0), vec3f(0.0), vec3f(1.0));
}

fn recipe_developed(seen: vec3f, pixel: vec2u, arcsec2: f32, brightest: f32, look: LookUniform) -> vec3f {
  let white = vec3f(look.m0.x, look.m1.y, look.m2.z);
  // source: Lupton, Gunn and Szalay (1999), the asinh softening is no finer than the noise of empty sky
  let noise = recipe_noise(vec3f(0.0), arcsec2, look) * white;
  let least = look.tone.x * max(noise.x, max(noise.y, noise.z));
  return recipe_colour(recipe_exposed(seen, pixel, arcsec2, look) * white / max(brightest * arcsec2, least), look);
}
