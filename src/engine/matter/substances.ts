/**
 * Every substance of the engine, once. A row number is a place in this list: add at the end, never reorder.
 *
 * None of them is measured here. Where each comes from stands in its `source`; most is typed from memory (PRIOR), as is nearly everything past 0.7 um.
 * docs/objects/materials.md says what to replace first.
 */
import { SUBSTANCES as LAND, reflectance } from '../../kinds/planet/land/spectra';
import { absorb, type Pigment } from '../../core/pigment';
import { hairSubstance } from './hair';
import { growing, one as thinOne, opaque, slabOf, treeMatter } from './growing';
import { WILD_LEAVES, WILD_PAINTS } from './wild';
import type { SolidBody, Substance } from '../../core/matter-types';
import { ALBITE, ALUMINIUM, BARK, BASALT, BIOTITE, BITUMEN, BONE, BRICK, BUBBLY_ICE, CALCITE, CARBON, CERAMIC_COAT, CLAY_MINERAL, CONCRETE, COPPER, DEAD_LEAF, DENSE_WOOD, DRY_ICE, DRY_MUD, DUST, FLINT, FRESH_SNOW, GLASS, GLAZED_CLAY, GOETHITE, GOLD, GRAVEL, HAEMATITE, HALITE, HARD_BRICK, HIDE, HORN, HUMUS, ICE, IRON, KNOT_WOOD, LEAF, LICHEN, LIME_MORTAR, LIME_PLASTER, MILL_SCALE, MOSS, OLD_SNOW, OLD_WOOD, ORTHOCLASE, PAINT_COAT, PATINA, PLASTIC_FILM, QUARTZ, RUBBER, RUST, SAND, SANDSTONE, SHALE, SILICA_FOAM, SILICON, SLATE, SOFTWOOD, SOIL, STEEL, WOVEN } from './bodies';
import { PAINT_UM, paintIn } from '../../kinds/planet/land/placed';

const UM = [0.35, 0.42, 0.48, 0.55, 0.62, 0.68, 0.75, 0.86, 1.03, 1.25, 1.65, 2.2, 5];
/** Three numbers in the visible, as the building tools had them, the red one held on to 2.2 um; beyond 8 um few such things send anything back. */
const three = (red: number, green: number, blue: number) => ({ um: [0.38, 0.46, 0.55, 0.61, 2.2, 8], sent: [0.8 * blue, blue, green, red, red, 0.06] }), BUILDINGS = 'architecture/matter.ts (cloud/architecture 3b760193d): typed in as a likely value, not measured.';

/** A leaf is this thick, m; its pigments are given for the area of one. */
export const LEAF_M = 2e-4;
/**
 * A leaf by its pigments up to 0.75 um; beyond, where pigments take nothing, water does (typed from memory of leaf spectra). Loss and scatter say what one leaf of LEAF_M
 * sends back and lets through; `sent` is a pile of them, as moss is or a heap.
 */
const LEAF_UM = [...Array.from({ length: 19 }, (_, i) => 0.39 + 0.02 * i), 0.8, 1.3, 1.45, 1.65, 1.94, 2.2, 2.7, 8], WATER = [0.01, 0.03, 0.75, 0.3, 2.2, 0.95, 6, 9];
const leaf = (p: Pigment) => {
  const S = p.body ?? 0.6, K = LEAF_UM.map((um, i) => um < 0.76 ? absorb(p, 1000 * um) * 2.85 : WATER[i - 19]!);
  return { um: LEAF_UM, sent: K.map(k => { const a = 1 + k / S; return a - Math.sqrt(a * a - 1); }), lossPerM: K.map(k => k / LEAF_M), scatterPerM: S / LEAF_M };
};
const LEAVES = 'engine/matter/pigment.ts up to 0.75 um; beyond it the water in it, typed from memory.', PLANTS = 'living-ground/species.ts (cloud/living-places adea8756b): typed in as a likely value, not measured.';
const HAIR = 'engine/matter/hair.ts: absorption by pigment typed from memory, its strength in a coat ours.', BEASTS = 'animals-2/coats/red-deer.coat (cloud/animals-2 540087f4c): typed in as a likely value in the visible, beyond it from memory of wet tissue.';
const CRAFT_UM = [0.35, 0.47, 0.55, 0.64, 0.85, 1.65, 2.2, 10.6], CRAFT = 'space-builders/src/mats.rs (cloud/space-stations 1352827d9): round values typed from memory.';
const MAKER_UM = [0.35, ...[...PAINT_UM].reverse(), 5, 8], MAKERS = 'cloud/ground-close bf3e85e17 (tools/objects/ground-close/src/kinds.rs): its minerals, typed from memory, at three wavelengths.';
/** Its colours do not run into each other: what a leaf takes grows fast, and a mean of it over two of them would be black. */
const LEAF_STEPS = [0.35, 0.5069, 0.5071, 0.5799, 0.5801, 5, 5.01, 8];
const makerLeaf = (id: string, thin: number): Substance[] => [0.7, 0.9, 0.4].map((through, k) => {
  const own = [0, 1, 2].map(i => Number(i === k)), { S, K } = slabOf(own.map(x => 0.5 * x), own.map(x => 0.5 * x * through * thin)), all = [K[2]!, K[2]!, K[1]!, K[1]!, K[0]!, K[0]!, 50, 50];
  return { id: `maker ${id} colour ${k + 1}`, um: LEAF_STEPS, sent: LEAF_STEPS.map((_, i) => [2, 2, 1, 1, 0, 0, -1, -1][i] === k ? 0.5 : 0.02), lossPerM: all.map(x => x / LEAF_M), scatterPerM: S / LEAF_M, index: 1.42, inertia: 600, body: LEAF, source: 'photo-real/src/draw.rs (cloud/photo-real a27722a7e): typed there as three colours, not measured.', measured: false };
});
const METAL_UM = [0.35, 0.45, 0.55, 0.65, 0.85, 1.65, 2.2, 10.6], METALS = 'Complex index, typed from memory of the usual tables.';
// Of rock, earth, ice and what people lay and paint.
const ROCK_UM = [0.35, 0.45, 0.55, 0.65, 0.86, 1.25, 1.65, 2.2, 10.6];
const CLOSE = 'cloud/ground-close src/kinds.rs in the visible, typed from memory there; the rest PRIOR', PAINT = 'cloud/spacecraft src/mats.rs, typed from memory there', PRIOR = 'PRIOR: from memory of published ranges';
const one = (id: string, source: string, sent: number[], index: number, inertia: number, body: SolidBody, more: Partial<Substance> = {}): Substance => ({ id, um: ROCK_UM, sent, index, inertia, body, source, measured: false, ...more });
/** Opaque as a film `um` thick: three free paths. */
const film = (um: number): Partial<Substance> => ({ scatterPerM: 1.5e6 / um });
const metal = (id: string, n: number[], k: number[], inertia: number, body: SolidBody): Substance => ({ id, um: [0.45, 0.55, 0.65, 0.86, 1.25, 2.2, 10.6], sent: [0], metal: { n, k }, index: 1, inertia, body, source: 'PRIOR: complex index from memory of handbook tables', measured: false });

const LAND_BODIES: Readonly<Record<keyof typeof LAND, SolidBody>> = {
  basalt: BASALT, sandstone: SANDSTONE, dust: DUST, 'stained soil': SOIL, 'dark sand': SAND, shale: SHALE, leaves: LEAF, snow: OLD_SNOW, highland: DUST, 'lunar plain': DUST, 'fresh rock': BASALT, 'grey-red rock': BASALT,
  'dry ice': DRY_ICE, 'old ice': BUBBLY_ICE, 'ice stain': BUBBLY_ICE, 'blue ice': ICE, 'lava rock': BASALT, gravel: GRAVEL, 'sulphur ash': DUST, 'first grey-red rock': BASALT, 'first dust': DUST, 'first ice stain': BUBBLY_ICE, shade: SOIL,
};

export const SUBSTANCES: readonly Substance[] = [
  { id: 'grey', um: [0.1], sent: [0.2], index: 1.5, inertia: 1000, body: BASALT, source: 'Made up: one even grey for things without a material yet.', measured: false },
  { id: 'basalt', um: UM, sent: UM.map(um => reflectance('basalt', um)), index: 1.6, inertia: 2000, body: BASALT, source: 'body/land/spectra.ts, whose numbers were typed from memory.', measured: false },
  { id: 'fired clay', ...three(0.265, 0.112, 0.068), index: 1.55, inertia: 1100, body: BRICK, source: BUILDINGS, measured: false },
  { id: 'lime mortar', ...three(0.31, 0.275, 0.215), index: 1.5, inertia: 1000, body: LIME_MORTAR, source: BUILDINGS, measured: false },
  { id: 'weathered wood', ...three(0.105, 0.075, 0.05), index: 1.5, inertia: 400, body: OLD_WOOD, source: BUILDINGS, measured: false },
  { id: 'window glass', um: [0.38, 5, 8], sent: [0.004, 0.004, 0], index: 1.52, inertia: 1300, body: GLASS, source: 'Index of soda-lime glass. What lies behind it is not drawn: it sends back next to nothing.', measured: false },
  { id: 'oak leaf', ...leaf({ chl: 46, car: 11, ant: 1, brown: 0.02 }), index: 1.42, inertia: 600, body: LEAF, source: LEAVES, measured: false },
  { id: 'fern leaf', ...leaf({ chl: 38, car: 10, ant: 0, brown: 0.01 }), index: 1.42, inertia: 600, body: LEAF, source: LEAVES, measured: false },
  { id: 'oak bark', ...three(0.2, 0.175, 0.14), index: 1.5, inertia: 400, body: BARK, source: PLANTS, measured: false },
  { id: 'oak furrow', ...three(0.045, 0.036, 0.028), index: 1.5, inertia: 400, body: BARK, source: PLANTS, measured: false },
  { id: 'bark crust', ...three(0.25, 0.25, 0.2), index: 1.5, inertia: 400, body: BARK, source: PLANTS, measured: false },
  { id: 'moss', ...leaf({ chl: 34, car: 11, ant: 0, brown: 0.03 }), index: 1.42, inertia: 600, body: MOSS, source: LEAVES, measured: false },
  // Of made things: paints, films and metals. As the makers of stations and ships had them (space-builders/src/mats.rs and spacecraft/src/mats.rs), who typed round values from memory; the metals' indices likewise.
  { id: 'glass cloth', um: CRAFT_UM, sent: [0.35, 0.74, 0.78, 0.79, 0.8, 0.72, 0.6, 0.12], index: 1.42, inertia: 200, body: WOVEN, source: CRAFT, measured: false },
  { id: 'zinc paint', um: CRAFT_UM, sent: [0.12, 0.76, 0.82, 0.84, 0.85, 0.72, 0.5, 0.09], index: 1.5, inertia: 1000, body: PAINT_COAT, source: CRAFT, measured: false },
  { id: 'oxide coat', um: CRAFT_UM, sent: [0.2, 0.24, 0.24, 0.24, 0.24, 0.3, 0.32, 0.2], index: 1.6, inertia: 3000, body: CERAMIC_COAT, source: CRAFT, measured: false },
  { id: 'solar cell', um: CRAFT_UM, sent: [0.03, 0.015, 0.01, 0.01, 0.03, 0.22, 0.22, 0.12], index: 1.5, inertia: 1000, body: SILICON, source: CRAFT, measured: false },
  { id: 'amber film', um: CRAFT_UM, sent: [0.03, 0.06, 0.22, 0.42, 0.5, 0.5, 0.45, 0.2], index: 1.55, inertia: 300, body: PLASTIC_FILM, source: CRAFT, measured: false },
  { id: 'carbon', um: CRAFT_UM, sent: [0.03, 0.03, 0.03, 0.03, 0.04, 0.05, 0.06, 0.06], index: 1.5, inertia: 1000, body: CARBON, source: CRAFT, measured: false },
  { id: 'grey rubber', um: CRAFT_UM, sent: [0.06, 0.07, 0.075, 0.08, 0.1, 0.1, 0.1, 0.07], index: 1.5, inertia: 600, body: RUBBER, source: CRAFT, measured: false },
  { id: 'yellow paint', um: CRAFT_UM, sent: [0.04, 0.06, 0.42, 0.62, 0.68, 0.6, 0.4, 0.1], index: 1.5, inertia: 1000, body: PAINT_COAT, source: CRAFT, measured: false },
  { id: 'aluminium', um: METAL_UM, sent: [0], metal: { n: [0.4, 0.62, 0.96, 1.47, 2.7, 1.4, 2.4, 26], k: [4.4, 5.5, 6.7, 7.8, 8.4, 16, 21, 90] }, index: 1, inertia: 2.4e4, body: ALUMINIUM, source: METALS, measured: false },
  { id: 'steel', um: METAL_UM, sent: [0], metal: { n: [1.7, 2.3, 2.9, 3, 3.1, 3.6, 4.1, 11], k: [2.7, 2.9, 3.1, 3.4, 4.3, 6.5, 8, 28] }, index: 1, inertia: 8e3, body: STEEL, source: METALS, measured: false },
  { id: 'gold', um: METAL_UM, sent: [0], metal: { n: [1.7, 1.38, 0.42, 0.17, 0.17, 0.5, 0.9, 12], k: [1.85, 1.92, 2.5, 3.15, 5.4, 11, 15, 69] }, index: 1, inertia: 2.8e4, body: GOLD, source: METALS, measured: false },
  ...(Object.keys(LAND) as (keyof typeof LAND)[]).filter(id => id !== 'basalt').map((id): Substance => ({ id, um: UM, sent: UM.map(x => reflectance(id, x)), index: 1.5, inertia: LAND[id].rock ? 2200 : 350, body: LAND_BODIES[id], source: 'body/land/spectra.ts, which says that it is from memory', measured: false })),
  // Minerals and earths.
  one('quartz', CLOSE, [.38, .42, .44, .45, .47, .48, .48, .46, .2], 1.54, 2500, QUARTZ, { scatterPerM: 4000 }),
  one('orthoclase', CLOSE, [.30, .42, .52, .60, .63, .65, .66, .62, .06], 1.52, 2300, ORTHOCLASE),
  one('albite', CLOSE, [.50, .60, .64, .65, .67, .68, .68, .64, .06], 1.53, 2300, ALBITE),
  one('biotite', CLOSE, [.033, .037, .044, .050, .060, .08, .12, .10, .07], 1.6, 1900, BIOTITE),
  one('calcite', CLOSE, [.62, .74, .80, .83, .85, .85, .84, .74, .05], 1.6, 2300, CALCITE, { scatterPerM: 3000 }),
  one('illite', CLOSE, [.16, .25, .35, .40, .45, .50, .52, .40, .05], 1.56, 1500, CLAY_MINERAL),
  one('goethite', CLOSE, [.035, .055, .200, .330, .36, .48, .55, .50, .06], 2.2, 2000, GOETHITE),
  one('haematite', CLOSE, [.028, .032, .060, .215, .25, .45, .55, .55, .08], 2.7, 2000, HAEMATITE),
  one('humus', CLOSE, [.016, .021, .031, .050, .11, .20, .25, .22, .04], 1.5, 700, HUMUS),
  one('flint', PRIOR, [.07, .10, .115, .125, .14, .16, .17, .16, .15], 1.54, 2300, FLINT),
  one('beach sand', PRIOR, [.10, .20, .29, .37, .43, .48, .50, .44, .05], 1.53, 600, SAND),
  // Water, frozen. Past 1 um ice takes light in; how much depends on the size of its grains.
  one('fine snow', PRIOR, [.96, .975, .97, .95, .88, .60, .14, .13, .01], 1.31, 300, FRESH_SNOW, { scatterPerM: 6000 }),
  one('old snow', PRIOR, [.90, .92, .90, .85, .70, .30, .04, .04, .01], 1.31, 600, OLD_SNOW, { scatterPerM: 1500 }),
  one('bubbly ice', PRIOR, [.62, .66, .60, .44, .22, .03, .02, .01, .01], 1.31, 2000, BUBBLY_ICE, { scatterPerM: 60 }),
  one('clear ice', PRIOR, [.14, .17, .11, .035, .01, .005, .005, .005, .01], 1.31, 2100, ICE, { scatterPerM: 2 }),
  // Laid and put on.
  one('burnt clay', PAINT, [.05, .075, .125, .27, .35, .40, .38, .35, .07], 1.55, 1200, BRICK),
  one('hard burnt clay', PRIOR, [.04, .055, .080, .15, .20, .26, .27, .25, .08], 1.6, 1500, HARD_BRICK),
  one('clean lime mortar', PRIOR, [.30, .42, .49, .54, .58, .60, .58, .48, .06], 1.55, 1100, LIME_MORTAR),
  one('lime plaster', PRIOR, [.45, .66, .74, .78, .81, .80, .76, .60, .06], 1.55, 900, LIME_PLASTER),
  one('ochre wash', PRIOR, [.16, .27, .50, .63, .64, .68, .68, .55, .06], 1.55, 900, LIME_PLASTER),
  // Wood.
  one('early wood', PRIOR, [.12, .27, .42, .53, .66, .66, .45, .30, .06], 1.53, 400, SOFTWOOD),
  one('late wood', PRIOR, [.05, .12, .22, .33, .50, .55, .38, .25, .06], 1.53, 600, DENSE_WOOD),
  one('knot wood', PRIOR, [.03, .065, .12, .20, .38, .48, .34, .22, .06], 1.53, 700, KNOT_WOOD),
  one('grey wood', PRIOR, [.13, .21, .25, .28, .36, .42, .34, .24, .06], 1.5, 400, OLD_WOOD, film(100)),
  // Metal and what covers it.
  metal('iron', [2.45, 2.90, 2.90, 3.05, 3.2, 3.9, 6.5], [2.75, 3.00, 3.20, 3.90, 4.9, 7.6, 32], 15900, IRON),
  metal('copper', [1.15, 1.02, .21, .25, .36, 1.0, 13], [2.45, 2.59, 3.65, 5.6, 8.3, 15, 69], 36900, COPPER),
  one('mill scale', PRIOR, [.045, .052, .056, .060, .07, .10, .13, .16, .25], 2.4, 3500, MILL_SCALE),
  one('rust', PRIOR, [.025, .036, .075, .20, .30, .45, .52, .50, .08], 2.0, 1500, RUST, film(60)),
  one('copper green', PRIOR, [.10, .24, .33, .20, .12, .20, .30, .22, .08], 1.8, 1500, PATINA, film(40)),
  one('white paint', PAINT, [.12, .75, .82, .84, .85, .80, .72, .50, .09], 1.5, 700, PAINT_COAT),
  one('grey primer', PRIOR, [.12, .25, .27, .27, .28, .28, .27, .24, .08], 1.5, 700, PAINT_COAT),
  one('red lead', PAINT, [.03, .05, .065, .26, .33, .33, .30, .25, .08], 1.9, 700, PAINT_COAT),
  // What lands and grows on things.
  one('dirt', PRIOR, [.05, .07, .09, .115, .16, .21, .23, .22, .05], 1.5, 400, SOIL, film(80)),
  one('grey lichen', CLOSE, [.14, .21, .31, .31, .45, .50, .40, .28, .03], 1.5, 300, LICHEN, film(400)),
  one('orange lichen', CLOSE, [.03, .045, .26, .48, .55, .55, .42, .28, .03], 1.5, 300, LICHEN, film(400)),
  one('moss coat', CLOSE, [.016, .022, .072, .040, .35, .33, .16, .07, .02], 1.45, 500, MOSS, film(4000)),   // moss as a film: opaque at 4 mm, as the ageing law asks of a film; a cushion of it is `moss`
  // Leaves.
  one('leaf tissue', PAINT, [.030, .034, .100, .042, .46, .43, .27, .11, .03], 1.45, 600, LEAF, { scatterPerM: 12000, lossPerM: [9000, 9000, 2600, 7000, 60, 200, 900, 3000, 50000] }),
  one('leaf vein', PRIOR, [.07, .14, .25, .19, .48, .44, .28, .13, .03], 1.45, 700, LEAF, { scatterPerM: 9000 }),
  one('dead leaf', PRIOR, [.035, .055, .115, .21, .42, .52, .45, .30, .05], 1.5, 300, DEAD_LEAF),
  // Added for the second list of kinds.
  one('slate', PRIOR, [.060, .070, .078, .080, .09, .11, .13, .12, .08], 1.6, 2000, SLATE),
  one('cement', PRIOR, [.16, .24, .29, .32, .35, .37, .36, .30, .06], 1.55, 1400, CONCRETE),
  one('bitumen', PRIOR, [.030, .034, .038, .043, .055, .07, .08, .075, .05], 1.6, 900, BITUMEN),
  one('white glaze', PRIOR, [.40, .68, .75, .77, .78, .76, .72, .60, .08], 1.52, 1500, GLAZED_CLAY),
  one('blue glaze', PRIOR, [.12, .30, .13, .05, .30, .30, .28, .22, .08], 1.52, 1500, GLAZED_CLAY),
  one('black glazed silica', PAINT, [.035, .036, .037, .038, .045, .055, .065, .08, .12], 1.5, 60, SILICA_FOAM),
  one('salt', CLOSE, [.68, .77, .80, .81, .82, .80, .74, .68, .10], 1.54, 1500, HALITE, { scatterPerM: 800 }),
  one('dry mud', PRIOR, [.12, .19, .27, .34, .41, .47, .48, .40, .05], 1.55, 700, DRY_MUD),
  one('green paint', PRIOR, [.03, .045, .085, .050, .20, .30, .28, .22, .09], 1.5, 700, PAINT_COAT),
  // Of animals (src/makers/fauna).
  { id: 'pale hair', ...hairSubstance('pale'), index: 1.55, inertia: 150, body: HORN, source: HAIR, measured: false },
  { id: 'red hair', ...hairSubstance('red'), index: 1.55, inertia: 150, body: HORN, source: HAIR, measured: false },
  { id: 'dark hair', ...hairSubstance('dark'), index: 1.55, inertia: 150, body: HORN, source: HAIR, measured: false },
  { id: 'dark hide', um: [0.46, 0.55, 0.64, 1.2, 1.9, 8], sent: [0.02, 0.021, 0.024, 0.25, 0.05, 0.04], index: 1.42, inertia: 1100, body: HIDE, source: BEASTS, measured: false },
  { id: 'horn', um: [0.46, 0.55, 0.64, 1.2, 1.9, 8], sent: [0.032, 0.038, 0.045, 0.3, 0.1, 0.05], index: 1.54, inertia: 700, body: HORN, source: BEASTS, measured: false },
  { id: 'antler', um: [0.46, 0.55, 0.64, 1.2, 1.9, 8], sent: [0.058, 0.105, 0.17, 0.4, 0.15, 0.05], index: 1.55, inertia: 900, body: BONE, source: BEASTS, measured: false },
  // The three colours a maker brought its picture in, and none: together any colour it gave (makers/ground/core.ts). Not things of nature; to give way to the substances of its rocks.
  ...PAINT_UM.map((_, k): Substance => ({ id: `maker colour ${k + 1}`, um: MAKER_UM, sent: MAKER_UM.map(um => um > 5 ? 0.05 : paintIn(um)[k]!), index: 1.5, inertia: 1500, body: BASALT, source: MAKERS, measured: false })),
  { id: 'maker dark', um: MAKER_UM, sent: MAKER_UM.map(() => 0), index: 1.5, inertia: 1500, body: BASALT, source: MAKERS, measured: false },
  // Leaves and petals of small plants.
  ...growing(LEAF_M),
  ...treeMatter(LEAF_M, leaf),
  // Leaves in a maker's three colours: half of a colour sent back by one leaf, and of that share so much let through as photo-real/src/draw.rs has it (0.70, 0.90 and 0.40, times the leaf's own share).
  ...makerLeaf('leaf', 0.95), ...makerLeaf('dry leaf', 0.25),
  // The ends of what leaves, barks and petals can be, which species without a list are mixed from (wild.ts).
  ...WILD_LEAVES.map((l): Substance => ({ ...leaf(l.pigment), id: l.id, index: 1.42, inertia: 600, body: LEAF, source: LEAVES, measured: false })), ...WILD_PAINTS.map(p => p.petal ? thinOne(p.id, p.refl, p.refl.map(x => 0.45 * x), LEAF_M) : opaque(p.id, p.refl)),
];

const rows = new Map(SUBSTANCES.map((s, i) => [s.id, i]));
if (rows.size !== SUBSTANCES.length) throw new Error('Two substances of one name');
export const hasSubstance = (id: string): boolean => rows.has(id);
export function substance(id: string): number {
  const row = rows.get(id);
  if (row === undefined) throw new Error(`No substance '${id}'`);
  return row;
}
