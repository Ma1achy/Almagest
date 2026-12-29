import { DEPOSIT_WORDS, soilRows } from '../../../../../../src/engine/render/matter/surface/soil';
import type { MaterialRow } from '../../../../../../src/core/physics/matter/types';
import { expect, it } from 'vitest';
import { cornerShares } from '../../../../../../src/engine/render/matter/surface/corners';
import { packTriangles } from '../../../../../../src/engine/render/matter/surface/triangles';
import type { SurfacePass } from '../../../../../../src/engine/render/matter/surface/picture.gpu';
import { KINDS } from '../../../../../../src/engine/simulate/matter/kinds';
import { valueOf } from '../../../../names/value';

it('passes both shares in vertex order across a diagonal even when opposite corners have different winners', () => {
  const page = { names: ['shingle','soil'], shares: new Float32Array(50) };
  for (let i = 0; i < 25; i++) page.shares.set([i / 24, 1 - i / 24], 2 * i);
  page.shares.set([1, 0], 12);
  const rows: MaterialRow[] = [KINDS.shingle(), KINDS.soil()];
  const up: [number, number, number] = [0,0,1];
  const points = rows.map((recipe, i) => ({
    corners: cornerShares(page, rows, i), recipe, normal: up, heightM: 0, pointM: up,
    cause: { edge: 0, own: 1, up: 1, age: 0 },
    light: { sun: up, shadow: 0, angularRadiusRad: .01, directNmgy: up, skyNmgy: up },
  }));
  const add = Object.assign((recipe: typeof rows[number]) => rows.indexOf(recipe), { inspect() {} });
  const { surrounding } = valueOf(packTriangles([{ first: 0, count: 6, points }], { exposure: 1 } as SurfacePass, add, Infinity));
  const words = new Uint32Array(surrounding.buffer);
  const at = (i: number) => 2 * words[i * 24 + 22]!;
  const weights = (i: number, vertex: number) => surrounding.slice(at(i) + 8 * (vertex + 1), at(i) + 8 * (vertex + 1) + 2);
  expect(words.slice(at(0), at(0) + 2)).toEqual(new Uint32Array([0,1]));
  expect(weights(0, 1)).toEqual(weights(1, 1));
  expect(weights(0, 2)).toEqual(weights(1, 0));
  expect(weights(0, 0)).not.toEqual(weights(1, 2));
});

it('interpolates the same loose cover, temperature, weathering and tide on individual triangles', () => {
  const up: [number, number, number] = [0,0,1];
  const page = {
    names: ['soil'], shares: new Float32Array(25).fill(1), radiusM: 100,
    tile: { face: 4, level: 2, i: 0, j: 0 },
    pointsM: Array.from({ length: 25 }, (_, i): typeof up => [i%5, Math.floor(i/5),100]),
  };
  const fields = new Float32Array(100), data = new Float32Array(25 * DEPOSIT_WORDS);
  for (let i = 0; i < 25; i++) {
    fields.set([.2,250 + i,i / 25,0], i * 4);
    data[i * DEPOSIT_WORDS] = i / 25;
    data[i * DEPOSIT_WORDS + 12] = i;
  }
  const recipe = KINDS.soil(), pebbles = KINDS.shingle();
  const corners = cornerShares({ ...page, rows: soilRows(page, fields) }, [recipe, pebbles], 0, data);
  const points = [{
    corners, recipe, normal: up, heightM: 0, pointM: up, cause: { edge: 0, own: 1, up: 1, age: 0 },
    light: { sun: up, shadow: 0, angularRadiusRad: .01, directNmgy: up, skyNmgy: up },
  }];
  const add = Object.assign((row: MaterialRow) => row === pebbles ? 17 : 9, { inspect() {} });
  const { surrounding } = valueOf(packTriangles([{ first: 0, count: 3, points }], { exposure: 1 } as SurfacePass, add, Infinity));
  const words = new Uint32Array(surrounding.buffer);
  expect(words[23]).toBe(17);
  for (const [k,i] of [0,1,5].entries()) {
    const at = 2 * words[22]! + 32 + 20 * k;
    expect(surrounding[at + 1]).toBe(250 + i);
    expect(surrounding[at + 2]).toBeCloseTo(i / 25);
    expect(surrounding[at + 4]).toBeCloseTo(i / 25);
    expect(surrounding[at + 16]).toBe(i);
  }
});
