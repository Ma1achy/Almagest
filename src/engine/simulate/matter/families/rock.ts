import { crackShare } from './cracks';
import foliation from './foliation.wgsl?raw';
import parting from './parting.wgsl?raw';
import joints from './joints.wgsl?raw';
import { each } from '../../../../core/math/geometry/components';
import { add, bend, bumps, cells3, dot, ease, lose, matterOf, mix, mix4, mixRough, materialHash, materialRandom, mul, oneOf, own, patchesOf, seen, slot, wave3 } from '../laws';
import type { Family, Vector3 } from '../../../../core/physics/matter/types';

const mhBed = (k: number, what: number, seed: number) => materialHash(k, what, 0, seed);

export const crystal: Family = {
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
  m.n = bend(n, b.xyz + windSlope + tilt * (2.0 * r.own[2]));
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
          let sparkFade = smoothstep(0.04, 0.002, fp);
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
  m.rough = lose(rough, b.w + (1.0 - resolved) * 0.667 * r.own[2] * r.own[2]);
  m.shade = grey;
  return inclusions(r, p, fp, m, 1.0);
}
`,
  twin(r, p, n, fp) {
    const m = matterOf(r, n),
      s = Math.max(r.piece.length, 1e-4),
      f = seen(s, fp),
      big = Math.max(own(r, 1), s),
      fb = seen(big, fp),
      large = Math.min(Math.max(own(r, 0), 0), 1),
      three = (id: number, k: number): Vector3 => [(materialRandom(id, 1) - 0.5) * k, (materialRandom(id, 2) - 0.5) * k, (materialRandom(id, 3) - 0.5) * k];
    let share = oneOf(r.share, 4, 0, 0), tilt: Vector3 = [0, 0, 0], shade = 1, set = large;
    if (f > 0) {
      const w = wave3(mul(p, 1.7 / s), r.seed + 2), k = cells3(add(mul(p, 1 / s), [w[0], w[1], w[2]], 0.13), r.seed);
      share = oneOf(r.share, 4, materialRandom(k.id, 0), f);
      tilt = three(k.id, f);
      shade += own(r, 3) * (2 * materialRandom(k.id, 4) - 1) * f;
    }
    if (fb > 0 && large > 0) {
      const k = cells3(mul(p, 1 / big), r.seed + 1), here = +(materialRandom(k.id, 0) < large), t = three(k.id, fb);
      set = mix(large, here, fb);
      tilt = each(i => mix(tilt[i]!, t[i]!, here * fb));
    }
    const b = bumps(p, r.reliefM, Math.max(own(r, 4), 1e-3), fp, r.seed + 9);
    return { ...m, share: mix4(share, slot(r, 1), set), n: bend(n, add([b[0], b[1], b[2]], tilt, 2 * own(r, 2))), rough: lose(r.rough, b[3] + (1 - f * f) * 0.667 * own(r, 2) ** 2), shade };
  },
};

export const layered: Family = {
  id: 'layered',
  numbers: ['dip, rise over run', 'way of the dip', 'fine layer m', 'spread of shade', 'waves of the beds m', 'pit m', 'share of pits', 'longest bump m', 'how far beds differ'],
  wgsl: /* wgsl */`
${joints}
${parting}
fn mat_layered(r: MaterialRow, p: vec3f, n: vec3f, fp: f32, c: Cause) -> Matter {
  var m = matter_of(r, n);
  let pieces = repeatLayer(r, 0u);
  let varied = pieces.spacingM > 0.0;
  let shade = select(r.own[3], pieces.colourSpread, varied);
  let thick = max(r.piece.y, 1e-3);
  let up = vec3f(r.own[0] * cos(r.own[1]), r.own[0] * sin(r.own[1]), 1.0);
  var z = dot(p, up);
  if (r.own[4] > 0.0) { z += (1.0 - pieces.regularity) * r.own[4] * wave3(p / (6.0 * thick), r.seed + 3u).w; }
  // How much height a pixel takes in: little on a level top.
  let tall = max(pixelSpanM(up - n * dot(up, n), fp), fp * 0.02);
  let f = shows(thick, tall);
  let mean = one_of(r.share, 4u, 0.0, 0.0);
  m.share = mean;
  var grey = 1.0;
  var free = 0.961;
  var g = vec3f(0.0);
  if (f > 0.0) {
    let t = z / thick;
    let i = floor(t + 0.5);
    let k = i32(i);
    let spread = select(0.7, pieces.sizeSpread * (1.0 - pieces.regularity), varied);
    let border = i + spread * (mr(mh(k, 1, 0, r.seed), 0) - 0.5);
    let bed = mh(select(k, k - 1, t < border), 2, 0, r.seed);
    let d = (t - border) * thick;
    m.share = mix(mean, one_of(r.share, 4u, mr(bed, 0), 1.0), clamp(r.own[8], 0.0, 1.0) * f);
    grey += shade * (2.0 * mr(bed, 1) - 1.0) * f;
    let part = 0.03 * thick + 0.5 * tall;
    // source: integral of the bevel slope over distance from the bed boundary
    let distance = abs(d) / part;
    let edge = select((distance + 1.0) * exp(-distance) - exp(-1.0), exp(-distance), distance >= 1.0);
    heightM -= 0.9 * f * part * edge;
    heightM -= f * jointDepthM(r, p, up, thick, fp);
    free = mix(free, 1.0 - 0.65 * (0.03 * thick / part) * exp(-abs(d) / part), f);
    g = up * (clamp(d / part, -1.0, 1.0) * exp(-abs(d) / part) * f * 0.9);
  }
  let fine = max(r.own[2], 0.0);
  if (!heightOnly && fine > 0.0) {
    let ff = shows(fine, tall);
    let irreg = 1.0 - pieces.regularity;
    if (ff > 0.0) {
      let lam = wave3(vec3f(p.xy * (0.04 / fine), z / fine), r.seed + 5u);
      grey += 0.8 * shade * ff * lam.w;
      if (varied && irreg > 0.0) {
        // source: fine cross-laminations and differential weathering micro-beds inside thick sedimentary strata
        let bedPhase = z / fine + 0.45 * irreg * lam.w;
        let bedIdx = i32(floor(bedPhase));
        let bandHash = mh(bedIdx, 7, 0, r.seed + 5u);
        let bandShade = (2.0 * mr(bandHash, 0) - 1.0);
        let bandFrac = fract(bedPhase);
        let seam = exp(-min(bandFrac, 1.0 - bandFrac) * 14.0);
        // source: integral of exp(-min(x, 1-x)*14) over [0, 1] is (1 - exp(-7)) / 7 = 0.14273
        let meanSeam = 0.14273;
        grey += 0.55 * shade * ff * irreg * (bandShade - 0.55 * (seam - meanSeam));
        let stepSlope = (bandFrac - 0.5) * 0.25 + (mr(bandHash, 1) - 0.5) * 0.35;
        g += up * (stepSlope * ff * irreg * 0.6);
        let micro = shows(0.38 * fine, tall);
        if (micro > 0.0) {
          let subLam = sin(6.2831853 * (z / (0.38 * fine) + 0.35 * irreg * lam.w));
          grey += 0.32 * shade * micro * irreg * subLam;
          g += up * (0.18 * micro * irreg * cos(6.2831853 * (z / (0.38 * fine) + 0.35 * irreg * lam.w)));
        }
        let mineralBand = one_of(r.share, 4u, mr(bandHash, 2), 1.0);
        m.share = mix(m.share, mineralBand, clamp(0.45 * r.own[8], 0.0, 0.35) * ff * irreg);
      }
    }
  }
  let hole = patches_of(p, max(r.own[5], 1e-3), r.own[6], 0.12, fp, r.seed + 6u);
  let pit = hole.w;
  // source: patches_of rim slope over its transition in units of patch width
  heightM -= pit * 1.5 * 0.03 * r.own[5];
  g -= hole.xyz * 1.5;
  let b = bumps(p, r.relief, max(r.own[7], 1e-3), fp, r.seed + 9u);
  m.n = bend(n, b.xyz + g);
  m.rough = lose(r.rough, b.w + 0.05 * (1.0 - f * f));
  m.shade = grey * (1.0 - 0.15 * pit);
  m.open = free * (1.0 - 0.5 * pit);
  if (varied && fine > 0.0) {
    let cleavage = rockFabric(r).cleavage;
    if (cleavage > 0.0) { m = splitSheets(m, p, up, z, fine, cleavage, fp, r.seed, 1.0 - pieces.regularity); }
  }
  return inclusions(r, p, fp, m, 1.0);
}
`,
  twin(r, p, n, fp) {
    const m = matterOf(r, n), thick = Math.max(r.piece.height, 1e-3), up: Vector3 = [own(r, 0) * Math.cos(own(r, 1)), own(r, 0) * Math.sin(own(r, 1)), 1];
    const z = dot(p, up) + (own(r, 4) > 0 ? own(r, 4) * wave3(mul(p, 1 / (6 * thick)), r.seed + 3)[3] : 0),
      tall = fp * Math.max(Math.hypot(...add(up, n, -dot(up, n))), 0.02),
      f = seen(thick, tall),
      mean = oneOf(r.share, 4, 0, 0);
    let share = mean, grey = 1, free = 0.961, g: Vector3 = [0, 0, 0];
    if (f > 0) {
      const t = z / thick,
        k = Math.floor(t + 0.5),
        border = k + 0.7 * (materialRandom(mhBed(k, 1, r.seed), 0) - 0.5),
        bed = mhBed(t < border ? k - 1 : k, 2, r.seed),
        d = (t - border) * thick,
        part = 0.03 * thick + 0.5 * tall,
        dies = Math.exp(-Math.abs(d) / part);
      share = mix4(mean, oneOf(r.share, 4, materialRandom(bed, 0), 1), Math.min(Math.max(own(r, 8), 0), 1) * f); grey += own(r, 3) * (2 * materialRandom(bed, 1) - 1) * f;
      free = mix(free, 1 - 0.65 * (0.03 * thick / part) * dies, f); g = mul(up, Math.min(Math.max(d / part, -1), 1) * dies * f * 0.9);
    }
    const fine = Math.max(own(r, 2), 0), ff = fine > 0 ? seen(fine, tall) : 0;
    if (ff > 0) grey += 0.8 * own(r, 3) * ff * wave3([p[0] * (0.04 / fine), p[1] * (0.04 / fine), z / fine], r.seed + 5)[3];
    const hole = patchesOf(p, Math.max(own(r, 5), 1e-3), own(r, 6), 0.12, fp, r.seed + 6), pit = hole[3], b = bumps(p, r.reliefM, Math.max(own(r, 7), 1e-3), fp, r.seed + 9);
    return {
      ...m,
      share,
      n: bend(n, add(add([b[0], b[1], b[2]], g), [hole[0], hole[1], hole[2]], -1.5)),
      rough: lose(r.rough, b[3] + 0.05 * (1 - f * f)),
      shade: grey * (1 - 0.15 * pit),
      open: free * (1 - 0.5 * pit) };
  },
};
export const ice: Family = {
  id: 'ice',
  numbers: ['share of bubbly ice', 'size of clouds m', 'distance of cracks m', 'width of cracks m', 'share of snow', 'size of drifts m', 'longest swell m', 'depth light goes m'],
  wgsl: /* wgsl */`
fn mat_ice(r: MaterialRow, p: vec3f, n: vec3f, fp: f32, c: Cause) -> Matter {
  var m = matter_of(r, n);
  let cloud = patches_of(p, max(r.own[1], 1e-3), r.own[0], 0.3, fp, r.seed).w;
  let drift = patches_of(p, max(r.own[5], 1e-3), r.own[4] * smoothstep(-0.2, 0.7, c.up), 0.08, fp, r.seed + 4u);
  let snow = drift.w;
  let far = max(r.own[2], 1e-3);
  let wide = min(max(r.own[3], 0.0), 0.2 * far);
  let crack = crackShare(r, p, fp, far, wide);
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
  m.n = bend(n, b.xyz * (1.0 - 0.6 * snow) + drift.xyz * 0.8 + fracSlope);
  m.rough = lose(mix_rough(r.rough, 0.8, white), b.w);
  m.thick_m = r.own[7] * (1.0 - white);
  return inclusions(r, p, fp, m, cloud * (1.0 - white));
}
`,
  twin(r, p, n, fp, c) {
    const m = matterOf(r, n),
      size = (i: number) => Math.max(own(r, i), 1e-3),
      cloud = patchesOf(p, size(1), own(r, 0), 0.3, fp, r.seed)[3],
      drift = patchesOf(p, size(5), own(r, 4) * ease(-0.2, 0.7, c.up), 0.08, fp, r.seed + 4),
      snow = drift[3],
      far = size(2),
      wide = Math.min(Math.max(own(r, 3), 0), 0.2 * far),
      crack = crackShare(r, p, fp, far, wide);
    const white = 1 - (1 - snow) * (1 - 0.8 * crack), b = bumps(p, r.reliefM, size(6), fp, r.seed + 9);
    return {
      ...m,
      share: mix4(mix4(slot(r, 0), slot(r, 1), cloud), slot(r, 2), white),
      n: bend(n, add(mul([b[0], b[1], b[2]], 1 - 0.6 * snow), [drift[0], drift[1], drift[2]], 0.8)),
      rough: lose(mixRough(r.rough, 0.8, white), b[3]),
      thickM: own(r, 7) * (1 - white) };
  },
};
