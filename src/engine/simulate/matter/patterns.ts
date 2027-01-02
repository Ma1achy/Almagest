import { family } from './families';
import type { MaterialRow } from '../../../core/physics/matter/types';

export const layers = ['pieces', 'colour', 'relief', 'stains', 'wear'] as const;
export type Layer = typeof layers[number];
export const arrangements = ['scatter', 'rows', 'ridges'] as const;
export interface Repetition {
  pattern: typeof arrangements[number];
  spacingM: number;
  regularity: number;
  sizeSpread: number;
  shapeSpread: number;
  angleSpreadRad: number;
  colourSpread: number;
  changeM: number;
}
export type Patterns = Record<Layer, Repetition>;
export type Patterned = MaterialRow & { design: string; reason: string; layers: Patterns };
export type SurfaceRecipe = MaterialRow & { parent?: Patterned } & Partial<Pick<Patterned, 'design' | 'reason' | 'layers'>>;

// source: artist choices for the material specimens, variation as fractions of a piece, angles in radians
const loose = ['scatter', 0, .45, .35, Math.PI, .25, 32] as const;
const crystal = ['scatter', 0, .3, .2, Math.PI, .15, 64] as const;
const beds = ['ridges', .45, .3, .25, .25, .2, 24] as const;
const ripple = ['ridges', 0, .4, .3, Math.PI, .2, 16] as const;
const courses = ['rows', .8, .15, .08, .04, .12, 8] as const;
const cobble = ['rows', .45, .32, .22, .12, .25, 8] as const;
const exact = ['rows', 1, 0, 0, 0, .03, 8] as const;
const coat = ['scatter', 0, .3, .3, Math.PI, .1, 12] as const;
type Choice = readonly [Repetition['pattern'], number, number, number, number, number, number];
export const choices = {
  shingle: [loose, 'Swash leaves bands of sorted stones with strays between.'],
  scree: [loose, 'Blocks tumble to different distances from the cliff.'],
  'seabed sand': [ripple, 'Currents turn the ridges while shell fragments scatter.'],
  soil: [loose, 'Clods break apart and roots interrupt the cover.'],
  gneiss: [crystal, 'Folding separates mica from quartz and feldspar.'],
  flint: [crystal, 'Fractures interrupt the chalk cortex.'],
  quartz: [crystal, 'Cracks fill along growth fronts.'],
  granite: [crystal, 'Crystals meet at irregular fronts.'],
  snow: [crystal, 'Fresh crystals settle in loose drifts.'],
  limestone: [beds, 'Changing deposition leaves unequal beds.'],
  sandstone: [beds, 'Grain size changes between successive beds.'],
  ice: [crystal, 'Air pockets cluster along freezing fronts.'],
  'laid stone': [courses, 'The mason levels each course but fits unequal blocks.'],
  brick: [exact, 'A mould fixes the running bond while firing varies the clay.'],
  plaster: [coat, 'A trowel leaves overlapping strokes.'],
  'painted hull': [exact, 'Plate seams line up and the paint wears locally.'],
  planks: [courses, 'Boards run together but have different grain.'],
  'worn steel': [coat, 'Contact scratches cross earlier wear.'],
  leaf: [beds, 'Veins branch at intervals along the rib.'],
  gravel: [loose, 'Small fragments collect in gaps between large ones.'],
  'dune sand': [ripple, 'Wind makes short runs of crests that fork and turn.'],
  'lava rubble': [loose, 'Broken crust leaves uneven heaps.'],
  asphalt: [crystal, 'Aggregate is dispersed through the binder.'],
  basalt: [crystal, 'Cooling fronts vary the size of the crystals.'],
  porphyry: [crystal, 'Early crystals interrupt a finer matrix.'],
  marble: [beds, 'Folding draws the mineral layers into veins.'],
  'salt crust': [crystal, 'Drying opens irregular polygonal cracks.'],
  'dry mud': [crystal, 'Shrinkage cracks meet at unequal distances.'],
  slate: [beds, 'Cleavage follows tilted beds.'],
  shale: [beds, 'Thin laminae break along changing joints.'],
  'old snow': [crystal, 'Wind gathers surviving grains into drifts.'],
  'blue ice': [crystal, 'Pressure leaves sparse trains of bubbles.'],
  ashlar: [exact, 'Cut faces make straight joints across different stones.'],
  'rubble wall': [loose, 'Uncut blocks fit into uneven spaces.'],
  cobbles: [cobble, 'Stones follow courses with uneven ends.'],
  'white tiles': [exact, 'A square grid carries independently stained glaze.'],
  'blue tiles': [exact, 'The grid is fixed while glaze varies between tiles.'],
  'heat tiles': [exact, 'The thermal joints have a fixed pitch.'],
  concrete: [exact, 'Formwork repeats and pores scatter.'],
  'ochre wash': [coat, 'Pigment pools in the hollows of plaster.'],
  'green painted steel': [coat, 'Chips expose the primer at separate impacts.'],
  'old boards': [courses, 'Board widths vary with the cut.'],
  'dark floor': [exact, 'Planing fixes the board width while wear follows traffic.'],
  'brushed aluminium': [beds, 'The brush aligns grooves without fixing their pitch.'],
  'copper roof': [exact, 'Standing seams repeat while patina follows runoff.'],
  'rusted iron': [coat, 'Pits spread out from wet spots.'],
  'oak bark': [beds, 'The growing trunk pulls long furrows apart.'],
  'glass cloth': [exact, 'Warp and weft alternate at the loom pitch.'],
  'dark hide': [crystal, 'Creases divide the hide into irregular cells.'],
  'fur ground': [loose, 'Hairs collect in locks.'],
  'window glass': [coat, 'The pane is continuous and marks are local.'],
  pebbles: [loose, 'Coarse grains remain above the fines.'],
  leaves: [loose, 'Fallen blades gather in sheltered patches.'],
  slabs: [crystal, 'Joints divide the exposed rock.'],
  'dark sand': [ripple, 'The air turns crests across loose grains.'],
  'stained soil': [loose, 'Runoff sorts the exposed crumbs.'],
  dust: [loose, 'Fine particles gather in hollows.'],
  'rusty sand': [ripple, 'The air turns crests across loose grains.'],
  'rusty soil': [loose, 'Runoff sorts the exposed crumbs.'],
  'rust dust': [loose, 'Fine particles gather in hollows.'],
  regolith: [loose, 'The measured grains are sorted by exposure.'],
  bedrock: [crystal, 'Minerals grow along local cooling fronts.'],
  sediment: [beds, 'Changes in deposition separate the beds.'],
} satisfies Record<string, [Choice, string]>;

export type Design = keyof typeof choices;
export const isDesign = (name: string): name is Design => Object.hasOwn(choices, name);

function layer(choice: Choice, spacingM: number): Repetition {
  const [pattern, regularity, sizeSpread, shapeSpread, angleSpreadRad, colourSpread, run] = choice;
  return { pattern, spacingM, regularity, sizeSpread, shapeSpread, angleSpreadRad, colourSpread, changeM: run * spacingM };
}

export function patterned(row: MaterialRow, design: Design): Patterned {
  const [choice, reason] = choices[design];
  const ripples = choice === ripple && !!row.own[4];
  const pitchM = row.piece.length || row.piece.height || row.reliefM || row.thickM;
  const pieces = layer(choice === ripple ? loose : choice, pitchM);
  if (['grains', 'layered', 'crystal'].some(id => row.family === family(id))) pieces.colourSpread = row.own[3]!;
  if (row.family === family('courses')) pieces.colourSpread = row.own[0]!;
  const relief = ripples ? layer(ripple, row.own[4]!) : layer(choice === beds ? beds : crystal, row.reliefM || pitchM);
  // source: mat_aged, characteristic size of colonies
  const stains = layer(coat, .05);
  return { ...row, design, reason, layers: { pieces, colour: layer(crystal, pitchM), relief, stains, wear: layer(coat, pitchM) } };
}

export function designed<T extends Partial<Record<Design, (seed?: number) => MaterialRow>>>(makers: T) {
  return Object.fromEntries(Object.entries(makers).map(([name, make]) =>
    [name, (seed?: number) => patterned(make(seed), name as Design)])) as { [K in keyof T]: (seed?: number) => Patterned };
}

export function betweenPatterns(a: SurfaceRecipe, b: SurfaceRecipe, t: number) {
  if (!a.layers || !b.layers) return {};
  const result = { ...a.layers };
  for (const name of layers) {
    const from = a.layers[name], to = b.layers[name];
    const layer = { ...from, pattern: t < .5 ? from.pattern : to.pattern };
    for (const key of Object.keys(layer) as (keyof Repetition)[]) {
      if (key !== 'pattern') layer[key] = from[key] + (to[key] - from[key]) * t;
    }
    result[name] = layer;
  }
  return { layers: result };
}
