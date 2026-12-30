// source: optical area of the second constituent in a folded lamina, width fixed by its volume fraction
fn laminaShare(r: MaterialRow, p: vec3f, fp: f32) -> f32 {
  let share = r.share.y;
  let widthM = 2.0 * r.piece.x;
  let pitchM = widthM / share;
  if (pitchM <= fp) { return share; }
  let normal = normalize(askew(vec3f(mr(r.seed, 1), mr(r.seed, 2), 1.0)));
  let beforeM = heightM;
  let fold = bumps(p, r.own[5], r.own[4], fp, r.seed + 19u);
  let projectedM = dot(p, normal) + (heightM - beforeM);
  heightM = beforeM;
  let cellM = pixelSpanM(normal + fold.xyz, fp);
  let centre = floor(projectedM / pitchM + 0.5);
  let offset = mr(mh(i32(centre), 1, 0, r.seed), 0) - 0.5;
  let distanceM = projectedM - (centre + 0.5 * offset) * pitchM;
  // source: design prior, two strands part round calcite lenses while conserving the sum of their widths
  let split = wave3(p / pitchM, r.seed + 25u).w;
  let pocket = wave3(p / (0.25 * pitchM), r.seed + 26u).w;
  let lensM = widthM * (0.5 + 2.0 * max(0.0, split));
  let strandM = widthM * (1.0 + pocket);
  let leftM = 0.5 * strandM * (1.0 + split);
  let rightM = strandM - leftM;
  let left = line_of(abs(distanceM + lensM), leftM, cellM);
  let right = line_of(abs(distanceM - lensM), rightM, cellM);
  return mix(share, min(1.0, left + right), shows(pitchM, fp));
}

fn surfaceMaterial(r: MaterialRow, pointM: vec3f, n: vec3f, fp: f32, base: Matter) -> Matter {
  var m = base;
  if (r.family != LOOSE_BED || r.layers == 0u) { m.wet = max(m.wet, surfaceWeather.x); }
  if (r.family == 0u) { return m; }
  if (r.family == LOOSE_BED && m.wet > 0.0 && m.wet < 1.0 && r.piece.y > 0.0) {
    // source: water table through a half buried bed. The capillary fringe spans the grain relief and drains first at exposed crests.
    let riseM = 0.5 * r.piece.y;
    let lineM = m.wet * riseM;
    let fringeM = max(fp, r.relief);
    let inundated = past_line(lineM - heightM, fringeM);
    m.wet = mix(m.wet, inundated, shows(r.piece.x, fp) * 4.0 * m.wet * (1.0 - m.wet));
  }
  if ((r.flags & VEINS) != 0u && r.share.y > 0.0) {
    var vein = laminaShare(r, pointM, fp);
    // source: faint refracted subsurface ghost of quartz/marble veins ~1.5 mm beneath the surface
    if (!heightOnly && r.layers > 0u && r.piece.x > 0.0 && fp < 2.0 * r.piece.x) {
      let deepVein = laminaShare(r, pointM - n * min(0.0015, 0.8 * r.piece.x), fp);
      vein = max(vein, 0.35 * deepVein);
    }
    m.share = vec4f(1.0 - vein, vein, 0.0, 0.0);
  }
  if ((r.flags & SORTED) != 0u && r.own[4] > 0.0) {
    // source: design prior, wind winnows dense grains onto the exposed slope, reverse slope gives the same amount back
    let sorted = min(m.share.x, m.share.y) * rippleSorting;
    m.share += vec4f(-sorted, sorted, 0.0, 0.0);
  }
  if ((r.flags & DRIFTED) != 0u) {
    // source: fine crystals accumulate in sheltered patches up to the relief scale of the crust
    let drift = patches_of(pointM, r.relief, r.share.y, 0.12, fp, r.seed + 17u);
    m.share = vec4f(1.0 - drift.w, drift.w, 0.0, 0.0);
  }
  if ((r.flags & BRUSHED) != 0u) {
    m.n = bend(m.n, bundleSlope.xyz);
    m.rough = sqrt(max(0.0, m.rough * m.rough - bundleSlope.w));
    brushVariance -= bundleSlope.w;
  }
  if (r.layers > 0u) {
    surfaceOptics.enabled = 1.0;
    surfaceOptics.wrap = max(surfaceOptics.wrap, 0.35);
    if (!heightOnly && m.kelvin > 650.0) {
      // source: Stefan-Boltzmann radiative cooling forms dark ropy basaltic crust plates over crisp incandescent magma fissures
      let crustM = 0.085;
      let cf = shows(crustM, fp);
      if (cf > 0.0) {
        let at = flat_of(pointM, n);
        let rope = wave3(vec3f(at.q.x / 0.11, at.q.y / 0.032, 0.0), r.seed + 91u);
        let crag = wave3(vec3f(at.q / 0.018, 0.0), r.seed + 93u) * shows(0.018, fp);
        let warpQ = at.q + vec2f(rope.x * 0.018 + crag.x * 0.004, rope.y * 0.014 + crag.y * 0.004);
        let plates = cells2(warpQ / crustM, r.seed + 92u);
        let hotness = clamp((m.kelvin - 950.0) / 650.0, 0.0, 1.0);
        let crackWidth = mix(0.045, 0.145, hotness) * (0.75 + 0.5 * clamp(0.5 + 0.5 * rope.w, 0.0, 1.0));
        let fissure = 1.0 - smoothstep(0.0, crackWidth, plates.edge);
        let hairline = (1.0 - smoothstep(0.0, 0.035, abs(rope.w + 0.25 * crag.w))) * 0.45 * hotness;
        let melt = clamp(max(fissure, hairline), 0.0, 1.0);
        let crustCool = mix(0.58, 0.72, hotness);
        let localK = m.kelvin * mix(crustCool, 1.10, melt) * (0.94 + 0.10 * rope.w);
        m.kelvin = mix(m.kelvin, localK, cf);
        let foldSlope = (at.u * (rope.x * 0.4 + crag.x * 0.35) + at.v * (rope.y * 0.85 + crag.y * 0.35)) * (1.0 - melt);
        let lipSlope = -(at.u * plates.to.x + at.v * plates.to.y) * (0.55 * fissure);
        m.n = bend(m.n, (foldSlope + lipSlope) * cf);
        m.rough = mix_rough(m.rough, 0.28, 0.45 * cf * (1.0 - melt));
        m.shade *= mix(1.0, 0.28 + 0.32 * (0.5 + 0.5 * crag.w), cf * (1.0 - melt));
      }
    }
    if (m.wet > 0.0) {
      // source: thin water film smoothed by surface tension over micro-roughness, pooling smoother in troughs and draining rougher on ridges
      let macroN = select(n, normalize(surfaceOptics.macroN), dot(surfaceOptics.macroN, surfaceOptics.macroN) > 0.5);
      let ridgeDrain = clamp(0.5 + 0.5 * r.shoreGrade, 0.0, 1.0);
      let drainage = clamp(0.84 + 0.16 * (1.0 - 0.4 * m.open) - 0.14 * ridgeDrain, 0.0, 1.0);
      surfaceOptics.coat = clamp(m.wet * drainage, 0.0, 1.0);
      surfaceOptics.coatRough = clamp(0.024 + 0.06 * m.rough * m.rough + 0.045 * ridgeDrain + 0.04 * (1.0 - m.wet), 0.024, 0.18);
      surfaceOptics.coatN = normalize(mix(m.n, macroN, (0.45 - 0.15 * ridgeDrain) * m.wet * clamp(m.rough, 0.15, 1.0)));
    }
  }
  return m;
}
