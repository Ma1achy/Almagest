import { afterEach, expect, it } from 'vitest';
import '../../../../../src/makers/life/flora/trees/all';
import { compareShoots } from '../../../../../src/engine/simulate/surface/bunches';
import { measuredM } from '../../../../../src/engine/simulate/surface/measure';
import { library, trianglesOf } from '../../../../../src/kinds/life/herb/library';
import { formsOf, MESHES, STALK_M, stepsOf, worthwhile } from '../../../../../src/kinds/life/herb/steps';
import rows from '../../../../../src/kinds/life/herb/steps.json';
import { PLANT, type PlantId } from '../../../../../src/makers/life/flora/herbs/records';

const all = rows as unknown as Readonly<Record<string, Parameters<typeof formsOf>[0]>>;
afterEach(() => new Promise<void>(done => { setImmediate(done); }));

it('knows the steps of every small plant', () => { expect(Object.keys(all).sort()).toEqual(Object.keys(PLANT).sort()); });

it('keeps a form only where each step mends less for a triangle than the one before it', () => {
  const off = (triangles: number, errorMm: number) => ({ triangles, errorMm });
  expect(worthwhile([off(8, 50), off(24, 48), off(192, 10), off(512, 9), off(700, 5), off(9000, 0)])).toEqual([off(8, 50), off(192, 10), off(700, 5), off(9000, 0)]);
  expect(worthwhile([off(8, 50), off(200, 1e-5), off(300, 0)]), 'what no eye tells apart is one').toEqual([off(8, 50), off(200, 1e-5)]);
  expect(worthwhile([off(125, 4), off(512, 8), off(233, 0)]), 'strokes that cost more than the whole plant').toEqual([off(125, 4), off(233, 0)]);
});

it('draws of every plant only forms that are worth their triangles, and the whole plant at the last', () => {
  for (const [id, row] of Object.entries(all)) {
    const stays = worthwhile(formsOf(row)), { meshes, strokesMm } = stepsOf(id as PlantId)!;
    for (let i = 1; i < stays.length; i++) { expect(stays[i]!.triangles, id).toBeGreaterThan(stays[i - 1]!.triangles); expect(stays[i]!.errorMm, id).toBeLessThan(stays[i - 1]!.errorMm); }
    expect(meshes.length, id).toBe(MESHES);
    expect(1e3 * meshes.at(-1)!.errorM, id).toBeLessThan(0.05);
    const steps = [...strokesMm].sort(([a], [b]) => a - b).map(([, mm]) => mm);
    expect(steps, id).toEqual([...steps].sort((a, b) => b - a));
  }
});

it.each((process.env.PLANTS?.split(',') ?? ['daisy', 'meadow', 'fescue', 'fireweed', 'sphagnum', 'vine-12']) as PlantId[])('has the meshes of %s in the table as they are made today: npx vite-node tools/build/tables/herb-strokes.ts', id => {
  const full = library(id, 0);
  for (const [offMm, triangles, errorMm] of all[id]!.meshes) {
    const mesh = offMm ? library(id, offMm / 1e3) : full;
    expect(trianglesOf(mesh)).toBe(triangles);
    expect(stepsOf(id).meshes.every(({ offM, triangles: told }) => offM !== offMm! / 1e3 || told === mesh.index.length / 3), 'the triangles that the engine reckons with are those that are drawn').toBe(true);
    if (offMm) expect(1e3 * measuredM(compareShoots(full, mesh, true, STALK_M), true)).toBeCloseTo(errorMm!, 1);
  }
}, 120_000);
