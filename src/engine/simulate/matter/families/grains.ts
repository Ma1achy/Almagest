import sediment from './sediment.wgsl?raw';
import bars from './bars.wgsl?raw';
import litter from './litter.wgsl?raw';
import type { SurfaceFamily } from './index';

export const LOOSE_GRAINS = 4;
export const GRAINS_ON_SURFACE = 5;

// source: original shingle specimen, mean projected area of an isolated piece per cell
const isolatedArea = 0.456;

export const grains: SurfaceFamily = {
  id: 'grains',
  numbers: ['next size over this', 'roundness or vein rise', 'share of places with a piece', 'spread of shade',
    'ripple length m', 'ripple height m', 'longest bump m', 'mineral share or blade aspect', 'vein pitch over length', 'root diameter m or rib width over length'],
  wgsl: /* wgsl */`
${bars}
${sediment}
// source: original shingle radii between 0.30 and 0.48 cell widths
const CLAST_RADIUS = 0.39;
const ISOLATED_AREA = ${isolatedArea};
${litter}
// A piece whose middle lies at \`to\`: how far the point is from it, how far it reaches that way, and the way out.
fn stone_at(id: u32, to2: vec2f, round: f32, layer: RepeatLayer, grade: f32, split: f32) -> vec4f {
  let varies = layer.spacingM > 0.0;
  let angle = select(3.14159265, layer.angleSpreadRad, varies);
  let turn = angle * (2.0 * mr(id, 0) - select(0.0, 1.0, varies));
  let t = vec2f(cos(turn), sin(turn));
  if (varies) {
    let edge = fracture(id, to2, t, layer.shapeSpread, round, split);
    // source: log diameter classes with symmetric spread in octaves, area normalised by the second moment of a log-uniform radius
    let width = layer.sizeSpread * 0.69314718;
    let moment = (exp(2.0 * width) - exp(-2.0 * width)) / max(4.0 * width, 1e-6);
    let radius = CLAST_RADIUS * grade * exp(width * (2.0 * mr(id, 1) - 1.0)) / sqrt(max(1.0, moment));
    return vec4f(edge.x, radius, edge.yz);
  }
  // Longer one way, of the same area.
  let to = vec2f(dot(to2, t) * 0.86, dot(to2, vec2f(-t.y, t.x)) * 1.163);
  let d = length(to);
  let side = 1.2566371;
  let a = atan2(to.y, to.x) + 3.1415927;
  let sharp = 1.149 * 0.809017 / cos(a - side * floor(a / side) - 0.5 * side);
  let spread = 0.09;
  let radius = grade * (CLAST_RADIUS + spread * (2.0 * mr(id, 1) - 1.0));
  let shape = round;
  return vec4f(d, radius * mix(sharp, 1.0, shape), (t * to.x * 0.86 + vec2f(-t.y, t.x) * to.y * 1.163) / max(d, 1e-4));
}
struct ClastPick {
  edge: vec4f,
  mineral: vec4f,
  parent: u32,
  split: f32,
  weathered: f32,
}
fn sampleClast(id: u32, to: vec2f, r: MaterialRow, count: u32, round: f32, pieces: RepeatLayer, grade: f32, softCrumb: bool) -> ClastPick {
  let mineral = one_of(r.share, count, mr(id, 5), 1.0);
  let parent = parentRock(r, mineral);
  let br = breakage(parent, id);
  let rolling = mix(round, mr(id, 9), pieces.shapeSpread);
  let weathered = rolling * (1.0 - br.cleavage) * (1.0 - br.fresh * (1.0 - rolling));
  var edge = stone_at(br.id, to, select(weathered, 0.72, softCrumb), pieces, grade, br.cleavage);
  if (softCrumb) {
    // source: rounded knobby soil crumbs with organic multi-lobed margins rather than planar rock fractures
    let ang = atan2(to.y, to.x) + 6.2831853 * mr(id, 0);
    edge.y *= 1.0 + 0.14 * sin(3.0 * ang) + 0.08 * sin(5.0 * ang + 2.0 * mr(id, 4));
  }
  return ClastPick(edge, mineral, parent, br.cleavage, weathered);
}
fn clastDensity(density: f32, below: bool) -> f32 {
  // source: Golombek et al. (2021) R2 / ground-history/ground.ts multi-decade clast cascade filling pores from cobbles down to coarse grit
  return select(density, density * (0.72 + 0.28 * density), below);
}
fn clastFootprint(many: f32, packed: bool) -> f32 {
  // source: bed.test.ts upper course and fragment probe, 39.4% at 97% density and 20.7% uncovered after three classes at 96%.
  // source: pairwise occlusion scales with density squared.
  return select(ISOLATED_AREA, mix(ISOLATED_AREA, 0.41, many), packed);
}
fn mat_grains(r: MaterialRow, p: vec3f, n: vec3f, fp: f32, c: Cause) -> Matter {
  var m = matter_of(r, n);
  let at = flat_of(p, n);
  let whole = max(r.piece.x, 1e-4);
  let thick = clamp(r.piece.y / whole, 0.0, 1.0);
  let round = clamp(r.own[1], 0.0, 1.0);
  let pieces = repeatLayer(r, 0u);
  var section: Section;
  let drift = driftGrade(r, p, pieces, fp);
  let bank = bedForm(r, p, pieces, fp);
  let gradeAt = drift.w + (1.0 - abs(drift.w)) * bank.w;
  var density = clamp(r.own[2], 0.0, 1.0);
  if (pieces.changeM > fp && pieces.regularity < 1.0) {
    let sorting = wave3(p / pieces.changeM, r.seed + 40u).w;
    var clusterWave = sorting * shows(pieces.changeM, fp);
    // source: meso-scale cobble clustering inside sorted gravel and shingle sheets (~0.25 * changeM)
    let pocketM = 0.25 * pieces.changeM;
    if (pocketM > fp) {
      clusterWave = 0.6 * clusterWave + 0.4 * wave3(p / pocketM, r.seed + 44u).w * shows(pocketM, fp);
    }
    density += min(density, 1.0 - density) * clusterWave * (1.0 - pieces.regularity);
  }
  let loose = r.form == ${LOOSE_GRAINS}u;
  let surface = r.form == ${GRAINS_ON_SURFACE}u;
  let count = select(3u, 4u, loose);
  let mean = one_of(r.share, count, 0.0, 0.0);
  var share = vec4f(0.0);
  var g = drift.xyz + bank.xyz;
  var lost = 0.0;
  var shade = 0.0;
  var open = 0.0;
  var left = 1.0;
  var under = 1.0;
  var s = whole;
  let fallen = r.own[7] > 0.0 && r.own[8] > 0.0 && thick > 0.0;
  let packed = !surface && !fallen && pieces.spacingM > 0.0 && r.piece.z > 0.0;
  // source: the supporting sizes start one grade finer, down to the smallest pieces that fill pores.
  let layers = select(3u, 5u, packed);
  var sedimentM = 0.0;
  if (packed) { sedimentM = rockFabric(r).grainM; }
  for (var level = 0u; level < layers; level++) {
    if (left <= 0.0) { break; }
    let i = level % 3u;
    let below = level >= 3u;
    var many = clastDensity(density, below);
    // source: projected diameter is twice the mean radius. A pixel spanning several clasts retains their area-averaged variance.
    let diskM = 2.0 * CLAST_RADIUS * s;
    // source: design prior, a clod needs two constituent grains. The sediment law already accounts for single grains.
    if (diskM <= sedimentM) { break; }
    if (sedimentM > 0.0) { many *= smoothstep(sedimentM, 2.0 * sedimentM, diskM); }
    // source: variance of a mean over independent footprints falls as inverse area. Integrate over the support of both courses.
    let disk = shows(8.0 * diskM, fp) * diskM / length(vec2f(diskM, fp));
    let resolvedScale = smoothstep(0.75, 1.35, s / max(fp, 1e-9));
    let f = select(shows(s, fp), mix(disk, 1.0, shows(diskM, fp)) * resolvedScale, packed);
    // source: area between the two parabolic margins integrated over the length
    let footprint = clastFootprint(many, packed);
    // source: integral of the parabolic blade and rectangular twig over the unit cell, weighted by frequency.
    let twig = 4.0 * TWIG_HALF_LENGTH * TWIG_HALF_WIDTH;
    let litterArea = r.own[7] * select(2.0 / 3.0, mix(twig, 2.0 / 3.0, BLADE_SHARE), r.layers > 0u);
    let meanArea = select(footprint, litterArea, fallen) * many;
    var area = meanArea;
    var grade = 1.0;
    if (!fallen && meanArea > 0.0 && gradeAt != 0.0 && (below || i != 1u)) {
      // source: the exposed gaps multiply. Opposite exponents exchange coarse and fine coverage without changing their product.
      // source: the range of diameters spans twice the log half-width. Compensate the fine class by exactly the same exponent.
      let shift = gradeAt * min(1.0, 2.0 * pieces.sizeSpread) * (1.0 - pieces.regularity);
      area = 1.0 - pow(1.0 - meanArea, 1.0 + (select(1.0, 0.5, below) - f32(i)) * shift);
      grade = sqrt(area / meanArea);
    }
    var riseM = 0.0;
    var made = mean;
    var grey = 1.0;
    let baseSky = select(0.83, 0.85, pieces.spacingM > 0.0 && !fallen);
    var sky = baseSky;
    var slope = vec3f(0.0);
    let baseHidden = 1.0 - select(0.2, 0.14, pieces.spacingM > 0.0 && !fallen) * many;
    var hidden = baseHidden;
    var resolved = 0.0;
    if (f > 0.0 && area > 0.0) {
      let alignment = vec2f(select(0.0, pieces.regularity, pieces.pattern == 1.0), select(0.0, pieces.regularity, pieces.pattern != 0.0));
      let neighbours = spacedCells(at.q / s + f32(level) * 7.7, r.seed + level, alignment);
      // Of the two nearest pieces that reach here the one that lies higher is seen, whole: no piece is cut by its neighbour.
      var id = neighbours.id;
      if (fallen) {
        let one = fallenLeaf(id, neighbours.to.xy, r, s, fp);
        let two = fallenLeaf(neighbours.id2, neighbours.to2.xy, r, s, fp);
        let second = two.x > 0.0 && mr(neighbours.id2, 2) < many && (one.x <= 0.0 || mr(id, 2) >= many || two.y > one.y);
        let blade = select(one, two, second);
        id = select(id, neighbours.id2, second);
        let there = select(0.0, 1.0, mr(id, 2) < many);
        resolved = there * past_line(blade.x * s, fp);
        riseM = s * blade.y;
        slope = f * (at.u * blade.z + at.v * blade.w);
        sky = mix(sky, inverseSqrt(1.0 + dot(slope, slope)) * (0.72 + 0.28 * smoothstep(0.0, 0.08, blade.x)), f);
        hidden = mix(hidden, 1.0 - 0.82 * there * exp(min(0.0, blade.x) / max(0.75 * thick, 0.08)), f);
      } else if (pieces.spacingM > 0.0) {
        let has1 = mr(neighbours.id, 2) < many;
        let has2 = mr(neighbours.id2, 2) < many;
        if (has1 || has2) {
          let spread = pieces.shapeSpread;
          let softCrumb = r.rough >= 0.85 && r.own[9] > 0.0;
          var pick1 = ClastPick(vec4f(99.0, 0.0, 0.0, 0.0), mean, NO_ROW, 0.0, round);
          if (has1) { pick1 = sampleClast(neighbours.id, neighbours.to.xy, r, count, round, pieces, grade, softCrumb); }
          var pick2 = ClastPick(vec4f(99.0, 0.0, 0.0, 0.0), mean, NO_ROW, 0.0, round);
          if (has2 && (!has1 || pick1.edge.x >= pick1.edge.y || mr(neighbours.id2, 7) > mr(neighbours.id, 7))) {
            pick2 = sampleClast(neighbours.id2, neighbours.to2.xy, r, count, round, pieces, grade, softCrumb);
          }
          let second = has2 && (!has1 || pick2.edge.x < pick2.edge.y);
          id = select(neighbours.id, neighbours.id2, second);
          let chosen = select(pick1.edge, pick2.edge, second);
          let d = chosen.x;
          let reach = chosen.y;
          let x = min(d / max(reach, 1e-6), 1.0);
          let away = chosen.zw;
          let acrossM = pixelSpanM(at.u * away.x + at.v * away.y, fp);
          resolved = past_line((reach - d) * s, acrossM);
          if (resolved > 0.0 || f < 1.0) {
            let centre = select(neighbours.to.xy, neighbours.to2.xy, second);
            let mineral = select(pick1.mineral, pick2.mineral, second);
            let parent = select(pick1.parent, pick2.parent, second);
            let cleavage = select(pick1.split, pick2.split, second);
            let smoothed = select(pick1.weathered, pick2.weathered, second);
            let standing = 1.0 + spread * (2.0 * mr(id, 7) - 1.0);
            let thickness = thick * standing * (1.0 - cleavage) * (reach / CLAST_RADIUS);
            let tallM = 0.85 * thickness * s;
            let tilt = 1.45 * thickness * (vec2f(mr(id, 3), mr(id, 4)) - 0.5);
            // source: ground-history/cells.ts clast faceted fracture top + angled break plane + steep planar sides blended to partially buried oblate cobble
            let cutAng = 6.2831853 * mr(id, 8);
            let cutDir = vec2f(cos(cutAng), sin(cutAng));
            let cutSlope = (0.72 + 0.65 * mr(id, 1)) * (1.0 - 0.55 * smoothed);
            let cutOff = 0.52 + 0.48 * mr(id, 9);
            let topH = tallM * (0.94 + 0.35 * (mr(id, 7) - 0.5)) - s * dot(tilt, centre);
            let breakH = tallM * (cutOff - cutSlope * dot(cutDir, centre / max(reach, 1e-5)));
            let sideSteep = 2.6 + 1.8 * mr(id, 3);
            let sideH = tallM * sideSteep * (1.0 - x);
            let kFacet = max(0.02, (0.045 + 0.14 * smoothed) * tallM);
            let blendTB = clamp(0.5 + 0.5 * (topH - breakH) / kFacet, 0.0, 1.0);
            let brokenTop = mix(topH, breakH, blendTB) - kFacet * blendTB * (1.0 - blendTB);
            let blendS = clamp(0.5 + 0.5 * (brokenTop - sideH) / kFacet, 0.0, 1.0);
            let flatM = max(0.0, mix(brokenTop, sideH, blendS) - kFacet * blendS * (1.0 - blendS));
            // source: partially buried oblate river cobble profile (flattened crown, steeper sunken margin)
            let rad2 = 0.86 * x * x;
            let lens = sqrt(max(0.02, 1.0 - rad2));
            let sunk = 0.18 * (0.35 + 0.65 * mr(id, 8));
            let oblateM = max(0.0, tallM * (lens - sunk) / (1.0 - sunk));
            let chipped = select(0.0, 0.38, mr(id, 6) < 0.24 && smoothed > 0.5);
            let domeShare = smoothstep(0.08, 0.92, smoothed) * (1.0 - chipped);
            riseM = mix(flatM, oblateM, domeShare);
            if (!heightOnly) {
              let topGrad = tilt;
              let breakGrad = cutDir * (tallM * cutSlope / max(reach * s, 1e-5));
              let sideGrad = away * (tallM * sideSteep / max(reach * s, 1e-5));
              let flatRise = mix(mix(topGrad, breakGrad, blendTB), sideGrad, blendS);
              let oblateGrad = away * (tallM * 0.86 * x / max(lens * (1.0 - sunk) * reach * s, 1e-5));
              var rise = mix(flatRise, oblateGrad, domeShare);
              let cap = 2.6 * thickness / max(reach, 0.15);
              rise = rise / max(1.0, length(rise) / max(cap, 0.8));
              if (cleavage > 0.4 && x > 0.58) {
                // source: laminated cleavage micro-terraces stepping down the bevelled edges of fissile slate/shale fragments
                let stepPos = (x - 0.58) * (7.0 + 4.0 * mr(id, 8)) + 0.35 * sin(atan2(centre.y, centre.x) * 4.0);
                let stepWave = sin(6.2831853 * stepPos);
                rise += away * (thickness * cleavage * 0.95 * stepWave * smoothstep(0.58, 0.85, x));
              }
              slope = (at.u * rise.x + at.v * rise.y) * f;
              let chipM = spread * reach * s * (1.0 - smoothed);
              let chip = impactCut(at.q, away, (reach - d) * s, chipM, fp, id);
              riseM -= chip.x;
              slope += f * (at.u * chip.y + at.v * chip.z);
              // source: only the resolved footprint intersects the parent. Its unresolved share already carries the mean spectrum.
              let part = left * min(resolved, mix(area, resolved, f)) * f;
              if (part > section.part) {
                let offsetM = (at.u * centre.x + at.v * centre.y) * -s + n * riseM;
                let diamM = 2.0 * reach * s;
                let sizePolish = smoothstep(0.002, 0.055, diamM);
                let crown = clamp(riseM / max(tallM, 1e-5), 0.0, 1.0);
                let chipLoss = 1.0 - min(1.0, length(chip.yz));
                let wear = select(smoothed * (0.22 + 0.78 * sizePolish * (0.35 + 0.65 * crown)) * max(c.age, 0.32 * sizePolish) * chipLoss, 0.0, softCrumb);
                section = Section(parent, id, part, mineral, offsetM, diamM, wear, x);
                let chordM = max(0.00025, diamM * thickness * sqrt(max(0.002, 1.0 - x * x)));
                surfaceOptics.thinM = mix(surfaceOptics.thinM, chordM, part);
              }
              let toneSeen = shows(2.0 * s, fp);
              made = mix(mean, mineral, f * mix(0.45, 1.0, toneSeen));
              // source: ground-history/ground.ts buried stone skirt rises smoothly from surrounding sand/grit matrix
              if (packed && !loose && x > 0.82) {
                let bury = smoothstep(0.82, 1.0, x) * select(0.28, 0.48, level >= 1u) * f;
                made = mix(made, slot(r, 3u), bury);
              }
              grey = 1.0 + pieces.colourSpread * (2.0 * mr(id, 6) - 1.0) * f * mix(0.35, 1.0, toneSeen);
            }
          }
          if (!heightOnly) {
            let face = shows(s, fp);
            sky = mix(sky, (1.0 - 0.34 * x * x * x * x), face);
            let foot = max(d - reach, 0.0) / max(reach, 1e-4);
            hidden = mix(hidden, (1.0 - 0.56 * exp(-foot * 12.0)), face);
          }
        } else if (!heightOnly) {
          hidden = mix(hidden, 1.0, shows(s, fp));
        }
        if (!heightOnly) { grainContact(id, s, area, resolved); }
      } else {
        let one = stone_at(neighbours.id, neighbours.to.xy, round, pieces, grade, 0.0);
        var two = vec4f(0.0);
        if (mr(neighbours.id2, 2) < many && (one.x >= one.y || mr(neighbours.id, 2) >= many || mr(neighbours.id2, 7) > mr(neighbours.id, 7))) {
          two = stone_at(neighbours.id2, neighbours.to2.xy, round, pieces, grade, 0.0);
        }
        let second = two.x < two.y;
        id = select(neighbours.id, neighbours.id2, second);
        let a = select(one, two, second);
        let d = a.x;
        let reach = a.y;
        let there = select(0.0, 1.0, mr(id, 2) < many);
        let x = min(d / max(reach, 1e-6), 1.0);
        let away = a.zw;
        let centre = select(neighbours.to.xy, neighbours.to2.xy, second);
        let tilt = 1.6 * thick * (vec2f(mr(id, 3), mr(id, 4)) - 0.5);
        let rise = away * (thick * mix(2.0 * smoothstep(0.72, 0.9, x), x / max(reach, 1e-6), round)) + tilt * (1.0 - round);
        slope = (at.u * rise.x + at.v * rise.y) * f;
        resolved = there * past_line((reach - d) * s, fp);
        // source: integrate the radial slope from the rim to the centre
        let roundM = 0.5 * thick * s * (1.0 - x * x);
        let bevel = clamp((x - 0.72) / 0.18, 0.0, 1.0);
        let integral = 0.18 * bevel * bevel * bevel * (1.0 - 0.5 * bevel) + max(0.0, x - 0.9);
        let flatM = s * (2.0 * thick * reach * (0.19 - integral) - dot(tilt, centre));
        riseM = mix(flatM, roundM, round);
        let face = shows(s, fp);
        sky = mix(sky, (1.0 - 0.5 * x * x * x * x), face);
        hidden = mix(hidden, (1.0 - 0.6 * there * exp(-max(d - reach, 0.0) * 8.0)), face);
        grainContact(id, s, area, resolved);
        made = one_of(r.share, count, mr(id, 5), f);
        grey = 1.0 + r.own[3] * (2.0 * mr(id, 6) - 1.0) * f;
      }
      if (fallen && !heightOnly) {
        grainContact(id, s, area, resolved);
        let substanceDraw = mr(id, 7);
        made = one_of(r.share, count, substanceDraw, f);
        grey = 1.0 + select(r.own[3], pieces.colourSpread, pieces.spacingM > 0.0) * (2.0 * mr(id, 6) - 1.0) * f;
      }
    }
    let cover = mix(area, resolved, f);
    // source: transfer of unresolved slope variance to clusters eight diameters wide, using the mean square gradient in bumps.
    let cluster = select(0.0, disk * sqrt(max(0.0, 1.0 - f * f)), packed);
    if (cluster > 0.0 && area > 0.0) {
      // source: elongate meso-scale gravel/shingle bars along flow/swash contours with RMS-normalised gradient and pocket variation
      let runM = 8.0 * diskM;
      var swash = vec2f(1.0, 0.0);
      if (dot(r.transportMS.xy, r.transportMS.xy) > 0.0) {
        let dir = normalize(r.transportMS.xy);
        swash = vec2f(-dir.y, dir.x);
      }
      let acrossBar = vec2f(-swash.y, swash.x);
      let barCoord = vec3f(dot(p.xy, acrossBar) / runM, dot(p.xy, swash) / (1.6 * runM), p.z / runM);
      let bankSlope = wave3(barCoord, r.seed + 81u + level);
      let pocketSlope = wave3(p / (0.55 * runM), r.seed + 87u + level);
      let grad = vec3f(bankSlope.x * acrossBar + bankSlope.y * swash / 1.6, bankSlope.z) * 1.0 + pocketSlope.xyz * 0.62;
      let rise = thick * cluster * sqrt(mix(1.9, 2.6, round) / 1.18);
      slope += grad * rise;
      heightM += left * area * runM * rise * (0.78 * bankSlope.w + 0.28 * pocketSlope.w);
    }
    let w = left * cover;
    // source: a second course seats its caps below the equator of the overlying pieces.
    let seatM = select(0.0, 0.5 * r.piece.z, below);
    heightM += w * f * (riseM - seatM);
    share += w * made;
    g += w * slope;
    var variance = thick * thick * mix(1.9, 2.6, round);
    if (fallen) {
      // source: mean squared slope along the parabolic arch and across the fold, plus a sinusoid along both axes
      variance = thick * thick * (1.0 / 3.0 + 4.0 / (r.own[7] * r.own[7]));
      let peak = 6.2831853 * r.own[9] * round / r.own[8];
      let seen = shows(s * r.own[8], fp);
      lost += w * (1.0 - seen * seen) * peak * peak;
    }
    lost += w * max(0.0, 1.0 - f * f - cluster * cluster) * variance;
    shade += w * grey;
    // source: area-weighted mean of joint coverage and visibility, including their covariance at partial resolution
    let covariance = select(0.0, (resolved - cover), pieces.spacingM > 0.0);
    open += (cover * sky + covariance * (sky - baseSky)) * under;
    left *= 1.0 - cover;
    under *= (1.0 - cover) * hidden - covariance * (hidden - baseHidden);
    s *= clamp(r.own[0], 0.05, 0.9);
  }
  share += left * select(slot(r, 3u), mean, loose);
  shade += left;
  open += under;
  if (packed) { heightM -= left * r.piece.z * density * shows(whole, fp); }
  let b = bumps(p, r.relief, max(r.own[6], 1e-3), fp, r.seed + 9u);
  lost += b.w;
  g += b.xyz;
  if (r.own[4] > 0.0 && r.own[5] > 0.0) {
    // source: land-kinds/matter.ts sand, calm according to the rise over run in land-kinds/tiles.ts.
    let calm = 1.0 - smoothstep(0.50, 0.60, length(n.xy) / max(n.z, 1e-9));
    let relief = repeatLayer(r, 2u);
    let pitchM = select(r.own[4], relief.spacingM, relief.spacingM > 0.0);
    let steep = 3.1415927 * r.own[5] / pitchM;
    let minorM = min(length(pixelAcrossM), length(pixelDownM));
    let f = shows(pitchM, select(fp, minorM, minorM > 0.0));
    if (f * calm > 0.0) {
      let profile = filteredRipples(r, at.q, vec2f(dot(n, at.u), dot(n, at.v)), fp);
      let rippledCover = calm * select(left, 1.0, relief.pattern == RIDGES);
      heightM += 0.5 * r.own[5] * f * rippledCover * profile.z;
      g += (at.u * profile.x + at.v * profile.y) * (steep * f * rippledCover);
      rippleSorting = profile.w * f * calm;
      if (r.layers > 0u && !heightOnly) {
        // source: concave ripple troughs self-occlude and hold finer darker sediment than sunlit crests (land-kinds/matter.ts sand)
        let trough = max(0.0, -profile.z) * f * rippledCover;
        open *= 1.0 - 0.24 * min(1.0, steep) * trough;
        shade *= 1.0 + 0.11 * profile.z * f * rippledCover;
      }
    }
    lost += (1.0 - f * f) * 0.56 * steep * steep * calm * calm;
  }
  m.share = share;
  m.n = bend(n, g);
  if (!heightOnly) { surfaceOptics.macroN = m.n; }
  m.rough = lose(r.rough, lost);
  m.shade = shade;
  m.open = open;
  if (!heightOnly && left > 0.0 && r.layers > 0u && !fallen && !loose && !surface) {
    m = interstices(r, at, p, fp, m, mean, left, clamp(gradeAt + rippleSorting, -1.0, 1.0));
  }
  if (heightOnly) { return m; }
  var exposed = throughRock(section, m, at, n, fp, c);
  // source: partial inundation extends up the banks and retreats from positive relief.
  let wet = surfaceWeather.x;
  exposed.wet = wet - min(wet, 1.0 - wet) * bank.w;
  return exposed;
}
`,
};
