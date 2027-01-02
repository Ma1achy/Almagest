import { study, studies } from './studies.dev';
import { fragments, sections } from '../../simulate/matter/sections';
import { FINISHES } from '../../simulate/matter/finishes';
import { groundRows } from './surface/ground-rows';
import { KINDS, type KindOfMatter } from '../../simulate/matter/kinds';
import { materialRow, type MaterialRow } from '../../../core/physics/matter/types';

export interface Panel { label: string; row: MaterialRow; widthM: number; wall: boolean; age: number; edge?: number; wet?: number; kelvin?: number; eyeHeightM?: number; terrain?: boolean; highSun?: boolean; waterReturn?: readonly [number, number, number]; deposit?: "dirt" | "fine snow"; soft?: boolean; at?: readonly [number, number] }

// source: cloud/engine-materials tools/kinds/matter-sheets.ts, widths in metres, orientation and wear
export const SHOWN: Record<KindOfMatter, readonly [number, boolean, number]> = { shingle: [.9, false, .3], scree: [4, false, .5], 'seabed sand': [1.2, false, .3], soil: [.5, false, .4], granite: [.35, true, .3], snow: [1.5, false, .1], limestone: [1.6, true, .5], sandstone: [1.8, true, .4], ice: [2.5, false, .2],
  'laid stone': [2.2, true, .5], brick: [1.3, true, .4], plaster: [2.4, true, .55], 'painted hull': [3.2, true, .5], planks: [.6, true, .1], 'worn steel': [.5, true, .5], leaf: [.075, false, 0],
  gravel: [.35, false, .3], 'dune sand': [.9, false, 0], 'lava rubble': [2.5, false, .4], asphalt: [.22, false, .4], basalt: [.4, true, .4], porphyry: [.16, true, .1], marble: [.5, true, .2], 'salt crust': [5, false, .3], 'dry mud': [.9, false, .2], slate: [.5, true, .4], shale: [.6, true, .4], 'old snow': [1.5, false, .5], 'blue ice': [4, false, .1],
  ashlar: [2.8, true, .4], 'rubble wall': [1.8, true, .5], cobbles: [1.1, false, .5], 'white tiles': [.8, true, .3], 'blue tiles': [.7, true, .4], 'heat tiles': [1, true, .5], concrete: [4, true, .5], 'ochre wash': [2.4, true, .5], 'green painted steel': [.8, true, .6], 'old boards': [1, true, .9], 'dark floor': [.7, false, .2],
  'brushed aluminium': [.12, true, .3], 'copper roof': [2.6, true, .5], 'rusted iron': [.5, true, .8] };
const every = Object.keys(KINDS) as KindOfMatter[], kinds = every.slice(0, 16), more = every.slice(16);

export const BLIND = every.map((k, i) => ({ k, at: (i * 19 + 7) % 43 })).sort((a, b) => a.at - b.at).map(x => x.k);
const of = (k: KindOfMatter, more: Partial<Panel> = {}): Panel => { const [widthM, wall, age] = SHOWN[k]; return { label: k, row: KINDS[k](1), widthM, wall, age, at: k === 'leaf' ? [.005, -.0375] : [3.1, 1.7], ...more }; };
const near = (k: KindOfMatter, widthM: number): Partial<Panel> => k === 'leaf' ? { widthM: Math.min(widthM, .075) } : { widthM };
export interface Sheet { across: number; px: number; title: string; panels: Panel[] }
export const SHEETS: Record<string, Sheet> = {
  large: {
    across: 5, px: 320, title: 'Test terrain, 1 m to 4 km across',
    panels: (['shingle', 'soil', 'seabed sand', 'granite'] as const).flatMap(k =>
      [1, 8, 60, 500, 4000].map(widthM => of(k, { widthM, terrain: true, label: k + ', ' + widthM + ' m' }))),
  },
  all: { across: 7, px: 320, title: 'All materials, low sun', panels: every.map(k => of(k)) },
  side: { across: 4, px: 480, title: 'First 16 kinds, low sun from the left', panels: kinds.map(k => of(k)) },
  more: { across: 7, px: 300, title: 'Second list, low sun from the left', panels: more.map(k => of(k)) },
  'blind-1': { across: 4, px: 480, title: 'Surfaces', panels: BLIND.slice(0, 16).map((k, i) => of(k, { label: `${i + 1}` })) },
  'blind-2': { across: 4, px: 480, title: 'Surfaces', panels: BLIND.slice(16, 32).map((k, i) => of(k, { label: `${i + 17}` })) },
  'blind-3': { across: 4, px: 480, title: 'Surfaces', panels: BLIND.slice(32).map((k, i) => of(k, { label: `${i + 33}` })) },
  soft: { across: 4, px: 480, title: 'First 16 kinds, even sky', panels: kinds.map(k => of(k, { soft: true })) },
  distance: { across: 6, px: 320, title: 'The same surface, 0.05 m to 100 m across', panels: (['shingle', 'granite', 'limestone', 'laid stone', 'brick', 'planks', 'painted hull', 'soil'] as const).flatMap(k => [.05, .25, 1, 5, 25, 100].map(w => of(k, { ...near(k, w), label: `${k}, ${w} m` }))) },
  ages: { across: 5, px: 384, title: 'Years: share of its life gone', panels: (['plaster', 'laid stone', 'brick', 'painted hull', 'planks', 'worn steel', 'leaf'] as const).flatMap(k => [0, .1, .3, .6, 1].map(a => of(k, { age: a, label: `${k}, ${a}` }))) },
  wet: { across: 6, px: 320, title: 'Dry left, wet right', panels: (['shingle', 'soil', 'brick', 'laid stone', 'granite', 'planks'] as const).flatMap(k => [0, 1].map(w => of(k, { wet: w, label: `${k}, ${w ? 'wet' : 'dry'}` }))) },
  seeds: { across: 6, px: 320, title: 'Relatives by seed', panels: (['laid stone', 'granite', 'planks'] as const).flatMap(k => [1, 2, 3, 4, 5, 6].map(s => of(k, { row: KINDS[k](s), label: `${k}, seed ${s}` }))) },
};

const conditions: Record<string, Partial<Panel>> = {
  near: { widthM: .05 }, far: { widthM: 100 }, sky: { soft: true }, soaked: { wet: 1 },
  frozen: { deposit: 'fine snow' }, dusty: { deposit: 'dirt' }, worn: { age: 1, edge: 1 },
};
for (const [name, condition] of Object.entries(conditions)) {
  SHEETS[name] = { across: 7, px: 320, title: 'All materials, ' + name, panels: every.map(k => of(k, condition)) };
}

// source: sheet specimens at 5 cm, 25 cm and 1 m, ground at one Earth gravity and half the ground age scale
const materials = [
  ...Object.entries(FINISHES).map(([label, make]) => ({ label, row: make(1), wall: true })),
  ...groundRows(['leaves', 'lava rock'], { seed: 1, gravity: 9.81, ageGyr: 2, air: true, rainMm: 0 }).slice(0, 2)
    .map((row, i) => ({ label: i ? 'lava rock' : 'litter', row: row!, wall: false })),
];
SHEETS.finishes = {
  title: 'Surface details', across: 3, px: 384,
  panels: materials.flatMap(({ label, row, wall }) => [.05, .25, 1].map(widthM => ({
    label: label + ', ' + widthM + ' m', row, widthM, wall, age: .5,
  }))),
};

// source: waters/liquids.ts lava reference temperature and glow threshold, basalt melting point in the substance table
SHEETS.heat = {
  title: 'Lava rock at the same light and exposure', across: 3, px: 384,
  panels: [1000, 1470, 1550].map(kelvin => ({
    ...materials.find(panel => panel.label === 'lava rock')!, label: kelvin + ' K', kelvin, age: .5, widthM: .25,
  })),
};

// source: viewpoint one panel width from the wall, eye at the foot, centre and top
SHEETS.mirrors = {
  title: 'A vertical plate seen from three heights above shingle', across: 3, px: 384,
  panels: (['brushed aluminium', 'copper roof', 'worn steel'] as const).flatMap(k => {
    const [widthM] = SHOWN[k];
    return [0, widthM / 2, widthM].map(eyeHeightM => of(k, { eyeHeightM, label: k + ', eye ' + eyeHeightM + ' m' }));
  }),
};

// source: the two ice recipes between a 5 cm sample and a ten metre column over the reference shingle
const ice = KINDS.ice();
SHEETS.depth = {
  title: 'Clear ice over shingle', across: 4, px: 384,
  panels: [.05, ice.own[7]!, KINDS['blue ice']().own[7]!, 10].map(thickM => ({
    label: thickM + ' m', row: materialRow({ sub: ice.sub, share: ice.share, seed: ice.seed, rough: ice.rough, thickM }),
    widthM: SHOWN.shingle[0], wall: false, age: 0,
  })),
};

SHEETS.pebbles = {
  title: 'Sections through beach stones, 10 cm across, dry then wet', across: 4, px: 360,
  panels: [sections.granite, sections.gneiss, sections.flint, sections.slate, sections.quartz, sections.basalt, sections.sandstone, sections.limestone].flatMap(rock => [0, 1].map(wet =>
    of('shingle', { row: fragments(rock), label: rock.design + (wet ? ' wet' : ' dry'), widthM: .1, wet }))),
};

Object.assign(SHEETS, studies([...SHEETS.all!.panels, ...materials.map(item => ({ ...item, age: .5, widthM: .25 }))]));
SHEETS.sun = {
  title: 'Low and high sun, dry then wet', across: 4, px: 288,
  panels: (['shingle', 'granite', 'scree', 'seabed sand'] as const).flatMap(k =>
    [false, true].flatMap(highSun => [0, 1].map(wet =>
      of(k, { wet, highSun, label: k + (highSun ? ' high' : ' low') + (wet ? ' wet' : ' dry') })))),
};
SHEETS.coast = {
  title: 'Test shore at the water table', across: 4, px: 320,
  panels: (['shingle', 'gravel', 'seabed sand', 'soil'] as const).flatMap(k =>
    [.1, 1, 8, 60].map(widthM => of(k, { terrain: true, widthM, at: [-widthM / 2, -widthM / 2], label: k + ', ' + widthM + ' m' }))),
};

const beach = [
  ...SHEETS.pebbles.panels.filter(panel => !panel.wet).map(panel => ({ ...panel, label: panel.label.replace(' dry', '') })),
  ...(['seabed sand', 'soil', 'gravel', 'shingle'] as const).map(k => of(k)),
];
const beachWidthsM = [.03, .1, 1, 8, 60];
SHEETS.details = { ...study(beach, beachWidthsM), px: 256 };
SHEETS.cuts = { ...study(beach, beachWidthsM, true), px: 256 };
