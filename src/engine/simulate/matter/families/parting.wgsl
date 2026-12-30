// source: multi-scale staircase relative to the mean cleavage plane with staggered micro-terraces and parting shadow
fn splitSheets(m: Matter, p: vec3f, up: vec3f, z: f32, pitchM: f32, cleavage: f32, fp: f32, seed: u32, shadeEdge: f32) -> Matter {
  let seen = shows(pitchM, pixelSpanM(up, fp));
  if (seen <= 0.0) { return m; }
  let fault = wave3(p / (4.0 * pitchM), seed + 23u);
  let axis = up + 0.25 * fault.xyz;
  let phase = z / pitchM + fault.w;
  let d = fract(phase + 0.5) - 0.5;
  let release = wave3(p / (2.0 * pitchM), seed + 24u);
  let detached = smoothstep(-0.2, 0.6, release.w);
  let width = max((1.0 - cleavage) * (1.0 - cleavage), pixelSpanM(axis, fp) / pitchM);
  let ramp = past_line(d, width);
  let riser = line_of(abs(d), width, fp / pitchM);
  let depth = seen * detached * cleavage * width;
  heightM += depth * pitchM * (ramp - 0.5 - d);
  var face = m;
  var slope = depth * axis * (riser / width - 1.0);
  var edgeShadow = riser * detached;
  // source: secondary sub-millimetre cleavage micro-laminae cutting across stepped slate edges
  let finePitchM = 0.36 * pitchM;
  let fineSeen = shows(finePitchM, pixelSpanM(axis, fp));
  if (fineSeen > 0.0) {
    let finePhase = z / finePitchM + 0.6 * fault.w + 0.3 * release.w;
    let df = fract(finePhase + 0.5) - 0.5;
    let fw = max(0.08, pixelSpanM(axis, fp) / finePitchM);
    let fRiser = line_of(abs(df), fw, fp / finePitchM);
    let fDepth = fineSeen * cleavage * 0.6 * fw * (0.4 + 0.6 * detached);
    slope += fDepth * axis * (fRiser / fw - 1.0);
    edgeShadow = max(edgeShadow, 0.7 * fRiser);
  }
  face.n = bend(m.n, slope);
  let meanEdge = min(0.5, 0.7 * width + 0.08);
  face.shade *= clamp(1.0 - 0.28 * shadeEdge * (edgeShadow - meanEdge) * seen, 0.65, 1.15);
  let parallel = abs(dot(normalize(up), m.n));
  face.rough = mix_rough(m.rough, m.rough * (1.0 - cleavage), seen * parallel * (1.0 - edgeShadow));
  return face;
}

// source: aperiodic Wallner arrest lines on conchoidal fracture with uneven chalk cortex and silicified sub-cortex
fn conchoid(piece: Section, localM: vec3f, r: MaterialRow, rind: u32, fp: f32, base: Matter) -> Matter {
  var m = base;
  let sizeM = piece.sizeM;
  let radiusM = 0.5 * sizeM;
  let outer = wave3(localM / (0.25 * sizeM), piece.id + 37u);
  let weathering = patches_of(localM, radiusM * r.own[6], mr(piece.id, 13), r.own[3], fp, piece.id + 38u);
  let rawDepthM = radiusM * r.own[6] * (1.45 - 0.55 * piece.wear) * (0.45 + 0.9 * weathering.w + 0.45 * outer.w);
  let depthM = clamp(rawDepthM, 0.0, 0.48 * radiusM);
  let marginM = (1.0 - piece.radial) * radiusM;
  let cover = past_line(depthM - marginM, fp) * shows(radiusM, fp);
  m.sub.w = rind;
  m.share = mix(m.share, vec4f(0,0,0,1), cover);
  m.rough = mix_rough(m.rough, 1.0, cover);
  // source: darker silicified chalcedony zone immediately beneath the chalk cortex
  let subRind = (1.0 - cover) * exp(-max(marginM - depthM, 0.0) / max(0.08 * radiusM, 1e-4)) * select(0.0, 1.0, depthM >= 1e-4);
  m.shade *= 1.0 - 0.22 * subRind * shows(radiusM, fp);
  let impactM = localM.xy - vec2f(radiusM * (0.85 + 0.3 * mr(piece.id, 4)), (mr(piece.id, 6) - 0.5) * 0.4 * radiusM);
  let distanceM = length(impactM);
  let pitchM = radiusM * r.own[6] * (0.85 + 0.95 * mr(piece.id, 5));
  // source: logarithmic chirp widens outer Wallner lines while irregular stress waves break uniform periodicity
  let warpedM = distanceM + 0.35 * pitchM * log(1.0 + distanceM / max(pitchM, 1e-4)) + 0.55 * pitchM * outer.w;
  let k = 6.2831853 / pitchM;
  let phase = k * warpedM;
  let dWarp = 1.0 + 0.35 * pitchM / (max(pitchM, 1e-4) + distanceM);
  let gradient = vec3f(impactM / max(distanceM, 1e-6) * dWarp, 0.0) + outer.xyz * (0.55 * pitchM / (sizeM * 0.25));
  let retained = (1.0 - cover) * shows(pitchM, pixelSpanM(gradient, fp));
  let burst = 0.35 + 0.65 * smoothstep(-0.35, 0.65, sin(0.37 * phase + 2.1 * outer.w));
  // source: geometric spreading of a circular fracture wave with uneven arrest-line amplitude and hackle striations
  let height = r.own[2] * retained * burst * sqrt(pitchM / max(distanceM, pitchM));
  let hackleAngle = atan2(impactM.y, impactM.x);
  let hackle = sin(hackleAngle * 13.0 + 3.0 * outer.w) * smoothstep(0.45, 0.95, piece.radial) * 0.25 * r.own[2] * retained;
  heightM += height * sin(phase) / k + cover * max(depthM - marginM, 0.0) * r.own[2];
  let tang = vec3f(-impactM.y, impactM.x, 0.0) / max(distanceM, 1e-6);
  m.n = bend(m.n, gradient * (height * cos(phase)) + tang * hackle + cover * outer.xyz * r.own[2]);
  return m;
}
