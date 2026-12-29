// source: box integral of each Fourier mode with a smooth cutoff between three and two samples per cycle
fn rippleModes(phase: f32, waveVector: vec2f, fp: f32) -> vec3f {
  let halfPhase = 0.5 * pixelSpanM(vec3f(waveVector, 0.0), fp);
  let width = max(vec2f(halfPhase, 2.0 * halfPhase), vec2f(1e-6));
  let response = (1.0 - smoothstep(vec2f(1.04719755), vec2f(1.57079633), width)) * sin(width) / width;
  let base = response.x * cos(phase);
  return vec3f(base + response.y * 0.35 * cos(2.0 * phase), response.x * sin(phase) + response.y * 0.175 * sin(2.0 * phase), base);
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
  // source: a single phase field, its gradient is the local wave vector. The spread across a moving packet is limited to one pitch.
  let runM = max(layer.changeM, layer.spacingM);
  let flow = r.transportMS.xy;
  let moving = dot(flow, flow) > 0.0;
  var axis = vec2f(1,0);
  if (moving) { axis = normalize(flow); }
  let turn = min(layer.angleSpreadRad, select(1.57079633, atan2(layer.spacingM, runM), moving));
  let variation = (1.0 - layer.regularity) * sin(turn) / sqrt(2.0);
  let drift = wave3(vec3f(q / runM, 0), r.seed + 20u);
  let ripple = wave3(vec3f(q / (runM * 0.5), 0), r.seed + 21u);
  let along = axis * sqrt(max(0.0, 1.0 - variation * variation));
  let offsetM = dot(q, along) + variation * runM * (drift.w + 0.5 * layer.sizeSpread * ripple.w);
  let gradient = along + variation * (drift.xy + layer.sizeSpread * ripple.xy);
  let projected = gradient - dot(gradient, slope) * slope;
  let k = 6.2831853 / layer.spacingM;
  let modes = rippleModes(k * offsetM, k * projected, fp);
  return vec4f(projected * modes.x, modes.yz);
}
