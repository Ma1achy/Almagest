// source: design model for sorted beds. Independent increments of grain or ripple height accumulate as the square root of the number of steps across a bar.
// source: design prior. Gravel banks span the current. In a bed of fines the same drift cuts channels along the flow.
fn bedForm(r: MaterialRow, p: vec3f, layer: RepeatLayer, fp: f32) -> vec4f {
  let flow = r.transportMS.xy;
  let spread = (1.0 - layer.regularity) * layer.sizeSpread;
  let waves = repeatLayer(r, 2u);
  let rippled = r.own[4] > 0.0 && r.own[5] > 0.0;
  let pitchM = select(layer.spacingM, waves.spacingM, rippled);
  let widthM = select(layer.changeM, waves.changeM, rippled);
  if (dot(flow, flow) == 0.0 || spread <= 0.0 || pitchM <= 0.0 || widthM <= 0.0) { return vec4f(0); }
  let steps = widthM / pitchM;
  let runM = widthM * sqrt(steps);
  if (runM <= fp) { return vec4f(0); }
  let axis = normalize(flow);
  let transverse = vec2f(-axis.y, axis.x);
  let across = select(transverse, axis, rippled || r.piece.y > r.relief);
  let along = vec2f(-across.y, across.x);
  let q = vec3f(dot(p.xy, across), dot(p.xy, along) * spread, p.z) / widthM;
  var gradient = vec3f(0);
  var bar = vec4f(0);
  if (widthM > fp) {
    let meander = wave3(p / (widthM / spread), r.seed + 71u);
    bar = wave3(q + vec3f(meander.w, 0, 0), r.seed + 72u);
    gradient = vec3f(bar.x * across + bar.y * along * spread, bar.z) + bar.x * spread * meander.xyz;
  }
  let stepM = max(r.piece.y, min(r.piece.z, r.relief * spread));
  let highM = select(stepM, r.own[5], rippled);
  let seen = shows(widthM, fp);
  // source: independent rises on a bar accumulate in quadrature. The shorter bank shoulder is one pitch above the bed.
  let riseM = highM * sqrt(steps) * (1.0 - layer.regularity) * seen;
  var shoulder = vec4f(0);
  if (widthM * spread > fp) { shoulder = wave3(q / spread, r.seed + 73u); }
  let shortM = highM * shows(widthM * spread, fp);
  let shortSlope = vec3f(shoulder.x * across + shoulder.y * along * spread, shoulder.z) / (widthM * spread);
  var microSlope = vec3f(0.0);
  // source: secondary micro-ripples and lag ridges across broad sand banks at 8-60 m
  if (rippled && !heightOnly) {
    let microM = max(0.16 * widthM, 4.0 * pitchM);
    let microSeen = shows(microM, fp);
    if (microSeen > 0.0) {
      let mrWave = wave3(vec3f(dot(p.xy, across) / microM, dot(p.xy, along) / (3.2 * microM), p.z / microM), r.seed + 76u);
      let microRise = 0.28 * highM * sqrt(steps) * microSeen;
      microSlope = vec3f(mrWave.x * across + mrWave.y * along / 3.2, mrWave.z) * (microRise / microM);
    }
  }
  heightM += (r.shoreGrade + bar.w) * riseM + shoulder.w * shortM;
  // source: transport over one sorting length per step. Independent transverse excursions accumulate as the square root of the step count.
  let path = spread * wave3(p / runM, r.seed + 74u);
  let track = wave3(vec3f(dot(p.xy, transverse), dot(p.xy, axis) * spread, p.z) / runM + vec3f(path.w, 0, 0), r.seed + 75u);
  let trackSlope = vec3f(track.x * transverse + track.y * axis * spread, track.z) + track.x * path.xyz;
  let broad = shows(runM, fp) * (1.0 - layer.regularity);
  let depthM = highM * sqrt(runM / pitchM) * broad;
  heightM += depthM * track.w;
  let grade = bar.w * seen;
  let local = grade + (1.0 - abs(grade)) * track.w * broad;
  return vec4f(gradient * (riseM / widthM) + shortSlope * shortM + microSlope + trackSlope * (depthM / runM), local);
}
