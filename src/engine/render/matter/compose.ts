import { substance } from '../../../core/physics/matter/substances/index';
import feature from './feature.wgsl?raw';
import unresolved from './unresolved.wgsl?raw';
import { coursesArea } from '../../simulate/matter/families/grains';
import { withoutBlocks } from '../gpu/wgsl-modules';
import { reachableShader } from './surface/reachable';
import { broken } from '../../../core/result';
import coat from '../../simulate/matter/families/coat.wgsl?raw';
import { cracks } from '../../simulate/matter/families/cracks';
import scratches from '../../simulate/matter/families/scratches.wgsl?raw';
import inclusions from '../../simulate/matter/families/inclusions.wgsl?raw';
import terrain from '../../simulate/matter/families/terrain.wgsl?raw';
import joints from '../../simulate/matter/families/joints.wgsl?raw';
import section from '../../simulate/matter/families/section.wgsl?raw';
import numbersWgsl from '../../../core/math/numbers.wgsl?raw';
import conchoid from '../../simulate/matter/families/conchoid.wgsl?raw';
import fracture from '../../simulate/matter/families/fracture.wgsl?raw';
import ripples from '../../simulate/matter/families/ripples.wgsl?raw';
import { LAYER_WORDS } from './layers';
import pattern from '../../simulate/matter/families/pattern.wgsl?raw';
import { arrangements } from '../../simulate/matter/patterns';
import { exposureForms } from '../../simulate/matter/mixture';
import sorting from '../../simulate/matter/families/sorting.wgsl?raw';
import { DEPTH_BIT, LOOSE_STEP, MIN_LAYER_M, LAYER_LOG_RANGE } from './row';
import latticeWgsl from '../../../core/random/lattice.wgsl?raw';
import matterWgsl from './base.wgsl?raw';
import leafLightWgsl from './light/leaf.wgsl?raw';
import lightWgsl from './light/pass.wgsl?raw';
import hapkeWgsl from '../../../core/physics/matter/hapke.wgsl?raw';
import soilLaw from './soil-law.wgsl?raw';
import { ageWgslFor, filmMeanWgsl, filmRoughWgsl } from '../../simulate/matter/age';
import { lawsWgsl } from '../../simulate/matter/laws';
import contact from './contact.wgsl?raw';
import relief from './relief.wgsl?raw';
import surroundings from './light/surroundings.wgsl?raw';
import { FAMILIES, family, type SurfaceFamily } from '../../simulate/matter/families/index';

export const rgbStuffsWgsl = () => `const RGB_STUFFS = vec4u(${[1, 2, 3].map(k => `${substance(`maker colour ${k}`)}u`).join(', ')}, ${substance('maker dark')}u);`;

export interface MatterCodeOptions {
  readonly detail?: 'near' | 'far';
  readonly unresolved?: boolean;
  readonly extras?: boolean;
  readonly mixed?: boolean;
  readonly read?: boolean;
  readonly columnar?: boolean;
  readonly groundTrace?: boolean;
  readonly layered?: boolean;
  readonly soil?: boolean | 'alone';
}

const leanMatterOver = `fn matter_over(under: Matter, top: Matter, w: f32) -> Matter {
  if (w <= 0.0) { return under; }
  if (w >= 1.0) { return top; }
  var o = under; var less = top; var part = w;
  if (w > 0.5) { o = top; less = under; part = 1.0 - w; }
  // source: matter_over in base.wgsl, the four largest shares stand for all
  o.share *= 1.0 - part;
  for (var i = 0u; i < 4u; i++) {
    let give = part * less.share[i]; let row = less.sub[i]; var at = 0u;
    for (var k = 1u; k < 4u; k++) { if (o.sub[at] != row && (o.sub[k] == row || o.share[k] < o.share[at])) { at = k; } }
    if (o.sub[at] == row) { o.share[at] += give; } else if (give > o.share[at]) { o.sub[at] = row; o.share[at] = give; }
  }
  o.share /= max(dot(o.share, vec4f(1.0)), 1e-9);
  o.shade = mix(under.shade, top.shade, w);
  o.open = mix(under.open, top.open, w);
  o.kelvin = select(o.kelvin, mix(under.kelvin, top.kelvin, w), under.kelvin > 0.0 && top.kelvin > 0.0);
  o.lamp = vec2f(select(under.lamp.x, top.lamp.x, w * top.lamp.y > (1.0 - w) * under.lamp.y), mix(under.lamp.y, top.lamp.y, w));
  return o;
}`;

const baseWgsl = (read: boolean, extras: boolean) => {
  const withoutTissue = extras ? matterWgsl : matterWgsl.slice(0, matterWgsl.indexOf('struct TissueLight'));
  return read ? withoutTissue : withoutTissue.slice(0, withoutTissue.indexOf('fn matter_over')) + leanMatterOver;
};

function surfaceLightWgsl(hasThin: boolean, far = false, hasPieces = true, soil = true): string {
  let code = lightWgsl;
  const omit = ['maker', 'plain', 'leaf'];
  if (!hasThin) omit.push('slab');
  if (far) omit.push('glints', 'wrap', 'chord', 'glint-normal');
  else if (!hasPieces) omit.push('chord');
  code = withoutBlocks(code, ...omit);
  const sun = soil ? 'ground_sun' : 'surface_sun';
  code = reachableShader((soil ? hapkeWgsl : '') + code.replace(/^ +\/\/ #place .+$/gm, '') + (soil ? soilLaw : ''), [
    'surface_skin', sun, 'matter_sky', 'matter_sky_behind', 'matter_warm', 'matter_lamp',
    'maker_glow',
  ]);
  return `${code}\nfn matter_skin(m: Matter) -> Skin { return surface_skin(m); }\nfn matter_sun(s: Skin, to: vec3f, width: f32, towardsViewer: vec3f) -> vec3f { return ${sun}(s, to, width, towardsViewer); }`;
}

const lightWrapper = (extras: boolean, hasThin = true, hasPieces = true, soil = true) => extras
  ? soil ? `${hapkeWgsl}${leafLightWgsl}${lightWgsl}${soilLaw}` : leafLightWgsl + lightWgsl.replace('return ground_sun(', 'return surface_sun(').replace('  s.loose = maker_loose;\n', '')
  : surfaceLightWgsl(hasThin, false, hasPieces, soil);

const lawsFarWgsl = () =>
  lawsWgsl.slice(0, lawsWgsl.indexOf('fn ripplePhase')) +
  lawsWgsl.slice(lawsWgsl.indexOf('struct Flat'), lawsWgsl.indexOf('fn line_of'));

function lawsNearWgsl(hasGrains: boolean, hasCells3: boolean): string {
  var code = lawsWgsl;
  if (!hasGrains) {
    code = code.slice(0, code.indexOf('fn ripplePhase')) + code.slice(code.indexOf('struct Cell'));
  }
  if (!hasCells3) {
    code = code.slice(0, code.indexOf('// Eight middles')) + code.slice(code.indexOf('// Patches that cover'));
  }
  return code;
}

const patternFarWgsl = () =>
  pattern.slice(0, pattern.indexOf('fn pixelSpanM')) +
  pattern.slice(pattern.indexOf('struct RepeatLayer'), pattern.indexOf('fn piecePosition')) +
  pattern.slice(pattern.indexOf('fn arranged'), pattern.indexOf('// source: two neighbouring sieve classes'));

const contactFarWgsl = () =>
  contact.slice(0, contact.indexOf('// source: inverse area sampling')) +
  contact.slice(contact.indexOf('fn contactShare'), contact.indexOf('fn mat_mixed'));

function contactNearWgsl(mixed: boolean, hasGrainsOrCourses: boolean): string {
  if (hasGrainsOrCourses) {
    return mixed ? contact : contact.slice(0, contact.indexOf('fn mat_mixed'));
  }
  return `struct Contact { heightM: f32, spanM: f32, depthM: f32, grainM: f32, seed: u32, piece: u32 }
fn contactOf(r: MaterialRow) -> Contact {
  return Contact(heightM, select(max(r.relief, max(r.piece.x, r.piece.y)), 0.0, r.family == 0u), r.relief, 0.0, r.seed, 0u);
}
fn contactShare(a: Contact, b: Contact, share: f32, p: vec3f, fp: f32) -> f32 {
  if (share <= 0.0 || share >= 1.0) { return share; }
  let sizeM = max(a.spanM, b.spanM);
  let seen = shows(sizeM, fp);
  if (seen <= 0.0) { return share; }
  let upper = b.seed > a.seed;
  let amount = select(1.0 - share, share, upper);
  let riseM = select(a.heightM - b.heightM, b.heightM - a.heightM, upper);
  let odds = exp(clamp(-riseM / max(max(a.depthM, b.depthM), max(fp, 1e-6)), -16.0, 16.0));
  let part = patches(p, sizeM, amount / (amount + (1.0 - amount) * odds), fp, a.seed ^ b.seed);
  return mix(share, select(1.0 - part, part, upper), seen);
}`;
}

function reliefNearWgsl(includeHelpers: boolean, hasGrains: boolean, hasBrushed: boolean): string {
  if (includeHelpers) return relief;
  if (hasGrains) return 'var<private> heightM: f32;\n' + relief.slice(relief.indexOf('fn recipeSun'));
  return `var<private> heightM: f32;
fn recipeSun(recipe: MaterialRow, pointM: vec3f, shape: vec3f, cellM: f32, cause: Cause, sun: vec3f, radiusRad: f32) -> f32 {
  let elevation = dot(sun, shape);
  let along = sun - shape * elevation;
  let run = length(along);
  if (run == 0.0 || elevation <= 0.0 || cellM <= 0.0) { return 1.0; }
  let hereM = heightM;
  ${hasBrushed ? 'let variance = brushVariance; let bundles = bundleSlope;' : ''}
  let wasHeightOnly = heightOnly;
  heightOnly = true;
  let there = pointM + along * (cellM / run);
  let base = mat_young(recipe, there, shape, cellM, cause);
  if (recipe.film != NO_ROW && recipe.film_um * 1e-6 > 0.02 * cellM) { let _aged = mat_aged(recipe, base, there, cellM, cause); }
  let clearanceM = cellM * elevation / run - (heightM - hereM);
  let halfM = (0.5 * cellM * elevation + cellM * radiusRad / run) / run;
  heightOnly = wasHeightOnly;
  heightM = hereM;
  ${hasBrushed ? 'brushVariance = variance; bundleSlope = bundles;' : ''}
  return smoothstep(-halfM, halfM, clearanceM);
}`;
}

const farMatterBody = /* wgsl */`${filmMeanWgsl}${filmRoughWgsl(true)}
var<private> surfaceWeather: vec2f;
var<private> heightM: f32;
var<private> rippleSorting: f32;
fn mat_young(source: MaterialRow, pointM: vec3f, n: vec3f, fp: f32, weather: Cause) -> Matter { return mat_unresolved(source, pointM, n, fp); }
fn mat_aged(r: MaterialRow, young: Matter, pointM: vec3f, fp: f32, cause: Cause) -> Matter {
  var c = cause;
  if (r.film != NO_ROW || r.ages.x > 0.0 || r.ages.z > 0.0) { c = wornCause(r, cause, pointM, fp); }
  var m = young; let observed = surfaceWeather.y > 0.0;
  if (observed) { if (r.family != LOOSE_BED) { m.wet = surfaceWeather.x; } m.kelvin = surfaceWeather.y; }
  let age = clamp(c.age, 0.0, 1.0); let touch = r.ages.x * clamp(c.edge, 0.0, 1.0) * age;
  let up = clamp(c.up, -1.0, 1.0); let own = 0.5 + clamp(c.own, 0.0, 1.0);
  let life = select(clamp(r.answers.w * sqrt(age) * (0.3 + 0.7 * smoothstep(-0.6, 0.8, up)) * own, 0.0, 1.0), r.answers.w, observed);
  let water = clamp(r.answers.y * age * (1.0 - 0.4 * up) * own, 0.0, 1.0);
  let dust = clamp(r.answers.z * age * smoothstep(0.1, 0.9, up), 0.0, 1.0);
  let years = select(clamp(r.ages.y * sqrt(age), 0.0, 1.0), r.ages.y, observed);
  if (r.film != NO_ROW && r.answers.w + r.answers.y + r.answers.z + r.ages.y > 0.0) {
    let cover = clamp((1.0 - (1.0 - life) * (1.0 - water) * (1.0 - dust) * (1.0 - years)) * (1.0 - touch), 0.0, 1.0);
    m.film_um = filmMeanUm(r, cover);
    m.rough = filmRough(r, m, cover, 0.75);
  }
  let pitted = r.ages.z * age;
  m.shade *= (1.0 + 0.18 * touch) * (1.0 - 0.15 * pitted);
  m.rough = lose(m.rough * (1.0 - 0.5 * touch), 0.12 * pitted * pitted);
  return m;
}
fn surfaceMaterial(r: MaterialRow, pointM: vec3f, n: vec3f, fp: f32, base: Matter) -> Matter {
  var m = base; m.wet = max(m.wet, surfaceWeather.x);
  if (r.layers > 0u && m.wet > 0.0) {
    waterCoat(r, m, m.n);
  }
  return m;
}
fn recipeSun(recipe: MaterialRow, pointM: vec3f, shape: vec3f, cellM: f32, cause: Cause, sun: vec3f, radiusRad: f32) -> f32 { return 1.0; }
fn patches(p: vec3f, size: f32, share: f32, fp: f32, s: u32) -> f32 { return clamp(share, 0.0, 1.0); }
`;

function sectionWgsl(hasLayered: boolean, hasCrystal: boolean, hasConchoid: boolean): string {
  if (!hasLayered && !hasCrystal) return section.slice(0, section.indexOf('fn throughRock'));
  const rockDispatch = hasLayered && hasCrystal
    ? `if (rock.family == BEDDED_ROCK) {
    rock.own[5] = min(0.18 * piece.sizeM, rock.own[5]);
    rock.own[7] = min(piece.sizeM, rock.own[7]);
    exposed = mat_layered(rock, p, up, fp, c);
  } else {
    rock.own[4] = min(piece.sizeM, rock.own[4]);
    exposed = mat_crystal(rock, p, up, fp, c);
  }`
    : hasLayered
      ? `if (rock.family == BEDDED_ROCK) {
    rock.own[5] = min(0.18 * piece.sizeM, rock.own[5]);
    rock.own[7] = min(piece.sizeM, rock.own[7]);
    exposed = mat_layered(rock, p, up, fp, c);
  } else { exposed = matter_of(rock, up); }`
      : `if (rock.family == CRYSTAL_ROCK) {
    rock.own[4] = min(piece.sizeM, rock.own[4]);
    exposed = mat_crystal(rock, p, up, fp, c);
  } else { exposed = matter_of(rock, up); }`;
  const rindCall = hasConchoid
    ? 'if (fabric.rind != NO_ROW) { exposed = conchoid(piece, toRock * piece.offsetM, rock, fabric.rind, fp, exposed); }'
    : '';
  return section.replace('// #place section-rock', rockDispatch).replace('// #place section-rind', rindCall);
}

// source: inclusions.wgsl, a loose bed by itself holds shells and no other hollows
const shellsOnly = `fn inclusions(r: MaterialRow, p: vec3f, fp: f32, base: Matter, porous: f32) -> Matter {
  let fabric = rockFabric(r); let f = shows(fabric.shellM, fp); var m = base;
  if (f > 0.0) {
    let cell = cells3(p / fabric.shellM, r.seed + 41u); let offset = upright(cell.to); let distance = length(offset);
    m = looseShells(r, cell, offset, distance, offset / max(distance, 1e-6), fabric.shellM, fp, porous, f, m);
  }
  m.open *= 1.0 - 0.5 * fabric.voidShare * porous;
  return m;
}`;
function inclusionsWgsl(hasCrystal: boolean, hasLayered: boolean, hasGrains: boolean): string {
  const crystalPart = inclusions.slice(inclusions.indexOf('// #place inclusions-crystal'), inclusions.indexOf('// #place inclusions-layered'));
  const layeredPart = inclusions.slice(inclusions.indexOf('// #place inclusions-layered'), inclusions.indexOf('// #place inclusions-grains'));
  const grainsPart = inclusions.slice(inclusions.indexOf('// #place inclusions-grains'), inclusions.indexOf('// #place inclusions-main'));
  const mainPart = inclusions.slice(inclusions.indexOf('// #place inclusions-main'));
  if (hasGrains && !hasCrystal && !hasLayered) return grainsPart + shellsOnly;
  const callLaths = hasCrystal ? 'if (drawn && !heightOnly) { m = crystalLaths(r, p, fp, m); }' : '';
  const callBedded = hasLayered ? 'if (fabric.grainM > 0.0 && r.family == BEDDED_ROCK) { m = beddedGrains(r, fabric, p, fp, m); }' : '';
  const callShells = hasGrains && hasLayered
    ? `if (r.family == LOOSE_BED) { m = looseShells(r, cell, offset, distance, inward, sizeM, fp, porous, f, m); }
        else { m = limestoneBioclasts(r, cell, offset, distance, inward, sizeM, fp, porous, f, m); }`
    : hasGrains
      ? 'm = looseShells(r, cell, offset, distance, inward, sizeM, fp, porous, f, m);'
      : hasLayered
        ? 'm = limestoneBioclasts(r, cell, offset, distance, inward, sizeM, fp, porous, f, m);'
        : '';
  const poreBlock = `var pitRadius = radius;
        var present = 1.0;
        ${hasCrystal ? `if (drawn) {
          let inTrain = wave3(vec3f(p.x / (4.8 * sizeM), p.y / (1.5 * sizeM), p.z / (2.0 * sizeM)), r.seed + 48u).w > 0.0;
          pitRadius *= select(0.75, 1.18, inTrain) * (0.85 + 0.30 * mr(cell.id, 5));
          present = select(0.0, 1.0, inTrain || mr(cell.id, 6) < 0.12);
        }` : ''}
        let cavity = past_line((pitRadius - distance) * sizeM, fp) * present;
        let sealed = mr(cell.id, 2) * fabric.voidShare < filled;
        fill = mix(fill, select(0.0, cavity, sealed), f);
        let pit = select(cavity, 0.0, sealed);
        m.n = bend(m.n, -inward * pit * f * porous);
        heightM -= max(0.0, pitRadius - distance) * sizeM * f * porous * pit;
        shadow = mix(shadow, pit, f);`;
  const callVoids = callShells
    ? `if (fabric.shellM > 0.0) { ${callShells} } else { ${poreBlock} }`
    : poreBlock;
  return [
    hasCrystal ? crystalPart : '',
    hasLayered ? layeredPart : '',
    hasGrains ? grainsPart : '',
    mainPart
      .replace('// #place call-laths', callLaths)
      .replace('// #place call-bedded', callBedded)
      .replace('// #place call-voids', callVoids),
  ].filter(Boolean).join('\n');
}

// source: families/courses-area.wgsl, a bed whose grains lie all inside the pixel is made of what they and the ground between them are, as wet, and lets in as much sky
const withGrains = unresolved.replace('// #place far-grains', `if (r.family == LOOSE_BED) {
    let far = coursesFar(r);
    let pieces = one_of(r.share, select(3u, 4u, r.form == 4u), 0.0, 0.0);
    m.share = mix(pieces, select(slot(r, 3u), pieces, r.form == 4u), far.x);
    m.open = far.y;
    m.wet = surfaceWeather.x;
  }`);
function sortingWgsl(hasGrains: boolean, hasCrystal: boolean, hasMetal: boolean, hasSawn: boolean): string {
  const lamina = hasCrystal ? sorting.slice(0, sorting.indexOf('// #place sorting-main')) : '';
  const main = sorting.slice(sorting.indexOf('// #place sorting-main'));
  const looseBlock = hasGrains
    ? `if (r.family == LOOSE_BED && m.wet > 0.0 && m.wet < 1.0 && r.piece.y > 0.0) {
    let riseM = 0.5 * r.piece.y;
    // source: OURS, water lies in the gaps and leaves the tops, as much more below the middle height as less above it, so a bed holds what it was given
    let below = 2.0 * past_line(-heightM, 2.0 * max(riseM, fp)) - 1.0;
    m.wet += below * shows(r.piece.x, fp) * 4.0 * m.wet * (1.0 - m.wet) * min(m.wet, 1.0 - m.wet);
  }
  if ((r.flags & SORTED) != 0u && r.own[4] > 0.0) {
    let sorted = min(m.share.x, m.share.y) * rippleSorting;
    m.share += vec4f(-sorted, sorted, 0.0, 0.0);
  }`
    : '';
  const crystalBlock = hasCrystal
    ? `if ((r.flags & VEINS) != 0u && r.share.y > 0.0) {
    var vein = laminaShare(r, pointM, fp);
    if (!heightOnly && r.layers > 0u && r.piece.x > 0.0 && fp < 2.0 * r.piece.x) {
      vein = max(vein, 0.35 * laminaShare(r, pointM - n * min(0.0015, 0.8 * r.piece.x), fp));
    }
    m.share = vec4f(1.0 - vein, vein, 0.0, 0.0);
  }
  if ((r.flags & DRIFTED) != 0u) {
    let drift = patches_of(pointM, r.relief, r.share.y, 0.12, fp, r.seed + 17u);
    m.share = vec4f(1.0 - drift.w, drift.w, 0.0, 0.0);
  }`
    : '';
  const brushedBlock = (hasMetal || hasSawn)
    ? `if ((r.flags & BRUSHED) != 0u) {
    m.n = bend(m.n, bundleSlope.xyz);
    m.rough = sqrt(max(0.0, m.rough * m.rough - bundleSlope.w));
    brushVariance -= bundleSlope.w;
  }`
    : '';
  // source: OURS, loose grains glow by their heat and grow no crust; only rock that was molten does
  const lavaBlock = hasCrystal
    ? `if (!heightOnly && m.kelvin > 650.0 && r.family != LOOSE_BED) {
      // source: Stefan-Boltzmann radiative cooling forms dark ropy basaltic crust plates over incandescent magma fissures
      let cf = shows(0.085, fp);
      if (cf > 0.0) {
        let at = flat_of(pointM, n);
        let rope = wave3(vec3f(at.q.x / 0.11, at.q.y / 0.032, 0.0), r.seed + 91u);
        let crag = wave3(vec3f(at.q / 0.018, 0.0), r.seed + 93u) * shows(0.018, fp);
        let plates = cells2((at.q + vec2f(rope.x * 0.018 + crag.x * 0.004, rope.y * 0.014 + crag.y * 0.004)) / 0.085, r.seed + 92u);
        let hotness = clamp((m.kelvin - 950.0) / 650.0, 0.0, 1.0);
        let fissure = 1.0 - smoothstep(0.0, mix(0.045, 0.145, hotness) * (0.75 + 0.5 * clamp(0.5 + 0.5 * rope.w, 0.0, 1.0)), plates.edge);
        let melt = clamp(max(fissure, (1.0 - smoothstep(0.0, 0.035, abs(rope.w + 0.25 * crag.w))) * 0.45 * hotness), 0.0, 1.0);
        m.kelvin = mix(m.kelvin, m.kelvin * mix(mix(0.58, 0.72, hotness), 1.10, melt) * (0.94 + 0.10 * rope.w), cf);
        m.n = bend(m.n, ((at.u * (rope.x * 0.4 + crag.x * 0.35) + at.v * (rope.y * 0.85 + crag.y * 0.35)) * (1.0 - melt) - (at.u * plates.to.x + at.v * plates.to.y) * (0.55 * fissure)) * cf);
        m.rough = mix_rough(m.rough, 0.28, 0.45 * cf * (1.0 - melt));
        m.shade *= mix(1.0, 0.28 + 0.32 * (0.5 + 0.5 * crag.w), cf * (1.0 - melt));
      }
    }`
    : '';
  return lamina + main
    .replace('// #place sorting-loose', looseBlock)
    .replace('// #place sorting-crystal', crystalBlock)
    .replace('// #place sorting-brushed', brushedBlock)
    .replace('// #place sorting-lava', lavaBlock);
}

function wearInput({ weather }: SurfaceFamily) {
  if (!weather) return 'wornCause(source, weather, pointM, fp)';
  return weather === 'weather' ? weather : weather + '(source, pointM, fp, weather)';
}

// source: ground-rows.ts groundRows, every bed of grains on the ground has its layers and a ground between its pieces, so no pixel asks for them
const GRAINS_ALONE: readonly (readonly [string | RegExp, string])[] = [
  [/^ *if \(r\.layers == 0u\) \{ return [^}]*\}\n/gm, ''], [/r\.layers > 0u && /g, ''], [/select\((?:0\.0|2\.0 \/ 3\.0), (.*), r\.layers > 0u\)/g, '($1)'],
  ['select(3u, 4u, r.form == 4u)', '3u'], ['select(slot(r, 3u), pieces, r.form == 4u)', 'slot(r, 3u)'],
  [/^ *let loose = .*\n/m, ''], [/ && !loose/g, ''], ['select(3u, 4u, loose)', '3u'], ['select(slot(r, 3u), mean, loose)', 'slot(r, 3u)'],
  [/^ *if \(observed && r\.family != LOOSE_BED\) .*\n/m, ''], [/^ *if \(r\.family != LOOSE_BED \|\| r\.layers == 0u\) .*\n/m, ''], [/^ *if \(r\.family == 0u\) \{ return m; \}\n/m, ''], [/r\.family == LOOSE_BED && /g, ''],
  [/^ *if \(r\.family == LOOSE_BED\) \{\n( *let far = coursesFar\(r\);\n(?: +.*\n)*?)  \}\n/m, '$1'],
  [/^ *let ownMean = .*\n/m, ''], ['ownMean || ', ''],
  [/^ *if \(recipe\.family == LOOSE_BED && recipe\.layers > 0u\) \{\n((?: {4}.*\n)+?) {2}\}\n/m, '$1'],
  [/^ *m\.share = one_of\(r\.share, 4u - .*\n/m, ''], [/^ *let grains = f32\(r\.family == LOOSE_BED\);\n/m, ''], [/(let widthM = mix\(0\.3, r\.own\[6\], )grains \* /, '$1'], [/^ *if \(recipe\.family == 0u && .*\n/m, ''],
  [/select\((mix\(0\.06, 0\.35, surfaceOptics\.thinShare\)), 0\.35, r\.family == CRYSTAL_ROCK \|\| r\.family == ICE_BED\)/, '$1'],
  [/ *switch r\.family \{\n *case \d+u: \{ (return mat_grains\(.*;) \}\n *default: .*\n *\}\n/, '  $1\n'],
];
// source: skins.ts, only brushed and sawn metal writes these two, so elsewhere they stay at nothing
const unbrushed = (code: string) => code
  .replace(/^ *(?:var<private> (?:brushVariance|bundleSlope): |(?:brushVariance|bundleSlope) = |let \w+ = (?:brushVariance|bundleSlope);).*\n/gm, '').replaceAll(' brushVariance = 0.0; bundleSlope = vec4f(0.0);', '').replaceAll('r * r - brushVariance', 'r * r');
const layeredGrains = (code: string) => GRAINS_ALONE.reduce((text, [from, to]) => {
  const next = typeof from === 'string' ? text.replace(from, () => to) : text.replace(from, to);
  return next === text ? broken(`Say anew what a shader of grains alone leaves out: ${from}`) : next;
}, code);

export function matterCode(families: readonly SurfaceFamily[] = FAMILIES, only?: ReadonlySet<string>, options: MatterCodeOptions = {}): string {
  const { detail = 'near', extras = true, mixed = true, read = true } = options;
  const header = `${rgbStuffsWgsl()}
const DEPTH_BIT = ${DEPTH_BIT}u;
const LOOSE_STEP = ${LOOSE_STEP}u;
const LAYER_COUNT = ${LAYER_WORDS / 4}u;
const MIN_LAYER_M = ${MIN_LAYER_M};
const LAYER_LOG_RANGE = ${LAYER_LOG_RANGE};
const RIDGES = ${arrangements.indexOf('ridges')}.0;
const LOOSE_BED = ${family('grains')}u;
const BEDDED_ROCK = ${family('layered')}u;
const CRYSTAL_ROCK = ${family('crystal')}u;
const ICE_BED = ${family('ice')}u;
const COAT_BED = ${family('coat')}u;
const LEAF_BED = ${family('leaf')}u;
const COURSES_BED = ${family('courses')}u;
${Object.entries(exposureForms).map(([name, flag]) => 'const ' + name.toUpperCase() + ' = ' + flag + 'u;').join('\n')}`;

  if (detail === 'far') {
    return `${header}
${baseWgsl(read, extras)}
${reachableShader(latticeWgsl, ['lattice_material'])}
${lawsFarWgsl()}
${patternFarWgsl()}
${extras ? lightWrapper(true, true, true, !!(options.soil ?? true)) : surfaceLightWgsl(false, true, true, !!(options.soil ?? true))}
${surroundings}
${contactFarWgsl()}
${coat}
${feature}
${coursesArea}
${withGrains}
${farMatterBody}`;
  }

  const takes = (f: SurfaceFamily, i: number) => !only ? true : (only.has(f.id) || (i === 0 && only.has('plain')));
  const has = (id: string) => !only || only.has(id);
  const hasGrains = has('grains');
  const hasCrystal = has('crystal');
  const hasLayered = has('layered');
  const hasIce = has('ice');
  const hasCourses = has('courses');
  const hasCoat = has('coat');
  const hasMetal = has('metal');
  const hasSawn = has('sawn');
  const hasPlain = has('plain');
  const hasSection = hasGrains || hasCourses;
  const hasRock = hasCrystal || hasLayered;
  const hasConchoid = hasSection && hasCrystal;
  const hasInclusions = hasGrains || hasCrystal || hasLayered || hasIce;
  const hasCracks = hasIce || hasCoat;
  const hasScratches = hasMetal || hasCoat || hasSawn || hasPlain || (hasSection && hasRock);
  const hasCells3 = hasCrystal || hasLayered || hasIce || hasGrains || hasCourses || hasCoat;
  const hasThin = hasPlain || has('leaf') || hasCoat || hasIce;
  const hasBrushed = hasMetal || hasSawn;
  const hasGrainContact = hasGrains || hasCourses || mixed || extras || !!options.groundTrace;

  const code = `${header}
${baseWgsl(read, extras)}
${extras ? latticeWgsl : reachableShader(latticeWgsl, hasRock || hasGrains || options.groundTrace ? ['lattice_material', 'lattice_terrain', ...options.groundTrace ? ['lattice_weather'] : []] : ['lattice_material'])}
${lawsNearWgsl(hasGrains, hasCells3)}
${pattern}
${hasGrains ? ripples : ''}
${hasScratches ? scratches : ''}
${hasConchoid ? reachableShader(numbersWgsl, ['log_one_plus']) + conchoid : ''}
${hasSection ? sectionWgsl(hasLayered, hasCrystal, hasConchoid) : ''}
${hasInclusions ? inclusionsWgsl(hasCrystal, hasLayered, hasGrains) : ''}
${hasRock || hasGrains ? terrain : ''}
${hasRock ? joints.replace('// #place cooling-joints',
  options.columnar === false ? '' : 'if (columnar) { hit = hexColumns(p, jL, 1.0 - abs(n.z), r.seed + 40u, 0.72); } else') : ''}
${hasGrains ? fracture : ''}
${hasCracks ? cracks : ''}
${families.filter(takes).map(f => { const own = options.layered && f.id === 'grains' ? withoutBlocks(f.wgsl, 'unvaried-if', 'unvaried', 'unspaced', ...options.soil === 'alone' ? ['fallen-pieces', 'fallen-made', 'fallen-slopes'] : []) : f.wgsl; return hasRock ? own.trim() : own.trim().replace('throughRock(section, m, at, n, fp, c)', 'm'); }).join('\n')}
${ageWgslFor({ moss: !only || hasGrains, sediment: !only || hasGrains || hasPlain, streaks: !only || hasLayered || hasCrystal || hasCourses || hasCoat || hasMetal, pattern: !only || hasCourses || hasCoat || hasMetal || hasSawn, metal: hasMetal || hasSawn || hasCoat })}
${hasGrains || mixed || extras ? 'var<private> rippleSorting: f32;' : ''}
fn mat_young(source: MaterialRow, pointM: vec3f, n: vec3f, fp: f32, weather: Cause) -> Matter {
  let r = arranged(source, pointM, fp);
  let p = piecePosition(repeatLayer(source, 0u), pointM, fp, r.seed + 40u);
  heightM = 0.0;
  ${hasGrains ? 'rippleSorting = 0.0;' : ''}
  ${hasGrainContact ? 'grainRank = -1.0; grainGap = 1.0; grainSizeM = 0.0;' : ''}
  brushVariance = 0.0;
  bundleSlope = vec4f(0.0);
  if (!heightOnly) {
    surfaceOptics = SurfaceOptics(0.0, 0.0, vec3f(0.0), 0.0, 0.0, 0.0, 0.0, vec3f(0.0), n, 0.0, 0.0);
  }
  switch r.family {
${families.map((f, i) => i && takes(f, i) ? `    case ${i}u: { return mat_${f.id}(r, p, n, fp, ${wearInput(f)}); }` : '').filter(Boolean).join('\n')}
    default: { return ${hasPlain ? `mat_${families[0]!.id}(r, p, n, fp, ${wearInput(families[0]!)})` : 'matter_of(r, n)'}; }
  }
}
fn mat_at(row: u32, p: vec3f, n: vec3f, fp: f32, cause: Cause) -> Matter {
  let r = unpack_material(row);
  return mat_aged(r, mat_young(r, p, n, fp, cause), p, fp, cause);
}
${contactNearWgsl(mixed, hasGrainContact)}
${options.unresolved ? feature + '\n' : ''}${options.unresolved ? hasGrains ? withGrains : hasGrainContact ? unresolved : unresolved.replace('grainRank = -1.0; grainGap = 1.0; grainSizeM = 0.0; ', '') : ''}
${lightWrapper(extras, hasThin, hasGrains, !!(options.soil ?? true))}
${surroundings}
${reliefNearWgsl(extras || mixed, hasGrains, hasBrushed)}
${coat}
${sortingWgsl(hasGrains, hasCrystal, hasMetal, hasSawn)}`;
  const kept = hasBrushed ? code : unbrushed(code);
  return options.layered && hasGrains && !hasRock && !hasCourses ? layeredGrains(kept) : kept;
}
