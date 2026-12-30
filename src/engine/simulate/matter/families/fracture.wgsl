// source: radial support of an irregular prism cut by fracture planes. Inverse axes have product one to preserve projected area.
fn fracture(id: u32, to: vec2f, axis: vec2f, spread: f32, round: f32, split: f32) -> vec3f {
  let shapeBits = mh(i32(id), 10, 0, 77u);
  let u10 = f32(shapeBits & 255u) / 255.0;
  let u11 = f32((shapeBits >> 8u) & 255u) / 255.0;
  let u12 = f32((shapeBits >> 16u) & 255u) / 255.0;
  let elongation = exp2(spread * (u10 - u11 + split));
  let crossAxis = vec2f(-axis.y, axis.x);
  let local = vec2f(dot(to, axis) / elongation, dot(to, crossAxis) * elongation);
  let radius = length(local);
  // source: a focus displaced by eccentricity gives the polar equation of an ellipse.
  let breakBits = mh(i32(id), 18, 0, 77u);
  let u18 = f32(breakBits & 255u) / 255.0;
  let u19 = f32((breakBits >> 8u) & 255u) / 255.0;
  let u8 = f32((breakBits >> 16u) & 255u) / 255.0;
  let eccentricity = spread * (u8 - 0.5);
  var distance = radius + eccentricity * local.x;
  var outward = local / max(radius, 1e-6) + vec2f(eccentricity, 0.0);
  if (round < 0.995) {
    // source: design priors, fewer fracture planes in strongly cleaved rock. A late break truncates the worn outline.
    let count = 4.0 + floor(4.0 * u12 * (1.0 - split));
    let sector = 6.2831853 / count;
    let areaScale = sqrt(count * tan(0.5 * sector) / 3.14159265);
    var far = 0.0;
    var edge = vec2f(0.0);
    let radial = local / max(radius, 1e-6);
    for (var i = 0; f32(i) < count; i++) {
      let fh = mh(i32(id), 20 + i, 0, 77u);
      let angleJitter = f32(fh & 4095u) / 4096.0;
      let reachJitter = f32((fh >> 12u) & 4095u) / 4096.0;
      let angle = sector * (f32(i) + spread * (angleJitter - 0.5));
      let face = vec2f(cos(angle), sin(angle)) * (areaScale + spread * (reachJitter - 0.5));
      let reach = dot(local, face);
      // source: quadratic smooth maximum and its derivative. Wear rounds arrises before the centre of a face.
      let width = round * spread * radius;
      let blend = clamp(0.5 + 0.5 * (reach - far) / max(width, 1e-6), 0.0, 1.0);
      far = mix(far, reach, blend) + width * blend * (1.0 - blend);
      edge = mix(edge, face, blend) + round * spread * blend * (1.0 - blend) * radial;
    }
    distance = mix(far, distance, round);
    outward = mix(edge, outward, round);
    let broken = u18 < spread * (1.0 - round);
    if (broken) {
      let cut = 1.0 + 3.0 * u19;
      if (cut * local.x > distance) {
        distance = cut * local.x;
        outward = vec2f(cut, 0.0);
      }
    }
  }
  return vec3f(distance, axis * outward.x / elongation + crossAxis * outward.y * elongation);
}

// source: the larger and smaller size classes exchange area along the drift. Their uncovered fractions multiply.
fn driftGrade(r: MaterialRow, p: vec3f, layer: RepeatLayer, fp: f32) -> vec4f {
  let runM = layer.changeM;
  if (runM <= fp || layer.regularity == 1.0 || layer.sizeSpread <= 0.0 || layer.spacingM <= 0.0) { return vec4f(0,0,0,r.shoreGrade); }
  var flow = vec2f(0,1);
  if (dot(r.transportMS.xy, r.transportMS.xy) > 0.0) { flow = normalize(r.transportMS.xy); }
  let along = dot(p.xy, flow);
  let across = dot(p.xy, vec2f(-flow.y, flow.x));
  let driftM = sqrt(layer.spacingM * runM);
  if (driftM <= fp) { return vec4f(0,0,0,r.shoreGrade); }
  let drift = wave3(vec3f(along / driftM, across / runM, p.z / driftM), r.seed + 70u);
  // source: a sorting front one clast deep, coarse crests and fine troughs. Differentiate the same volume displaced along the transport axis.
  let seen = shows(driftM, fp);
  let transported = dot(r.transportMS.xy, r.transportMS.xy) > 0.0;
  let sizeM = select(0.0, r.piece.y * layer.sizeSpread * (1.0 - layer.regularity) * seen * r.own[2], transported);
  heightM += drift.w * sizeM;
  let slope = flow * drift.x / driftM + vec2f(-flow.y, flow.x) * drift.y / runM;
  let sorting = (2.0 * smoothstep(-layer.sizeSpread, layer.sizeSpread, drift.w) - 1.0) * seen;
  let grade = r.shoreGrade + (1.0 - abs(r.shoreGrade)) * sorting;
  return vec4f(vec3f(slope, drift.z / driftM) * sizeM, grade);
}

// source: conical impact scars intersecting an exposed edge. Footprint integration across the circular lip.
fn impactCut(q: vec2f, inward: vec2f, marginM: f32, scaleM: f32, fp: f32, seed: u32) -> vec3f {
  let f = shows(scaleM, fp);
  if (abs(marginM) > scaleM || f <= 0.0) { return vec3f(0); }
  let hit = cells2(q / scaleM, seed + 67u);
  let reachM = 0.5 * scaleM * mr(hit.id, 3);
  let distanceM = length(vec3f(hit.to.xy * scaleM, marginM));
  let depthM = reachM - distanceM;
  let flank = (marginM * inward - hit.to.xy * scaleM) / max(distanceM, 1e-9);
  let strength = f * past_line(depthM, fp);
  return vec3f(max(depthM, 0.0) * f, flank * strength);
}
