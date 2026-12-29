import { stuffById } from '../../../core/physics/matter/substances/face';
import { broken } from '../../../core/result';
import { hasSubstance, substance, SUBSTANCES } from '../../../core/physics/matter/substances';
import { NONE } from '../../../core/physics/matter/types';
import { LOOSE_GRAINS } from './families/grains';
import { family } from './families';
import { KINDS } from './kinds';
import { made } from './mixture';
import { patterned, type SurfaceRecipe } from './patterns';

export function looseGrainM(row: SurfaceRecipe) {
  if (row.family !== family('grains') || row.form === LOOSE_GRAINS || row.sub[3] === NONE) return undefined;
  return constituentGrainM(row.sub[3]);
}

export function constituentGrainM(id: number) {
  if (id === NONE) return undefined;
  const material = SUBSTANCES[id];
  if (!material) return broken('Include the sediment in the substance table');
  return grainSize(material.id);
}

function structureOf(name: string) {
  const found = stuffById(name);
  if (!found.ok) return broken('Include the parent substance ' + name);
  return found.value.structure;
}

function grainSize(name: string) {
  const size = structureOf(name).grainM;
  return size.known ? size.value : undefined;
}

export function grainM(name: string) {
  return grainSize(name) ?? broken('Give the grain size of ' + name + ' in metres');
}

const bubbles = {
  poreM: grainM('bubbly ice'),
  voidShare: structureOf('bubbly ice').pores.value,
};

// source: design priors for cleavage, cavity diameter, volume and shell spacing. The parent beds and crystals retain their specimen dimensions.
export const structures: Record<string, { cleavage?: number; poreM?: number; voidShare?: number; shellM?: number; rind?: number; grainM?: number; bandM?: number }> = {
  ice: bubbles, 'blue ice': bubbles,
  slate: { cleavage: .75 }, shale: { cleavage: .58 },
  sandstone: { grainM: grainM('sandstone'), cleavage: .15 },
  limestone: { shellM: .012, cleavage: .1 },
  basalt: { poreM: .006, voidShare: .12 },
  flint: { rind: substance('chalk') },
  gneiss: { cleavage: .35, bandM: .016 },
};

// source: rock-wall/world.ts, the falls gneiss. Design priors for face tilt and irregularity from the granite specimen.
const gneiss = patterned(made('crystal', {
  of: [['quartz', .3], ['albite', .3], ['orthoclase', .2], ['biotite', .2]],
  rough: .7, relief: .011, piece: [.003, 0, 0, 0], own: [0, .003, ...KINDS.granite().own.slice(2)],
}), 'gneiss');

// source: silica design priors. Quartz grain size from substances/tables/base, vein width from the marble design. Flint matrix below visible grain size.
const flint = patterned(made('crystal', {
  of: [['flint', 1]], rough: .32, relief: .006, piece: [grainM('flint'), 0, 0, 0], own: [0, 0, .08, .06, .024, 0, .16],
}), 'flint');
const quartz = patterned(made('crystal', {
  exposure: 'veins', of: [['quartz', .94], ['albite', .06]], rough: .36, relief: .008,
  piece: [grainM('quartz'), 0, 0, 0], own: [0, 0, .12, .08, .05, .08],
}), 'quartz');

export const sections = { granite: KINDS.granite(), gneiss, flint, slate: KINDS.slate(), quartz,
  basalt: KINDS.basalt(), sandstone: KINDS.sandstone(), limestone: KINDS.limestone(), shale: KINDS.shale() };
const sources = new Map<number, { row: SurfaceRecipe; rock: boolean }>();
for (const [name, row] of Object.entries(sections)) {
  if (!hasSubstance(name)) continue;
  const found = stuffById(name);
  if (!found.ok) broken('Give each source rock a substance');
  else sources.set(substance(name), { row, rock: found.value.kind === 'rock' });
}

export function sourcesOf(row: SurfaceRecipe) {
  if (!row.layers || row.family !== family('grains') && row.family !== family('courses')) return [];
  return row.sub.map((id, i) => {
    if (id === NONE || !row.share[i]) return undefined;
    if (row.parent) return row.parent;
    const source = sources.get(id);
    return row.form === LOOSE_GRAINS && !source?.rock ? undefined : source?.row;
  });
}

export function fragments(rock: typeof gneiss): SurfaceRecipe {
  const bed = KINDS.shingle(rock.seed);
  return { ...bed, parent: rock, sub: [rock.sub[0], NONE, NONE, bed.sub[3]], share: [1,0,0,0] };
}

export function sectionFacts(recipe: SurfaceRecipe) {
  return sourcesOf(recipe).flatMap((rock, slot) => rock ? [{
    slot, design: rock.design, structure: structures[rock.design ?? ''], piece: rock.piece,
    constituents: rock.sub.flatMap((id, i) => id === NONE ? [] : [{ id: SUBSTANCES[id]!.id, share: rock.share[i] }]),
  }] : []);
}
