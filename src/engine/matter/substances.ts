/**
 * Every substance of the engine, once. A row number is a place in this list: add at the end, never reorder.
 *
 * NONE OF THESE IS MEASURED HERE. The visible values of minerals, lichen and moss are those of cloud/ground-close (src/kinds.rs), those of
 * made things of cloud/spacecraft (src/mats.rs), both typed by their authors from memory of library spectra; the six of the land come from
 * body/land/spectra.ts. The rest, and everything past 0.7 um, is from memory too (PRIOR). Thermal inertia: brick, granite, ice, dry sand,
 * iron and steel fall in the ranges of common tables; others are PRIOR. The sites of the spectral libraries could not be reached from the
 * machine this was made on; docs/objects/materials.md lists what to replace first.
 */
import { SUBSTANCES as LAND, reflectance } from '../../photometric/body/land/spectra';
import type { Substance } from './types';

const UM = [0.35, 0.45, 0.55, 0.65, 0.86, 1.25, 1.65, 2.2, 10.6];
const LAND_UM = [0.35, 0.42, 0.48, 0.55, 0.62, 0.68, 0.75, 0.86, 1.03, 1.25, 1.65, 2.2, 5];
const CLOSE = 'cloud/ground-close src/kinds.rs in the visible, typed from memory there; the rest PRIOR', CRAFT = 'cloud/spacecraft src/mats.rs, typed from memory there', PRIOR = 'PRIOR: from memory of published ranges';
const one = (id: string, source: string, sent: number[], index: number, inertia: number, more: Partial<Substance> = {}): Substance => ({ id, um: UM, sent, index, inertia, source, measured: false, ...more });
/** Opaque as a film `um` thick: three free paths. */
const film = (um: number): Partial<Substance> => ({ scatterPerM: 1.5e6 / um });
const metal = (id: string, n: number[], k: number[], inertia: number): Substance => ({ id, um: [0.45, 0.55, 0.65, 0.86, 1.25, 2.2, 10.6], sent: [0], metal: { n, k }, index: 1, inertia, source: 'PRIOR: complex index from memory of handbook tables', measured: false });

export const SUBSTANCES: readonly Substance[] = [
  { id: 'grey', um: [0.1], sent: [0.2], index: 1.5, inertia: 1000, source: 'Made up: one even grey for things without a material yet.', measured: false },
  ...(Object.keys(LAND) as (keyof typeof LAND)[]).map((id): Substance => ({ id, um: LAND_UM, sent: LAND_UM.map(x => reflectance(id, x)), index: 1.5, inertia: LAND[id].rock ? 2200 : 350, source: 'body/land/spectra.ts, which says that it is from memory', measured: false })),
  // Minerals and earths.
  one('quartz', CLOSE, [.38, .42, .44, .45, .47, .48, .48, .46, .2], 1.54, 2500, { scatterPerM: 4000 }),
  one('orthoclase', CLOSE, [.30, .42, .52, .60, .63, .65, .66, .62, .06], 1.52, 2300),
  one('albite', CLOSE, [.50, .60, .64, .65, .67, .68, .68, .64, .06], 1.53, 2300),
  one('biotite', CLOSE, [.033, .037, .044, .050, .060, .08, .12, .10, .07], 1.6, 1900),
  one('calcite', CLOSE, [.62, .74, .80, .83, .85, .85, .84, .74, .05], 1.6, 2300, { scatterPerM: 3000 }),
  one('illite', CLOSE, [.16, .25, .35, .40, .45, .50, .52, .40, .05], 1.56, 1500),
  one('goethite', CLOSE, [.035, .055, .200, .330, .36, .48, .55, .50, .06], 2.2, 2000),
  one('haematite', CLOSE, [.028, .032, .060, .215, .25, .45, .55, .55, .08], 2.7, 2000),
  one('humus', CLOSE, [.016, .021, .031, .050, .11, .20, .25, .22, .04], 1.5, 700),
  one('flint', PRIOR, [.07, .10, .115, .125, .14, .16, .17, .16, .15], 1.54, 2300),
  one('beach sand', PRIOR, [.10, .20, .29, .37, .43, .48, .50, .44, .05], 1.53, 600),
  // Water, frozen. Past 1 um ice takes light in; how much depends on the size of its grains.
  one('fine snow', PRIOR, [.96, .975, .97, .95, .88, .60, .14, .13, .01], 1.31, 300, { scatterPerM: 6000 }),
  one('old snow', PRIOR, [.90, .92, .90, .85, .70, .30, .04, .04, .01], 1.31, 600, { scatterPerM: 1500 }),
  one('bubbly ice', PRIOR, [.62, .66, .60, .44, .22, .03, .02, .01, .01], 1.31, 2000, { scatterPerM: 60 }),
  one('clear ice', PRIOR, [.14, .17, .11, .035, .01, .005, .005, .005, .01], 1.31, 2100, { scatterPerM: 2 }),
  // Laid and put on.
  one('burnt clay', CRAFT, [.05, .075, .125, .27, .35, .40, .38, .35, .07], 1.55, 1200),
  one('hard burnt clay', PRIOR, [.04, .055, .080, .15, .20, .26, .27, .25, .08], 1.6, 1500),
  one('lime mortar', PRIOR, [.30, .42, .49, .54, .58, .60, .58, .48, .06], 1.55, 1100),
  one('lime plaster', PRIOR, [.45, .66, .74, .78, .81, .80, .76, .60, .06], 1.55, 900),
  one('ochre wash', PRIOR, [.16, .27, .50, .63, .64, .68, .68, .55, .06], 1.55, 900),
  // Wood.
  one('early wood', PRIOR, [.12, .27, .42, .53, .66, .66, .45, .30, .06], 1.53, 400),
  one('late wood', PRIOR, [.05, .12, .22, .33, .50, .55, .38, .25, .06], 1.53, 600),
  one('knot wood', PRIOR, [.03, .065, .12, .20, .38, .48, .34, .22, .06], 1.53, 700),
  one('grey wood', PRIOR, [.13, .21, .25, .28, .36, .42, .34, .24, .06], 1.5, 400, film(100)),
  // Metal and what covers it.
  metal('iron', [2.45, 2.90, 2.90, 3.05, 3.2, 3.9, 6.5], [2.75, 3.00, 3.20, 3.90, 4.9, 7.6, 32], 15900),
  metal('aluminium', [.62, .96, 1.47, 2.6, 1.2, 2.4, 26], [5.47, 6.69, 7.80, 8.4, 11.8, 21, 105], 23700),
  metal('copper', [1.15, 1.02, .21, .25, .36, 1.0, 13], [2.45, 2.59, 3.65, 5.6, 8.3, 15, 69], 36900),
  metal('gold', [1.43, .37, .16, .17, .38, 1.3, 12.5], [1.85, 2.65, 3.45, 5.3, 8.2, 15, 70], 27000),
  one('mill scale', PRIOR, [.045, .052, .056, .060, .07, .10, .13, .16, .25], 2.4, 3500),
  one('rust', PRIOR, [.025, .036, .075, .20, .30, .45, .52, .50, .08], 2.0, 1500, film(60)),
  one('copper green', PRIOR, [.10, .24, .33, .20, .12, .20, .30, .22, .08], 1.8, 1500, film(40)),
  one('white paint', CRAFT, [.12, .75, .82, .84, .85, .80, .72, .50, .09], 1.5, 700),
  one('grey primer', PRIOR, [.12, .25, .27, .27, .28, .28, .27, .24, .08], 1.5, 700),
  one('red lead', CRAFT, [.03, .05, .065, .26, .33, .33, .30, .25, .08], 1.9, 700),
  // What lands and grows on things.
  one('dirt', PRIOR, [.05, .07, .09, .115, .16, .21, .23, .22, .05], 1.5, 400, film(80)),
  one('grey lichen', CLOSE, [.14, .21, .31, .31, .45, .50, .40, .28, .03], 1.5, 300, film(400)),
  one('orange lichen', CLOSE, [.03, .045, .26, .48, .55, .55, .42, .28, .03], 1.5, 300, film(400)),
  one('moss', CLOSE, [.016, .022, .072, .040, .35, .33, .16, .07, .02], 1.45, 500, film(4000)),
  // Leaves.
  one('leaf tissue', CRAFT, [.030, .034, .100, .042, .46, .43, .27, .11, .03], 1.45, 600, { scatterPerM: 12000, lossPerM: [9000, 9000, 2600, 7000, 60, 200, 900, 3000, 50000] }),
  one('leaf vein', PRIOR, [.07, .14, .25, .19, .48, .44, .28, .13, .03], 1.45, 700, { scatterPerM: 9000 }),
  one('dead leaf', PRIOR, [.035, .055, .115, .21, .42, .52, .45, .30, .05], 1.5, 300),
  // Added for the second list of kinds.
  one('slate', PRIOR, [.060, .070, .078, .080, .09, .11, .13, .12, .08], 1.6, 2000),
  one('cement', PRIOR, [.16, .24, .29, .32, .35, .37, .36, .30, .06], 1.55, 1400),
  one('bitumen', PRIOR, [.030, .034, .038, .043, .055, .07, .08, .075, .05], 1.6, 900),
  one('white glaze', PRIOR, [.40, .68, .75, .77, .78, .76, .72, .60, .08], 1.52, 1500),
  one('blue glaze', PRIOR, [.12, .30, .13, .05, .30, .30, .28, .22, .08], 1.52, 1500),
  one('black glazed silica', CRAFT, [.035, .036, .037, .038, .045, .055, .065, .08, .12], 1.5, 60),
  one('salt', CLOSE, [.68, .77, .80, .81, .82, .80, .74, .68, .10], 1.54, 1500, { scatterPerM: 800 }),
  one('dry mud', PRIOR, [.12, .19, .27, .34, .41, .47, .48, .40, .05], 1.55, 700),
  one('green paint', PRIOR, [.03, .045, .085, .050, .20, .30, .28, .22, .09], 1.5, 700),
];

const rows = new Map(SUBSTANCES.map((s, i) => [s.id, i]));
if (rows.size !== SUBSTANCES.length) throw new Error('Two substances of one name');
export function substance(id: string): number {
  const row = rows.get(id);
  if (row === undefined) throw new Error(`No substance '${id}'`);
  return row;
}
