fn mat_finish(r: MaterialRow, p: vec3f, n: vec3f, fp: f32) -> Matter {
  var m = matter_of(r, n);
  let at = flat_of(p, n);
  let pitch = r.piece.xy;
  let depthM = r.piece.z;
  let visible = shows(min(pitch.x, pitch.y), fp);
  var slope = vec2f(0.0);
  var variance = 0.0;
  var roughBase = r.rough;
  if (r.form == WOVEN) {
    // source: plain weave, alternating cylindrical yarns crossing with sinusoidal crimp
    let rise = 0.5 * depthM;
    let peak = 3.14159265 * rise / pitch;
    variance = 0.5 * dot(peak, peak);
    if (visible > 0.0) {
      let q = at.q / pitch + vec2f(mr(r.seed, 0), mr(r.seed, 1));
      let phase = 3.14159265 * q;
      let crown = cos(phase);
      let crimp = crown.x * crown.y;
      let smoothCrown = select(abs(crown), sqrt(crown * crown + vec2f(0.04)), r.layers > 0u);
      let warp = smoothCrown.x + crimp;
      let weft = smoothCrown.y - crimp;
      heightM += visible * rise * max(warp, weft);
      let a = -sin(phase);
      let bendAlong = a * crown.yx;
      let dCrown = select(sign(crown), crown / smoothCrown, r.layers > 0u);
      let slopeWarp = vec2f(a.x * dCrown.x, 0.0) + bendAlong;
      let slopeWeft = vec2f(0.0, a.y * dCrown.y) - bendAlong;
      slope = visible * peak * select(slopeWeft, slopeWarp, warp > weft);
      if (r.layers > 0u) {
        // source: helical lay of a bundle. The outer winding turns once per thread crossing.
        let direction = select(vec2f(1.0, pitch.y / depthM), vec2f(pitch.x / depthM, -1.0), warp > weft);
        let winding = 6.2831853 * direction / pitch;
        let turn = dot(winding, at.q);
        let extent = pixelSpanM(at.u * winding.x + at.v * winding.y, fp);
        let strength = r.rough * (1.0 - smoothstep(1.57079633, 3.14159265, extent)) * visible;
        heightM += strength * sin(turn) / length(winding);
        slope += strength * cos(turn) * normalize(winding);
        if (!heightOnly) {
          surfaceOptics.glint = max(surfaceOptics.glint, 0.28 * visible);
          surfaceOptics.glintRough = 0.19;
          surfaceOptics.glintN = normalize(bend(n, at.u * slope.x + at.v * slope.y));
        }
      }
    }
  } else if (r.form == STRANDS) {
    // source: geometric progression of locks from one hair length down to one diameter
    var widthM = pitch.y;
    let anyLock = shows(widthM, fp) > 0.0;
    var root = vec4f(0.0);
    if (anyLock) { root = wave3(vec3f(at.q / widthM, 0.0), r.seed); }
    let across = at.q.x + root.w * widthM * r.rough;
    let axis = vec2f(1.0, 0.0) + root.xy * r.rough;
    for (var i = 0u; widthM > pitch.x; i++) {
      let f = shows(widthM, fp);
      let rise = sqrt(pitch.x * widthM);
      if (f > 0.0) {
        let scale = vec2f(widthM, sqrt(widthM * pitch.y));
        let wave = wave3(vec3f(across, at.q.y, 0.0) / vec3f(scale, 1.0), r.seed + i + 1u);
        heightM += f * wave.w * rise;
        slope += f * rise * (wave.x * axis / widthM + vec2f(0.0, wave.y / scale.y));
      }
      variance += (1.0 - f * f) * rise * rise / (widthM * widthM);
      widthM *= 0.5;
    }
    if (r.layers > 0u) {
      // source: rounded hair shafts following the lock, tapering toward staggered tips
      let shaftSeen = shows(pitch.x, pixelSpanM(at.u * axis.x + at.v * axis.y, fp));
      if (shaftSeen > 0.0) {
        let strand = cells2(vec2f(across, at.q.y) / pitch, r.seed + 17u);
        let x = 2.0 * strand.to.x;
        let tip = smoothstep(-0.5, 0.0, strand.to.y);
        let shaft = tip * shaftSeen;
        heightM += 0.5 * pitch.x * shaft * max(0.0, 1.0 - x*x);
        if (abs(x) < 1.0) { slope += 2.0 * shaft * x * axis; }
      }
    }
    m.n = bend(n, at.u * slope.x + at.v * slope.y);
    m.rough = lose(r.rough, variance);
    return m;
  } else {
    let width = r.piece.w / pitch.x;
    var groove = 0.0;
    if (visible > 0.0) {
      let q = at.q / pitch + vec2f(mr(r.seed, 0), mr(r.seed, 1));
      let spread = width + fp / pitch.x;
      let warp = wave3(vec3f(q, 0.0), r.seed);
      let grain = wave3(vec3f(at.q / r.piece.w, 0.0), r.seed + 2u);
      let shear = warp.w + grain.w * width;
      let shearSlope = warp.xy + grain.xy * width * pitch / r.piece.w;
      let cracks = cells2(q + shear * width, r.seed);
      let along = (cracks.to - cracks.to2).xy;
      let d = cracks.edge / spread;
      groove = 1.0 - smoothstep(0.0, 1.0, d);
      let cut = depthM * width / spread;
      heightM -= visible * cut * groove;
      let derivative = 6.0 * d * max(0.0, 1.0 - d);
      let gradient = along + (along.x + along.y) * width * shearSlope;
      slope = visible * cut * derivative * gradient / (max(length(along), 1e-5) * spread * pitch);
    }
    let ridgeM = sqrt(r.piece.w * r.relief);
    let fine = shows(ridgeM, fp);
    if (fine > 0.0) {
      let ridges = wave3(vec3f(at.q / ridgeM, 0.0), r.seed + 1u);
      heightM += fine * r.relief * ridges.w;
      slope += fine * r.relief * ridges.xy / ridgeM;
    }
    if (r.layers > 0u) {
      // source: secondary splits on the exposed crown, with the aspect ratio of the parent plates
      let finePitch = pitch * width;
      let splitSeen = shows(finePitch.x * width, fp);
      if (splitSeen > 0.0 && groove < 1.0) {
        let split = cells2(at.q / finePitch, r.seed + 3u);
        let fraction = max(0.0, 1.0 - split.edge / width);
        let depth = r.relief * (1.0 - groove) * splitSeen;
        let outward = (split.to2.xy - split.to.xy) / max(length(split.to2 - split.to), 1e-6);
        heightM -= depth * fraction * fraction;
        slope -= 2.0 * depth * fraction * outward / (width * finePitch);
      }
      if (!heightOnly && pitch.y > 2.0 * pitch.x) {
        // source: fibrous vertical bark striations breaking up smooth bark ridge crowns
        let fibrePitch = vec2f(0.12 * pitch.x, 0.28 * pitch.y);
        let fs = shows(fibrePitch.x, fp);
        if (fs > 0.0) {
          let fb = wave3(vec3f(at.q / fibrePitch, 0.0), r.seed + 5u);
          var fSlope = vec2f(fb.x * 0.55, fb.y * 0.18);
          var fTone = fb.w;
          let fineFibre = vec2f(0.045 * pitch.x, 0.10 * pitch.y);
          let ff2 = shows(fineFibre.x, fp);
          if (ff2 > 0.0) {
            let fb2 = wave3(vec3f(at.q / fineFibre, 0.0), r.seed + 6u);
            fSlope += vec2f(fb2.x * 0.42, fb2.y * 0.16) * ff2;
            fTone = 0.6 * fTone + 0.4 * fb2.w * ff2;
          }
          slope += fSlope * fs * (1.0 - 0.5 * groove);
          m.shade *= 1.0 + 0.22 * fTone * fs * (1.0 - 0.4 * groove);
          roughBase = mix_rough(roughBase, 0.85, fs * (1.0 - groove));
        }
      }
    }
    // source: integrate the squared smoothstep derivative across a groove, two edges per cell
    variance = 2.0 * width * 1.2 * pow(depthM / r.piece.w, 2.0);
    // source: a plate has 1 - (1 - 2 x)^2 of its area within x of its border, in widths of the plate. Weighed by the slope of the smoothstep that draws a groove this gives its share, and a pixel that widens the groove adds none
    let shares = vec2f(min(width, 0.8), min(width + fp / pitch.x, 0.8));
    let mean = shares * (2.0 - 1.2 * shares);
    let coverage = mix(mean.x, groove * mean.x / max(mean.y, 1e-6), visible);
    m.share = mix(slot(r, 0u), slot(r, 1u), coverage);
    let ratio = depthM / r.piece.w;
    m.open = mix(1.0, inverseSqrt(1.0 + ratio * ratio), coverage);
  }
  m.n = bend(n, at.u * slope.x + at.v * slope.y);
  m.rough = lose(roughBase, variance * (1.0 - visible * visible));
  return m;
}
