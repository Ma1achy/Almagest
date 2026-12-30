// source: land-kinds/lib.ts wave for the sand carrier (1,0), spread 0.10 and tightness 0.8 from land-kinds/matter.ts sand.
// source: gradient of arg(z) in cycles is Im(conj(z) dz) / (2 pi |z|²).
fn bedWave(p: vec2f, seed: u32, disorder: f32) -> vec4f {
  let grid = 2.2;
  let cell = vec2i(floor(p / grid));
  var z = vec2f(0); var weight = 0.0;
  var realSlope = vec2f(0); var imaginarySlope = vec2f(0);
  for (var i = 0; i < 9; i++) {
    let site = cell + vec2i(i % 3, i / 3) - 1;
    let h = terrainPair(site.x, site.y, seed);
    let centre = (vec2f(site) + terrainPoint(h).xy) * grid;
    let offset = p - centre;
    let t = dot(offset, offset) / (grid * grid);
    if (t >= 1.0) { continue; }
    let tail = exp(-0.8 * t) * (1.0 - t);
    let mass = tail * (1.0 - t);
    let slope = -2.0 * (0.8 * mass + 2.0 * tail) * offset / (grid * grid);
    let angle = 0.10 * disorder * (2.0 * terrainPart(h, 20u) - 1.0);
    let axis = vec2f(cos(angle), sin(angle));
    let phase = 6.2831853 * (dot(axis, offset) + centre.x + 0.55 * disorder * terrainPart(terrainPair(i32(h), 3, 5u), 0u));
    let unit = vec2f(cos(phase), sin(phase));
    z += mass * unit;
    weight += mass;
    realSlope += slope * unit.x - 6.2831853 * axis * mass * unit.y;
    imaginarySlope += slope * unit.y + 6.2831853 * axis * mass * unit.x;
  }
  let power = dot(z, z);
  if (power == 0.0) { return vec4f(0); }
  let gradient = (z.x * imaginarySlope - z.y * realSlope) / (6.2831853 * power);
  return vec4f(gradient, atan2(z.y, z.x), sqrt(power) / (weight + 1e-9));
}

// source: land-kinds/lib.ts crest and its derivative with respect to phase, lean 0.55 in land-kinds/matter.ts sand.
fn bedCrest(phase: f32) -> vec2f {
  let t = phase / 6.2831853 + 0.5;
  let peak = 0.5 + 0.35 * 0.55;
  let width = select(1.0 - peak, peak, t < peak);
  let angle = 3.14159265 * (t - peak) / width;
  return vec2f(-0.25 * sin(angle) / width, 0.5 + 0.5 * cos(angle));
}

// source: box integral of three asymmetric current-ripple Fourier harmonics (gentle upstream stoss, steep downstream lee slip face) with smooth Nyquist cutoff
fn rippleModes(phase: f32, span: f32) -> vec3f {
  let halfPhase = 0.5 * span;
  let width = max(vec3f(halfPhase, 2.0 * halfPhase, 3.0 * halfPhase), vec3f(1e-6));
  let response = (1.0 - smoothstep(vec3f(1.04719755), vec3f(1.57079633), width)) * sin(width) / width;
  let base = response.x * cos(phase);
  let slope = base - response.y * 0.72 * cos(2.0 * phase) + response.z * 0.42 * cos(3.0 * phase);
  let rise = response.x * sin(phase) - response.y * 0.36 * sin(2.0 * phase) + response.z * 0.14 * sin(3.0 * phase);
  return vec3f(slope, rise, base);
}

fn rippleProfile(r: MaterialRow, q: vec2f, slope: vec2f) -> vec4f {
  return filteredRipples(r, q, slope, 0.0);
}

fn filteredRipples(r: MaterialRow, q: vec2f, slope: vec2f, fp: f32) -> vec4f {
  let layer = repeatLayer(r, 2u);
  if (layer.changeM <= 0.0) {
    let phase = ripplePhase(r, q);
    return vec4f(cos(phase) + 0.35 * cos(2.0 * phase), 0.0, sin(phase) + 0.175 * sin(2.0 * phase), cos(phase));
  }
  // source: a single phase field, its gradient is the local wave vector. The spread across a moving packet follows a random walk of pitch-length steps.
  let runM = max(layer.changeM, layer.spacingM);
  let flow = r.transportMS.xy;
  let moving = dot(flow, flow) > 0.0;
  var axis = vec2f(1,0);
  if (moving) { axis = normalize(flow); }
  let turn = min(layer.angleSpreadRad, select(1.57079633, max(0.55, atan2(sqrt(layer.spacingM * runM), runM)), moving));
  let variation = (1.0 - layer.regularity) * sin(turn) / sqrt(2.0);
  var drift = vec4f(0); var ripple = vec4f(0);
  if (variation > 0.0) {
    drift = wave3(vec3f(q / runM, 0), r.seed + 20u);
    ripple = wave3(vec3f(q / (runM * 0.5), 0), r.seed + 21u);
  }
  // source: two independent horizontal components of phase gradient, each carrying variance variation².
  let along = axis * sqrt(max(0.0, 1.0 - 2.0 * variation * variation));
  let offsetM = dot(q, along) + variation * runM * (drift.w + 0.5 * layer.sizeSpread * ripple.w);
  let gradient = along + variation * (drift.xy + layer.sizeSpread * ripple.xy);
  let k = 6.2831853 / layer.spacingM;
  let disorder = 1.0 - layer.regularity;
  let across = vec2f(-axis.y, axis.x);
  // source: land-kinds/matter.ts sand, crosswind spacing and wave coherence at a fork.
  let coordinates = vec2f(offsetM, dot(q, across) / 3.6) / layer.spacingM;
  var packet = vec4f(1, 0, k * offsetM, 1);
  if (disorder > 0.0) { packet = bedWave(coordinates, r.seed + 3u, disorder); }
  let wave = packet.x * gradient + packet.y * across / 3.6;
  let projected = wave - dot(wave, slope) * slope;
  let carrier = packet.z + 1.57079633 * disorder;
  // source: the third harmonic is fully resolved at three pixels per cycle.
  let span = pixelSpanM(vec3f(k * projected, 0.0), fp);
  let modes = rippleModes(carrier, span);
  let resolved = disorder * (1.0 - smoothstep(6.2831853 / 9.0, 6.2831853 / 6.0, span));
  let crest = bedCrest(packet.z);
  let profile = mix(modes.xy, 2.0 * crest - vec2f(0, 1), resolved);
  let strength = smoothstep(0.05, 0.35, packet.w);
  return vec4f(projected * profile.x, profile.y, modes.z) * strength;
}
