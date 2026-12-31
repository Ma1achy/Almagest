import { expect, it } from 'vitest';
import { compareShoots } from '../../../../../src/engine/simulate/surface/bunches';
import { measuredM } from '../../../../../src/engine/simulate/surface/measure';
import { library } from '../../../../../src/kinds/life/herb/library';
import { Mesh } from '../../../../../src/makers/life/flora/kit';
import { outlined } from '../../../../../src/makers/life/flora/herbs/outline';
import { PLANT } from '../../../../../src/makers/life/flora/herbs/records';

it('stands for a plant by the outlines of its largest leaves, a few dozen triangles near its shape', () => {
  for (const id of ['heliconia', 'ginger', 'fern', 'begonia', 'philodendron', 'fescue', 'meadow'] as const) {
    const few = library(id, 8, 72), error = measuredM(compareShoots(library(id, 1), few, true), true);
    expect(few.index.length / 3, id).toBeLessThanOrEqual(72);
    expect(few.index.length / 3, id).toBeGreaterThan(8);
    expect(error, `${id} ${error.toFixed(3)} of ${PLANT[id].reach.toFixed(2)}`).toBeLessThan(0.25 * PLANT[id].reach);
  }
});

it('keeps the flowers of a spike apart, each about its own size', () => {
  const m = new Mesh(), leaf = (at: number, half: number, mat: number) => m.tri(m.vert([at - half, 0, 0], [0, 0, 1], 0, 0), m.vert([at + half, 0, 0], [0, 0, 1], 0, 0), m.vert([at, half, 0], [0, 0, 1], 0, 0), mat);
  for (let i = 0; i < 12; i++) leaf(10 * i, 1, 0);
  for (let i = 0; i < 30; i++) leaf(i, 0.1, 1);
  const few = outlined(m, 72), widths: number[] = [];
  for (let t = 0; t < few.nt; t += 4) if (few.m[t] === 1) { const xs = [0, 1, 2, 3, 4].flatMap(k => few.at(few.f.a[3 * t]! + k)[0]); widths.push(Math.max(...xs) - Math.min(...xs)); }
  expect(few.nt).toBeLessThanOrEqual(72);
  expect(widths.length).toBeGreaterThanOrEqual(3);
  expect(Math.max(...widths)).toBeLessThan(0.3);
});
