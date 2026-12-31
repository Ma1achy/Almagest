import lattice from '../../../core/random/lattice.wgsl?raw';
import noise from '../../../makers/land/terrain/rock-look/solid/noise.wgsl?raw';
import { EAST, NORTH, PLACE } from '../../../makers/land/terrain/landforms/scene';
import { substance } from '../../../core/physics/matter/substances/index';
import { heard } from '../../../core/workers/spawn';
import type { Bands } from '../../../core/physics/light/emission/bands';
import { GROUND_CELL_M } from '../matter/surface/soil';
import skin from './law.wgsl?raw';
import painted from './painted.wgsl?raw';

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

// source: the eye's range; the laws give colours as an eye sees them, and beyond them the soils' own spectra answer
const EYE_UM = [.38, .75] as const;
export const seesLaws = ({ channels, z }: Bands) => channels.every(channel => channel.every(([um, weight]) => !weight || um / (1 + z) > EYE_UM[0] && um / (1 + z) < EYE_UM[1]));

const vec = (v: readonly number[], kind = 'f') => `vec3${kind}(${v.map(x => kind === 'f' ? Math.fround(x).toPrecision(9) : String(x)).join(', ')})`;

export const lawFor = (law: GroundLaw): GroundLaw | undefined => files.has(law.id) ? law : law.painted ? { ...law, id: PAINTED } : undefined;

// source: core/physics/matter/substances/paint.ts, a maker names a colour in three bands; what it sends back in those of the picture
// is a mixture of three stuffs, each of which sends back one of the three
const PAINT_SENT = `fn paintSent(rgb: vec3f) -> vec3f {
  return ${[1, 2, 3].map((k, i) => `rgb[${i}] * substance_row(${substance('maker colour ' + k)}u).sent`).join(' + ')};
}
`;

export function lawCode(text: string, { id, radiusM }: GroundLaw) {
  if (id === PAINTED) return PAINT_SENT + text;
  const middleM = PLACE.map(x => x * radiusM), cell = middleM.map(x => Math.round(x / GROUND_CELL_M));
  // the materials of a pixel bring a lattice of their own, of which only a part may be left
  return [PAINT_SENT, lattice, noise.replace(/^\/\/ #import.*$/m, ''), `const LAW_RADIUS_M = ${radiusM.toFixed(1)};
const LAW_CELL = ${vec(cell, 'i')};
const LAW_REST = ${vec(middleM.map((x, i) => x - cell[i]! * GROUND_CELL_M))};
const LAW_EAST = ${vec(EAST)};
const LAW_NORTH = ${vec(NORTH)};`, text, skin].join('\n').replaceAll('lattice_', 'law_lattice_');
}
