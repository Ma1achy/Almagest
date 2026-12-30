import { cracks } from '../../simulate/matter/families/cracks';
import scratches from '../../simulate/matter/families/scratches.wgsl?raw';
import inclusions from '../../simulate/matter/families/inclusions.wgsl?raw';
import section from '../../simulate/matter/families/section.wgsl?raw';
import fracture from '../../simulate/matter/families/fracture.wgsl?raw';
import ripples from '../../simulate/matter/families/ripples.wgsl?raw';
import { LAYER_WORDS } from './layers';
import pattern from '../../simulate/matter/families/pattern.wgsl?raw';
import { exposureForms } from '../../simulate/matter/mixture';
import sorting from '../../simulate/matter/families/sorting.wgsl?raw';
import { DEPTH_BIT, MIN_LAYER_M, LAYER_LOG_RANGE } from './row';
import latticeWgsl from '../../../core/random/lattice.wgsl?raw';
import matterWgsl from './base.wgsl?raw';
import lightWgsl from './light/pass.wgsl?raw';
import airlessWgsl from './airless-law.wgsl?raw';
import { ageWgsl, aged } from '../../simulate/matter/age';
import { lawsWgsl } from '../../simulate/matter/laws';
import contact from './contact.wgsl?raw';
import relief from './relief.wgsl?raw';
import surroundings from './light/surroundings.wgsl?raw';
import { FAMILIES, family } from '../../simulate/matter/families/index';
import { type Cause, type Family, type Matter, type MaterialRow, type Vector3 } from '../../../core/physics/matter/types';

export function matterCode(families: readonly Family[] = FAMILIES, only?: ReadonlySet<string>): string {
  const takes = (f: Family, i: number) => !i || !only || only.has(f.id);
  return `const DEPTH_BIT = ${DEPTH_BIT}u;
const LAYER_COUNT = ${LAYER_WORDS / 4}u;
const MIN_LAYER_M = ${MIN_LAYER_M};
const LAYER_LOG_RANGE = ${LAYER_LOG_RANGE};
${matterWgsl}
${latticeWgsl}
${lawsWgsl}
${pattern}
${ripples}
const LOOSE_BED = ${family('grains')}u;
const BEDDED_ROCK = ${family('layered')}u;
const CRYSTAL_ROCK = ${family('crystal')}u;
const ICE_BED = ${family('ice')}u;
const COAT_BED = ${family('coat')}u;
${scratches}
${section}
${inclusions}
${fracture}
${cracks}
${families.filter(takes).map(f => f.wgsl.trim()).join('\n')}
${ageWgsl}
var<private> rippleSorting: f32;
fn mat_young(source: MaterialRow, pointM: vec3f, n: vec3f, fp: f32, weather: Cause) -> Matter {
  let r = arranged(source, pointM, fp);
  let p = piecePosition(repeatLayer(source, 0u), pointM, fp, r.seed + 40u);
  let needsAge = r.family != CRYSTAL_ROCK && r.family != BEDDED_ROCK && r.family != ICE_BED
    && !(r.family == COAT_BED && r.form >= 2u) && !(heightOnly && r.family == LOOSE_BED);
  var cause = weather;
  if (needsAge) { cause = wornCause(source, weather, pointM, fp); }
  heightM = 0.0;
  rippleSorting = 0.0;
  grainRank = -1.0;
  grainGap = 1.0;
  grainSizeM = 0.0;
  brushVariance = 0.0;
  bundleSlope = vec4f(0.0);
  if (!heightOnly) {
    surfaceOptics = SurfaceOptics(0.0, 0.0, vec3f(0.0), 0.0, 0.0, 0.0, 0.0, vec3f(0.0), n, 0.0);
  }
  switch r.family {
${families.map((f, i) => i && takes(f, i) ? `    case ${i}u: { return mat_${f.id}(r, p, n, fp, cause); }` : '').filter(Boolean).join('\n')}
    default: { return mat_${families[0]!.id}(r, p, n, fp, cause); }
  }
}
// p: metres, on the item at rest; fp: metres a pixel covers there.
fn mat_at(row: u32, p: vec3f, n: vec3f, fp: f32, cause: Cause) -> Matter {
  let r = unpack_material(row);
  return mat_aged(r, mat_young(r, p, n, fp, cause), p, fp, cause);
}
${contact}
${airlessWgsl}${lightWgsl}
${surroundings}
${relief}
${Object.entries(exposureForms).map(([name, flag]) => 'const ' + name.toUpperCase() + ' = ' + flag + 'u;').join('\n')}
${sorting}`;
}

export const matterAt = (r: MaterialRow, p: Vector3, n: Vector3, fp: number, c: Cause, families: readonly Family[] = FAMILIES): Matter =>
  aged(r, (families[r.family] ?? families[0]!).twin(r, p, n, fp, c), p, fp, c);
