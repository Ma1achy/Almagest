// source: cloud/earth-cousins
import type { Species } from '../../flora/growth/grow';
import { BUSHES, SPECIES } from '../living-ground/plants/species.ts';
import { WORLDS, people } from '../earth/worlds.ts';

export const COUSINS = ['ember', 'stilt', 'deepair', 'longwinter', 'fowlisle', 'goldlea'] as const;
export type CousinId = typeof COUSINS[number];
export const isCousin = (id: string): id is CousinId => (COUSINS as readonly string[]).includes(id);
let trees: Readonly<Record<string, Species>> | undefined;
// source: 30 to 115 ms of every hand that read a world, in Node on an M3, for trees that stand on six worlds alone
export const cousinTrees = (): Readonly<Record<string, Species>> => trees ??= Object.fromEntries(COUSINS.flatMap(id => { const p = people(WORLDS[id]!); return [...p.trees.map(n => [n, SPECIES[n]!] as const), ...p.bushes.map(n => [n, BUSHES[n]!] as const)]; }));
// source: genomes/kinship.ts driftTree, a cousin is named after its world
export const isCousinTree = (name: string): boolean => name.includes(':') && isCousin(name.slice(0, name.indexOf(':')));
