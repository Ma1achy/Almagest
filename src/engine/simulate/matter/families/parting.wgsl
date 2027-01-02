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
