// #import ./march.wgsl

// source: stars.wgsl. A vertical average cannot exceed the central density 1/(2h). Sersic densities decrease outwards, the peanut and bar peak at the origin before the bar ends are weighted.
fn galStarPeak(slot: u32, r: f32, stars: vec4f, heights: vec2f) -> vec3f {
  let base = gal_rays[slot].base;
  let spectra = gal_rays[slot].colour + GALAXY_COLOUR_POPULATIONS;
  let disc = galHead(base, GALAXY_HEAD_STELLAR_DISC);
  let young = heights.x / galLayerWidths(vec2f(0.0)).x;
  let peak = 0.5 * stars * vec4f(1.0 / (GAL_OLD_HEIGHT * disc.x), young, young, heights.y);
  let thick = galThickDisc(r, 0.5 / (GAL_THICK_HEIGHT * disc.x));
  let bar = galBarDensity(base, vec3f(0.0), 0.0) * (1.0 + abs(disc.y));
  let bulge = galBulgeDensity(base, vec3f(0.0), r, 0.0);
  let halo = galHaloDensity(base, vec3f(r, 0.0, 0.0), 0.0);
  let weights = array<f32, 8>(bulge, halo, bar, peak.x, thick, peak.y, peak.w, peak.z);
  var light = vec3f(0.0);
  for (var i = 0u; i < 8u; i++) { light += weights[i] * volume_store[spectra + i].xyz; }
  // source: galGrain, 0 <= sqrt(variance) <= 1. Maximise the quadratic exponent for this ray's actual draw.
  let draw = gal_rays[slot].draw;
  let sigma = clamp(draw, 0.0, 1.0);
  return light * exp(sigma * (draw - 0.5 * sigma));
}

// source: galStepMean, the sum of transmission times (1 - exp(-depth)) over a ray is at most one. This bounds screens and diffuse scattering together, irrespective of dust density.
fn galScatterPeak(slot: u32, r: f32, depth: f32) -> vec3f {
  let colour = gal_rays[slot].colour;
  let albedo = volume_store[colour + GALAXY_COLOUR_ALBEDO];
  let lit = volume_store[colour + GALAXY_COLOUR_LIT];
  let k = volume_store[colour + GALAXY_COLOUR_EXTINCTION].xyz;
  let light = lit.yzw / galLightFall(r * r, 0.0);
  return galStrandShade(k, 0.0, depth) * albedo.xyz * light * (albedo.w / (4.0 * GAL_PI));
}

fn galPeak(slot: u32, scale: vec3f) -> vec3f {
  let base = gal_rays[slot].base;
  let colour = gal_rays[slot].colour;
  let o = gal_rays[slot].o;
  let d = gal_rays[slot].d;
  let start = gal_rays[slot].start;
  let stop = gal_rays[slot].stop;
  let lit = volume_store[colour + GALAXY_COLOUR_LIT];
  if (gal_rays[slot].dark > 0.0 || volume_store[colour + GALAXY_COLOUR_WARM].z > 0.0 ||
      any(volume_store[colour + GALAXY_COLOUR_HII].xyz != vec3f(0.0)) || (lit.x > 0.0 && !any(lit.yzw > vec3f(0.0))) ||
      galHead(base, GALAXY_HEAD_BULGE_FIT).y < 0.0 || galHead(base, GALAXY_HEAD_HALO_FIT).y < 0.0) { return vec3f(-1.0); }
  let clouds = gal_rays[slot].darkClouds;
  let count = bitcast<u32>(volume_store[clouds + DARK_CLOUDS_COUNTS].x) * u32(clouds != 0u);
  for (var i = 0u; i < count; i++) {
    let off = gal_rays[slot].nebulae + i * NEBULA_ROWS;
    if (neb_crosses(off, o, d, start, vec2f(start, 1e30))) { return vec3f(-1.0); }
  }
  // source: projected closest approach, rounded out by 64 binary32 epsilons for coordinates, log radius and bilinear support.
  let at = clamp(-dot(o.xy, d.xy) / max(dot(d.xy, d.xy), 1e-30), start, stop);
  let half = galHead(base, GALAXY_HEAD_MAP_EXTENTS).x;
  let r = max(length(o.xy + at * d.xy) - (length(o) + stop + half) / 131072.0, 0.0);
  let rings = GALAXY_HEAD_GAS_PEAKS - GALAXY_HEAD_STAR_PEAKS;
  let ring = u32(min(r / half * f32(rings), f32(rings - 1u)));
  let gas = galHead(base, GALAXY_HEAD_GAS_PEAKS + ring);
  let stars = galStarPeak(slot, r, galHead(base, GALAXY_HEAD_STAR_PEAKS + ring), gas.zw);
  let dig = volume_store[colour + GALAXY_COLOUR_DIG].xyz * gas.y / (2.0 * max(galHead(base, GALAXY_HEAD_GAS_MISC).y, 1e-6));
  let scattered = galScatterPeak(slot, r, gas.x);
  // source: Higham, Accuracy and Stability of Numerical Algorithms, gamma_n. Allow 32 binary32 rounding errors per step including the short-column differences.
  let error = 32.0 * f32(RAY_MOST_STEPS) / 8388608.0;
  return scale * ((stars + dig) * (stop - start) + scattered) / (1.0 - error);
}
