struct Foliation { pointM: vec3f, share: vec4f }

// source: volume preserving extension along strike and compression across the folded beds.
// source: the fourth mineral segregates into primary bands and fine metamorphic micro-streaks conserving its volume fraction.
fn foliation(r: MaterialRow, p: vec3f, fp: f32) -> Foliation {
  var fabric = Foliation(p, r.share);
  if (r.layers == 0u || heightOnly) { return fabric; }
  let pitchM = rockFabric(r).bandM;
  if (pitchM <= fp) { return fabric; }
  let fold = wave3(p / (2.0 * pitchM), r.seed + 39u);
  let lens = wave3(p / pitchM, r.seed + 38u);
  let phase = p.z / pitchM + fold.w + 0.32 * lens.w;
  let across = vec3f(0,0,1) + 0.5 * fold.xyz + 0.32 * lens.xyz;
  let widthM = pixelSpanM(across, fp);
  let visible = shows(pitchM, widthM);
  let stretch = 1.0 / max(0.28, 1.0 - 1.35 * rockFabric(r).cleavage);
  fabric.pointM = vec3f(p.x / stretch, p.y, phase * pitchM * stretch);
  let d = abs(fract(phase) - 0.5) * pitchM;
  let finePhase = phase * 3.0 + 0.55 * lens.w;
  let dFine = abs(fract(finePhase) - 0.5) * (pitchM / 3.0);
  let microVisible = shows(pitchM / 5.0, widthM);
  let microPhase = phase * 7.0 + 0.9 * lens.w;
  let dMicro = abs(fract(microPhase) - 0.5) * (pitchM / 7.0);
  let mainBand = line_of(d, pitchM * r.share.w * 0.55, max(widthM, 0.65 * r.piece.x));
  let fineStreak = line_of(dFine, (pitchM / 3.0) * r.share.w * 0.45, max(widthM, 0.4 * r.piece.x));
  let microStreak = line_of(dMicro, (pitchM / 7.0) * r.share.w * 0.35, max(widthM, 0.25 * r.piece.x)) * microVisible;
  let line = clamp(0.65 * mainBand + 0.55 * fineStreak + 0.45 * microStreak, 0.0, 1.0);
  let sorted = mix(one_of(r.share, 3u, 0.0, 0.0), slot(r, 3u), line);
  fabric.share = mix(r.share, sorted, visible * (1.0 - r.own[3]));
  return fabric;
}
