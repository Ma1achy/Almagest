import { expect, it } from 'vitest';
import { onFace } from '../../../../../src/core/math/geometry/cube';
import { scale, unit } from '../../../../../src/core/math/vec';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import { gatherSoil } from '../../../../../src/engine/render/frame/soil';
import type { FrameReading } from '../../../../../src/engine/render/level/world';
import { ACROSS, BORDER, DEPOSIT_WORDS, FACETS, FACET_WORDS, GROUND_SIDE, HEADER, NODE_WORDS, ROCK_AT, ROCK_WORDS, SOIL_WORDS } from '../../../../../src/engine/render/matter/surface/soil';

const radiusM = 1e6;
const cornersOf = (face: number, level: number, i: number, j: number) => Array.from({ length: (GROUND_SIDE + 1) ** 2 }, (_, n) =>
  scale(unit(onFace(face, 2 * (i + n % (GROUND_SIDE + 1) / GROUND_SIDE) / 2 ** level - 1, 2 * (j + Math.floor(n / (GROUND_SIDE + 1)) / GROUND_SIDE) / 2 ** level - 1)), radiusM));

it('links heights across a page, a coarser neighbour and a cube seam, transferring unchanged rows only once', () => {
  const scene = new FlatScene(), received = new FlatScene();
  const made = [[0,2,3,0], [0,2,2,0], [2,2,0,3], [0,1,1,1]].map(([face, level, i, j], slot) => ({
    address: '10/273/448/247/0>8/12/3/0/17>A1>ground ' + [face, level, i, j].join('/'), level: 'ground', ends: [(slot + 1) * FACETS * 3],
    page: { tile: { face, level, i, j }, radiusM, pointsM: cornersOf(face!, level!, i!, j!), names: ['dust'], rows: new Uint32Array(SOIL_WORDS - HEADER).fill(slot + 1) },
  }));
  const reading = { made, bytes: 0 } as unknown as FrameReading;
  const send = () => {
    scene.clear();
    gatherSoil(reading, scene);
    const edits = scene.take([]);
    received.apply({ spaces: [], edits });
    return edits;
  };
  send();
  const next = (x: number, y: number) => Math.floor(received.soil.words[8 + (y + BORDER) * ACROSS + x + BORDER]! / (FACETS / 2));
  expect(next(-1,0)).toBe(1);
  expect(next(4,0)).toBe(2);
  expect(next(1,1)).toBe(0);
  expect(received.soil.words[HEADER]).toBe(1);
  expect(reading.soil?.batches[0]?.ranges).toEqual([{ first: 0, count: 4 * FACETS * 3 }]);
  expect(send().some(Boolean)).toBe(false);
  made[0]!.page.tile.j = 1;
  made[0]!.page.rows = made[0]!.page.rows.slice();
  send();
  expect(next(1,4)).toBe(3);
  const a = made[0]!.page, b = made[1]!.page;
  made[0]!.page = b;
  made[1]!.page = a;
  const changed = send().at(-1)!;
  expect(changed.data.length).toBe(2 * HEADER);
  expect(received.soil.words[HEADER]).toBe(1);
  expect(received.soil.words[0]).toBe(FACETS * 3);
  const fine = { tile: { face: 0, level: 3, i: 5, j: 2 }, radiusM, pointsM: cornersOf(0, 3, 5, 2), names: ['dust'], rows: new Uint32Array(SOIL_WORDS - HEADER) };
  made.push({ ...made[0]!, page: fine, ends: [5 * FACETS * 3] });
  send();
  expect(next(-1,0)).toBe(4);
});

it('gives a page the corner values of a wider one on their common line, and its own again when that one is gone', () => {
  const across = GROUND_SIDE + 1, scene = new FlatScene(), kelvin = (tile: { level: number; i: number; j: number }, x: number, y: number) => 200 + (tile.i + x / GROUND_SIDE) * 40 / 2 ** tile.level + (tile.j + y / GROUND_SIDE) * 20 / 2 ** tile.level + 9 * tile.level;
  const block = (level: number, i: number, j: number, n: number) => {
    const tile = { face: 0, level, i, j }, rows = new Uint32Array(SOIL_WORDS - HEADER), told = new Float32Array(rows.buffer);
    for (let k = 0; k < across ** 2; k++) for (const at of [FACET_WORDS * FACETS + NODE_WORDS * k + 9, ROCK_AT + ROCK_WORDS - HEADER + DEPOSIT_WORDS * k + 7]) told[at] = kelvin(tile, k % across, Math.floor(k / across));
    return { address: '10/273/448/247/0>8/12/3/0/17>A1>ground ' + [0, level, i, j].join('/'), level: 'ground', ends: [(n + 1) * FACETS * 3], page: { tile, radiusM, pointsM: cornersOf(0, level, i, j), names: ['dust'], rows } };
  };
  const send = (made: ReturnType<typeof block>[]) => { scene.clear(); gatherSoil({ made, bytes: 0 } as unknown as FrameReading, scene); };
  const told = (slot: number, x: number, y: number) => [HEADER + FACET_WORDS * FACETS + NODE_WORDS * (y * across + x) + 9, ROCK_AT + ROCK_WORDS + DEPOSIT_WORDS * (y * across + x) + 7].map(at => scene.soil.floats[slot * SOIL_WORDS + at]!);
  // a page of level 3 whose right side is the upper half of the left side of one of level 2
  const fine = block(3, 3, 2, 0), wide = block(2, 2, 1, 1);
  send([fine, wide]);
  for (let y = 0; y < across; y++) {
    for (const value of told(0, GROUND_SIDE, y)) expect(value).toBeCloseTo(kelvin(wide.page.tile, 0, y / 2), 3);
    for (const value of told(0, 1, y)) expect(value).toBeCloseTo(kelvin(fine.page.tile, 1, y), 3);
    for (const value of told(1, 0, y)) expect(value).toBeCloseTo(kelvin(wide.page.tile, 0, y), 3);
  }
  send([fine]);
  for (const value of told(0, GROUND_SIDE, 1)) expect(value).toBeCloseTo(kelvin(fine.page.tile, GROUND_SIDE, 1), 3);
});
