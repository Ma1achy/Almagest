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
  // source: a single phase field, its gradient is the local wave vector. The spread across a moving packet follows a random walk of pitch-length steps.
  let runM = max(layer.changeM, layer.spacingM);
  let flow = r.transportMS.xy;
  let moving = dot(flow, flow) > 0.0;
  var axis = vec2f(1,0);
  if (moving) { axis = normalize(flow); }
  let turn = min(layer.angleSpreadRad, select(1.57079633, atan2(sqrt(layer.spacingM * runM), runM), moving));
  let variation = (1.0 - layer.regularity) * sin(turn) / sqrt(2.0);
  let drift = wave3(vec3f(q / runM, 0), r.seed + 20u);
  let ripple = wave3(vec3f(q / (runM * 0.5), 0), r.seed + 21u);
  let along = axis * sqrt(max(0.0, 1.0 - variation * variation));
  let offsetM = dot(q, along) + variation * runM * (drift.w + 0.5 * layer.sizeSpread * ripple.w);
  let gradient = along + variation * (drift.xy + layer.sizeSpread * ripple.xy);
  let k = 6.2831853 / layer.spacingM;
  // source: phase singularities of a complex wave. The phase winds once around a zero of its envelope, where a crest ends.
  let scaleM = sqrt(layer.spacingM * runM);
  let randomPart = select(0.0, 1.0 - layer.regularity, moving);
  let first = randomPart * wave3(vec3f(q / scaleM, 0), r.seed + 22u);
  let second = randomPart * wave3(vec3f(q / scaleM, 0), r.seed + 23u);
  let real = first.w + (1.0 - randomPart);
  let imaginary = second.w;
  let power = real * real + imaginary * imaginary;
  if (power == 0.0) { return vec4f(0); }
  let shift = atan2(imaginary, real);
  let wave = gradient + (real * second.xy - imaginary * first.xy) / (power * k * scaleM);
  let projected = wave - dot(wave, slope) * slope;
  let modes = rippleModes(k * offsetM + shift, k * projected, fp);
  // source: finite supply limits the envelope. Differentiate the height including its vanishing amplitude near the end of a crest.
  let core = randomPart / (k * scaleM);
  let total = power + core * core;
  let envelope = power / total;
  // source: the sediment supply changes across the current. Differentiate the varying amplitude with the same phase.
  let strength = layer.sizeSpread * (1.0 - layer.regularity);
  let supply = 0.5 + 0.5 * strength * (drift.w + ripple.w);
  let supplyFloor = select(0.0, 0.42, (r.flags & SORTED) != 0u);
  let supplied = mix(1.0, mix(supplyFloor, 1.0, smoothstep(0.0, 1.0, supply)), 1.0 - layer.regularity);
  let supplySlope = 3.0 * supply * (1.0 - supply) * strength * (1.0 - layer.regularity) * (drift.xy + 2.0 * ripple.xy) / (k * runM);
  let amplitude = supplied * envelope;
  let slopeChange = envelope * supplySlope + supplied * 2.0 * core * core * (real * first.xy + imaginary * second.xy) / (total * total * k * scaleM);
  return vec4f(projected * modes.x * amplitude + slopeChange * modes.y, amplitude * modes.y, amplitude * modes.z);
}
