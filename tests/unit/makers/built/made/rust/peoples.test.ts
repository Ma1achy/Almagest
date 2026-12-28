/** Places of other peoples beside their own programs (cloud/other-peoples f08aa4ddc, cloud/studio-peoples 5d73eeda0, 25 December 2026): the old camera, and of every stuff as many triangles. PEOPLES=all tries the slow ones too. */
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { animalsOf } from '../../../../../../src/makers/life/alien/species/animals';
import { FOLK_PLACES, PEOPLE_PLACES, alienScene, type AlienId } from '../../../../../../src/makers/life/alien/site-catalogue/index';
import { ALIEN_SYSTEMS } from '../../../../../../src/ui/search/alien-systems';
import { alienWorld } from '../../../../../../src/ui/search/alien-worlds';
import type { Scene } from '../../../../../../src/makers/life/alien/living-ground/kit.ts';

const old = JSON.parse(readFileSync(new URL('./peoples.json', import.meta.url), 'utf8')) as Record<string, { eye: number[]; by: Record<string, number> }>;
function counted(s: Scene): Record<string, number> {
  const names = new Map([...(s as unknown as { mats: Map<string, number> }).mats].map(([k, v]) => [v, k])), by: Record<string, number> = {};
  for (const m of s.mesh) for (let i = 0; i < m.nt; i++) { const k = names.get(m.m[i]!)!; by[k] = (by[k] ?? 0) + 1; }
  return by;
}
it('knows every drawn place, by name only', () => { expect(FOLK_PLACES.length).toBe(27); expect(PEOPLE_PLACES.length).toBe(18); for (const id of Object.keys(old)) expect(ALIEN_SYSTEMS.some(s => s.view.id === id)).toBe(true); });
it.each(Object.keys(old).filter(k => process.env.PEOPLES === 'all' || k.startsWith('folk-') || k === 'thrum-city'))('%s', id => {
  const { scene, view } = alienScene({ id: id as AlienId }), by = counted(scene), was = old[id]!;
  was.eye.forEach((x, i) => expect(view.eye[i]).toBeCloseTo(x, 5));
  for (const [k, n] of Object.entries(was.by)) expect([k, by[k]]).toEqual([k, n]);
  if (id === 'thrum-city') expect(animalsOf(scene).length).toBe(26);
}, 600_000);
it('is a world of its own', () => { const w = alienWorld({ id: 'folk-seat' }), ball = w.spheres.find(s => s.id === 'world')!; expect(ball.land?.place?.maker).toBe('folk-seat'); expect(ball.air).toBeDefined(); expect(alienWorld({ id: 'folk-swing' }).spheres.some(s => s.id === 'globe 1')).toBe(true); }, 120_000);
