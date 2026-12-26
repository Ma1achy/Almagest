/** Trees of the old alien worlds: what their climate and star make of a tree (makers/alien/old/alien-lands/isle.ts `flora`), and two worlds' own forms of them (worlds.ts). Made when this is loaded, so that a worker that grows one knows it by its name. */
import type { Species } from '../flora/old/grow';
import { flora } from './old/alien-lands/isle.ts';
import { stout } from './old/alien-lands/worlds.ts';
import { world } from './old/alien-lands/world.ts';
import { SPECIES } from './old/living-ground/species.ts';

function all(): Record<string, Species> {
  const names = new Set<string>(), was = new Set(Object.keys(SPECIES));
  for (const n of ['sel', 'vesper', 'lyre', 'rove', 'pane', 'keel']) flora(world(n, { imaginedLife: true }), n === 'vesper' || n === 'keel' ? 5 : 6);
  flora(world('holm', { imaginedLand: true, imaginedLife: true }));
  flora(world('holm', { name: 'umbra', seed: 311, wet: 0.72, T: 15, imaginedLand: false, imaginedLife: true }));
  // Of vesper: crowns that are walls turned to a star that never moves (worlds.ts, `vesper`). Of keel: what stands under twice the pull.
  for (let i = 1; i <= 4; i++) { const n = `vesper-${i}`, S = SPECIES[n]!; SPECIES[`${n}-wall`] ??= { ...S, name: `${n}-wall`, R: S.R * 0.8, shoot: { ...S.shoot, level: 0.1 }, lai: S.lai * 1.2 }; }
  const keel = world('keel', { imaginedLife: true }); stout(keel, flora(keel, 5));
  for (const k of Object.keys(SPECIES)) if (!was.has(k)) names.add(k);
  return Object.fromEntries([...names].map(k => [k, SPECIES[k]!]));
}
export const ALIEN_TREES: Readonly<Record<string, Species>> = all();
