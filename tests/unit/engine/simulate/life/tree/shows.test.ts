import { expect, it } from 'vitest';
import { TREES } from '../../../../../../src/makers/life/flora/trees/all';
import { isMeasured, sprayError, SPRAY_STEPS } from '../../../../../../src/engine/simulate/life/tree/sprays';
import sizes from '../../../../../../src/engine/simulate/life/tree/sprays.json';
import { keeps, overLimit, type Seen, type Shows } from '../../../../../../tools/measure/trees/shows';
import table from './shows.json';

const rows = table as unknown as Readonly<Record<string, { readonly steps: readonly Shows[]; readonly trunk: number }>>;
const TRUNK = 0.1;
// source: OURS, so many kinds wait for the run of tools/build/tables/tree-sprays.ts over the whole table; the number only ever falls, to nought
const WAITING = 208;
it('a species is measured beside the grown tree, or tells no less than the worst that is', () => {
  const missing = Object.keys(TREES).filter(id => !(id in rows) || !isMeasured(id));
  expect(missing.length).toBeLessThanOrEqual(WAITING);
  for (const id of missing) for (const n of SPRAY_STEPS.slice(0, 4)) expect(sprayError(id, n), id).toBeGreaterThanOrEqual(0.99 * Math.max(...Object.keys(rows).filter(one => !(sizes as unknown as Record<string, { unfit?: number[] }>)[one]?.unfit?.includes(n)).map(one => sprayError(one, n))));
});
const over = Object.entries(rows).map(([id, { steps, trunk }]) => ({ id, trunk, unfit: SPRAY_STEPS.filter((_, i) => steps[i] && overLimit(steps[i]!, i).length) }));
it('a step that does not keep the outline, the sky, the cover, the light or the wood of the grown tree is not shown', () => {
  for (const { id, unfit } of over) { expect((sizes as unknown as Record<string, { unfit?: number[] }>)[id]?.unfit ?? [], id).toEqual(unfit); unfit.forEach(n => { const at = SPRAY_STEPS.indexOf(n); if (at) expect(sprayError(id, n), id).toBeGreaterThan(0.999 * sprayError(id, SPRAY_STEPS[at - 1]!)); }); }
});
// source: OURS, a species pays for a step that is left out with a finer one from further away, so it may lose one and no gap may be wider than this
const LOST = 1, WIDEST = 8;
const gaps = (unfit: readonly number[]) => { const kept = SPRAY_STEPS.slice(0, 4).filter(n => !unfit.includes(n)); return [...unfit.length > LOST ? [`loses ${unfit.join()}`] : [], ...kept.slice(1).flatMap((n, i) => n / kept[i]! > WIDEST ? [`nothing between ${kept[i]} and ${n}`] : [])]; };
it('no species loses more than one step of sprays, and no two that are left lie too far apart', () => {
  expect(gaps([]), 'all kept').toEqual([]); expect(gaps([600])).toHaveLength(1); expect(gaps([9600])).toEqual([]); expect(gaps([96, 9600])).toHaveLength(1);
  expect(over.flatMap(({ id, unfit }) => gaps(unfit).map(said => `${id} ${said}`))).toEqual([]);
});
it('a trunk keeps its width', () => { expect(over.filter(({ trunk }) => Math.abs(trunk) > TRUNK).map(({ id, trunk }) => `${id} ${trunk}`)).toEqual([]); });
it('a crown with a hole, a thinner, a darker and a patchy one are each told', () => {
  const side = 48, seen = (at: (x: number, y: number) => boolean, light = 1): Seen[] => [{ side, covered: Uint8Array.from({ length: side * side }, (_, i) => Number(at(i % side, Math.floor(i / side)))), wood: new Uint8Array(side * side), light: new Float32Array(side * side).fill(light) }], full = seen((x, y) => (x + y) % 2 === 0);
  expect(keeps(full, full)).toMatchObject({ grain: 1, outline: 1, sky: 0, cover: 0, light: 0, wood: 0 });
  expect(keeps(full, seen((x, y) => (x + y) % 2 === 0 && !(x < 24 && y < 24))).sky).toBeGreaterThan(0.2);
  expect(keeps(full, seen((x, y) => (x + y) % 4 === 0)).cover).toBeCloseTo(-0.5, 1);
  expect(keeps(full, seen((x, y) => (x + y) % 2 === 0, 0.8)).light).toBeCloseTo(-0.2, 3);
  expect(keeps(full, seen((x, y) => (Math.floor(x / 4) + Math.floor(y / 4)) % 2 === 0), 12).grain, 'the same cover in patches of a pixel').toBeGreaterThan(2);
});
