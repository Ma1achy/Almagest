struct GrainPoint {
  left: u32,
  right: u32,
  fraction: f32,
  extinctionPerKm: f32,
  radiusUm: f32,
  spread: f32,
}

// source: cardinal cubic B-spline. Nonnegative partition of unity on four neighbouring samples.
fn grainWeights(t: f32) -> vec4f {
  let u = 1.0 - t;
  return vec4f(u*u*u, 4.0 - 6.0*t*t + 3.0*t*t*t, 4.0 - 6.0*u*u + 3.0*u*u*u, t*t*t) / 6.0;
}

// source: integral of a linear saturation surplus across a pixel, from the wet base to zero at the dry top.
fn grainPoint(header: u32, index: u32, pKm: vec3f, altitudeKm: f32, footKm: f32) -> GrainPoint {
  var point: GrainPoint;
  let wave = header + index * GRAIN_WAVE_ROWS;
  let span = cl_config(wave + GRAIN_WAVE_SPAN);
  let halfKm = 0.5 * footKm;
  if (altitudeKm + halfKm < span.x || altitudeKm - halfKm > span.y) { return point; }
  let grid = cl_config(wave + GRAIN_WAVE_GRID);
  let coord = vec2f(dot(grid.xy, pKm.xy), dot(vec2f(-grid.y, grid.x), pKm.xy)) + 0.5 * (grid.zw - 1.0);
  if (any(coord < vec2f(-2.0)) || any(coord > grid.zw + 1.0)) { return point; }
  let origin = vec2i(floor(coord)) - 1;
  let wx = grainWeights(fract(coord.x));
  let wy = grainWeights(fract(coord.y));
  var accum = vec4f(0.0);
  var spreadSum = 0.0;
  for (var j = 0; j < 4; j++) {
    for (var i = 0; i < 4; i++) {
      let cell = origin + vec2i(i, j);
      if (any(cell < vec2i(0)) || any(cell >= vec2i(grid.zw))) { continue; }
      let offset = header + u32(span.w) + u32(cell.x + cell.y * i32(grid.z)) * GRAIN_SAMPLE_ROWS;
      let layer = cl_config(offset + GRAIN_SAMPLE_LAYER);
      let weight = wx[i] * wy[j] * layer.z;
      accum += weight * vec4f(layer.xy, 1.0, layer.w);
      spreadSum += weight * cl_config(offset + GRAIN_SAMPLE_SIZES).x;
    }
  }
  if (accum.z <= 0.0 || accum.y <= 0.0) { return point; }
  let baseKm = accum.x / accum.z;
  let depthKm = accum.y / accum.z;
  let z = altitudeKm - baseKm;
  let lo = clamp(z - halfKm, 0.0, depthKm);
  let hi = clamp(z + halfKm, 0.0, depthKm);
  if (hi <= lo) { return point; }
  let extinction = accum.z * ((hi - lo) / footKm) * (1.0 - (hi + lo) / (2.0 * depthKm));
  let optics = cl_config(wave + GRAIN_WAVE_OPTICS);
  let radiusUm = accum.w / accum.z;
  let at = clamp(radiusUm * optics.y - 1.0, 0.0, f32(GRAIN_RADII - 1u));
  let left = min(u32(at), GRAIN_RADII - 2u);
  let first = header + u32(optics.x) + left * 2u * AIR_NT;
  let spreadShare = clamp((spreadSum / accum.z - optics.z) * optics.w, 0.0, 1.0);
  return GrainPoint(first, first + 2u * AIR_NT, at - f32(left), extinction, radiusUm, spreadShare);
}

fn grainAt(row: u32, fraction: f32, spreadShare: f32) -> vec4f {
  let narrow = mix(cl_config(row), cl_config(row + 1u), fraction);
  if (spreadShare == 0.0) { return narrow; }
  let wide = mix(cl_config(row + AIR_NT), cl_config(row + AIR_NT + 1u), fraction);
  return mix(narrow, wide, spreadShare);
}

fn grainPhase(point: GrainPoint, cosine: f32) -> vec4f {
  let x = airPhaseCoordinate(cosine);
  let i = min(u32(x), AIR_NT - 2u);
  let f = x - f32(i);
  let a = point.left + i;
  let b = point.right + i;
  return mix(grainAt(a, f, point.spread), grainAt(b, f, point.spread), point.fraction);
}

// source: equal solid angle quadrature over a circular lamp. Spherical cosine law for the scattering angle.
fn grainDisc(point: GrainPoint, cosine: f32, radiusRad: f32) -> vec4f {
  if (radiusRad <= 0.0) { return grainPhase(point, cosine); }
  var sum = vec4f(0.0);
  let sine = sqrt(max(0.0, 1.0 - cosine * cosine));
  for (var j = 0u; j < 2u; j++) {
    let polar = 1.0 - (f32(j) + 0.5) * 0.5 * (1.0 - cos(radiusRad));
    let radial = sine * sqrt(max(0.0, 1.0 - polar * polar));
    for (var i = 0u; i < 4u; i++) {
      let azimuth = (f32(i) + 0.5) * CLOUD_PI / 4.0;
      sum += grainPhase(point, cosine * polar + radial * cos(azimuth));
    }
  }
  return sum / 8.0;
}

fn grainCount(base: u32) -> u32 {
  return u32(cl_config(base + CLOUD_CFG_STRIDE - 1u).w);
}

fn grainSpan(base: u32, index: u32) -> vec4f {
  return cl_config(base + CLOUD_CFG_STRIDE + index * GRAIN_WAVE_ROWS + GRAIN_WAVE_SPAN);
}

fn grainExtinction(base: u32, pKm: vec3f, footKm: f32) -> vec2f {
  var extinction = vec2f(0.0);
  let altitudeKm = cl_height(base, pKm);
  for (var i = 0u; i < grainCount(base); i++) {
    let grain = grainPoint(base + CLOUD_CFG_STRIDE, i, pKm, altitudeKm, footKm);
    let ice = grainSpan(base, i).z;
    extinction += grain.extinctionPerKm * vec2f(1.0 - ice, ice);
  }
  return extinction;
}

fn grainScattering(base: u32, pKm: vec3f, footKm: f32, cosine: f32, radiusRad: f32, totalPerKm: f32,
    dropPhase: vec4f, icePhase: vec4f, mixed: vec4f) -> vec4f {
  var result = mixed;
  let altitudeKm = cl_height(base, pKm);
  for (var i = 0u; i < grainCount(base); i++) {
    let grain = grainPoint(base + CLOUD_CFG_STRIDE, i, pKm, altitudeKm, footKm);
    if (grain.extinctionPerKm <= 0.0) { continue; }
    let ordinary = mix(dropPhase, icePhase, grainSpan(base, i).z);
    let phase = grainDisc(grain, cosine, radiusRad);
    result += (phase - ordinary) * (grain.extinctionPerKm / totalPerKm);
  }
  return result;
}
