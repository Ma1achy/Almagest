// source: cloud/earth-cousins
import type { Species } from '../../flora/growth/grow';
import { BUSHES, SPECIES } from '../living-ground/plants/species.ts';
import { WORLDS, people } from '../earth-analogues/worlds.ts';

export const COUSINS = ['ember', 'stilt', 'deepair', 'longwinter', 'fowlisle', 'goldlea'] as const;
export type CousinId = typeof COUSINS[number];
export const isCousin = (id: string): id is CousinId => (COUSINS as readonly string[]).includes(id);
export const COUSIN_TREES: Readonly<Record<string, Species>> = Object.fromEntries(COUSINS.flatMap(id => { const p = people(WORLDS[id]!); return [...p.trees.map(n => [n, SPECIES[n]!] as const), ...p.bushes.map(n => [n, BUSHES[n]!] as const)]; }));
