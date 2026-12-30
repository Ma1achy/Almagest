import sediment from './sediment.wgsl?raw';
import bars from './bars.wgsl?raw';
import litter from './litter.wgsl?raw';
import { bend, bumps, cells2, ease, flatOf, lose, matterOf, mix, materialRandom, mul, add, oneOf, own, pastLine, seen, slot, sum4, wave3, type Vector4 } from '../laws';
import type { Family, Vector3 } from '../../../../core/physics/matter/types';

export const LOOSE_GRAINS = 4;

// source: original shingle specimen, mean projected area of an isolated piece per cell
const isolatedArea = 0.456;

export const grains: Family = {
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
  let packed = !fallen && pieces.spacingM > 0.0 && r.piece.z > 0.0;
  // source: the supporting sizes start one grade finer, down to the smallest pieces that fill pores.
  let layers = select(3u, 5u, packed);
  for (var level = 0u; level < layers; level++) {
    if (left <= 0.0) { break; }
    let i = level % 3u;
    let below = level >= 3u;
    if (below && i == 0u) { s = whole * clamp(r.own[0], 0.05, 0.9); }
    // source: design prior, a lower stack calls for the piece and two supporting contacts, each present at the local bed density.
    let many = select(density, density * density * density, below);
    // source: projected diameter is twice the mean radius. A pixel spanning several clasts retains their area-averaged variance.
    let diskM = 2.0 * CLAST_RADIUS * s;
    // source: variance of a mean over independent footprints falls as inverse area. Integrate over the support of both courses.
    let disk = shows(8.0 * diskM, fp) * diskM / length(vec2f(diskM, fp));
    let resolvedScale = shows(s, fp);
    let f = select(resolvedScale, mix(disk, 1.0, shows(diskM, fp)) * resolvedScale, packed);
    // source: area between the two parabolic margins integrated over the length
    // source: bed.test.ts upper course and fragment probe, 39.4% at 97% density and 20.7% uncovered after three classes at 96%.
    // source: pairwise occlusion scales with density squared.
    let footprint = select(ISOLATED_AREA, mix(ISOLATED_AREA, 0.41, many), packed);
    let meanArea = select(footprint, 2.0 * r.own[7] / 3.0, fallen) * many;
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
    let baseSky = select(0.83, 0.75, pieces.spacingM > 0.0 && !fallen);
    var sky = baseSky;
    var slope = vec3f(0.0);
    let baseHidden = 1.0 - select(0.2, 0.283, pieces.spacingM > 0.0 && !fallen) * many;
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
        sky = mix(sky, inverseSqrt(1.0 + dot(slope, slope)), f);
        hidden = mix(hidden, (1.0 - there * exp(min(0.0, blade.x) / thick)), f);
      } else if (pieces.spacingM > 0.0) {
        let has1 = mr(neighbours.id, 2) < many;
        let has2 = mr(neighbours.id2, 2) < many;
        if (has1 || has2) {
          let spread = pieces.shapeSpread;
          let softCrumb = r.rough >= 0.85 && r.own[9] > 0.0;
          var one = vec4f(99.0, 0.0, 0.0, 0.0);
          var mineral1 = mean;
          var parent1 = NO_ROW;
          var split1 = 0.0;
          var weathered1 = round;
          if (has1) {
            mineral1 = one_of(r.share, count, mr(neighbours.id, 5), 1.0);
            parent1 = parentRock(r, mineral1);
            let first = breakage(parent1, neighbours.id);
            split1 = first.cleavage;
            let rolling1 = mix(round, mr(neighbours.id, 9), spread);
            weathered1 = rolling1 * (1.0 - split1) * (1.0 - first.fresh * (1.0 - rolling1));
            one = stone_at(first.id, neighbours.to.xy, select(weathered1, 0.72, softCrumb), pieces, grade, split1);
            if (softCrumb) {
              // source: rounded knobby soil crumbs with organic multi-lobed margins rather than planar rock fractures
              let ang1 = atan2(neighbours.to.y, neighbours.to.x) + 6.2831853 * mr(neighbours.id, 0);
              let lump1 = 1.0 + 0.14 * sin(3.0 * ang1) + 0.08 * sin(5.0 * ang1 + 2.0 * mr(neighbours.id, 4));
              one.y *= lump1;
            }
          }
          var two = vec4f(99.0, 0.0, 0.0, 0.0);
          var mineral2 = mean;
          var parent2 = NO_ROW;
          var split2 = 0.0;
          var weathered2 = round;
          if (has2 && (!has1 || one.x >= one.y || mr(neighbours.id2, 7) > mr(neighbours.id, 7))) {
            mineral2 = one_of(r.share, count, mr(neighbours.id2, 5), 1.0);
            parent2 = parentRock(r, mineral2);
            let next = breakage(parent2, neighbours.id2);
            split2 = next.cleavage;
            let rolling2 = mix(round, mr(neighbours.id2, 9), spread);
            weathered2 = rolling2 * (1.0 - split2) * (1.0 - next.fresh * (1.0 - rolling2));
            two = stone_at(next.id, neighbours.to2.xy, select(weathered2, 0.72, softCrumb), pieces, grade, split2);
            if (softCrumb) {
              let ang2 = atan2(neighbours.to2.y, neighbours.to2.x) + 6.2831853 * mr(neighbours.id2, 0);
              let lump2 = 1.0 + 0.14 * sin(3.0 * ang2) + 0.08 * sin(5.0 * ang2 + 2.0 * mr(neighbours.id2, 4));
              two.y *= lump2;
            }
          }
          let second = has2 && (!has1 || two.x < two.y);
          id = select(neighbours.id, neighbours.id2, second);
          let a = select(one, two, second);
          let d = a.x;
          let reach = a.y;
          let x = min(d / max(reach, 1e-6), 1.0);
          let away = a.zw;
          let acrossM = pixelSpanM(at.u * away.x + at.v * away.y, fp);
          resolved = past_line((reach - d) * s, acrossM);
          if (resolved > 0.0 || f < 1.0) {
            let centre = select(neighbours.to.xy, neighbours.to2.xy, second);
            let mineral = select(mineral1, mineral2, second);
            let parent = select(parent1, parent2, second);
            let cleavage = select(split1, split2, second);
            let smoothed = select(weathered1, weathered2, second);
            let standing = 1.0 + spread * (2.0 * mr(id, 7) - 1.0);
            let thickness = thick * standing * (1.0 - cleavage) * (reach / CLAST_RADIUS);
            let tilt = 1.6 * thickness * (vec2f(mr(id, 3), mr(id, 4)) - 0.5);
            // source: integrate the radial slope from the rim to the centre
            let roundM = 0.5 * thickness * s * (1.0 - x * x);
            let bevel = clamp((x - 0.72) / 0.18, 0.0, 1.0);
            let integral = 0.18 * bevel * bevel * bevel * (1.0 - 0.5 * bevel) + max(0.0, x - 0.9);
            let flatM = s * (2.0 * thickness * reach * (0.19 - integral) - dot(tilt, centre));
            // source: support the low edge on the bed, measured along the inclination of the fracture face
            riseM = mix(flatM, roundM, smoothed) + s * reach * length(tilt) * (1.0 - smoothed);
            if (!heightOnly) {
              var rise = away * (thickness * mix(2.0 * smoothstep(0.72, 0.9, x), x / max(reach, 1e-6), smoothed)) + tilt * (1.0 - smoothed);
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
                let crown = 1.0 - x * x;
                let chipLoss = 1.0 - min(1.0, length(chip.yz));
                let wear = select(smoothed * (0.25 + 0.75 * sizePolish * (0.35 + 0.65 * crown)) * max(c.age, 0.35 * sizePolish) * chipLoss, 0.0, softCrumb);
                section = Section(parent, id, part, mineral, offsetM, diamM, wear, x);
                let chordM = max(0.00025, diamM * thickness * sqrt(max(0.002, 1.0 - x * x)));
                surfaceOptics.thinM = mix(surfaceOptics.thinM, chordM, part);
                surfaceOptics.macroN = normalize(bend(n, slope));
              }
              let toneSeen = shows(2.0 * s, fp);
              made = mix(mean, mineral, f * mix(0.45, 1.0, toneSeen));
              // source: half-buried lower stone skirts dust slightly into the surrounding bed matrix
              if (packed && !loose && x > 0.88 && level >= 1u) {
                let bury = smoothstep(0.88, 1.0, x) * 0.35 * f;
                made = mix(made, slot(r, 3u), bury);
              }
              grey = 1.0 + pieces.colourSpread * (2.0 * mr(id, 6) - 1.0) * f * mix(0.35, 1.0, toneSeen);
            }
          }
          if (!heightOnly) {
            let face = shows(s, fp);
            sky = mix(sky, (1.0 - 0.75 * x * x * x * x), face);
            hidden = mix(hidden, (1.0 - 0.85 * exp(-max(d - reach, 0.0) * 8.0)), face);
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
        made = one_of(r.share, count, mr(id, 5), f);
        grey = 1.0 + select(r.own[3], pieces.colourSpread, pieces.spacingM > 0.0) * (2.0 * mr(id, 6) - 1.0) * f;
      }
    }
    let cover = mix(area, resolved, f);
    // source: transfer of unresolved slope variance to clusters eight diameters wide, using the mean square gradient in bumps.
    let cluster = select(0.0, disk * sqrt(1.0 - resolvedScale * resolvedScale), packed);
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
    // Ripples: crests that bend and end, steeper on the lee side.
    let relief = repeatLayer(r, 2u);
    let pitchM = select(r.own[4], relief.spacingM, relief.spacingM > 0.0);
    let steep = 3.1415927 * r.own[5] / pitchM;
    let minorM = min(length(pixelAcrossM), length(pixelDownM));
    let f = shows(pitchM, select(fp, minorM, minorM > 0.0));
    if (f > 0.0) {
      let profile = filteredRipples(r, at.q, vec2f(dot(n, at.u), dot(n, at.v)), fp);
      let rippledCover = select(left, 1.0, r.layers > 0u && whole < 0.05 * pitchM);
      heightM += 0.5 * r.own[5] * f * rippledCover * profile.z;
      g += (at.u * profile.x + at.v * profile.y) * (steep * f * rippledCover);
      rippleSorting = profile.w * f;
    }
    lost += (1.0 - f * f) * 0.56 * steep * steep;
  }
  m.share = share;
  m.n = bend(n, g);
  m.rough = lose(r.rough, lost);
  m.shade = shade;
  m.open = open;
  if (!heightOnly && left > 0.0 && r.layers > 0u && !fallen && !loose) {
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
  twin(r, p, n, fp) {
    const loose = r.form === LOOSE_GRAINS, count = loose ? 4 : 3;
    const m = matterOf(r, n), at = flatOf(p, n), whole = Math.max(r.piece.length, 1e-4), sat = (x: number) => Math.min(Math.max(x, 0), 1), thick = sat(r.piece.height / whole), round = sat(own(r, 1)), many = sat(own(r, 2)), mean = oneOf(r.share, count, 0, 0);
    let share: Vector4 = [0, 0, 0, 0], g: Vector3 = [0, 0, 0], lost = 0, shade = 0, open = 0, left = 1, under = 1, s = whole;
    for (let i = 0; i < 3; i++) {
      const f = seen(s, fp);
      let cover = isolatedArea * many, made = mean, grey = 1, free = 0.83, slope: Vector3 = [0, 0, 0], hides = 1 - 0.2 * many;
      if (f > 0) {
        const k = cells2(at.q[0] / s + i * 7.7, at.q[1] / s + i * 7.7, r.seed + i), one = stoneAt(k.id, k.to, round), two = stoneAt(k.id2, k.to2, round);
        const second = two.d < two.reach && materialRandom(k.id2, 2) < many && (one.d >= one.reach || materialRandom(k.id, 2) >= many || materialRandom(k.id2, 7) > materialRandom(k.id, 7)), id = second ? k.id2 : k.id, { d, reach, out } = second ? two : one, there = +(materialRandom(id, 2) < many), x = Math.min(d / reach, 1);
        const by = thick * mix(2 * ease(0.72, 0.9, x), x / reach, round), rise = [0, 1].map(j => out[j]! * by + 1.6 * thick * (materialRandom(id, 3 + j) - 0.5) * (1 - round));
        slope = add(mul(at.u, rise[0]! * f), at.v, rise[1]! * f);
        cover = mix(cover, there * pastLine((reach - d) * s, fp), f); made = oneOf(r.share, count, materialRandom(id, 5), f); grey = 1 + own(r, 3) * (2 * materialRandom(id, 6) - 1) * f;
        free = mix(free, 1 - 0.5 * x ** 4, f); hides = mix(hides, 1 - 0.6 * there * Math.exp(-Math.max(d - reach, 0) * 8), f);
      }
      const w = left * cover;
      share = sum4(share, made, w); g = add(g, slope, w); lost += w * (1 - f * f) * thick * thick * mix(1.9, 2.6, round); shade += w * grey; open += w * free * under;
      left *= 1 - cover; under *= hides; s *= Math.min(Math.max(own(r, 0), 0.05), 0.9);
    }
    share = sum4(share, loose ? mean : slot(r, 3), left); shade += left; open += left * under;
    const b = bumps(p, r.reliefM, Math.max(own(r, 6), 1e-3), fp, r.seed + 9), long = own(r, 4);
    lost += b[3]; g = add(g, [b[0], b[1], b[2]]);
    if (long > 0 && own(r, 5) > 0) {
      const steep = 3.1415927 * own(r, 5) / long, f = seen(long, fp);
      if (f > 0) { const a = 6.2831853 * (at.q[0] / long + 0.9 * wave3([at.q[0] / (5 * long), at.q[1] / (5 * long), 0], r.seed + 20)[3] + 0.35 * wave3([at.q[0] / (1.7 * long), at.q[1] / (1.7 * long), 0], r.seed + 21)[3]); g = add(g, at.u, steep * f * (Math.cos(a) + 0.35 * Math.cos(2 * a)) * left); }
      lost += (1 - f * f) * 0.56 * steep * steep;
    }
    return { ...m, share, n: bend(n, g), rough: lose(r.rough, lost), shade, open };
  },
};

function stoneAt(id: number, to: Vector3, round: number): { d: number; reach: number; out: [number, number] } {
  const turn = 6.2831853 * materialRandom(id, 0), c = Math.cos(turn), s = Math.sin(turn), x = (to[0] * c + to[1] * s) * 0.86, y = (to[1] * c - to[0] * s) * 1.163, d = Math.hypot(x, y), side = 1.2566371, a = Math.atan2(y, x) + 3.1415927, e = Math.max(d, 1e-4);
  return { d, reach: (0.3 + 0.18 * materialRandom(id, 1)) * mix(1.149 * 0.809017 / Math.cos(a - side * Math.floor(a / side) - 0.5 * side), 1, round), out: [(c * x * 0.86 - s * y * 1.163) / e, (s * x * 0.86 + c * y * 1.163) / e] };
}
