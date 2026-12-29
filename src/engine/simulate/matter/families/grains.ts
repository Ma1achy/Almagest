import litter from './litter.wgsl?raw';
import { bend, bumps, cells2, ease, flatOf, lose, matterOf, mix, materialRandom, mul, add, oneOf, own, pastLine, seen, slot, sum4, wave3, type Vector4 } from '../laws';
import type { Family, Vector3 } from '../../../../core/physics/matter/types';

export const LOOSE_GRAINS = 4;

export const grains: Family = {
  id: 'grains',
  numbers: ['next size over this', 'roundness or vein rise', 'share of places with a piece', 'spread of shade',
    'ripple length m', 'ripple height m', 'longest bump m', 'blade width over length', 'vein pitch over length', 'rib width over length'],
  wgsl: /* wgsl */`
${litter}
// A piece whose middle lies at \`to\`: how far the point is from it, how far it reaches that way, and the way out.
fn stone_at(id: u32, to2: vec2f, round: f32, layer: RepeatLayer, grade: f32) -> vec4f {
  let varies = layer.spacingM > 0.0;
  let angle = select(3.14159265, layer.angleSpreadRad, varies);
  let turn = angle * (2.0 * mr(id, 0) - select(0.0, 1.0, varies));
  let t = vec2f(cos(turn), sin(turn));
  if (varies) {
    let edge = fracture(id, to2, t, layer.shapeSpread, round);
    // source: log diameter classes with symmetric spread in octaves, area normalised by the second moment of a log-uniform radius
    let width = layer.sizeSpread * 0.69314718;
    let moment = (exp(2.0 * width) - exp(-2.0 * width)) / max(4.0 * width, 1e-6);
    let radius = 0.39 * grade * exp(width * (2.0 * mr(id, 1) - 1.0)) / sqrt(max(1.0, moment));
    return vec4f(edge.x, radius, edge.yz);
  }
  // Longer one way, of the same area.
  let to = vec2f(dot(to2, t) * 0.86, dot(to2, vec2f(-t.y, t.x)) * 1.163);
  let d = length(to);
  let side = 1.2566371;
  let a = atan2(to.y, to.x) + 3.1415927;
  let sharp = 1.149 * 0.809017 / cos(a - side * floor(a / side) - 0.5 * side);
  let spread = 0.09;
  let radius = grade * (0.39 + spread * (2.0 * mr(id, 1) - 1.0));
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
  let gradeAt = drift.w;
  var many = clamp(r.own[2], 0.0, 1.0);
  if (pieces.changeM > fp && pieces.regularity < 1.0) {
    let sorting = wave3(p / pieces.changeM, r.seed + 40u).w;
    many += min(many, 1.0 - many) * sorting * (1.0 - pieces.regularity) * shows(pieces.changeM, fp);
  }
  let loose = r.form == ${LOOSE_GRAINS}u;
  let count = select(3u, 4u, loose);
  let mean = one_of(r.share, count, 0.0, 0.0);
  var share = vec4f(0.0);
  var g = drift.xyz;
  var lost = 0.0;
  var shade = 0.0;
  var open = 0.0;
  var left = 1.0;
  var under = 1.0;
  var s = whole;
  for (var i = 0u; i < 3u; i++) {
    let f = shows(s, fp);
    let fallen = r.own[7] > 0.0 && r.own[8] > 0.0 && thick > 0.0;
    // source: area between the two parabolic margins integrated over the length
    let meanArea = select(0.456, 2.0 * r.own[7] / 3.0, fallen) * many;
    var area = meanArea;
    var grade = 1.0;
    if (!fallen && meanArea > 0.0 && gradeAt != 0.0 && i != 1u) {
      // source: the exposed gaps multiply. Opposite exponents exchange coarse and fine coverage without changing their product.
      // source: the range of diameters spans twice the log half-width. Compensate the fine class by exactly the same exponent.
      let shift = gradeAt * min(1.0, 2.0 * pieces.sizeSpread) * (1.0 - pieces.regularity);
      area = 1.0 - pow(1.0 - meanArea, 1.0 + (1.0 - f32(i)) * shift);
      grade = sqrt(area / meanArea);
    }
    var riseM = 0.0;
    var made = mean;
    var grey = 1.0;
    var sky = 0.83;
    var slope = vec3f(0.0);
    var hidden = 1.0 - 0.2 * many;
    var resolved = 0.0;
    if (f > 0.0) {
      let alignment = vec2f(select(0.0, pieces.regularity, pieces.pattern == 1.0), select(0.0, pieces.regularity, pieces.pattern != 0.0));
      let neighbours = spacedCells(at.q / s + f32(i) * 7.7, r.seed + i, alignment);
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
      } else {
        let spread = pieces.shapeSpread;
        let mineral1 = one_of(r.share, count, mr(neighbours.id, 5), 1.0);
        let mineral2 = one_of(r.share, count, mr(neighbours.id2, 5), 1.0);
        let parents = vec2u(parentRock(r, mineral1), parentRock(r, mineral2));
        let split = vec2f(cleavageOf(parents.x), cleavageOf(parents.y));
        let weathered = mix(vec2f(round), vec2f(mr(neighbours.id, 9), mr(neighbours.id2, 9)), spread) * (1.0 - split);
        let one = stone_at(neighbours.id, neighbours.to.xy, weathered.x, pieces, grade);
        let two = stone_at(neighbours.id2, neighbours.to2.xy, weathered.y, pieces, grade);
        let reaches = two.x < two.y && mr(neighbours.id2, 2) < many;
        let second = reaches && (one.x >= one.y || mr(neighbours.id, 2) >= many || mr(neighbours.id2, 7) > mr(neighbours.id, 7));
        id = select(neighbours.id, neighbours.id2, second);
        let a = select(one, two, second);
        let d = a.x;
        let reach = a.y;
        let there = select(0.0, 1.0, mr(id, 2) < many);
        let x = min(d / max(reach, 1e-6), 1.0);
        let away = a.zw;
        let centre = select(neighbours.to.xy, neighbours.to2.xy, second);
        let mineral = select(mineral1, mineral2, second);
        let parent = select(parents.x, parents.y, second);
        let cleavage = select(split.x, split.y, second);
        let smoothed = select(weathered.x, weathered.y, second);
        let standing = 1.0 + spread * (2.0 * mr(id, 7) - 1.0);
        let thickness = thick * standing * (1.0 - cleavage) * select(1.0, reach / 0.39, pieces.spacingM > 0.0);
        let tilt = 1.6 * thickness * (vec2f(mr(id, 3), mr(id, 4)) - 0.5);
        let rise = away * (thickness * mix(2.0 * smoothstep(0.72, 0.9, x), x / max(reach, 1e-6), smoothed)) + tilt * (1.0 - smoothed);
        slope = (at.u * rise.x + at.v * rise.y) * f;
        let acrossM = pixelSpanM(at.u * away.x + at.v * away.y, fp);
        resolved = there * past_line((reach - d) * s, select(fp, acrossM, pieces.spacingM > 0.0));
        // source: integrate the radial slope from the rim to the centre
        let roundM = 0.5 * thickness * s * (1.0 - x * x);
        let bevel = clamp((x - 0.72) / 0.18, 0.0, 1.0);
        let integral = 0.18 * bevel * bevel * bevel * (1.0 - 0.5 * bevel) + max(0.0, x - 0.9);
        let flatM = s * (2.0 * thickness * reach * (0.19 - integral) - dot(tilt, centre));
        riseM = mix(flatM, roundM, smoothed);
        if (pieces.spacingM > 0.0) {
          // source: support the low edge on the bed, measured along the inclination of the fracture face
          riseM += s * reach * length(tilt) * (1.0 - smoothed);
          let chipM = spread * reach * s * (1.0 - smoothed);
          let chip = impactCut(at.q, away, (reach - d) * s, chipM, fp, id);
          riseM -= chip.x;
          slope += f * (at.u * chip.y + at.v * chip.z);
          let part = left * mix(area, resolved, f) * f;
          if (part > section.part) {
            let offsetM = (at.u * centre.x + at.v * centre.y) * -s + n * riseM;
            section = Section(parent, id, part, mineral, offsetM, s, smoothed * c.age * (1.0 - min(1.0, length(chip.yz))));
          }
        }
        sky = mix(sky, (1.0 - 0.5 * x * x * x * x), f);
        hidden = mix(hidden, (1.0 - 0.6 * there * exp(-max(d - reach, 0.0) * 8.0)), f);
      }
      grainContact(id, s, area, resolved);
      made = one_of(r.share, count, mr(id, 5), f);
      grey = 1.0 + select(r.own[3], pieces.colourSpread, pieces.spacingM > 0.0) * (2.0 * mr(id, 6) - 1.0) * f;
    }
    let cover = mix(area, resolved, f);
    let w = left * cover;
    heightM += w * f * riseM;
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
    lost += w * (1.0 - f * f) * variance;
    shade += w * grey;
    // source: area-weighted mean of joint coverage and visibility, including their covariance at partial resolution
    let covariance = select(0.0, (resolved - cover), pieces.spacingM > 0.0);
    open += (cover * sky + covariance * (sky - 0.83)) * under;
    left *= 1.0 - cover;
    under *= (1.0 - cover) * hidden - covariance * (hidden - (1.0 - 0.2 * many));
    s *= clamp(r.own[0], 0.05, 0.9);
  }
  share += left * select(slot(r, 3u), mean, loose);
  shade += left;
  open += under;
  if (left > 0.0 && r.layers > 0u) {
    g += grainSlope(at, rockFabric(r).grainM, left * r.rough, fp, r.seed + 51u);
  }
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
      heightM += 0.5 * r.own[5] * f * left * profile.z;
      g += (at.u * profile.x + at.v * profile.y) * (steep * f * left);
      rippleSorting = profile.w * f;
    }
    lost += (1.0 - f * f) * 0.56 * steep * steep;
  }
  m.share = share;
  m.n = bend(n, g);
  m.rough = lose(r.rough, lost);
  m.shade = shade;
  m.open = open;
  return throughRock(section, m, at, n, fp, c);
}
`,
  twin(r, p, n, fp) {
    const loose = r.form === LOOSE_GRAINS, count = loose ? 4 : 3;
    const m = matterOf(r, n), at = flatOf(p, n), whole = Math.max(r.piece.length, 1e-4), sat = (x: number) => Math.min(Math.max(x, 0), 1), thick = sat(r.piece.height / whole), round = sat(own(r, 1)), many = sat(own(r, 2)), mean = oneOf(r.share, count, 0, 0);
    let share: Vector4 = [0, 0, 0, 0], g: Vector3 = [0, 0, 0], lost = 0, shade = 0, open = 0, left = 1, under = 1, s = whole;
    for (let i = 0; i < 3; i++) {
      const f = seen(s, fp);
      let cover = 0.456 * many, made = mean, grey = 1, free = 0.83, slope: Vector3 = [0, 0, 0], hides = 1 - 0.2 * many;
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
