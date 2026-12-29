/** The level that the land of each old alien place lies at, m over its globe: ALIEN_LEVELS=1 npx vitest run tests/unit/alien-levels.test.ts writes src/alien/levels.json, a second or two for each globe; ALIEN_LEVELS=id,id those alone. */
import { readFileSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { ALIENS, type AlienId } from '../../src/alien/places';
import { alienBall } from '../../src/alien/worlds';
import { world } from '../../src/photometric/body/land/relief';

const FILE = new URL('../../src/alien/levels.json', import.meta.url), ask = process.env.ALIEN_LEVELS, kept = () => JSON.parse(readFileSync(FILE, 'utf8')) as Record<string, number>;
/** null: a globe without ground, or one whose ground is no maker's. */
const globes = new Map<string, number>();
const level = (id: AlienId): number | null => {
  const s = alienBall({ id }); if (!s.land?.place) return null;
  // Places on one globe at one site have one level.
  const { maker: _, alien: __, ...site } = s.land.place, key = JSON.stringify([s.land.planet, s.radiusM, site]), had = globes.get(key); if (had !== undefined) return had;
  const l = Math.round(world(s.land, s.radiusM).placed!.level * 1000) / 1000; globes.set(key, l); return l;
};
it.runIf(ask)('writes', () => {
  const had = kept();
  for (const id of ask === '1' ? ALIENS : ask!.split(',') as AlienId[]) { const l = level(id); if (l === null) continue; had[id] = l; writeFileSync(FILE, `{\n${Object.keys(had).sort().map(k => `${JSON.stringify(k)}:${had[k]}`).join(',\n')}\n}\n`); }
}, 7_200_000);
it('is kept for every place that has land, and is still the globe\'s', () => {
  const had = kept();
  for (const id of ALIENS) if (alienBall({ id }).land?.place) expect(had[id], id).toBeTypeOf('number');
  for (const id of ['slake', 'tethra'] as const) expect(level(id)).toBeCloseTo(had[id]!, 2);
}, 120_000);
