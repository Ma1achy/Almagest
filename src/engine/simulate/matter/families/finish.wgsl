fn mat_finish(r: MaterialRow, p: vec3f, n: vec3f, fp: f32) -> Matter {
  var m = matter_of(r, n);
  let at = flat_of(p, n);
  let pitch = r.piece.xy;
  let q = at.q / pitch + vec2f(mr(r.seed, 0), mr(r.seed, 1));
  let depthM = r.piece.z;
  let visible = shows(min(pitch.x, pitch.y), fp);
  var slope = vec2f(0.0);
  var variance = 0.0;
  if (r.form == WOVEN) {
    // source: plain weave, alternating cylindrical yarns crossing with sinusoidal crimp
    let phase = 3.14159265 * q;
    let crown = cos(phase);
    let crimp = crown.x * crown.y;
    let warp = abs(crown.x) + crimp;
    let weft = abs(crown.y) - crimp;
    let rise = 0.5 * depthM;
    let peak = 3.14159265 * rise / pitch;
    heightM += visible * rise * max(warp, weft);
    let a = -sin(phase);
    let bendAlong = a * crown.yx;
    let slopeWarp = vec2f(a.x * sign(crown.x), 0.0) + bendAlong;
    let slopeWeft = vec2f(0.0, a.y * sign(crown.y)) - bendAlong;
    slope = visible * peak * select(slopeWeft, slopeWarp, warp > weft);
    variance = 0.5 * dot(peak, peak);
    if (r.layers > 0u) {
      // source: helical lay of a bundle. The outer winding turns once per thread crossing.
      let direction = select(vec2f(1.0, pitch.y / depthM), vec2f(pitch.x / depthM, -1.0), warp > weft);
      let winding = 6.2831853 * direction / pitch;
      let turn = dot(winding, at.q);
      let extent = pixelSpanM(at.u * winding.x + at.v * winding.y, fp);
      let strength = r.rough * (1.0 - smoothstep(1.57079633, 3.14159265, extent)) * visible;
      heightM += strength * sin(turn) / length(winding);
      slope += strength * cos(turn) * normalize(winding);
    }
  } else if (r.form == STRANDS) {
    // source: geometric progression of locks from one hair length down to one diameter
    var widthM = pitch.y;
    let root = wave3(vec3f(at.q / widthM, 0.0), r.seed);
    let across = at.q.x + root.w * widthM * r.rough;
    let axis = vec2f(1.0, 0.0) + root.xy * r.rough;
    for (var i = 0u; widthM > pitch.x; i++) {
      let scale = vec2f(widthM, sqrt(widthM * pitch.y));
      let wave = wave3(vec3f(across, at.q.y, 0.0) / vec3f(scale, 1.0), r.seed + i + 1u);
      let f = shows(widthM, fp);
      let rise = sqrt(pitch.x * widthM);
      heightM += f * wave.w * rise;
      slope += f * rise * (wave.x * axis / widthM + vec2f(0.0, wave.y / scale.y));
      variance += (1.0 - f * f) * rise * rise / (widthM * widthM);
      widthM *= 0.5;
    }
    if (r.layers > 0u) {
      // source: rounded hair shafts following the lock, tapering toward staggered tips
      let strand = cells2(vec2f(across, at.q.y) / pitch, r.seed + 17u);
      let x = 2.0 * strand.to.x;
      let tip = smoothstep(-0.5, 0.0, strand.to.y);
      let shaft = tip * shows(pitch.x, pixelSpanM(at.u * axis.x + at.v * axis.y, fp));
      heightM += 0.5 * pitch.x * shaft * max(0.0, 1.0 - x*x);
      if (abs(x) < 1.0) { slope += 2.0 * shaft * x * axis; }
    }
    m.n = bend(n, at.u * slope.x + at.v * slope.y);
    m.rough = lose(r.rough, variance);
    return m;
  } else {
    let width = r.piece.w / pitch.x;
    let spread = width + fp / pitch.x;
    let warp = wave3(vec3f(q, 0.0), r.seed);
    let grain = wave3(vec3f(at.q / r.piece.w, 0.0), r.seed + 2u);
    let shear = warp.w + grain.w * width;
    let shearSlope = warp.xy + grain.xy * width * pitch / r.piece.w;
    let cracks = cells2(q + shear * width, r.seed);
    let along = (cracks.to - cracks.to2).xy;
    let d = cracks.edge / spread;
    let groove = 1.0 - smoothstep(0.0, 1.0, d);
    let cut = depthM * width / spread;
    heightM -= visible * cut * groove;
    let derivative = 6.0 * d * max(0.0, 1.0 - d);
    let gradient = along + (along.x + along.y) * width * shearSlope;
    slope = visible * cut * derivative * gradient / (max(length(along), 1e-5) * spread * pitch);
    let ridgeM = sqrt(r.piece.w * r.relief);
    let ridges = wave3(vec3f(at.q / ridgeM, 0.0), r.seed + 1u);
    let fine = shows(ridgeM, fp);
    heightM += fine * r.relief * ridges.w;
    slope += fine * r.relief * ridges.xy / ridgeM;
    if (r.layers > 0u) {
      // source: secondary splits on the exposed crown, with the aspect ratio of the parent plates
      let finePitch = pitch * width;
      let split = cells2(at.q / finePitch, r.seed + 3u);
      let fraction = max(0.0, 1.0 - split.edge / width);
      let depth = r.relief * (1.0 - groove) * shows(finePitch.x * width, fp);
      let outward = (split.to2.xy - split.to.xy) / max(length(split.to2 - split.to), 1e-6);
      heightM -= depth * fraction * fraction;
      slope -= 2.0 * depth * fraction * outward / (width * finePitch);
    }
    // source: integrate the squared smoothstep derivative across a groove, two edges per cell
    variance = 2.0 * width * 1.2 * pow(depthM / r.piece.w, 2.0);
    let coverage = mix(min(1.0, 2.0 * width), groove, visible);
    m.share = mix(slot(r, 0u), slot(r, 1u), coverage);
    let ratio = depthM / r.piece.w;
    m.open = mix(1.0, inverseSqrt(1.0 + ratio * ratio), coverage);
  }
  m.n = bend(n, at.u * slope.x + at.v * slope.y);
  m.rough = lose(r.rough, variance * (1.0 - visible * visible));
  return m;
}
