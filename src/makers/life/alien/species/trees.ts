import type { Species } from '../../flora/growth/grow';
import { flora } from '../island-ecology/isle.ts';
import { stout } from '../island-ecology/worlds.ts';
import { world } from '../island-ecology/world.ts';
import { SPECIES } from '../living-ground/plants/species.ts';

function all(): Record<string, Species> {
  const names = new Set<string>(), was = new Set(Object.keys(SPECIES));
  for (const n of ['sel', 'vesper', 'lyre', 'rove', 'pane', 'keel']) flora(world(n, { imaginedLife: true }), n === 'vesper' || n === 'keel' ? 5 : 6);
  flora(world('holm', { imaginedLand: true, imaginedLife: true }));
  flora(world('holm', { name: 'umbra', seed: 311, wet: 0.72, T: 15, imaginedLand: false, imaginedLife: true }));
  for (let i = 1; i <= 4; i++) { const n = `vesper-${i}`, S = SPECIES[n]!; SPECIES[`${n}-wall`] ??= { ...S, name: `${n}-wall`, R: S.R * 0.8, shoot: { ...S.shoot, level: 0.1 }, lai: S.lai * 1.2 }; }
  const keel = world('keel', { imaginedLife: true }); stout(keel, flora(keel, 5));
  for (const k of Object.keys(SPECIES)) if (!was.has(k)) names.add(k);
  return Object.fromEntries([...names].map(k => [k, SPECIES[k]!]));
}
export const ALIEN_TREES: Readonly<Record<string, Species>> = all();
