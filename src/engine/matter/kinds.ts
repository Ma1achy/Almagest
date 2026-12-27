/** Named materials: points in the space that the families and substances span. A new kind is a new row of numbers here, never new code. Lengths in metres. */
import { family } from './families/index';
import { GROWS } from './age';
import { substance } from './surface/substances';
import { NONE, NO_ANSWERS, materialRow, type Answers, type MaterialRow } from '../../core/matter/types';

type Mix = readonly [string, number][];
interface Made {
  of: Mix; rough: number; relief?: number; form?: number; piece?: readonly [length: number, height: number, depth: number, joint: number];
  film?: readonly [string, number]; answers?: Partial<Answers>; own: readonly number[];
}
const GROWING = new Set(['rust', 'grey lichen', 'orange lichen', 'moss coat']);
/** `of`: substances in the family's own order, with shares; a share of 0 for one that the family places by itself. */
export function made(id: string, m: Made, seed = 1): MaterialRow {
  const four = <T>(f: (i: number) => T) => [f(0), f(1), f(2), f(3)] as [T, T, T, T], [length, height, depth, joint] = m.piece ?? [0, 0, 0, 0];
  return materialRow({ family: family(id), form: m.form ?? 0, flags: m.film && GROWING.has(m.film[0]) ? GROWS : 0, seed, sub: four(i => m.of[i] && m.of[i][0] !== '' ? substance(m.of[i][0]) : NONE), share: four(i => m.of[i]?.[1] ?? 0), rough: m.rough, reliefM: m.relief ?? 0,
    piece: { length, height, depth, joint }, film: m.film ? substance(m.film[0]) : NONE, filmUm: m.film?.[1] ?? 0, answers: { ...NO_ANSWERS, ...m.answers }, own: m.own });
}

export const KINDS = {
  // grains: next size, round, share with a piece, shade, ripple length, ripple height, longest bump
  shingle: (seed = 1) => made('grains', { of: [['flint', .45], ['quartz', .15], ['sandstone', .4], ['beach sand', 0]], rough: .45, relief: .004, piece: [.075, .03, .03, 0], own: [.45, 1, .96, .28, 0, 0, .03], film: ['dirt', 80], answers: { life: .1 } }, seed),
  scree: (seed = 1) => made('grains', { of: [['shale', .6], ['basalt', .25], ['illite', .15], ['stained soil', 0]], rough: .6, relief: .012, piece: [.28, .09, .1, 0], own: [.42, .05, .97, .3, 0, 0, .1], film: ['grey lichen', 400], answers: { life: .35 } }, seed),
  'seabed sand': (seed = 1) => made('grains', { of: [['calcite', .7], ['quartz', .3], ['', 0], ['beach sand', 0]], rough: .75, relief: .014, piece: [.012, .003, .003, 0], own: [.4, .7, .035, .2, .14, .010, .05], film: ['dirt', 80], answers: { life: .15 } }, seed),
  soil: (seed = 1) => made('grains', { of: [['stained soil', .6], ['humus', .34], ['quartz', .06], ['humus', 0]], rough: .9, relief: .06, piece: [.016, .006, .01, 0], own: [.38, .3, .55, .22, 0, 0, .3], film: ['moss coat', 4000], answers: { life: .22 } }, seed),
  // crystal: share of large, their size, tilt, shade, longest bump
  granite: (seed = 1) => made('crystal', { of: [['quartz', .32], ['orthoclase', .34], ['albite', .24], ['biotite', .1]], rough: .45, relief: .012, piece: [.0055, 0, 0, 0], own: [.06, .022, .18, .1, .5], film: ['grey lichen', 400], answers: { life: .6 } }, seed),
  snow: (seed = 1) => made('crystal', { of: [['fine snow', .75], ['old snow', .25]], rough: .6, relief: .014, piece: [.0008, 0, 0, 0], own: [0, .001, .5, .03, .9], film: ['dirt', 80], answers: { wind: .12 } }, seed),
  // layered: dip, way, fine layer, shade, waves, pit, share of pits, longest bump, how far beds differ
  limestone: (seed = 1) => made('layered', { of: [['calcite', .62], ['illite', .33], ['goethite', .03], ['humus', .02]], rough: .7, relief: .028, piece: [0, .16, 0, 0], own: [.04, 2, .012, .1, .01, .018, .14, .3, .18], film: ['grey lichen', 400], answers: { life: .4 } }, seed),
  sandstone: (seed = 1) => made('layered', { of: [['sandstone', .8], ['quartz', .17], ['haematite', .03]], rough: .85, relief: .024, piece: [0, .22, 0, 0], own: [.05, .4, .014, .16, .03, .04, .06, .3, .25], film: ['dirt', 80], answers: { water: .3, life: .15 } }, seed),
  // ice: bubbly, clouds, cracks apart, crack width, snow, drifts, longest swell, depth
  ice: (seed = 1) => made('ice', { of: [['clear ice', 1], ['bubbly ice', 0], ['old snow', 0]], rough: .07, relief: .006, own: [.42, .5, .45, .003, .14, .5, .7, .6], film: ['dirt', 80], answers: { wind: .15 } }, seed),
  // courses: shade, tilt, worn border, uneven outline, longest bump, share of pits, pit
  'laid stone': (seed = 1) => made('courses', { form: 1, of: [['sandstone', .35], ['illite', .4], ['shale', .25], ['clean lime mortar', 0]], rough: .75, relief: .013, piece: [.42, .19, .018, .014], own: [.2, .07, .02, .016, .12, .06, .02], film: ['grey lichen', 400], answers: { life: .45, touch: .5 } }, seed),
  brick: (seed = 1) => made('courses', { form: 0, of: [['burnt clay', .82], ['hard burnt clay', .18], ['', 0], ['clean lime mortar', 0]], rough: .8, relief: .004, piece: [.225, .075, .006, .01], own: [.2, .025, .004, .0025, .06, .05, .006], film: ['dirt', 80], answers: { water: .5, life: .15, touch: .5 } }, seed),
  // coat: lost, flake, stroke, cracks apart, crack width, shade, tilt, rivets apart, rivet
  plaster: (seed = 1) => made('coat', { of: [['lime plaster', 1], ['clean lime mortar', 0], ['burnt clay', 0]], rough: .8, relief: .0035, own: [.3, .35, .45, .3, .0012, 0, 0, 0, 0], film: ['dirt', 80], answers: { water: .35, life: .1, touch: .4 } }, seed),
  'painted hull': (seed = 1) => made('coat', { form: 1, of: [['white paint', 1], ['red lead', 0], ['iron', 0], ['rust', 0]], rough: .3, relief: .0008, piece: [2.4, 1.2, .003, .004], own: [.1, .05, .9, 0, 0, .05, .012, .06, .012], film: ['dirt', 80], answers: { water: .5, touch: .8 } }, seed),
  // sawn: ring, shade, tilt, fibre, slope of fibres, knots, knot
  planks: (seed = 1) => made('sawn', { of: [['early wood', 1], ['late wood', 0], ['knot wood', 0], ['humus', 0]], rough: .5, relief: .0015, piece: [2.6, .14, .02, .004], own: [.0045, .14, .02, .0009, .18, .3, .012], film: ['grey wood', 100], answers: { time: .75, touch: .4 } }, seed),
  // metal: scratch, its width, its slope, longest dent, scale, patch of scale, brushing, its width
  'worn steel': (seed = 1) => made('metal', { of: [['iron', 1], ['mill scale', 0]], rough: .28, relief: .0012, own: [.05, .0004, .5, .3, .12, .08, .05, .0004], film: ['rust', 60], answers: { water: .55, touch: .9 } }, seed),
  // leaf: side veins apart, rib, rise between veins, smallest field, thickness, dead at the end
  leaf: (seed = 1) => made('leaf', { of: [['leaf tissue', 1], ['leaf vein', 0], ['dead leaf', 0]], rough: .38, relief: .004, piece: [.09, .05, .0002, 0], own: [.008, .0013, .22, .0007, .00022, .9], answers: { touch: .1 } }, seed),

  // The second list: the same families, other numbers.
  gravel: (seed = 1) => made('grains', { of: [['flint', .3], ['quartz', .3], ['calcite', .4], ['beach sand', 0]], rough: .6, relief: .005, piece: [.03, .013, .01, 0], own: [.5, .55, 1, .22, 0, 0, .03], film: ['dirt', 80], answers: { wind: .25 } }, seed),
  'dune sand': (seed = 1) => made('grains', { of: [['quartz', .8], ['haematite', .2], ['', 0], ['beach sand', 0]], rough: .85, relief: .010, piece: [.0009, .0004, 0, 0], own: [.5, .8, .5, .2, .11, .006, .4] }, seed),
  'lava rubble': (seed = 1) => made('grains', { of: [['basalt', .8], ['haematite', .06], ['bitumen', .14], ['dark sand', 0]], rough: .8, relief: .05, piece: [.22, .12, .1, 0], own: [.45, 0, 1, .25, 0, 0, .06], film: ['grey lichen', 400], answers: { life: .12 } }, seed),
  asphalt: (seed = 1) => made('grains', { of: [['flint', .5], ['basalt', .5], ['', 0], ['bitumen', 0]], rough: .7, relief: .003, piece: [.011, .0022, .002, 0], own: [.6, .35, .85, .3, 0, 0, .5], film: ['dirt', 80], answers: { wind: .35 } }, seed),
  basalt: (seed = 1) => made('crystal', { of: [['basalt', .78], ['albite', .1], ['bitumen', .12]], rough: .6, relief: .016, piece: [.0012, 0, 0, 0], own: [.03, .005, .12, .1, .5], film: ['grey lichen', 400], answers: { life: .35 } }, seed),
  porphyry: (seed = 1) => made('crystal', { of: [['haematite', .4], ['orthoclase', .3], ['basalt', .3]], rough: .3, relief: .003, piece: [.0009, 0, 0, 0], own: [.22, .012, .05, .08, .4], film: ['dirt', 80], answers: { wind: .1 } }, seed),
  marble: (seed = 1) => made('crystal', { of: [['calcite', .97], ['illite', .03]], rough: .25, relief: .001, piece: [.0018, 0, 0, 0], own: [0, .002, .04, .03, .5], film: ['dirt', 80], answers: { water: .15 } }, seed),
  'salt crust': (seed = 1) => made('courses', { form: 3, of: [['salt', 1], ['', 0], ['', 0], ['salt', 0]], rough: .6, relief: .012, piece: [.9, .9, 0, .05], own: [.04, .05, .15, .05, .1, 0, .02], film: ['dirt', 80], answers: { wind: .15 } }, seed),
  'dry mud': (seed = 1) => made('courses', { form: 3, of: [['dry mud', 1], ['', 0], ['', 0], ['humus', 0]], rough: .85, relief: .003, piece: [.13, .13, .03, .009], own: [.07, .1, .02, .02, .06, 0, .02], film: ['dirt', 80], answers: { wind: .1 } }, seed),
  slate: (seed = 1) => made('layered', { of: [['slate', .85], ['illite', .1], ['goethite', .05]], rough: .42, relief: .012, piece: [0, .035, 0, 0], own: [.55, .3, .004, .16, .006, .02, 0, .2, .3], film: ['orange lichen', 400], answers: { life: .1 } }, seed),
  shale: (seed = 1) => made('layered', { of: [['shale', .8], ['humus', .12], ['goethite', .08]], rough: .75, relief: .028, piece: [0, .03, 0, 0], own: [.08, 1, .005, .25, .01, .02, .05, .12, .45], film: ['dirt', 80], answers: { wind: .2 } }, seed),
  'old snow': (seed = 1) => made('crystal', { of: [['old snow', .9], ['fine snow', .1]], rough: .5, relief: .035, piece: [.002, 0, 0, 0], own: [0, .003, .5, .05, .5], film: ['dirt', 80], answers: { wind: .4 } }, seed),
  'blue ice': (seed = 1) => made('ice', { of: [['clear ice', 1], ['bubbly ice', 0], ['old snow', 0]], rough: .09, relief: .012, own: [.75, 1.4, .8, .002, .02, .5, .35, 2], film: ['dirt', 80], answers: { wind: .05 } }, seed),
  ashlar: (seed = 1) => made('courses', { form: 0, of: [['illite', .7], ['sandstone', .3], ['', 0], ['clean lime mortar', 0]], rough: .65, relief: .006, piece: [.75, .32, .006, .006], own: [.12, .02, .008, .002, .3, .06, .012], film: ['dirt', 80], answers: { water: .5, life: .05, touch: .5 } }, seed),
  'rubble wall': (seed = 1) => made('courses', { form: 3, of: [['shale', .5], ['basalt', .25], ['illite', .25], ['humus', 0]], rough: .8, relief: .025, piece: [.34, .2, .09, .022], own: [.25, .2, .035, .02, .2, .05, .02], film: ['grey lichen', 400], answers: { life: .7 } }, seed),
  cobbles: (seed = 1) => made('courses', { form: 1, of: [['basalt', .5], ['flint', .3], ['shale', .2], ['dirt', 0]], rough: .4, relief: .006, piece: [.13, .11, .02, .013], own: [.25, .07, .03, .008, .06, 0, .02], film: ['dirt', 80], answers: { wind: .2 } }, seed),
  'white tiles': (seed = 1) => made('courses', { form: 2, of: [['white glaze', 1], ['', 0], ['', 0], ['cement', 0]], rough: .08, relief: .0003, piece: [.15, .15, .001, .003], own: [.03, .008, .002, 0, .1, 0, .01], film: ['dirt', 80], answers: { water: .15 } }, seed),
  'blue tiles': (seed = 1) => made('courses', { form: 2, of: [['blue glaze', .7], ['white glaze', .3], ['', 0], ['clean lime mortar', 0]], rough: .1, relief: .0008, piece: [.11, .11, .002, .003], own: [.16, .015, .003, .002, .1, 0, .01], film: ['dirt', 80], answers: { water: .3 } }, seed),
  'heat tiles': (seed = 1) => made('courses', { form: 0, of: [['black glazed silica', 1], ['', 0], ['', 0], ['bitumen', 0]], rough: .42, relief: .0004, piece: [.153, .153, .01, .0015], own: [.25, .006, .002, 0, .1, .01, .008], film: ['dirt', 80], answers: { wind: .1, water: .12, radiation: .5 } }, seed),
  concrete: (seed = 1) => made('coat', { form: 1, of: [['cement', 1], ['dirt', 0], ['cement', 0], ['rust', 0]], rough: .8, relief: .0025, piece: [2.4, 1.2, .003, .006], own: [.08, .05, .4, .9, .0012, .06, .006, 0, 0], film: ['dirt', 80], answers: { water: .55 } }, seed),
  'ochre wash': (seed = 1) => made('coat', { of: [['ochre wash', 1], ['lime plaster', 0], ['clean lime mortar', 0]], rough: .85, relief: .004, own: [.45, .25, .5, .4, .001, 0, 0, 0, 0], film: ['dirt', 80], answers: { water: .4, touch: .5 } }, seed),
  'green painted steel': (seed = 1) => made('coat', { of: [['green paint', 1], ['red lead', 0], ['iron', 0], ['rust', 0]], rough: .28, relief: .0005, own: [.45, .03, .3, 0, 0, 0, 0, 0, 0], film: ['dirt', 80], answers: { water: .5, touch: .9 } }, seed),
  'old boards': (seed = 1) => made('sawn', { form: 1, of: [['early wood', 1], ['late wood', 0], ['knot wood', 0], ['humus', 0]], rough: .75, relief: .004, piece: [3, .17, .02, .008], own: [.004, .18, .035, .0012, .3, .35, .014], film: ['grey wood', 100], answers: { time: 1 } }, seed),
  'dark floor': (seed = 1) => made('sawn', { of: [['late wood', 1], ['knot wood', 0], ['knot wood', 0], ['humus', 0]], rough: .22, relief: .0008, piece: [1.4, .09, .02, .001], own: [.0035, .22, .008, .0007, .06, .05, .008], film: ['dirt', 80], answers: { wind: .1, touch: .5 } }, seed),
  'brushed aluminium': (seed = 1) => made('metal', { of: [['aluminium', 1], ['grey', 0]], rough: .16, relief: .0003, own: [.2, .0002, .2, .5, 0, .1, .35, .0003], film: ['dirt', 80], answers: { wind: .1, touch: .2 } }, seed),
  'copper roof': (seed = 1) => made('coat', { form: 1, of: [['copper', 1], ['copper', 0], ['copper', 0]], rough: .3, relief: .002, piece: [1.8, .55, .01, .008], own: [0, .1, .4, 0, 0, .06, .015, 0, 0], film: ['copper green', 40], answers: { time: .7, water: .5 } }, seed),
  'rusted iron': (seed = 1) => made('metal', { of: [['iron', .5], ['mill scale', .5]], rough: .5, relief: .006, own: [.08, .0004, .2, .05, .5, .05, 0, .001], film: ['rust', 60], answers: { water: 1, time: .5 } }, seed),
} as const;
export type KindOfMatter = keyof typeof KINDS;
