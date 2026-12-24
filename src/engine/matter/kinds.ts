/** Named materials: points in the space that the families and substances span. A new kind is a new row of numbers here, never new code. Lengths in metres. */
import { family } from './families/index';
import { GROWS } from './age';
import { substance } from './substances';
import { NONE, NO_ANSWERS, materialRow, type Answers, type MaterialRow } from './types';

type Mix = readonly [string, number][];
interface Made {
  of: Mix; rough: number; relief?: number; form?: number; piece?: readonly [length: number, height: number, depth: number, joint: number];
  film?: readonly [string, number]; answers?: Partial<Answers>; own: readonly number[];
}
const GROWING = new Set(['rust', 'grey lichen', 'orange lichen', 'moss']);
/** `of`: substances in the family's own order, with shares; a share of 0 for one that the family places by itself. */
export function made(id: string, m: Made, seed = 1): MaterialRow {
  const four = <T>(f: (i: number) => T) => [f(0), f(1), f(2), f(3)] as [T, T, T, T], [length, height, depth, joint] = m.piece ?? [0, 0, 0, 0];
  return materialRow({ family: family(id), form: m.form ?? 0, flags: m.film && GROWING.has(m.film[0]) ? GROWS : 0, seed, sub: four(i => m.of[i] && m.of[i][0] !== '' ? substance(m.of[i][0]) : NONE), share: four(i => m.of[i]?.[1] ?? 0), rough: m.rough, reliefM: m.relief ?? 0,
    piece: { length, height, depth, joint }, film: m.film ? substance(m.film[0]) : NONE, filmUm: m.film?.[1] ?? 0, answers: { ...NO_ANSWERS, ...m.answers }, own: m.own });
}

export const KINDS = {
  // grains: next size, round, share with a piece, shade, ripple length, ripple height, longest bump
  shingle: (seed = 1) => made('grains', { of: [['flint', .45], ['quartz', .15], ['sandstone', .4], ['beach sand', 0]], rough: .45, relief: .004, piece: [.075, .03, .03, 0], own: [.45, 1, .96, .28, 0, 0, .03], film: ['dirt', 80], answers: { life: .1 } }, seed),
  scree: (seed = 1) => made('grains', { of: [['shale', .55], ['basalt', .25], ['albite', .2], ['stained soil', 0]], rough: .6, relief: .012, piece: [.28, .09, .1, 0], own: [.42, .05, .97, .3, 0, 0, .1], film: ['grey lichen', 400], answers: { life: .35 } }, seed),
  'seabed sand': (seed = 1) => made('grains', { of: [['calcite', .7], ['quartz', .3], ['', 0], ['beach sand', 0]], rough: .75, relief: .003, piece: [.012, .003, .003, 0], own: [.4, .7, .035, .2, .14, .010, .05], film: ['dirt', 80], answers: { life: .15 } }, seed),
  soil: (seed = 1) => made('grains', { of: [['stained soil', .6], ['humus', .34], ['quartz', .06], ['humus', 0]], rough: .9, relief: .06, piece: [.016, .006, .01, 0], own: [.38, .3, .55, .22, 0, 0, .3], film: ['moss', 4000], answers: { life: .22 } }, seed),
  // crystal: share of large, their size, tilt, shade, longest bump
  granite: (seed = 1) => made('crystal', { of: [['quartz', .32], ['orthoclase', .34], ['albite', .24], ['biotite', .1]], rough: .45, relief: .012, piece: [.0055, 0, 0, 0], own: [.06, .022, .18, .1, .5], film: ['grey lichen', 400], answers: { life: .6 } }, seed),
  snow: (seed = 1) => made('crystal', { of: [['fine snow', .75], ['old snow', .25]], rough: .6, relief: .014, piece: [.0008, 0, 0, 0], own: [0, .001, .5, .03, .9], film: ['dirt', 80], answers: { wind: .12 } }, seed),
  // layered: dip, way, fine layer, shade, waves, pit, share of pits, longest bump, how far beds differ
  limestone: (seed = 1) => made('layered', { of: [['calcite', .62], ['illite', .33], ['goethite', .03], ['humus', .02]], rough: .7, relief: .012, piece: [0, .16, 0, 0], own: [.04, 2, .012, .1, .01, .018, .14, .3, .18], film: ['grey lichen', 400], answers: { life: .4 } }, seed),
  sandstone: (seed = 1) => made('layered', { of: [['sandstone', .8], ['quartz', .17], ['haematite', .03]], rough: .85, relief: .009, piece: [0, .22, 0, 0], own: [.05, .4, .014, .16, .03, .04, .06, .3, .25], film: ['dirt', 80], answers: { water: .3, life: .15 } }, seed),
  // ice: bubbly, clouds, cracks apart, crack width, snow, drifts, longest swell, depth
  ice: (seed = 1) => made('ice', { of: [['clear ice', 1], ['bubbly ice', 0], ['old snow', 0]], rough: .07, relief: .006, own: [.42, .5, .45, .003, .14, .5, .7, .6], film: ['dirt', 80], answers: { wind: .15 } }, seed),
  // courses: shade, tilt, worn border, uneven outline, longest bump, share of pits, pit
  'laid stone': (seed = 1) => made('courses', { form: 1, of: [['sandstone', .3], ['calcite', .3], ['shale', .4], ['lime mortar', 0]], rough: .75, relief: .013, piece: [.42, .19, .018, .014], own: [.2, .07, .02, .016, .12, .06, .02], film: ['grey lichen', 400], answers: { life: .45, touch: .5 } }, seed),
  brick: (seed = 1) => made('courses', { form: 0, of: [['burnt clay', .82], ['hard burnt clay', .18], ['', 0], ['lime mortar', 0]], rough: .8, relief: .004, piece: [.225, .075, .006, .01], own: [.2, .025, .004, .004, .06, .05, .006], film: ['dirt', 80], answers: { water: .5, life: .15, touch: .5 } }, seed),
  // coat: lost, flake, stroke, cracks apart, crack width, shade, tilt, rivets apart, rivet
  plaster: (seed = 1) => made('coat', { of: [['lime plaster', 1], ['lime mortar', 0], ['burnt clay', 0]], rough: .8, relief: .0035, own: [.3, .35, .45, .3, .0012, 0, 0, 0, 0], film: ['dirt', 80], answers: { water: .35, life: .1, touch: .4 } }, seed),
  'painted hull': (seed = 1) => made('coat', { form: 1, of: [['white paint', 1], ['red lead', 0], ['iron', 0], ['rust', 0]], rough: .3, relief: .0008, piece: [2.4, 1.2, .003, .004], own: [.1, .05, .9, 0, 0, .05, .012, .06, .012], film: ['dirt', 80], answers: { water: .5, touch: .8 } }, seed),
  // sawn: ring, shade, tilt, fibre, slope of fibres, knots, knot
  planks: (seed = 1) => made('sawn', { of: [['early wood', 1], ['late wood', 0], ['knot wood', 0], ['humus', 0]], rough: .5, relief: .0015, piece: [2.6, .14, .02, .004], own: [.0045, .14, .02, .0009, .18, .02, .022], film: ['grey wood', 100], answers: { time: .75, touch: .4 } }, seed),
  // metal: scratch, its width, its slope, longest dent, scale, patch of scale, brushing, its width
  'worn steel': (seed = 1) => made('metal', { of: [['iron', 1], ['mill scale', 0]], rough: .28, relief: .0012, own: [.05, .0004, .5, .3, .12, .08, .05, .0004], film: ['rust', 60], answers: { water: .55, touch: .9 } }, seed),
  // leaf: side veins apart, rib, rise between veins, smallest field, thickness, dead at the end
  leaf: (seed = 1) => made('leaf', { of: [['leaf tissue', 1], ['leaf vein', 0], ['dead leaf', 0]], rough: .38, relief: .004, piece: [.09, .05, .0002, 0], own: [.008, .0013, .22, .0007, .00022, .9], answers: { touch: .1 } }, seed),
} as const;
export type KindOfMatter = keyof typeof KINDS;
