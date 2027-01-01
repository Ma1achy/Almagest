import { expect, it } from 'vitest';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import { gatherSoil } from '../../../../../src/engine/render/frame/soil';
import type { FrameReading } from '../../../../../src/engine/render/level/world';
import { ACROSS, BORDER, FACETS, HEADER, SOIL_WORDS } from '../../../../../src/engine/render/matter/surface/soil';

it('links heights across a page, a coarser neighbour and a cube seam, transferring unchanged rows only once', () => {
  const scene = new FlatScene(), received = new FlatScene();
  const made = [[0,2,3,0], [0,2,2,0], [2,2,0,3], [0,1,1,1]].map(([face, level, i, j], slot) => ({
    address: '10/273/448/247/0>8/12/3/0/17>A1>ground ' + [face, level, i, j].join('/'), level: 'ground', ends: [(slot + 1) * FACETS * 3],
    page: { tile: { face, level, i, j }, names: ['dust'], rows: new Uint32Array(SOIL_WORDS - HEADER).fill(slot + 1) },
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
  const fine = { tile: { face: 0, level: 3, i: 5, j: 2 }, names: ['dust'], rows: new Uint32Array(SOIL_WORDS - HEADER) };
  made.push({ ...made[0]!, page: fine, ends: [5 * FACETS * 3] });
  send();
  expect(next(-1,0)).toBe(4);
});
