/** The old pictures of buildings as places of the engine: their land levelled under the walls, their things where the maker put them, every material with its law. */
import { country } from '../../../../../src/makers/made/living-places/land.ts';
import { expect, it } from 'vitest';
import { broadAt, fullAt } from '../../../../../src/makers/ground/makers';
import { livingPlace } from '../../../../../src/makers/flora/sites/all';
import { WORKS, recordOf, worksMaker, worksOf } from '../../../../../src/makers/made/works/index';
import { workStage } from '../../../../../src/makers/made/works/stage';
import { livingSphere } from '../../../../../src/engine/worlds/scene';
import { alienThings } from '../../../../../src/kinds/alien-things/index';
import { works } from '../../../../../src/kinds/works/index';

it('cuts a building into pieces and loses no triangle and no material', () => {
  const { scene } = worksOf({ view: 'b-cottage' }), cut = worksMaker.scene({ view: 'b-cottage' });
  const now: number[] = [], old: number[] = [], add = (to: number[], m: ArrayLike<number>, n: number) => { for (let i = 0; i < n; i++) to[m[i]!] = (to[m[i]!] ?? 0) + 1; };
  for (const { mesh } of cut.copies) add(now, cut.meshes[mesh]!.m, cut.meshes[mesh]!.triangles);
  scene.copies((obj: number) => { for (const p of scene.obj[obj]! as { mesh?: number }[]) if (p.mesh !== undefined) add(old, scene.mesh[p.mesh]!.m, scene.mesh[p.mesh]!.nt); });
  expect(now).toEqual(old); expect(cut.materials.some(m => m.kind === 20)).toBe(true);
  for (const m of cut.meshes) { expect(m.triangles).toBeLessThanOrEqual(20000); expect(new Set(Array.from(m.m)).size).toBeLessThanOrEqual(6); }
}, 120_000);
it('has the land the maker levelled, and no tree in the house', () => {
  const place = livingPlace('b-cottage'), land = country(recordOf('b-cottage').ground as never) as { high(x: number, y: number, fp: number): number }, { record } = worksOf({ view: 'b-cottage' }), [ex, ey] = record.eye;
  for (const [x, y] of [[0, 0], [3, 2], [-9, 14]] as const) { expect(broadAt('b-cottage', [x - ex, y - ey])[0]!).toBeCloseTo(land.high(x, y, 0.5), 3); expect([...fullAt('b-cottage', [x - ex, y - ey], 0.1)].every(Number.isFinite)).toBe(true); }
  const trees = [...place.trees(-60, -60, 60, 60)]; expect(trees.length).toBeGreaterThan(0);
  const keep = recordOf('b-cottage').keep!; for (const t of trees) expect(keep(t.stem as never)).toBe(true);
}, 120_000);
it('has the sea where the old sheet of it lay', () => { const place = livingPlace('b-light'), r = recordOf('b-light'); let deep = 0, dry = 0; for (let i = 0; i < 400; i++) { const x = (i % 20 - 10) * 8, y = (Math.floor(i / 20) - 10) * 8, d = place.deep(x, y); if (d > 0) { deep++; expect(place.base(x, y)).toBe(0); } else dry++; } expect(r.ground.water).toBe(0); expect(deep).toBeGreaterThan(20); expect(dry).toBeGreaterThan(20); });
it('stands in the world with the old camera and sun, and only there', () => {
  const scene = workStage('b-cottage', livingSphere), at = scene.spheres[1]!, up = scene.look!.eye.map((x, i) => (x - at.position[i]!) / at.radiusM), sun = scene.spheres[0]!.position.map((x, i) => x - scene.look!.eye[i]!), l = Math.hypot(...sun), view = worksOf({ view: 'b-cottage' }).record.view as { sun: number[] };
  expect((Math.hypot(...up) - 1) * at.radiusM).toBeGreaterThan(50); expect((Math.hypot(...up) - 1) * at.radiusM).toBeLessThan(500); expect(Math.asin(sun.reduce((a, x, i) => a + x / l * up[i]!, 0)) * 180 / Math.PI).toBeCloseTo(view.sun[1]!, 1);
  expect(works.wanted!(scene)).not.toBeNull(); expect(alienThings.wanted!(scene)).toBeNull(); expect(WORKS.length).toBe(33 + 14 + 12);
}, 120_000);
it('has the snow and the rain of its picture on the walls and on the land', () => {
  const built = (view: string) => worksMaker.scene({ view }).materials.filter(m => m.kind === 20), lit = (id: string) => { const v = livingPlace(id as never).ground(9, -7, 0.5).sent; return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
  expect(new Set(built('b-snow').map(m => m.emit!.join()))).toEqual(new Set(['0,1,0'])); expect(built('b-slate')[0]!.emit).toEqual([0.8, 0, 0]); expect(built('b-cottage').every(m => !m.emit?.some(Boolean))).toBe(true);
  expect(lit('b-snow')).toBeGreaterThan(0.8); expect(lit('b-cottage')).toBeLessThan(0.3);
}, 300_000);
