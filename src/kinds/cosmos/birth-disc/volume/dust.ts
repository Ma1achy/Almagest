import type { FileFault } from '../../../../core/loading/held-file';
import { succeeded, type Result } from '../../../../core/result';
import { birthParameter, type Birth, type Cells } from '../../../../makers/cosmos/discs/planet-forming-disc';
import { MIDDLE_K, SKIN_K, type Rim } from '../../../../universe/births/grains';
import type { Belts } from '../../../../universe/systems/discs/belts';
import type { FieldDisc } from '../../../../universe/systems/discs/field';
import { fieldRowNumbers, rowOf, sandOf, sceneNumbers, spreadNumbers, spreadRowOf, type DiscRow } from '../core';
import { optics, sizes, small, type Grains } from '../optics';
import { solvedFlow } from './flows';
import { reachAu } from './winds';

export type Dust = Birth | FieldDisc | Belts;
export const isBirth = (dust: Dust): dust is Birth => 'kind' in dust;

// source: OURS, some eight megabytes: a scale height of dust is four rows, a gap of a tenth of its radius two rings
export const CELLS_HELD: Cells = { shape: [160, 48, 128], octaves: 4, by: [8, 3, 8] };
// source: OURS, twice as much: the wake of a planet is wound as tight as a twentieth of its radius, and five cells lie across it as it goes round
const FLOW_CELLS: Cells = { shape: [224, 48, 192], octaves: 4, by: [8, 3, 8] };
// source: OURS, a third more: the gaps of field.json are as narrow as a thirtieth of their radius, from a tenth of an au to some four thousand
const FIELD_CELLS: Cells = { shape: [256, 48, 96], octaves: 0, by: [8, 3, 8] };
// source: OURS, a belt of belts.ts is from a fiftieth as high as it is far and a tenth as wide, so its rows lie a seventieth apart and its rings a thirtieth
const BELT_CELLS: Cells = { shape: [192, 96, 96], octaves: 0, by: [8, 8, 8] };

// source: OURS, a ray takes its short steps as far out as the dust thins by exp(-11), three radii of a disc with the edge of planet-discs-2/volume.py
const ENDS_AT = 11.2;
const LEAST_K = 11;
// source: MEASURED on the disc of seed 23, see disc.wgsl
const THIN = 3e-5;
// source: OURS, as far past the end of the old record as the light of the star is still seen on the cloud
const CLOUD = 2.5;
// source: field.py, where its numbers stand
const FIELD = { bend: 2, power: 3, inner: 4, outer: 20 } as const;

// source: photoreal/tools/objects/discs-systems/belts.py: light is sent on by .45, in three lobes of .62, .28 and .10 that lean by .72, .20 and -.30; the two weaker ones are taken together. Grains shine as 1 / (1 + (um / 60)^.9)
const SENT = .45, AHEAD = .62, LEANS = .72, LEANS_LESS = (.28 * .2 - .1 * .3) / .38;
const beltGrains = (um: number): readonly [Grains, Grains] => [[(1 - SENT) / (1 + (um / 60) ** .9), SENT * AHEAD, LEANS], [0, SENT * (1 - AHEAD), LEANS_LESS]];
// source: belts.py, a grain in the open at one au from the sun
const OPEN_K = 278.3;

/** Its rows, and the sheet of its largest grains where the record has one apart. */
export interface LaidRows { readonly at: (j: number, radii: number, scale: number) => DiscRow; readonly sand?: () => Uint16Array<ArrayBuffer> }
/** What the one march has to know of a disc, however its record tells it. */
export interface LaidDust {
  readonly cells: Cells;
  readonly r0: number;
  readonly rmax: number;
  readonly reachAu: number;
  readonly shortAu: number;
  readonly scattersAgain: boolean;
  readonly second: boolean;
  readonly star: { readonly lum: number; readonly teff: number; readonly rim?: Rim };
  readonly heat: readonly [skinK: number, middleK: number, leastK: number, thinDepth: number];
  readonly grains: (um: number) => readonly [Grains, Grains];
  readonly rows: () => Promise<Result<LaidRows, FileFault>>;
}

function laidBirth(birth: Birth): LaidDust {
  const power = (birth.lum * (1 + (birth.rim?.share ?? 0))) ** .25, cells = birth.flow ? FLOW_CELLS : CELLS_HELD;
  return { cells, r0: birth.r0, rmax: birth.rmax, reachAu: reachAu(birth), shortAu: birthParameter(birth, 'rd') * ENDS_AT ** (1 / birthParameter(birth, 'taper')), scattersAgain: true, second: !!birth.second, star: birth,
    heat: [SKIN_K * power, MIDDLE_K * power, LEAST_K, THIN], grains: optics,
    rows: async () => {
      const flow = birth.flow ? await solvedFlow(birth.flow) : succeeded(null);
      if (!flow.ok) return flow;
      const numbers = sceneNumbers(birth, cells, flow.value);
      return succeeded({ at: (j, radii, scale) => rowOf(numbers, j, radii, scale, cells.by, cells.shape[2]), sand: () => sandOf(numbers) });
    } };
}
function laidField(field: FieldDisc): LaidDust {
  const at = (name: keyof typeof FIELD) => field.p[FIELD[name]]!, r0 = .75 * at('inner'), rmax = CLOUD * at('outer'), power = field.lum ** .25, cells = FIELD_CELLS;
  return { cells, r0, rmax, reachAu: rmax, shortAu: Math.min(rmax, at('bend') * ENDS_AT ** (1 / (2 - at('power')))), scattersAgain: true, second: false, star: field,
    heat: [SKIN_K * power, MIDDLE_K * power, LEAST_K, THIN], grains: um => [small(um), sizes(um, 1000)],
    rows: async () => { const numbers = spreadNumbers(r0, rmax, cells, []), law = fieldRowNumbers(field); return succeeded({ at: (j, radii, scale) => spreadRowOf(numbers, j, radii, scale, cells, law) }); } };
}
function laidBelts(belts: Belts): LaidDust {
  const all = belts.belts, fan = all.some(b => b[14]), r0 = Math.min(...all.map(b => b[14] ? b[13]! : .5 * (b[13]! || .6 * b[0]!))), rmax = 6 * Math.max(...all.map(b => b[0]!)), densest = all.reduce((a, b) => b[7]! > a[7]! ? b : a), cells = BELT_CELLS;
  // source: OURS, the march cools its grains as r^-.42 and a grain in the open cools as r^-.5: they agree at the densest belt
  return { cells, r0, rmax, reachAu: rmax, shortAu: rmax, scattersAgain: false, second: false, star: belts, heat: [OPEN_K * belts.lum ** .25 * densest[0]! ** -.08, 0, 3, (fan ? .1 : .02) * densest[7]!], grains: beltGrains,
    rows: async () => { const numbers = spreadNumbers(r0, rmax, cells, all); return succeeded({ at: (j, radii, scale) => spreadRowOf(numbers, j, radii, scale, cells) }); } };
}
export const laidOf = (dust: Dust): LaidDust => isBirth(dust) ? laidBirth(dust) : 'belts' in dust ? laidBelts(dust) : laidField(dust);
