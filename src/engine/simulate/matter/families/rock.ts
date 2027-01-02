import foliation from './foliation.wgsl?raw';
import parting from './parting.wgsl?raw';
import type { SurfaceFamily } from './index';


export const crystal: SurfaceFamily = {
  id: 'crystal',
  numbers: ['share of large crystals', 'size of large crystals m', 'tilt of faces', 'spread of shade', 'longest bump m', 'fold amplitude at one metre', 'share of cortex remaining before wear', 'fine crystal size m', 'cleavage roughness', 'lath length over width'],
  wgsl: /* wgsl */`
${foliation}
fn mat_crystal(r: MaterialRow, p: vec3f, n: vec3f, fp: f32, c: Cause) -> Matter {
  var m = matter_of(r, n);
  // source: design prior, matrix grains no longer than the short axis of a lath.
  let aspect = select(1.0, max(1.0, r.own[9]), r.layers > 0u);
  let s = max(r.piece.x / aspect, 1e-4);
  let f = select(shows(s, fp), grainVisible(s, fp), r.layers > 0u);
  let facet = shows(s, fp);
  let big = max(r.own[1], s);
  let fb = select(shows(big, fp), grainVisible(big, fp), r.layers > 0u);
  let large = clamp(r.own[0], 0.0, 1.0);
  let fabric = foliation(r, p, fp);
  let locked = r.layers > 0u && r.own[7] > 0.0;
  let fracture = crystalBreak(r, p, n, fp);
  if (heightOnly && locked) {
    let b = bumps(p, r.relief, max(r.own[4], 1e-3), fp, r.seed + 9u);
    return inclusions(r, p, fp, m, 1.0);
  }
  var share = fabric.share;
  if (locked && f < 1.0 && fp < 4.0 * s) {
    // source: unresolved mineral patches over four grain pitches. Variance of the average falls as inverse pixel area.
    let cell = vec3i(floor(askew(fabric.pointM) / (4.0 * s)));
    let cluster = mh(cell.x, cell.y, cell.z, r.seed);
    share = one_of(share, 4u, mr(cluster, 0), min(1.0, s / fp) * shows(4.0 * s, fp));
  }
  var tilt = vec3f(0.0);
  var offsetM = vec3f(0.0);
  var grey = 1.0;
  if (f > 0.0) {
    // Crystals grow until they meet: their borders wander.
    var warp = select(0.13, 0.24, locked) * wave3(fabric.pointM * (1.7 / s), r.seed + 2u).xyz;
    if (locked && shows(s * 0.45, fp) > 0.0) {
      warp += 0.095 * shows(s * 0.45, fp) * wave3(fabric.pointM * (4.3 / s), r.seed + 29u).xyz;
    }
    let k = cells3(fabric.pointM / s + warp, r.seed);
    let id = k.id;
    offsetM = -s * (upright(k.to) + warp);
    let background = share;
    share = mix(background, one_of(fabric.share, 4u, mr(id, 0), 1.0), f);
    tilt = (vec3f(mr(id, 1), mr(id, 2), mr(id, 3)) - 0.5) * facet;
    if (r.layers > 0u) {
      let neighbour = mix(background, one_of(fabric.share, 4u, mr(k.id2, 0), 1.0), f);
      let edge = upright(k.to2 - k.to);
      let acrossM = pixelSpanM(edge / max(length(edge), 1e-6), fp);
      let near = past_line(k.edge * s, acrossM);
      share = mix(neighbour, share, near);
      let other = (vec3f(mr(k.id2, 1), mr(k.id2, 2), mr(k.id2, 3)) - 0.5) * facet;
      tilt = mix(other, tilt, near);
    }
    if (locked) {
      // source: fine intergrowths throughout a coarse crystal aggregate. Resolve the smaller population by projected grain area.
      let smallM = r.own[7];
      let fine = grainVisible(smallM, fp);
      if (fine > 0.0) {
        let grains = cells3(fabric.pointM / smallM + warp, r.seed + 31u);
        let near = past_line(grains.edge * smallM, fp);
        let primary = one_of(fabric.share, 4u, mr(grains.id, 0), 1.0);
        let adjacent = one_of(fabric.share, 4u, mr(grains.id2, 0), 1.0);
        let flake = mix(adjacent.w, primary.w, near);
        let host = one_of(fabric.share, 3u, mr(id, 0), 1.0);
        let otherHost = one_of(fabric.share, 3u, mr(k.id2, 0), 1.0);
        let joined = mix(otherHost, host, past_line(k.edge * s, fp));
        share = mix(share, mix(joined, slot(r, 3u), flake), fine);
      }
      // source: refracted ray into clear quartz (~1.6 mm optical depth) reveals neighbouring dark crystals underneath
      if (!heightOnly && share.x > 0.45 && r.sub.x != NO_ROW) {
        let hostSub = substance_row(r.sub.x);
        if (hostSub.scatter > 0.0 && hostSub.scatter < 5000.0) {
          let depthM = min(0.0016, 0.5 * s);
          let dk = cells3((fabric.pointM - n * depthM) / s + warp, r.seed);
          let behind = one_of(fabric.share, 4u, mr(dk.id, 0), 1.0);
          let clearPart = f * share.x;
          share = mix(share, behind, 0.36 * clearPart);
          grey *= 1.0 - 0.28 * clearPart * (behind.w + 0.38 * (1.0 - behind.x));
        }
      }
    }
    let pieces = repeatLayer(r, 0u);
    grey += select(r.own[3], pieces.colourSpread, pieces.spacingM > 0.0) * (2.0 * mr(id, 4) - 1.0) * f;
  }
  var held = large;
  if (fb > 0.0 && large > 0.0) {
    let k = cells3(p / big, r.seed + 1u);
      let id = k.id;
    let here = select(0.0, 1.0, mr(id, 0) < large);
    held = mix(large, here, fb);
    offsetM = mix(offsetM, -big * upright(k.to), here * fb);
    tilt = mix(tilt, (vec3f(mr(id, 1), mr(id, 2), mr(id, 3)) - 0.5) * shows(big, fp), here * fb);
  }
  m.share = mix(share, slot(r, 1u), held);
  let b = bumps(p, r.relief, max(r.own[4], 1e-3), fp, r.seed + 9u);
  if (!locked) { heightM += dot(offsetM, tilt) * (2.0 * r.own[2]); }
  var windSlope = vec3f(0.0);
  if (!heightOnly && r.layers > 0u && r.relief > 0.0 && r.piece.x <= 0.003 && r.answers.z > 0.05) {
    // source: wind-carved sastrugi snow ripples elongated along wind drift
    let sasM = 0.16;
    let sf = shows(sasM, fp);
    if (sf > 0.0) {
      let sw = wave3(vec3f(p.x / (2.8 * sasM), p.y / sasM, p.z / sasM), r.seed + 37u);
      windSlope = vec3f(sw.x / 2.8, sw.y, sw.z) * (0.08 * sf * smoothstep(0.05, 0.4, r.answers.z + 0.15));
    }
  }
  m.n = bend(n, b.xyz + windSlope + fracture.slope + tilt * (2.0 * r.own[2]));
  let resolved = select(f * f, mix(facet * facet, pow(shows(big, fp), 2.0), large), r.layers > 0u);
  var rough = r.rough;
  if (locked) {
    let cleavageShare = m.share.y + m.share.z + m.share.w;
    rough = mix_rough(rough, r.own[8], cleavageShare);
    if (!heightOnly && facet > 0.0 && cleavageShare > 0.05) {
      let glintDir = normalize(n + tilt * 1.45);
      surfaceOptics.glintN = glintDir;
      surfaceOptics.glint = facet * clamp(0.95 * m.share.w + 0.65 * (m.share.y + m.share.z) + 0.25 * m.share.x, 0.0, 1.0);
      surfaceOptics.glintRough = mix(0.085, 0.042, m.share.w);
    }
  } else if (!heightOnly && r.layers > 0u && r.sub.x != NO_ROW) {
    if (r.piece.x <= 0.003 && substance_row(r.sub.x).scatter > 500.0) {
      if (facet > 0.0) {
        surfaceOptics.glintN = normalize(n + tilt * 1.35);
        surfaceOptics.glint = facet * 0.55;
        surfaceOptics.glintRough = 0.055;
      } else if (fp < 0.04) {
        // source: stochastic sub-pixel mirror ice-crystal solar sparkle on sunlit snow
        let cellM = max(fp, r.piece.x);
        let sc = vec3i(floor(p / cellM));
        let sh = mh(sc.x, sc.y, sc.z, r.seed + 39u);
        if (mr(sh, 0) < 0.09) {
          let sparkFade = 1.0 - smoothstep(0.002, 0.04, fp);
          let jitter = (vec3f(mr(sh, 1), mr(sh, 2), mr(sh, 3)) - 0.5) * 0.85;
          surfaceOptics.glintN = normalize(n + jitter);
          surfaceOptics.glint = 0.72 * sparkFade;
          surfaceOptics.glintRough = 0.04;
        }
      }
    } else if (large > 0.0 && fb > 0.0 && held > 0.5) {
      surfaceOptics.glintN = normalize(n + tilt * 1.2);
      surfaceOptics.glint = 0.55 * fb;
      surfaceOptics.glintRough = 0.07;
    }
  }
  m.rough = lose(rough, b.w + fracture.variance + (1.0 - resolved) * 0.667 * r.own[2] * r.own[2]);
  m.shade = grey * fracture.shade;
  m.open = fracture.open;
  return inclusions(r, p, fp, m, 1.0);
}
`,
};

export const layered: SurfaceFamily = {
  id: 'layered',
  numbers: ['dip, rise over run', 'way of the dip', 'fine layer m', 'spread of shade', 'waves of the beds m', 'pit m', 'share of pits', 'longest bump m', 'how far beds differ'],
  wgsl: /* wgsl */`
${parting}
fn mat_layered(r: MaterialRow, p: vec3f, n: vec3f, fp: f32, c: Cause) -> Matter {
  var m = matter_of(r, n);
  let pieces = repeatLayer(r, 0u);
  let varied = pieces.spacingM > 0.0;
  let irreg = 1.0 - pieces.regularity;
  let shade = select(r.own[3], pieces.colourSpread, varied);
  let thick = max(r.piece.y, 1e-3);
  let up = vec3f(r.own[0] * cos(r.own[1]), r.own[0] * sin(r.own[1]), 1.0);
  var z = dot(p, up);
  if (r.own[4] > 0.0) { z += irreg * r.own[4] * wave3(p / (6.0 * thick), r.seed + 3u).w; }
  // How much height a pixel takes in: little on a level top.
  let tall = max(pixelSpanM(up - n * dot(up, n), fp), fp * 0.02);
  let f = shows(thick, tall);
  let mean = one_of(r.share, 4u, 0.0, 0.0);
  m.share = mean;
  var grey = 1.0;
  var free = 0.961;
  var g = vec3f(0.0);
  var bedId = 0u;
  var bedHard = 0.5;
  if (f > 0.0) {
    let t = z / thick;
    let i = floor(t + 0.5);
    let k = i32(i);
    let spread = select(0.7, pieces.sizeSpread * irreg, varied);
    let border = i + spread * (mr(mh(k, 1, 0, r.seed), 0) - 0.5);
    var bedIdx = select(k, k - 1, t < border);
    // source: rock-look/blocks.ts massive missing partings produce uneven 3:1 thick benches beside thin beds
    let partingPresent = select(1.0, select(0.0, 1.0, mr(mh(k, 21, 0, r.seed), 0) >= 0.36 * irreg), varied && irreg > 0.01);
    if (varied && irreg > 0.01 && mr(mh(bedIdx, 21, 0, r.seed), 0) < 0.36 * irreg) { bedIdx -= 1; }
    let bed = mh(bedIdx, 2, 0, r.seed);
    bedId = bed;
    bedHard = mr(bed, 3);
    let d = (t - border) * thick;
    m.share = mix(mean, one_of(r.share, 4u, mr(bed, 0), 1.0), clamp(r.own[8], 0.0, 1.0) * f);
    grey += shade * (2.0 * mr(bed, 1) - 1.0) * f;
    let part = 0.03 * thick + 0.5 * tall;
    // source: integral of the bevel slope over distance from the bed boundary
    let distance = abs(d) / part;
    let edge = select((distance + 1.0) * exp(-distance) - exp(-1.0), exp(-distance), distance >= 1.0);
    let bedStep = select(0.0, (bedHard - 0.5) * 0.08 * thick * irreg, varied);
    heightM += f * (bedStep - 0.9 * partingPresent * part * edge - jointDepthM(r, p, up, thick, fp));
    free = mix(free, 1.0 - 0.65 * partingPresent * (0.03 * thick / part) * exp(-abs(d) / part), f);
    g = up * (clamp(d / part, -1.0, 1.0) * exp(-abs(d) / part) * f * 0.9 * partingPresent);
  }
  let fine = max(r.own[2], 0.0);
  var fineVar = 0.0;
  if (fine > 0.0) {
    let ff = shows(fine, tall);
    if (varied && irreg > 0.0) {
      let micro = shows(0.42 * fine, tall);
      // source: mean squared slope of patchy cross-bedding transferred to roughness when unresolved
      fineVar = (1.0 - ff * ff) * 0.012 * irreg * irreg + (1.0 - micro * micro) * 0.010 * irreg * irreg;
    }
    if (!heightOnly && ff > 0.0) {
      let lam = wave3(vec3f(p.xy * (0.04 / fine), z / fine), r.seed + 5u);
      grey += 0.65 * shade * ff * lam.w;
      if (varied && irreg > 0.0) {
        // source: land-kinds/matter.ts patchy cross-bedded laminae dipping per bed and fading cleanly along the stratum
        let crossAng = 0.6 + (mr(bedId, 4) - 0.5) * 1.8;
        let crossDip = select(0.0, 0.28 * (0.35 + mr(bedId, 5)) * irreg, mr(bedId, 6) > 0.35);
        let zCross = z + crossDip * (cos(crossAng) * p.x + sin(crossAng) * p.y) + 0.14 * fine * lam.w;
        let patchMask = smoothstep(-0.65, 0.65, wave3(vec3f(p.xy / (22.0 * fine), z / (6.0 * fine)), r.seed + 27u).w);
        let bedPhase = zCross / fine;
        let bIdx = i32(floor(bedPhase));
        let bandHash = mh(bIdx, 7, 0, r.seed + 5u);
        let bandShade = 2.0 * mr(bandHash, 0) - 1.0;
        let bandFrac = fract(bedPhase);
        let seam = exp(-min(bandFrac, 1.0 - bandFrac) * 12.0);
        let meanSeam = 0.16625;
        let strength = ff * irreg * patchMask;
        grey += 0.48 * shade * strength * (bandShade - 0.48 * (seam - meanSeam));
        let stepSlope = (bandFrac - 0.5) * 0.22 + (mr(bandHash, 1) - 0.5) * 0.32;
        g += up * (stepSlope * strength * 0.55);
        let micro = shows(0.42 * fine, tall);
        if (micro > 0.0) {
          let subPhase = 6.2831853 * (zCross / (0.42 * fine));
          grey += 0.22 * shade * micro * irreg * patchMask * sin(subPhase);
          g += up * (0.14 * micro * irreg * patchMask * cos(subPhase));
        }
        let mineralBand = one_of(r.share, 4u, mr(bandHash, 2), 1.0);
        m.share = mix(m.share, mineralBand, clamp(0.4 * r.own[8], 0.0, 0.32) * strength);
      }
    }
  }
  // source: rock-look/blocks.ts fractured facets and vertical cross-joints breaking bedded rock outcrops into natural blocks
  if (varied && (r.flags & DETACHED) == 0u && r.relief >= 0.015 && irreg > 0.01) {
    let fLean = min(0.11, 4.5 * r.relief) * irreg;
    let fl1 = 0.24; let ff1 = shows(fl1, fp);
    if (ff1 > 0.0) {
      let fc1 = rockFacets(p, fl1, fLean, r.seed + 72u, 0.24);
      heightM += fc1.w * ff1;
      g += fc1.xyz * ff1;
    }
    fineVar += (1.0 - ff1 * ff1) * fLean * fLean * 0.4;
    let jL = max(0.75, 4.5 * thick);
    let jf = shows(jL, fp);
    let jOpenM = 0.016 * irreg;
    if (jf > 0.0) {
      let hit = jointedRock(p, jL, 1.35, r.own[1] + 0.45, r.seed + 42u);
      let hairline = select(0.15, 1.0, mr(hit.id, 16) > 0.52);
      let wideM = jOpenM * hairline * (0.7 + 0.6 * mr(hit.id, 9));
      let gap = jf * (1.0 - smoothstep(0.35 * wideM, wideM + fp, hit.e)) * min(1.0, wideM / max(0.6 * fp, 1e-5));
      let sh = quarterShoulder(hit.e, 0.026 * irreg);
      heightM -= jf * (0.55 * sh.x + gap * 0.022);
      g += hit.away * (-0.55 * sh.y * jf);
      free *= mix(1.0 - 0.5 * (1.4 * jOpenM / jL), 1.0 - 0.72 * gap, jf);
      if (!heightOnly) { grey *= clamp(1.0 + 0.09 * (mr(hit.id, 5) - 0.5) * jf - 0.18 * gap, 0.6, 1.2); }
    } else {
      free *= 1.0 - 0.5 * (1.4 * jOpenM / jL);
    }
  }
  // source: land-kinds/matter.ts solution and honeycomb pits cluster along softer strata rather than uniform spots
  let pitCluster = select(1.0, 0.35 + 1.3 * smoothstep(-0.55, 0.55, wave3(p / max(8.0 * r.own[5], 0.05), r.seed + 33u).w) * (1.25 - 0.5 * bedHard), varied && irreg > 0.01);
  let hole = patches_of(p, max(r.own[5], 1e-3), clamp(r.own[6] * pitCluster, 0.0, 0.65), 0.12, fp, r.seed + 6u);
  let pit = hole.w;
  // source: patches_of rim slope over its transition in units of patch width
  heightM -= pit * 1.5 * 0.03 * r.own[5];
  g -= hole.xyz * 1.5;
  let b = bumps(p, r.relief, max(r.own[7], 1e-3), fp, r.seed + 9u);
  m.n = bend(n, b.xyz + g);
  m.rough = lose(r.rough, b.w + 0.05 * (1.0 - f * f) + fineVar);
  m.shade = grey * (1.0 - 0.15 * pit);
  m.open = free * (1.0 - 0.5 * pit);
  if (varied && fine > 0.0) {
    let cleavage = rockFabric(r).cleavage;
    if (cleavage > 0.0) { m = splitSheets(m, p, up, z, fine, cleavage, fp, r.seed, irreg); }
  }
  return inclusions(r, p, fp, m, 1.0);
}
`,
};
export const ice: SurfaceFamily = {
  id: 'ice',
  numbers: ['share of bubbly ice', 'size of clouds m', 'distance of cracks m', 'width of cracks m', 'share of snow', 'size of drifts m', 'longest swell m', 'depth light goes m'],
  wgsl: /* wgsl */`
fn mat_ice(r: MaterialRow, p: vec3f, n: vec3f, fp: f32, c: Cause) -> Matter {
  var m = matter_of(r, n);
  var cloud = patches_of(p, max(r.own[1], 1e-3), r.own[0], 0.3, fp, r.seed).w;
  let drift = patches_of(p, max(r.own[5], 1e-3), r.own[4] * smoothstep(-0.2, 0.7, c.up), 0.08, fp, r.seed + 4u);
  let snow = drift.w;
  let far = max(r.own[2], 1e-3);
  let wide = min(max(r.own[3], 0.0), 0.2 * far);
  let crack = crackShare(r, p, fp, far, wide);
  var bandSlope = vec3f(0.0);
  var pitShade = 1.0;
  var bandClear = 0.0;
  if (r.layers > 0u) {
    // source: land-kinds/matter.ts ice alternating bubbly-white and translucent deep-blue foliation bands plus cryoconite melt pits
    let bandL = 0.52;
    let bf = shows(bandL, fp);
    // source: the integral of smoothstep over a uniform hash is 1/2 and the two edge ramps together remove 0.14 of a period.
    bandClear = 0.5 * (1.0 - 0.14);
    if (bf > 0.0) {
      let zz = p.y * 0.98 - p.x * 0.2 + 0.7 * p.z + 0.38 * wave3(p / 3.8, r.seed + 15u).w;
      let bi = i32(floor(zz / bandL));
      let bh = mh(bi, 11, 0, r.seed + 15u);
      let bFrac = fract(zz / bandL);
      let edgeFade = smoothstep(0.0, 0.14, min(bFrac, 1.0 - bFrac));
      bandClear = mix(bandClear, smoothstep(0.32, 0.68, mr(bh, 0)) * edgeFade, bf);
      heightM -= 0.018 * bandClear;
    }
    cloud *= 1.0 - 0.72 * bandClear;
    let pitL = 0.14;
    let pf = shows(pitL, fp);
    if (!heightOnly && pf > 0.0 && snow < 0.7) {
      let pc = cells2(p.xy / pitL, r.seed + 16u);
      let rad = 0.10 + 0.20 * mr(pc.id, 0);
      let d = length(pc.to.xy);
      if (mr(pc.id, 1) < 0.32 * (1.0 - 0.6 * bandClear) && d < rad) {
        let pe = (1.0 - smoothstep(rad * 0.72, rad, d)) * pf * (1.0 - snow);
        heightM -= 0.018 * pe;
        bandSlope -= vec3f(pc.to.xy / max(d, 1e-4), 0.0) * (0.45 * pe);
        pitShade *= 1.0 - 0.35 * pe;
        m.wet = max(m.wet, 0.75 * pe);
      }
    }
  }
  let clear = mix(slot(r, 0u), slot(r, 1u), cloud);
  let white = 1.0 - (1.0 - snow) * (1.0 - 0.8 * crack);
  m.share = mix(clear, slot(r, 2u), white);
  let b = bumps(p, r.relief, max(r.own[6], 1e-3), fp, r.seed + 9u);
  heightM = heightM * (1.0 - 0.6 * snow) + snow * r.relief - crack * wide;
  var fracSlope = vec3f(0.0);
  if (r.layers > 0u && !heightOnly && crack > 0.02 && snow < 0.8) {
    // source: specular internal refractive planes along frozen thermal cracks
    let fCrack = shows(far, fp);
    if (fCrack > 0.0) {
      let fw = wave3(p / max(0.25 * far, 1e-3), r.seed + 13u);
      fracSlope = fw.xyz * (0.38 * crack * fCrack * (1.0 - snow));
      surfaceOptics.glint = max(surfaceOptics.glint, 0.78 * crack * fCrack * (1.0 - snow));
      surfaceOptics.glintRough = 0.045;
      surfaceOptics.glintN = normalize(n + fw.xyz * 0.9);
    }
  }
  m.n = bend(n, b.xyz * (1.0 - 0.6 * snow) + drift.xyz * 0.8 + fracSlope + bandSlope);
  m.rough = lose(mix_rough(mix_rough(r.rough, 0.04, bandClear), 0.8, white), b.w);
  m.shade = pitShade;
  m.thick_m = r.own[7] * (1.0 - white);
  return inclusions(r, p, fp, m, cloud * (1.0 - white));
}
`,
};
