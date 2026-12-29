import { expect, it } from 'vitest';
import { geoHeights } from '../../../../../../../src/makers/land/terrain/geology';
import { CELLS, DEEPEST, direction, faceOf, nodeAt } from '../../../../../../../src/core/math/geometry/cube';
import { drawnHeight, heldHeight, heldWhole, holdPage } from '../../../../../../../src/makers/land/planet-sites/land/ground/held';
import { onOld } from '../../../../../../../src/makers/land/planet-sites/site-place';
import { makePage } from '../../../../../../../src/kinds/land/planet/land/page/index';
import { world } from '../../../../../../../src/makers/land/planet-sites/land/ground/relief';
import type { Vector3 } from '../../../../../../../src/core/physics/light/sunlight';

it('are the ground itself, finer as pages come', () => {
  const made = { geology: 'anvil', cells: 64 } as const, R = 2.1e6, land = { seed: 33, gravity: 2.6, oldestGyr: 4.3, made }, w = world(land, R), H = heldHeight(land, R), l = Math.hypot(.8, .5, .33), d: Vector3 = [.8 / l, .5 / l, .33 / l];
  expect(heldWhole(land, R)).toBe(false); expect(H(d)).toBe(0);
  for (let face = 0; face < 6; face++) holdPage(land, R, { face, level: 0, i: 0, j: 0 }, makePage(w, face, 0, 0, 0));
  expect(heldWhole(land, R)).toBe(true);
  const { face, u, v } = faceOf(d);
  for (const level of [0, 3, 6, 9]) {
    const n = 2 ** level, i = Math.floor((u + 1) / 2 * n), j = Math.floor((v + 1) / 2 * n), texel = R / (32 * n);
    const p = makePage(w, face, level, i, j), slack = texel * p.steepest; holdPage(land, R, { face, level, i, j }, p);
    const own = geoHeights(made, onOld(d), texel)[0]!; console.log('level', level, 'held', H(d).toFixed(1), 'slack', slack.toFixed(1), 'own', own.toFixed(1), 'm; texel', texel.toFixed(0));
    expect(Math.abs(H(d) + slack - own)).toBeLessThan(0.05 * texel);
  }
  const page = makePage(w, face, 3, 0, 0); for (let k = 0; k < 700; k++) holdPage(land, R, { face, level: 12, i: k, j: 1 }, page);
  expect(heldWhole(land, R)).toBe(true);
});

it('keep every level round the feet when more ground comes than there is room for', () => {
  const R = 451732, land = { seed: 55751, gravity: .2336, oldestGyr: 1.95 }, w = world(land, R), l = Math.hypot(.2, .9, .385);
  const { face, u, v } = faceOf([-.2 / l, -.9 / l, -.385 / l]), H = drawnHeight(land, R);
  const cell = (level: number, x: number, y: number) => ({ face, level, i: Math.floor((u + 1) / 2 * 2 ** level) + x, j: Math.floor((v + 1) / 2 * 2 ** level) + y });
  const beside = (level: number, x: number) => { const { i, j } = cell(level, x, 0); return direction(face, nodeAt(level, (i + .5) * CELLS), nodeAt(level, (j + .5) * CELLS)); };
  const like = makePage(w, face, 0, 0, 0);
  for (let f = 0; f < 6; f++) holdPage(land, R, { face: f, level: 0, i: 0, j: 0 }, like);
  for (const level of [4, 8, 12]) for (const x of [-1, 0, 1]) holdPage(land, R, cell(level, x, 0), like);
  const fine = H(beside(12, 0))!.sampleM;
  for (let k = 0; k < 3000; k++) holdPage(land, R, { face: (face + 1) % 6, level: 12, i: k, j: 1 }, like);
  expect([-1, 0, 1].map(x => H(beside(12, x))!.sampleM)).toEqual([fine, fine, fine]);
  expect(H(beside(8, 1))!.sampleM).toBeCloseTo(16 * fine, 6);
});

it('retains the deepest adjacent pages at the last corner of every face without aliasing', () => {
  const land = { seed: 72, gravity: 9.8, oldestGyr: 4 }, radiusM = 6371e3;
  const sample = drawnHeight(land, radiusM);
  const level = DEEPEST, side = 2 ** level;
  for (let face = 0; face < 6; face++) for (const offset of [1, 2, 3]) {
    const at = { face, level, i: side - 1, j: side - offset };
    holdPage(land, radiusM, at, {
      heightM: new Float64Array(4).fill(10 * face + offset),
      shares: new Float32Array(24), waters: new Float32Array(4),
    });
  }
  for (let face = 0; face < 6; face++) for (const offset of [1, 2, 3]) {
    const d = direction(face, 1 - 1 / side, 1 - (2 * offset - 1) / side);
    expect(sample(d)?.high).toBeCloseTo(10 * face + offset, 10);
  }
});
