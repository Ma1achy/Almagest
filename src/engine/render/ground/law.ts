import lattice from '../../../core/random/lattice.wgsl?raw';
import noise from '../../../makers/land/terrain/rock-look/solid/noise.wgsl?raw';
import { EAST, NORTH, PLACE } from '../../../makers/land/terrain/landforms/scene';
import { heard } from '../../../core/workers/spawn';
import { lawShares, seesLaws } from '../../../makers/land/terrain/patterns/sight';
import { paintIn } from '../../../core/physics/matter/substances/paint';
import type { Bands } from '../../../core/physics/light/emission/bands';
import { GROUND_CELL_M } from '../matter/surface/soil';
import skin from './law.wgsl?raw';
import painted from './painted.wgsl?raw';
import film from './film.wgsl?raw';

// source: relief.ts setPaint, the pages of a place without a law on the chip hold what its maker gives each texel
export const PAINTED = 'painted';

export interface GroundLaw { readonly id: string; readonly radiusM: number; readonly painted?: true }
const written = import.meta.glob<string>('../../../makers/land/terrain/patterns/chip/*.wgsl', { query: '?raw', import: 'default' });
const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1, -'.wgsl'.length);
const files = new Map(Object.entries(written).map(([path, open]) => [nameOf(path), open]));
const texts = new Map<string, string | 'coming'>();

/** The chip's side of a law, once it has come; whoever asks is woken then. */
export function lawText(id: string, wake: () => void): string | undefined {
  if (id === PAINTED) return painted;
  const had = texts.get(id);
  if (had) return had === 'coming' ? undefined : had;
  const open = files.get(id);
  if (!open) return undefined;
  texts.set(id, 'coming');
  heard(open().then(text => { texts.set(id, text); wake(); }), 'Loading the law of ' + id);
  return undefined;
}

const vec = (v: readonly number[], kind = 'f') => `vec3${kind}(${v.map(x => kind === 'f' ? Math.fround(x).toPrecision(9) : String(x)).join(', ')})`;

export { seesLaws };
export const lawFor = (law: GroundLaw): GroundLaw | undefined => files.has(law.id) ? law : law.painted ? { ...law, id: PAINTED } : undefined;

const channelCode = (shares: readonly (readonly number[])[]) => `const LAW_CHANNELS = array<vec3f, 3>(${shares.map(row => vec(row)).join(', ')});
fn lawChannels(sent: vec3f) -> vec3f {
  return clamp(vec3f(dot(LAW_CHANNELS[0], sent), dot(LAW_CHANNELS[1], sent), dot(LAW_CHANNELS[2], sent)), vec3f(0.0), vec3f(1.0));
}`;

export function lawCode(text: string, { id, radiusM }: GroundLaw, bands: Bands) {
  if (id === PAINTED) return [channelCode(lawShares(bands, um => paintIn(um))), film, text].join('\n');
  const middleM = PLACE.map(x => x * radiusM), cell = middleM.map(x => Math.round(x / GROUND_CELL_M));
  // the materials of a pixel bring a lattice of their own, of which only a part may be left
  return [lattice, noise.replace(/^\/\/ #import.*$/m, ''), `const LAW_RADIUS_M = ${radiusM.toFixed(1)};
const LAW_CELL = ${vec(cell, 'i')};
const LAW_REST = ${vec(middleM.map((x, i) => x - cell[i]! * GROUND_CELL_M))};
const LAW_EAST = ${vec(EAST)};
const LAW_NORTH = ${vec(NORTH)};`, channelCode(lawShares(bands)), text, film, skin].join('\n').replaceAll('lattice_', 'law_lattice_');
}
